import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { db, toolsTable, type Tool } from "@workspace/db";
import {
  runWebResearch,
  WEB_RESEARCH_TOOL_NAME,
  WEB_RESEARCH_DESCRIPTION,
  WEB_RESEARCH_INPUT_SCHEMA,
} from "./webResearch";

/**
 * Built-in host-side tools are not rows in the tools table; this synthetic
 * record lets callers treat them uniformly with registry tools.
 */
const BUILTIN_WEB_RESEARCH_TOOL = {
  id: -1,
  name: WEB_RESEARCH_TOOL_NAME,
  description: WEB_RESEARCH_DESCRIPTION,
  inputSchema: WEB_RESEARCH_INPUT_SCHEMA,
  code: null,
  createdByAgent: "system",
  jobId: null,
  usageCount: 0,
  lastUsedAt: null,
  createdAt: new Date(0),
} as unknown as Tool;

export const BUILTIN_TOOL_DESCRIPTORS = [
  {
    name: WEB_RESEARCH_TOOL_NAME,
    description: WEB_RESEARCH_DESCRIPTION,
    inputSchema: WEB_RESEARCH_INPUT_SCHEMA,
  },
];

const EXECUTION_TIMEOUT_MS = 6000;
const MAX_OUTPUT_CHARS = 8000;
const MAX_CONCURRENT_EXECUTIONS = 4;

let activeExecutions = 0;

// The server may run from src (tsx) or as a single esbuild bundle in dist/,
// so walk upward from both the module location and the process cwd until the
// package's sandbox/run-tool.mjs is found.
function resolveSandboxRunner(): string {
  const starts = [path.dirname(fileURLToPath(import.meta.url)), process.cwd()];
  for (const start of starts) {
    let dir = start;
    for (let i = 0; i < 6; i++) {
      const candidate = path.join(dir, "sandbox", "run-tool.mjs");
      if (existsSync(candidate)) return candidate;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  throw new Error("sandbox/run-tool.mjs not found relative to server");
}

const SANDBOX_RUNNER = resolveSandboxRunner();

/**
 * Executes a registered tool's JavaScript implementation inside a QuickJS
 * WebAssembly isolate running in a throwaway child process:
 * - the guest sees pure ECMAScript only — no process, fs, network, require,
 *   import, or any Node/host API exists inside the WASM isolate;
 * - the child process has an EMPTY environment (no credentials) and is
 *   SIGKILLed on timeout, with a hard memory cap inside the isolate;
 * - execution never touches the API server's event loop.
 * Throws on failure or timeout.
 */
export async function executeToolCode(
  code: string,
  args: unknown,
): Promise<string> {
  if (activeExecutions >= MAX_CONCURRENT_EXECUTIONS) {
    throw new Error("Tool execution capacity reached; try again shortly.");
  }
  activeExecutions++;
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ["--max-old-space-size=192", SANDBOX_RUNNER],
        {
          cwd: path.dirname(SANDBOX_RUNNER),
          env: {}, // no credentials or secrets leak into the sandbox process
          stdio: ["pipe", "pipe", "ignore"],
        },
      );
      let stdout = "";
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          child.kill("SIGKILL");
          reject(new Error("Tool execution timed out"));
        }
      }, EXECUTION_TIMEOUT_MS);

      child.stdout.on("data", (d) => {
        stdout += String(d);
        if (stdout.length > MAX_OUTPUT_CHARS * 2) child.kill("SIGKILL");
      });
      child.on("error", (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });
      child.on("close", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          const parsed = JSON.parse(stdout) as { ok: boolean; output: string };
          if (parsed.ok) resolve(parsed.output.slice(0, MAX_OUTPUT_CHARS));
          else reject(new Error(parsed.output.slice(0, 500)));
        } catch {
          reject(new Error("Tool execution produced no valid output"));
        }
      });
      child.stdin.write(JSON.stringify({ code, args }));
      child.stdin.end();
    });
  } finally {
    activeExecutions--;
  }
}

/** Minimal JSON-Schema argument validation (type + required properties). */
export function validateArgsAgainstSchema(
  schema: unknown,
  args: unknown,
): string | null {
  if (!schema || typeof schema !== "object") return null;
  const s = schema as {
    type?: string;
    required?: string[];
    properties?: Record<string, { type?: string }>;
  };
  if (s.type === "object") {
    if (typeof args !== "object" || args === null || Array.isArray(args)) {
      return "Arguments must be a JSON object.";
    }
    const record = args as Record<string, unknown>;
    for (const key of s.required ?? []) {
      if (!(key in record)) return `Missing required argument "${key}".`;
    }
    for (const [key, value] of Object.entries(record)) {
      const expected = s.properties?.[key]?.type;
      if (!expected) continue;
      const actual = Array.isArray(value) ? "array" : typeof value;
      const okType =
        expected === "integer" || expected === "number"
          ? actual === "number"
          : expected === actual;
      if (!okType) return `Argument "${key}" must be of type ${expected}.`;
    }
  }
  return null;
}

export async function callRegisteredTool(
  name: string,
  args: unknown,
): Promise<{ ok: boolean; output: string; tool?: Tool }> {
  if (name === WEB_RESEARCH_TOOL_NAME) {
    try {
      const output = await runWebResearch(args ?? {});
      return { ok: true, output, tool: BUILTIN_WEB_RESEARCH_TOOL };
    } catch (err) {
      return {
        ok: false,
        output: `Tool "${name}" failed: ${err instanceof Error ? err.message : String(err)}`,
        tool: BUILTIN_WEB_RESEARCH_TOOL,
      };
    }
  }
  const [tool] = await db
    .select()
    .from(toolsTable)
    .where(eq(toolsTable.name, name));
  if (!tool) {
    return { ok: false, output: `Tool "${name}" is not registered.` };
  }
  if (!tool.code) {
    return { ok: false, output: `Tool "${name}" has no implementation.` };
  }
  const validationError = validateArgsAgainstSchema(tool.inputSchema, args ?? {});
  if (validationError) {
    return { ok: false, output: validationError, tool };
  }
  try {
    const output = await executeToolCode(tool.code, args ?? {});
    await db
      .update(toolsTable)
      .set({
        usageCount: sql`${toolsTable.usageCount} + 1`,
        lastUsedAt: sql`now()`,
      })
      .where(eq(toolsTable.id, tool.id));
    return { ok: true, output, tool };
  } catch (err) {
    return {
      ok: false,
      output: `Tool "${name}" failed: ${err instanceof Error ? err.message : String(err)}`,
      tool,
    };
  }
}
