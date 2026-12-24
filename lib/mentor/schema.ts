import { z } from "zod";
import { PlanSchema, SafetyReportSchema } from "@/lib/agents/run-schema";
import { NetlistSchema } from "@/lib/netlist/schema";
import { ASK_REASONS, MENTOR_LIMITS as L } from "./limits";

/**
 * Mentor flow inputs (M7). What a question carries is the project only: the circuit, the code,
 * the plan and what the AI said. Never the student's name or anything else about them.
 */

const MAX_CODE = 16 * 1024;

/** The project as the mentor sees it. Stored on the escalation (`context`). */
export const ThreadContextSchema = z.object({
  idea: z.string().trim().max(300),
  plan: PlanSchema.nullable(),
  netlist: NetlistSchema,
  code: z.string().max(MAX_CODE),
  /** The AI's newest lines, so the mentor sees what it tried. */
  aiLines: z.array(z.string().trim().min(1).max(400)).max(L.aiLines),
  testsPassed: z.boolean().nullable(),
  safety: SafetyReportSchema.nullable(),
});
export type ThreadContext = z.infer<typeof ThreadContextSchema>;

export const AskSchema = z.object({
  reason: z.enum(ASK_REASONS),
  question: z.string().trim().min(L.questionMin).max(L.questionMax),
  project: ThreadContextSchema,
});
export type Ask = z.infer<typeof AskSchema>;

export const MessageSchema = z.object({ body: z.string().trim().min(1).max(L.messageMax) });

export const RateSchema = z.object({
  verdict: z.enum(["correct", "needsFix"]),
  note: z.string().trim().max(L.noteMax).optional(),
});

export const ReportSchema = z.object({
  messageId: z.uuid(),
  reason: z.string().trim().min(L.reportMin).max(L.reportMax),
});

export const DecideSchema = z.object({
  userId: z.uuid(),
  decision: z.enum(["verify", "reject"]),
});

export const CloseReportSchema = z.object({ hideMessage: z.boolean() });
