import { z } from "zod";

/**
 * The tutor reads at most this much code. A big Uno sketch is ~10 KB; this keeps each request
 * small and cheap. (Compiling allows 64 KB.)
 */
export const MAX_EXPLAIN_BYTES = 16 * 1024;

const bytes = (s: string) => new TextEncoder().encode(s).length;

/** Lines the student selected (1-based, inclusive). */
export const LineRangeSchema = z
  .object({
    from: z.number().int().min(1),
    to: z.number().int().min(1),
  })
  .refine((r) => r.from <= r.to, { message: "Selection starts after it ends." });
export type LineRange = z.infer<typeof LineRangeSchema>;

/**
 * POST /api/tutor/explain. Only the code, the starter project's slug (the server looks up its
 * title) and the language are sent: nothing about the student.
 */
export const ExplainRequestSchema = z.object({
  code: z
    .string()
    .refine((s) => s.trim().length > 0, { message: "There is no code to explain." })
    .refine((s) => bytes(s) <= MAX_EXPLAIN_BYTES, {
      message: "This code is too long for the tutor (16 KB max).",
    }),
  locale: z.enum(["en", "ur"]),
  projectSlug: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/)
    .nullable(),
  selection: LineRangeSchema.nullable(),
});
export type ExplainRequest = z.infer<typeof ExplainRequestSchema>;

/**
 * What we ask the model for (structured output). Kept to plain types: the API's JSON schema
 * support is narrower than Zod's, so length limits are checked afterwards by ExplanationSchema.
 */
export const ModelExplanationSchema = z.object({
  summary: z.string(),
  sections: z.array(
    z.object({
      fromLine: z.number().int(),
      toLine: z.number().int(),
      title: z.string(),
      text: z.string(),
    }),
  ),
});
export type ModelExplanation = z.infer<typeof ModelExplanationSchema>;

/** One explained block of code. */
export const ExplanationSectionSchema = z.object({
  fromLine: z.number().int().min(1),
  toLine: z.number().int().min(1),
  title: z.string().trim().min(1).max(80),
  text: z.string().trim().min(1).max(700),
});
export type ExplanationSection = z.infer<typeof ExplanationSectionSchema>;

/** What a student is shown: checked before anyone sees it (recorded or live). */
export const ExplanationSchema = z.object({
  summary: z.string().trim().min(1).max(500),
  sections: z.array(ExplanationSectionSchema).min(1).max(12),
});
export type Explanation = z.infer<typeof ExplanationSchema>;

export const ExplainFailureReason = z.enum([
  "invalid", // bad request (no code, too long)
  "demoOnly", // demo mode: there is no recorded explanation for this code
  "offline", // the tutor could not be reached
  "busy", // rate limited or overloaded: try again
  "badReply", // the model's answer failed our checks
]);
export type ExplainFailureReason = z.infer<typeof ExplainFailureReason>;

export const ExplainResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    /** "demo" = a recorded explanation; "live" = written by the model just now. */
    source: z.enum(["demo", "live"]),
    explanation: ExplanationSchema,
  }),
  z.object({ ok: z.literal(false), reason: ExplainFailureReason, message: z.string().optional() }),
]);
export type ExplainResponse = z.infer<typeof ExplainResponseSchema>;

/** A recorded explanation in fixtures/demo/explain/. */
export const DemoExplanationSchema = z.object({
  /** A starter project slug, or "blank" for the blank sketch. */
  sketch: z.string(),
  locale: z.enum(["en", "ur"]),
  explanation: ExplanationSchema,
});
export type DemoExplanation = z.infer<typeof DemoExplanationSchema>;
