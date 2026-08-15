import { Router, type IRouter } from "express";
import { eq, desc, asc, sql } from "drizzle-orm";
import { db, jobsTable, agentsTable, stepsTable } from "@workspace/db";
import {
  CreateJobBody,
  CreateJobResponse,
  GetJobParams,
  GetJobResponse,
  ListJobsResponse,
  ListJobAgentsParams,
  ListJobAgentsResponse,
  ListJobStepsParams,
  ListJobStepsResponse,
} from "@workspace/api-zod";
import { runJob } from "../lib/engine/manager";

const router: IRouter = Router();

// Job submission limits: jobs drive LLM spend and agent activity, so cap
// per-IP submission rate and the number of concurrently active jobs.
const JOB_RATE_WINDOW_MS = 60 * 60 * 1000;
const JOB_RATE_MAX_PER_IP = 12;
const MAX_ACTIVE_JOBS = 3;
const jobSubmissions = new Map<string, number[]>();

function isJobRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (jobSubmissions.get(ip) ?? []).filter(
    (t) => now - t < JOB_RATE_WINDOW_MS,
  );
  timestamps.push(now);
  jobSubmissions.set(ip, timestamps);
  if (jobSubmissions.size > 10_000) jobSubmissions.clear();
  return timestamps.length > JOB_RATE_MAX_PER_IP;
}

async function withAgentCount(job: typeof jobsTable.$inferSelect) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(agentsTable)
    .where(eq(agentsTable.jobId, job.id));
  return { ...job, agentCount: row?.count ?? 0 };
}

router.get("/jobs", async (_req, res): Promise<void> => {
  const jobs = await db
    .select()
    .from(jobsTable)
    .orderBy(desc(jobsTable.createdAt));
  const counts = await db
    .select({
      jobId: agentsTable.jobId,
      count: sql<number>`count(*)::int`,
    })
    .from(agentsTable)
    .groupBy(agentsTable.jobId);
  const countMap = new Map(counts.map((c) => [c.jobId, c.count]));
  res.json(
    ListJobsResponse.parse(
      jobs.map((j) => ({ ...j, agentCount: countMap.get(j.id) ?? 0 })),
    ),
  );
});

router.post("/jobs", async (req, res): Promise<void> => {
  if (isJobRateLimited(req.ip ?? "unknown")) {
    res
      .status(429)
      .json({ error: "Too many job submissions. Try again later." });
    return;
  }
  const parsed = CreateJobBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  // Atomic admission: an advisory transaction lock serializes concurrent
  // submissions so the active-job cap cannot be exceeded by racing requests.
  const job = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(729184)`);
    const [activeRow] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(jobsTable)
      .where(
        sql`${jobsTable.status} in ('pending','analyzing','running','summarizing')`,
      );
    if ((activeRow?.count ?? 0) >= MAX_ACTIVE_JOBS) return null;
    const [created] = await tx
      .insert(jobsTable)
      .values({ request: parsed.data.request })
      .returning();
    return created ?? null;
  });
  if (!job) {
    res.status(429).json({
      error: `At most ${MAX_ACTIVE_JOBS} jobs can run at once. Wait for one to finish.`,
    });
    return;
  }

  // Kick off the manager agent asynchronously — the job runs in the background.
  setImmediate(() => {
    void runJob(job.id);
  });

  res.status(201).json(CreateJobResponse.parse({ ...job, agentCount: 0 }));
});

router.get("/jobs/:id", async (req, res): Promise<void> => {
  const params = GetJobParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [job] = await db
    .select()
    .from(jobsTable)
    .where(eq(jobsTable.id, params.data.id));
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  res.json(GetJobResponse.parse(await withAgentCount(job)));
});

router.get("/jobs/:id/agents", async (req, res): Promise<void> => {
  const params = ListJobAgentsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const agents = await db
    .select()
    .from(agentsTable)
    .where(eq(agentsTable.jobId, params.data.id))
    .orderBy(asc(agentsTable.id));
  res.json(ListJobAgentsResponse.parse(agents));
});

router.get("/jobs/:id/steps", async (req, res): Promise<void> => {
  const params = ListJobStepsParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const steps = await db
    .select()
    .from(stepsTable)
    .where(eq(stepsTable.jobId, params.data.id))
    .orderBy(asc(stepsTable.id));
  res.json(ListJobStepsResponse.parse(steps));
});

export default router;
