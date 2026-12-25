import "server-only";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { classifyError, getClient, mainModel } from "@/lib/agents/claude";
import {
  NO_ANSWER,
  combineReviews,
  needsDeepReview,
  type ReviewerVerdict,
  type SafetyReview,
} from "./policy";
import { DEEP_SYSTEM, FAST_SYSTEM, designForReview, type GuardInput } from "./prompts";
import { ModelVerdictSchema, ReviewerVerdictSchema } from "./schema";

export type Layer = "fast" | "deep";

/**
 * Two independent reviewers, both different from the model that designed the circuit
 * (AGENT_MODEL_MAIN): a fast one for every design, a careful one only when needed.
 */
export function guardModels(): Record<Layer, string> {
  const models = {
    fast: process.env.GUARD_MODEL_FAST || "claude-haiku-5-5",
    deep: process.env.GUARD_MODEL_DEEP || "claude-opus-5-5",
  };
  const designer = mainModel();
  if (models.fast === designer || models.deep === designer || models.fast === models.deep) {
    throw new Error(
      "GUARD_MODEL_FAST and GUARD_MODEL_DEEP must differ from each other and from AGENT_MODEL_MAIN.",
    );
  }
  return models;
}

/** One reviewer's answer, or null when there is no usable one. Tests pass a fake. */
export type AskReviewer = (
  layer: Layer,
  prompt: { system: string; user: string },
  signal?: AbortSignal,
) => Promise<ReviewerVerdict | null>;

// Hard limits, so a review always ends: one try each (no retries), at most two calls, and about a
// minute in the worst case. Running out of time gives "unsure", never "safe".
const SETTINGS: Record<Layer, { effort: "low" | "high"; maxTokens: number; timeoutMs: number }> = {
  // A quick screen: low effort keeps it to a second or two.
  fast: { effort: "low", maxTokens: 4000, timeoutMs: 20_000 },
  // A careful review: room to think, within a firm limit.
  deep: { effort: "high", maxTokens: 16_000, timeoutMs: 40_000 },
};

/**
 * Asks one reviewer for a structured verdict. A refusal, a cut-off or unparseable answer, a
 * timeout or no connection all give null, which the policy treats as "unsure", never "safe".
 * There is deliberately no fallback to another model on refusal: a fallback could be the model
 * that designed the circuit, and the point is a second opinion.
 */
export const askReviewer: AskReviewer = async (layer, { system, user }, signal) => {
  const settings = SETTINGS[layer];
  try {
    const response = await getClient().messages.parse(
      {
        model: guardModels()[layer],
        max_tokens: settings.maxTokens,
        output_config: { effort: settings.effort, format: zodOutputFormat(ModelVerdictSchema) },
        // The system prompt never changes, so it can be cached.
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: user }],
      },
      // No retries: a slow or failed reviewer is "unsure", not something to wait on again. The
      // signal stops it when the student leaves the lab.
      { timeout: settings.timeoutMs, maxRetries: 0, signal },
    );
    if (response.stop_reason !== "end_turn" || response.parsed_output == null) {
      console.warn(`[guard] ${layer}: unusable reply (stop_reason=${response.stop_reason})`);
      return null;
    }
    const checked = ReviewerVerdictSchema.safeParse(response.parsed_output);
    if (!checked.success) console.warn(`[guard] ${layer}: reply failed our checks`);
    return checked.success ? checked.data : null;
  } catch (error) {
    classifyError(error); // logs the details on the server
    return null;
  }
};

/**
 * Reviews a design that already passed the code checker: the fast reviewer first, and the careful
 * one only if the fast one saw a problem or was not sure. The stricter answer wins.
 */
export async function reviewDesign(
  input: GuardInput,
  ask: AskReviewer = askReviewer,
  signal?: AbortSignal,
): Promise<SafetyReview> {
  const user = designForReview(input);
  const fastAnswer = await ask("fast", { system: FAST_SYSTEM, user }, signal);
  const fast = fastAnswer ?? NO_ANSWER;
  if (!needsDeepReview(fast)) return combineReviews(fast, null, 1);
  // The student left: nobody is waiting for the careful review.
  if (signal?.aborted) return combineReviews(fast, null, Number(fastAnswer !== null));
  const deepAnswer = await ask("deep", { system: DEEP_SYSTEM, user }, signal);
  const answered = Number(fastAnswer !== null) + Number(deepAnswer !== null);
  return combineReviews(fast, deepAnswer ?? NO_ANSWER, answered);
}

/** Demo mode replays this for a design that passed every test and the code checker. */
export const DEMO_REVIEW: SafetyReview = {
  verdict: "safe",
  reviewers: 1,
  hazards: [],
  reason: "",
  recorded: true,
};
