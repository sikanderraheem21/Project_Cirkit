import { askExplanation } from "@/lib/agents/claude";
import { MAX_EXPLAIN_BYTES, ExplainRequestSchema, type ExplainResponse } from "@/lib/agents/schema";
import { demoModeFromEnv, explainCode } from "@/lib/agents/tutor";
import { readJson } from "@/lib/http/read-limited";
import { allowAi } from "@/lib/http/request-limits";

const json = (body: ExplainResponse, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** JSON escaping can double the size of the code; leave room for the other fields. */
const MAX_BODY_BYTES = MAX_EXPLAIN_BYTES * 2 + 1024;

/**
 * POST { code, locale, projectSlug, selection } → ExplainResponse.
 * A recorded explanation for unchanged starter code; otherwise the tutor model (not in demo mode).
 */
export async function POST(request: Request) {
  if (!(await allowAi(request))) return json({ ok: false, reason: "busy" }, 429);
  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) return json({ ok: false, reason: "invalid" }, read.reason === "tooBig" ? 413 : 400);

  const parsed = ExplainRequestSchema.safeParse(read.body);
  if (!parsed.success) {
    return json({ ok: false, reason: "invalid", message: parsed.error.issues[0]?.message }, 400);
  }

  const result = await explainCode(parsed.data, {
    demoMode: demoModeFromEnv(),
    ask: (input) => askExplanation(input, request.signal),
  });
  const status = result.ok
    ? 200
    : result.reason === "invalid"
      ? 400
      : result.reason === "busy" || result.reason === "offline"
        ? 503
        : 200;
  return json(result, status);
}
