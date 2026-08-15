import {
  pgTable,
  text,
  serial,
  integer,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const knowledgeTable = pgTable("knowledge_entries", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id"),
  title: text("title").notNull(),
  whatWasNeeded: text("what_was_needed").notNull(),
  whatWasDone: text("what_was_done").notNull(),
  lessons: text("lessons"),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const insertKnowledgeSchema = createInsertSchema(knowledgeTable).omit({
  id: true,
});
export type InsertKnowledgeEntry = z.infer<typeof insertKnowledgeSchema>;
export type KnowledgeEntry = typeof knowledgeTable.$inferSelect;
