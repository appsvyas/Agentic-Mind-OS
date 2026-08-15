import { db, stepsTable } from "@workspace/db";

export async function logStep(
  jobId: number,
  actor: string,
  kind: string,
  content: string,
  agentId?: number | null,
): Promise<void> {
  await db.insert(stepsTable).values({
    jobId,
    agentId: agentId ?? null,
    actor,
    kind,
    content,
  });
}
