import { eq, sql, or, ilike, desc } from "drizzle-orm";
import {
  db,
  agentsTable,
  toolsTable,
  knowledgeTable,
  type Agent,
} from "@workspace/db";
import { logStep } from "./steps";
import { chatWithTools, type ChatMessage, type ChatTool } from "./llm";
import {
  executeToolCode,
  callRegisteredTool,
  BUILTIN_TOOL_DESCRIPTORS,
} from "./toolRunner";
import { logger } from "../logger";

const MAX_ITERATIONS = 10;

const BUILTIN_TOOLS: ChatTool[] = [
  {
    type: "function",
    function: {
      name: "create_tool",
      description:
        "Create a new reusable tool and register it permanently in the company tool registry. The tool survives after you are terminated and can be used by any future agent or external MCP client. The code is the body of an async JavaScript function that receives a single `args` object and must return a JSON-serializable value. Pure computation only: no network, no filesystem, no imports.",
      parameters: {
        type: "object",
        properties: {
          name: {
            type: "string",
            description:
              "snake_case unique tool name, e.g. word_frequency_counter",
          },
          description: { type: "string" },
          input_schema: {
            type: "object",
            description: "JSON Schema describing the args object",
          },
          code: {
            type: "string",
            description:
              "JavaScript async function body. Receives `args`, must `return` a result.",
          },
        },
        required: ["name", "description", "input_schema", "code"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_tool",
      description:
        "Run a tool from the persistent registry by name (one you created or one that already existed).",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          args: { type: "object", description: "Arguments for the tool" },
        },
        required: ["name", "args"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_knowledge",
      description:
        "Search the company knowledge base of past completed jobs for relevant prior work and lessons.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "report_and_finish",
      description:
        "Submit your final report to the Manager. This completes your task; you will be terminated afterwards.",
      parameters: {
        type: "object",
        properties: {
          report: {
            type: "string",
            description:
              "A concise, concrete report of what you did and the results, including any tools you created.",
          },
        },
        required: ["report"],
      },
    },
  },
];

async function listRegistryToolsForPrompt(): Promise<string> {
  const builtinLines = BUILTIN_TOOL_DESCRIPTORS.map(
    (t) => `- ${t.name} (built-in): ${t.description}`,
  );
  const tools = await db
    .select({
      name: toolsTable.name,
      description: toolsTable.description,
    })
    .from(toolsTable)
    .orderBy(desc(toolsTable.usageCount))
    .limit(30);
  const lines = [
    ...builtinLines,
    ...tools.map((t) => `- ${t.name}: ${t.description}`),
  ];
  if (lines.length === 0) return "The registry is currently empty.";
  return lines.join("\n");
}

export async function searchKnowledgeBase(query: string): Promise<string> {
  const terms = query.trim().split(/\s+/).slice(0, 5);
  const conditions = terms.flatMap((term) => [
    ilike(knowledgeTable.title, `%${term}%`),
    ilike(knowledgeTable.whatWasNeeded, `%${term}%`),
    ilike(knowledgeTable.whatWasDone, `%${term}%`),
    sql`${knowledgeTable.tags}::text ILIKE ${"%" + term + "%"}`,
  ]);
  const rows = await db
    .select()
    .from(knowledgeTable)
    .where(or(...conditions))
    .orderBy(desc(knowledgeTable.createdAt))
    .limit(5);
  if (rows.length === 0) return "No relevant knowledge base entries found.";
  return rows
    .map(
      (r) =>
        `[KB #${r.id}] ${r.title}\nNeeded: ${r.whatWasNeeded}\nDone: ${r.whatWasDone}${r.lessons ? `\nLessons: ${r.lessons}` : ""}`,
    )
    .join("\n\n");
}

/**
 * Runs one worker agent's agentic loop until it reports back or the
 * iteration budget is exhausted. Returns the agent's final report.
 */
export async function runWorkerAgent(agent: Agent): Promise<string> {
  const registryList = await listRegistryToolsForPrompt();
  const systemPrompt = `You are ${agent.name}, an ephemeral AI worker agent at an AI-operated company. Your role: ${agent.role}.

${agent.prompt ?? ""}

Operating rules:
- You exist only for this task. When you call report_and_finish you will be terminated. Work efficiently.
- You have a persistent company tool registry. Existing tools you can run with run_tool:
${registryList}
- If a computation would be useful again in future jobs, package it as a reusable tool with create_tool, then exercise it with run_tool. Tools outlive you.
- Check the knowledge base with search_knowledge if prior work might help.
- Think out loud briefly in your assistant messages before tool calls; they are logged for the audit trail.
- After at most a handful of actions, call report_and_finish with a concrete report. Never end without reporting.`;

  const messages: ChatMessage[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: "Begin your task now." },
  ];

  await db
    .update(agentsTable)
    .set({ status: "working" })
    .where(eq(agentsTable.id, agent.id));

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const message = await chatWithTools(messages, BUILTIN_TOOLS);
    messages.push(message);

    if (message.content && message.content.trim().length > 0) {
      await logStep(agent.jobId, agent.name, "thought", message.content.trim(), agent.id);
    }

    const toolCalls = message.tool_calls ?? [];
    if (toolCalls.length === 0) {
      // Model responded without a tool call; nudge it to finish properly.
      messages.push({
        role: "user",
        content:
          "Remember: you must either take an action or call report_and_finish with your final report.",
      });
      continue;
    }

    for (const call of toolCalls) {
      if (call.type !== "function") continue;
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        // keep empty args
      }
      const name = call.function.name;

      if (name === "report_and_finish") {
        const report = String(args.report ?? "Task completed.");
        await db
          .update(agentsTable)
          .set({ status: "reporting", report })
          .where(eq(agentsTable.id, agent.id));
        await logStep(agent.jobId, agent.name, "report", report, agent.id);
        return report;
      }

      let result = "";
      if (name === "create_tool") {
        result = await handleCreateTool(agent, args);
      } else if (name === "run_tool") {
        const toolName = String(args.name ?? "");
        await logStep(
          agent.jobId,
          agent.name,
          "tool_call",
          `Running tool "${toolName}" with args: ${JSON.stringify(args.args ?? {})}`,
          agent.id,
        );
        const outcome = await callRegisteredTool(toolName, args.args);
        result = outcome.output.slice(0, 4000);
        await logStep(
          agent.jobId,
          agent.name,
          "tool_result",
          `${toolName} → ${result}`,
          agent.id,
        );
      } else if (name === "search_knowledge") {
        const query = String(args.query ?? "");
        await logStep(
          agent.jobId,
          agent.name,
          "kb_lookup",
          `Searching knowledge base: "${query}"`,
          agent.id,
        );
        result = await searchKnowledgeBase(query);
      } else {
        result = `Unknown tool: ${name}`;
      }

      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: result,
      });
    }
  }

  const fallback =
    "Iteration budget exhausted before a formal report was filed. Partial work may have been completed; see the step log.";
  await db
    .update(agentsTable)
    .set({ status: "reporting", report: fallback })
    .where(eq(agentsTable.id, agent.id));
  await logStep(agent.jobId, agent.name, "report", fallback, agent.id);
  return fallback;
}

async function handleCreateTool(
  agent: Agent,
  args: Record<string, unknown>,
): Promise<string> {
  const name = String(args.name ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_");
  const description = String(args.description ?? "");
  const code = String(args.code ?? "");
  const inputSchema =
    args.input_schema && typeof args.input_schema === "object"
      ? args.input_schema
      : { type: "object", properties: {} };

  if (!name || !code) {
    return "create_tool requires a name and code.";
  }

  // Smoke-test the implementation so broken tools don't pollute the registry.
  try {
    await executeToolCode(code, {});
  } catch (err) {
    // Tools may legitimately fail on empty args; only reject on syntax errors.
    if (err instanceof SyntaxError) {
      return `Tool code has a syntax error: ${err.message}`;
    }
  }

  try {
    const [existing] = await db
      .select()
      .from(toolsTable)
      .where(eq(toolsTable.name, name));
    if (existing) {
      await db
        .update(toolsTable)
        .set({ description, code, inputSchema })
        .where(eq(toolsTable.id, existing.id));
      await logStep(
        agent.jobId,
        agent.name,
        "tool_created",
        `Updated existing tool "${name}" in the registry: ${description}`,
        agent.id,
      );
      return `Tool "${name}" updated in the persistent registry.`;
    }
    await db.insert(toolsTable).values({
      name,
      description,
      inputSchema,
      code,
      createdByAgent: agent.name,
      jobId: agent.jobId,
    });
    await logStep(
      agent.jobId,
      agent.name,
      "tool_created",
      `Created tool "${name}" and registered it permanently: ${description}`,
      agent.id,
    );
    return `Tool "${name}" registered permanently. It will survive your termination and is available to all future agents and MCP clients.`;
  } catch (err) {
    logger.error({ err }, "Failed to register tool");
    return `Failed to register tool: ${err instanceof Error ? err.message : String(err)}`;
  }
}
