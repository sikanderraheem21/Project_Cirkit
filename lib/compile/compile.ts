import "server-only";
import manifest from "@/fixtures/hex/manifest.json";
import { parseDiagnostics } from "./diagnostics";
import { sourceHash } from "./hash";
import { unsafeIncludes } from "./includes";
import { ServiceResponseSchema, type CompileDiagnostic, type CompileResponse } from "./schema";

const FIXTURES: Record<string, { slug: string; hex: string }> = manifest;
const SERVICE_TIMEOUT_MS = 30_000;

export type CompileEnv = { url?: string; token?: string };

const fail = (
  reason: Extract<CompileResponse, { ok: false }>["reason"],
  diagnostics: CompileDiagnostic[] = [],
): CompileResponse => ({ ok: false, reason, diagnostics });

/**
 * On a developer's machine with no COMPILER_URL set, try the local compile service where
 * `pnpm compiler` (or its Docker image) listens: the address in .env.example. If nothing is
 * there the answer is "offline", as before. Never in production or in tests.
 */
const devCompiler = () =>
  process.env.NODE_ENV === "development" ? "http://127.0.0.1:3300" : undefined;

/**
 * Compiles a sketch for the Uno. Order: refuse unsafe code, then use a precompiled reference
 * program if the code matches one exactly, then ask the compiler service.
 * The caller has already checked the request shape and size (CompileRequestSchema).
 */
export async function compileSketch(
  source: string,
  env: CompileEnv = {
    url: process.env.COMPILER_URL || devCompiler(),
    token: process.env.COMPILER_TOKEN,
  },
  fetchImpl: typeof fetch = fetch,
): Promise<CompileResponse> {
  const unsafe = unsafeIncludes(source);
  if (unsafe.length > 0) {
    return fail(
      "invalid",
      unsafe.map((p) => ({
        line: p.line,
        column: null,
        severity: "error",
        message:
          "This line could read files on our server, so it is not allowed. Include libraries by name, like #include <Servo.h>.",
      })),
    );
  }

  const fixture = FIXTURES[sourceHash(source)];
  if (fixture) return { ok: true, hex: fixture.hex, from: "fixture", diagnostics: [] };

  if (!env.url) return fail("offline");

  let res: Response;
  try {
    res = await fetchImpl(new URL("/compile", env.url), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(env.token ? { authorization: `Bearer ${env.token}` } : {}),
      },
      body: JSON.stringify({ source }),
      signal: AbortSignal.timeout(SERVICE_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    return fail(err instanceof Error && err.name === "TimeoutError" ? "timeout" : "offline");
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return fail("offline");
  }
  const parsed = ServiceResponseSchema.safeParse(body);
  if (!parsed.success) return fail("offline");

  const data = parsed.data;
  if (data.ok) return { ok: true, hex: data.hex, from: "compiler", diagnostics: [] };

  const diagnostics = parseDiagnostics(data.output);
  if (data.reason === "compile-error" && diagnostics.length === 0) {
    // An error outside the sketch (a missing library, a linker error): show its first line.
    const first = data.output
      .split("\n")
      .find((l) => /error/i.test(l))
      ?.trim();
    diagnostics.push({
      line: null,
      column: null,
      severity: "error",
      message: first ?? "The code could not be compiled.",
    });
  }
  return fail(data.reason, diagnostics);
}
