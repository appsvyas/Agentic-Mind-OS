import { Router, type IRouter } from "express";
import { eq, desc } from "drizzle-orm";
import { db, toolsTable } from "@workspace/db";
import {
  GetToolParams,
  GetToolResponse,
  ListToolsResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/tools", async (_req, res): Promise<void> => {
  const tools = await db
    .select()
    .from(toolsTable)
    .orderBy(desc(toolsTable.createdAt));
  res.json(ListToolsResponse.parse(tools));
});

router.get("/tools/:id", async (req, res): Promise<void> => {
  const params = GetToolParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [tool] = await db
    .select()
    .from(toolsTable)
    .where(eq(toolsTable.id, params.data.id));
  if (!tool) {
    res.status(404).json({ error: "Tool not found" });
    return;
  }
  res.json(GetToolResponse.parse(tool));
});

export default router;
