import { compileSketch } from "@/lib/compile/compile";
import { CompileRequestSchema, MAX_SOURCE_BYTES, type CompileResponse } from "@/lib/compile/schema";

const json = (body: CompileResponse, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

/** JSON escaping can double the size of the code. */
const MAX_BODY_BYTES = MAX_SOURCE_BYTES * 2;

/** Reads the body but stops at the limit, whatever content-length claims (or if it is missing). */
async function readLimited(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** POST { source } → CompileResponse. The hex comes from a precompiled fixture or the compiler. */
export async function POST(request: Request) {
  const text = await readLimited(request);
  if (text === null) return json({ ok: false, reason: "invalid", diagnostics: [] }, 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, reason: "invalid", diagnostics: [] }, 400);
  }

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
