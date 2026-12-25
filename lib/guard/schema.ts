import { z } from "zod";
import { HAZARDS } from "./policy";

export const VerdictSchema = z.enum(["safe", "unsafe", "unsure"]);
export const HazardSchema = z.enum(HAZARDS);

/**
 * What a reviewer model is asked to return. Loose on purpose: structured outputs keep the model to
 * this shape, and `ReviewerVerdictSchema` checks the limits before anything acts on it.
 */
export const ModelVerdictSchema = z.object({
  verdict: VerdictSchema,
  hazards: z.array(HazardSchema),
  reason: z.string(),
});

/** A reviewer's answer, checked. */
export const ReviewerVerdictSchema = z.object({
  verdict: VerdictSchema,
  hazards: z.array(HazardSchema).max(4),
  reason: z.string().trim().min(1).max(300),
});

/** The combined review as it travels to the lab inside the test results (SafetyReport.review). */
export const SafetyReviewSchema = z.object({
  verdict: VerdictSchema,
  reviewers: z.number().int().min(0).max(2),
  hazards: z.array(HazardSchema).max(4),
  reason: z.string().max(300),
  recorded: z.boolean().optional(),
});
