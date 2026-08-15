import { Router, type IRouter } from "express";
import { desc, or, ilike, sql } from "drizzle-orm";
import { db, knowledgeTable } from "@workspace/db";
import {
  ListKnowledgeQueryParams,
  ListKnowledgeResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/knowledge", async (req, res): Promise<void> => {
  const query = ListKnowledgeQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const q = query.data.q?.trim();
  let rows;
  if (q) {
    const terms = q.split(/\s+/).slice(0, 5);
    const conditions = terms.flatMap((term) => [
      ilike(knowledgeTable.title, `%${term}%`),
      ilike(knowledgeTable.whatWasNeeded, `%${term}%`),
      ilike(knowledgeTable.whatWasDone, `%${term}%`),
      sql`${knowledgeTable.tags}::text ILIKE ${"%" + term + "%"}`,
    ]);
    rows = await db
      .select()
      .from(knowledgeTable)
      .where(or(...conditions))
      .orderBy(desc(knowledgeTable.createdAt));
  } else {
    rows = await db
      .select()
      .from(knowledgeTable)
      .orderBy(desc(knowledgeTable.createdAt));
  }
  res.json(ListKnowledgeResponse.parse(rows));
});

export default router;
