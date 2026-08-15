import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { jobsTable } from "./jobs";

export const agentsTable = pgTable("agents", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id")
    .notNull()
    .references(() => jobsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  role: text("role").notNull(),
  prompt: text("prompt"),
  status: text("status").notNull().default("spawned"),
  report: text("report"),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
  terminatedAt: timestamp("terminated_at", { mode: "string" }),
});

export const insertAgentSchema = createInsertSchema(agentsTable).omit({
  id: true,
});
export type InsertAgent = z.infer<typeof insertAgentSchema>;
export type Agent = typeof agentsTable.$inferSelect;
