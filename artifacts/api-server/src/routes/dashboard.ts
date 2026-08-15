import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import {
  db,
  jobsTable,
  agentsTable,
  toolsTable,
  knowledgeTable,
} from "@workspace/db";
import { GetDashboardSummaryResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/dashboard/summary", async (_req, res): Promise<void> => {
  const [jobs] = await db
    .select({
      total: sql<number>`count(*)::int`,
      active: sql<number>`count(*) filter (where ${jobsTable.status} in ('pending','analyzing','running','summarizing'))::int`,
      completed: sql<number>`count(*) filter (where ${jobsTable.status} = 'completed')::int`,
      failed: sql<number>`count(*) filter (where ${jobsTable.status} = 'failed')::int`,
    })
    .from(jobsTable);
  const [agents] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(agentsTable);
  const [tools] = await db
    .select({
      total: sql<number>`count(*)::int`,
      calls: sql<number>`coalesce(sum(${toolsTable.usageCount}), 0)::int`,
    })
    .from(toolsTable);
  const [kb] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(knowledgeTable);

  res.json(
    GetDashboardSummaryResponse.parse({
      totalJobs: jobs?.total ?? 0,
      activeJobs: jobs?.active ?? 0,
      completedJobs: jobs?.completed ?? 0,
      failedJobs: jobs?.failed ?? 0,
      totalAgents: agents?.total ?? 0,
      totalTools: tools?.total ?? 0,
      totalToolCalls: tools?.calls ?? 0,
      totalKnowledgeEntries: kb?.total ?? 0,
    }),
  );
});

export default router;
