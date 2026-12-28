/**
 * Checks that run before code reaches the compiler. Compiling never runs the sketch, but gcc can be
 * told to read files on the compile server and put them in the program or in an error message.
 * So a sketch may only include library headers by name, and may not use:
 *   - directives that read or name other files (#import, #include_next, #line, …);
 *   - inline assembly, or attributes that write into it (".incbin" copies any file into the program);
 *   - "##" in a macro, which could spell those words out of sight.
 * Mirrored in services/compiler/server.mjs.
 *
 * shortcut: a word filter, not a parser. The compile service must still run isolated, with no
 * secrets on its disk (docker-compose.yml does this); upgrade to a sandbox per compile if it moves
 * next to anything private.
 */
const DIRECTIVES = new Set(
  "define undef if ifdef ifndef else elif endif error warning pragma include".split(" "),
);
/** "#" (or its other spelling "%:") first on a line, or first after a comment that ends there. */
const DIRECTIVE_RE = /^(?:[^\n]*\*\/)?\s*(?:#|%:)\s*([^\n]*)$/;
const FORBIDDEN_RE =
  /\b(?:asm|__asm|__asm__|__attribute|__attribute__|gnu|__gnu__|__has_include|__has_include_next)\b/;
/** "##" matters only in a macro; the "*" + "/" case is a macro continued after a comment. */
const MACRO_RE = /\bdefine\b|\*\//;

function unsafeHeader(rest: string): boolean {
  const m = /^\s*(?:<([^<>"]*)>|"([^"]*)")/.exec(rest);
  const header = (m?.[1] ?? m?.[2] ?? "").trim();
  return (
    header === "" || // also a macro (#include SOME_MACRO), which can hide a path
    header.startsWith("/") ||
    header.startsWith("~") ||
    header.includes("\\") ||
    header.includes(":") ||
    header.split("/").includes("..")
  );
}

function unsafeLine(line: string): boolean {
  if (line.includes("\0") || FORBIDDEN_RE.test(line)) return true;
  const macro = line.search(MACRO_RE);
  if (macro >= 0 && /##|%:%:/.test(line.slice(macro))) return true;
  const directive = DIRECTIVE_RE.exec(line)?.[1];
  if (!directive) return false; // ordinary code, or a lone "#", which does nothing
  const name = /^[A-Za-z_]+/.exec(directive)?.[0] ?? "";
  if (!DIRECTIVES.has(name)) return true;
  return name === "include" && unsafeHeader(directive.slice(name.length));
}

export type IncludeProblem = { line: number };

export function unsafeIncludes(source: string): IncludeProblem[] {
  const problems: IncludeProblem[] = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1;
    // A backslash at the end joins the next line on, as the compiler does.
    const parts = [lines[i]!];
    while (/\\\s*$/.test(parts.at(-1)!) && i + 1 < lines.length) {
      parts.push(parts.pop()!.replace(/\\\s*$/, ""), lines[++i]!);
    }
    if (unsafeLine(parts.join(""))) problems.push({ line });
  }
  return problems;
}
