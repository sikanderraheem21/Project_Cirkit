import type { CompileDiagnostic } from "./schema";

/**
 * Turns gcc/arduino-cli output into diagnostics for the student's sketch.
 * Lines look like: /tmp/x/sketch/sketch.ino:12:5: error: 'foo' was not declared in this scope
 * Only messages about the sketch file itself are kept: library internals would only confuse.
 * The compiler service returns raw output; /api/compile parses it here.
 */
const DIAG_RE = /^(?:.*[\\/])?sketch\.ino:(\d+)(?::(\d+))?:\s*(fatal error|error|warning):\s*(.+)$/;

export function parseDiagnostics(output: string): CompileDiagnostic[] {
  const seen = new Set<string>();
  const out: CompileDiagnostic[] = [];
  for (const raw of output.split(/\r?\n/)) {
    const m = DIAG_RE.exec(raw.trim());
    if (!m) continue;
    const d: CompileDiagnostic = {
      line: Number(m[1]),
      column: m[2] ? Number(m[2]) : null,
      severity: m[3] === "warning" ? "warning" : "error",
      message: m[4]!.trim(),
    };
    const key = `${d.line}:${d.column}:${d.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}
