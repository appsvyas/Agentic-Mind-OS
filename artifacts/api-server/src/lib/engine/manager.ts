import { eq } from "drizzle-orm";
import {
  db,
  jobsTable,
  agentsTable,
  knowledgeTable,
  type Job,
} from "@workspace/db";
import { logStep } from "./steps";
import { chatJson, type ChatMessage } from "./llm";
import { runWorkerAgent, searchKnowledgeBase } from "./worker";
import { logger } from "../logger";

const MANAGER = "Manager";

interface ManagerPlan {
  title: string;
  analysis: string;
  agents: Array<{ name: string; role: string; prompt: string }>;
}

interface JobSummary {
  summary: string;
  kb: {
    title: string;
    whatWasNeeded: string;
    whatWasDone: string;
    lessons: string;
    tags: string[];
  };
}

async function setJobStatus(
  jobId: number,
  status: string,
  extra: Partial<typeof jobsTable.$inferInsert> = {},
): Promise<void> {
  await db
    .update(jobsTable)
    .set({ status, ...extra })
    .where(eq(jobsTable.id, jobId));
}

/**
 * The full lifecycle of a job, driven by the Manager agent:
 * analyze → consult knowledge base → spawn workers → run each worker's
 * agentic loop → terminate workers → summarize → distill knowledge.
 * Fire-and-forget: call without awaiting from the route handler.
 */
export async function runJob(jobId: number): Promise<void> {
  try {
    const [job] = await db
      .select()
      .from(jobsTable)
      .where(eq(jobsTable.id, jobId));
    if (!job) return;

    await setJobStatus(jobId, "analyzing");
    await logStep(
      jobId,
      MANAGER,
      "analysis",
      "Received the job. Reading the request and consulting the knowledge base before planning.",
    );

    const kbContext = await searchKnowledgeBase(job.request);
    await logStep(
      jobId,
      MANAGER,
      "kb_lookup",
      `Knowledge base consulted for prior relevant work:\n${kbContext}`,
    );

    const plan = await planJob(job, kbContext);
    await setJobStatus(jobId, "running", {
      title: plan.title,
      managerAnalysis: plan.analysis,
    });
    await logStep(jobId, MANAGER, "analysis", plan.analysis);
    await logStep(
      jobId,
      MANAGER,
      "plan",
      `Workforce plan — spawning ${plan.agents.length} agent(s):\n` +
        plan.agents.map((a) => `- ${a.name}: ${a.role}`).join("\n"),
    );

    const reports: Array<{ name: string; role: string; report: string }> = [];

    for (const spec of plan.agents) {
      const [agent] = await db
        .insert(agentsTable)
        .values({
          jobId,
          name: spec.name,
          role: spec.role,
          prompt: spec.prompt,
          status: "spawned",
        })
        .returning();
      if (!agent) continue;

      await logStep(
        jobId,
        MANAGER,
        "spawn",
        `Spawned agent "${spec.name}" (${spec.role}) with a generated mission prompt. Handing over control.`,
      );

      let report: string;
      try {
        report = await runWorkerAgent(agent);
      } catch (err) {
        report = `Agent failed: ${err instanceof Error ? err.message : String(err)}`;
        await db
          .update(agentsTable)
          .set({ status: "failed", report })
          .where(eq(agentsTable.id, agent.id));
        await logStep(jobId, agent.name, "error", report, agent.id);
      }

      // The ephemeral agentic process is killed after reporting back.
      await db
        .update(agentsTable)
        .set({
          status:
            report.startsWith("Agent failed:") ? "failed" : "terminated",
          terminatedAt: new Date().toISOString(),
        })
        .where(eq(agentsTable.id, agent.id));
      await logStep(
        jobId,
        MANAGER,
        "terminate",
        `Agent "${spec.name}" reported back. Its process has been terminated. Any tools it created remain in the registry.`,
      );

      reports.push({ name: spec.name, role: spec.role, report });
    }

    await setJobStatus(jobId, "summarizing");
    const result = await summarizeJob(job, plan, reports);

    await logStep(jobId, MANAGER, "summary", result.summary);

    const [kbEntry] = await db
      .insert(knowledgeTable)
      .values({
        jobId,
        title: result.kb.title,
        whatWasNeeded: result.kb.whatWasNeeded,
        whatWasDone: result.kb.whatWasDone,
        lessons: result.kb.lessons,
        tags: result.kb.tags,
      })
      .returning();
    await logStep(
      jobId,
      MANAGER,
      "kb_saved",
      `Distilled this job into knowledge base entry #${kbEntry?.id ?? "?"}: "${result.kb.title}". Future jobs will reference it.`,
    );

    await setJobStatus(jobId, "completed", {
      summary: result.summary,
      completedAt: new Date().toISOString(),
    });
  } catch (err) {
    logger.error({ err, jobId }, "Job failed");
    const message = err instanceof Error ? err.message : String(err);
    await logStep(jobId, MANAGER, "error", `Job failed: ${message}`).catch(
      () => undefined,
    );
    await setJobStatus(jobId, "failed", {
      error: message,
      completedAt: new Date().toISOString(),
    }).catch(() => undefined);
  }
}

async function planJob(job: Job, kbContext: string): Promise<ManagerPlan> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: `You are the Manager agent of an AI-operated company. You receive a job from the user, understand what is needed, and design a small workforce of ephemeral worker agents to complete it. Each worker gets a generated mission prompt and works autonomously with these capabilities: creating permanent reusable tools (pure JavaScript computations), running registry tools, and searching the company knowledge base. Workers CANNOT browse the web, access files, or call external APIs — design missions accordingly (research = reasoning from model knowledge; computation = tools).

Respond with JSON only:
{
  "title": "short job title (max 8 words)",
  "analysis": "2-4 sentences: what the user needs and your approach",
  "agents": [
    { "name": "PascalCase codename e.g. Atlas, Scribe, Cipher", "role": "one-line role", "prompt": "the full mission prompt you generated for this agent: specific, self-contained, with concrete deliverables" }
  ]
}
Use 1-3 agents. Prefer fewer, well-scoped agents.`,
    },
    {
      role: "user",
      content: `Job request:\n${job.request}\n\nRelevant prior knowledge base entries:\n${kbContext}`,
    },
  ];

  const plan = await chatJson<ManagerPlan>(messages, {
    title: "Untitled job",
    analysis: "Proceeding with a single general-purpose agent.",
    agents: [
      {
        name: "Atlas",
        role: "General-purpose executor",
        prompt: `Complete this job to the best of your ability: ${job.request}`,
      },
    ],
  });

  if (!Array.isArray(plan.agents) || plan.agents.length === 0) {
    plan.agents = [
      {
        name: "Atlas",
        role: "General-purpose executor",
        prompt: `Complete this job to the best of your ability: ${job.request}`,
      },
    ];
  }
  plan.agents = plan.agents.slice(0, 3);
  return plan;
}

async function summarizeJob(
  job: Job,
  plan: ManagerPlan,
  reports: Array<{ name: string; role: string; report: string }>,
): Promise<JobSummary> {
  const messages: ChatMessage[] = [
    {
      role: "system",
      content: `You are the Manager agent closing out a completed job. Write for the user, in plain language. Respond with JSON only:
{
  "summary": "A clear plain-language summary for the user: what was needed, how the work was divided, what each agent did, the results, and any tools that were created. Use short paragraphs and hyphen bullets where helpful.",
  "kb": {
    "title": "knowledge base entry title",
    "whatWasNeeded": "1-2 sentences",
    "whatWasDone": "2-4 sentences",
    "lessons": "reusable lessons for future jobs",
    "tags": ["3-6", "lowercase", "tags"]
  }
}`,
    },
    {
      role: "user",
      content: `Original request:\n${job.request}\n\nManager analysis:\n${plan.analysis}\n\nAgent reports:\n${reports
        .map((r) => `${r.name} (${r.role}):\n${r.report}`)
        .join("\n\n")}`,
    },
  ];

  return chatJson<JobSummary>(messages, {
    summary:
      "The job was executed by the agent workforce. See the audit trail for every step taken.",
    kb: {
      title: plan.title,
      whatWasNeeded: job.request.slice(0, 300),
      whatWasDone: reports.map((r) => r.report).join(" ").slice(0, 500),
      lessons: "",
      tags: [],
    },
  });
}
