import { compileSketch } from "@/lib/compile/compile";
import { readJson } from "@/lib/http/read-limited";
import { allowWork } from "@/lib/http/request-limits";
import { CompileRequestSchema, MAX_SOURCE_BYTES, type CompileResponse } from "@/lib/compile/schema";

const json = (body: CompileResponse, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** JSON escaping can double the size of the code. */
const MAX_BODY_BYTES = MAX_SOURCE_BYTES * 2;

/** POST { source } → CompileResponse. The hex comes from a precompiled fixture or the compiler. */
export async function POST(request: Request) {
  if (!(await allowWork(request))) return json({ ok: false, reason: "busy", diagnostics: [] }, 429);
  const read = await readJson(request, MAX_BODY_BYTES);
  if (!read.ok) {
    return json(
      { ok: false, reason: "invalid", diagnostics: [] },
      read.reason === "tooBig" ? 413 : 400,
    );
  }
  const body = read.body;

  const parsed = CompileRequestSchema.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid request.";
    return json(
      {
        ok: false,
        reason: "invalid",
        diagnostics: [{ line: null, column: null, severity: "error", message }],
      },
      400,
    );
  }

  const result = await compileSketch(parsed.data.source);
  const status = result.ok
    ? 200
    : result.reason === "busy" || result.reason === "offline"
      ? 503
      : 200;
  return json(result, status);
}
