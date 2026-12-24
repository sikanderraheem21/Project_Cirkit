/**
 * Reads a request body as bytes but stops at `maxBytes`, whatever content-length claims (or if it
 * is missing). Returns null when the body is too big. Used as is for uploads (multipart).
 */
export async function readLimitedBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

/**
 * Reads a request body as text but stops at `maxBytes`, whatever content-length claims (or if it
 * is missing). Returns null when the body is too big.
 */
export async function readLimited(request: Request, maxBytes: number): Promise<string | null> {
  const bytes = await readLimitedBytes(request, maxBytes);
  return bytes === null ? null : new TextDecoder().decode(bytes);
}

/** Reads a capped body and parses it as JSON. "tooBig" and "badJson" let the route pick a status. */
export async function readJson(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; body: unknown } | { ok: false; reason: "tooBig" | "badJson" }> {
  const text = await readLimited(request, maxBytes);
  if (text === null) return { ok: false, reason: "tooBig" };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, reason: "badJson" };
  }
}
