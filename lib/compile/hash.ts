import { createHash } from "node:crypto";

/**
 * Line endings and trailing whitespace don't change the program, so they don't change the hash.
 * Must match normaliseSource in scripts/build-hex-fixtures.mjs and services/compiler/server.mjs
 * (a unit test checks the fixture manifest still matches).
 */
export function normaliseSource(source: string): string {
  return (
    source
      .replace(/\r\n?/g, "\n")
      .replace(/[ \t]+$/gm, "")
      .trimEnd() + "\n"
  );
}

export function sourceHash(source: string): string {
  return createHash("sha256").update(normaliseSource(source)).digest("hex");
}
