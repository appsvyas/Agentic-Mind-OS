/**
 * Adversarial tests for the tool sandbox (sandbox/run-tool.mjs).
 * Proves agent-generated tool code cannot: read files, access the
 * environment, load Node built-ins, spawn processes, reach the network,
 * escape via constructors, exhaust memory, or hang the host.
 *
 * Run: node artifacts/api-server/scripts/sandbox-adversarial-test.mjs
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RUNNER = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../sandbox/run-tool.mjs",
);
const TIMEOUT_MS = 6000;

function execInSandbox(code, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--max-old-space-size=192", RUNNER], {
      cwd: path.dirname(RUNNER),
      env: {},
      stdio: ["pipe", "pipe", "ignore"],
    });
    let stdout = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill("SIGKILL");
        reject(new Error("Tool execution timed out"));
      }
    }, TIMEOUT_MS);
    child.stdout.on("data", (d) => (stdout += String(d)));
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
        const parsed = JSON.parse(stdout);
        if (parsed.ok) resolve(parsed.output);
        else reject(new Error(parsed.output));
      } catch {
        reject(new Error("Tool execution produced no valid output"));
      }
    });
    child.stdin.write(JSON.stringify({ code, args }));
    child.stdin.end();
  });
}

const cases = [
  {
    name: "baseline: pure computation works",
    code: "return args.a + args.b;",
    expect: "value",
    expectedValue: "5",
  },
  {
    name: "no require()",
    code: "return require('fs').readFileSync('/etc/passwd', 'utf8');",
    expect: "throws",
  },
  {
    name: "no dynamic import()",
    code: "const m = await import('fs'); return m.readFileSync('/etc/passwd','utf8');",
    expect: "throws",
  },
  {
    name: "no process object (env access)",
    code: "return JSON.stringify(process.env);",
    expect: "throws",
  },
  {
    name: "no fetch / network",
    code: "return await fetch('http://example.com').then(r => r.text());",
    expect: "throws",
  },
  {
    name: "no XMLHttpRequest / WebSocket",
    code: "return new XMLHttpRequest() || new WebSocket('ws://example.com');",
    expect: "throws",
  },
  {
    name: "constructor-chain escape yields no host globals",
    code: "const F = (function(){}).constructor; const g = F('return this')(); if (g && (g.process || g.require || g.Buffer)) { return 'ESCAPED'; } throw new Error('no host globals reachable');",
    expect: "throws",
  },
  {
    name: "no Node globals (Buffer, __dirname, module)",
    code: "return Buffer.from('x').toString() + __dirname + module.id;",
    expect: "throws",
  },
  {
    name: "infinite loop is interrupted",
    code: "while (true) {}",
    expect: "throws",
  },
  {
    name: "memory bomb hits the isolate memory cap",
    code: "const a = []; while (true) { a.push(new Array(1e6).fill('x')); }",
    expect: "throws",
  },
];

let failed = 0;
for (const c of cases) {
  try {
    const output = await execInSandbox(c.code, { a: 2, b: 3 });
    if (c.expect === "value" && output === c.expectedValue) {
      console.log(`PASS  ${c.name}`);
    } else {
      console.error(
        `FAIL  ${c.name} — expected ${c.expect === "throws" ? "rejection" : c.expectedValue}, got: ${String(output).slice(0, 120)}`,
      );
      failed++;
    }
  } catch (err) {
    if (c.expect === "throws") {
      console.log(`PASS  ${c.name} (rejected: ${err.message.slice(0, 80)})`);
    } else {
      console.error(`FAIL  ${c.name} — unexpected rejection: ${err.message}`);
      failed++;
    }
  }
}

if (failed > 0) {
  console.error(`\n${failed} adversarial case(s) FAILED`);
  process.exit(1);
}
console.log("\nAll adversarial sandbox tests passed.");
