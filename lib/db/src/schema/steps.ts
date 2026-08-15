import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { jobsTable } from "./jobs";
import { agentsTable } from "./agents";

export const stepsTable = pgTable("steps", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id")
    .notNull()
    .references(() => jobsTable.id, { onDelete: "cascade" }),
  agentId: integer("agent_id").references(() => agentsTable.id, {
    onDelete: "set null",
  }),
  actor: text("actor").notNull(),
  kind: text("kind").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const insertStepSchema = createInsertSchema(stepsTable).omit({
  id: true,
});
export type InsertStep = z.infer<typeof insertStepSchema>;
export type Step = typeof stepsTable.$inferSelect;
