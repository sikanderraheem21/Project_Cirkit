import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { ModelExplanationSchema } from "./schema";

/**
 * The one place that talks to the Claude API. The key is read from the server environment by the
 * SDK (ANTHROPIC_API_KEY, or an `ant auth login` profile on a developer machine): it never reaches
 * the browser.
 */

/** What the tutor needs from a model call. Tests pass a fake instead of the SDK. */
export type AskResult =
  { ok: true; output: unknown } | { ok: false; reason: "offline" | "busy" | "badReply" };
export type AskStructured = (input: { system: string; user: string }) => Promise<AskResult>;

const TIMEOUT_MS = 30_000;

let client: Anthropic | null = null;
export function getClient(): Anthropic {
  // One retry (the SDK retries 429/5xx/connection errors with backoff); then we answer the student.
  client ??= new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  return client;
}

/** The main model, for the agent team (team decision 2026-12-24). Set in env. */
export function mainModel(): string {
  return process.env.AGENT_MODEL_MAIN || "claude-sonnet-5-6";
}

/** The fast model, for short tutor answers. Set in env so it can change without a code change. */
export function fastModel(): string {
  return process.env.AGENT_MODEL_FAST || "claude-haiku-5-5";
}

/** Asks the fast model for an explanation as structured JSON (validated again by the caller). */
export const askExplanation = async (
  { system, user }: Parameters<AskStructured>[0],
  signal?: AbortSignal,
): Promise<AskResult> => {
  try {
    const response = await getClient().messages.parse(
      {
        model: fastModel(),
        max_tokens: 8000,
        // An explanation is not hard reasoning: low effort keeps it quick and cheap.
        output_config: { effort: "low", format: zodOutputFormat(ModelExplanationSchema) },
        // The system prompt never changes, so it can be cached (once it is long enough to qualify).
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: user }],
      },
      { signal }, // stops the call when the student leaves
    );
    // Refused, cut off or unparseable: nothing safe to show.
    if (response.stop_reason !== "end_turn" || response.parsed_output == null) {
      console.warn(`[tutor] unusable reply: stop_reason=${response.stop_reason}`);
      return { ok: false, reason: "badReply" };
    }
    return { ok: true, output: response.parsed_output };
  } catch (error) {
    return { ok: false, reason: classifyError(error) };
  }
};

/** Maps SDK errors to what we tell the student. Details go to the server log only. */
export function classifyError(error: unknown): "offline" | "busy" | "badReply" {
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.OverloadedError) {
    return "busy";
  }
  if (error instanceof Anthropic.APIError) {
    console.error(`[tutor] API error ${error.status}: ${error.message}`);
    return error.status !== undefined && error.status >= 500 ? "busy" : "offline";
  }
  // No network, timeout, missing credentials: the tutor cannot be reached right now.
  console.error("[tutor] could not reach the API:", error instanceof Error ? error.message : error);
  return "offline";
}
