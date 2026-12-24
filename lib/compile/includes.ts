/**
 * #include checks, run before code reaches the compiler. A sketch may only include library
 * headers by name. Absolute paths, "..", home paths and backslashes could read files on the
 * compile server, so they are refused. Mirrored in services/compiler/server.mjs.
 */
const INCLUDE_RE = /^[ \t]*#[ \t]*include[ \t]*([<"])([^>"\n]*)[>"]/gm;

export type IncludeProblem = { line: number; header: string };

export function unsafeIncludes(source: string): IncludeProblem[] {
  const problems: IncludeProblem[] = [];
  for (const m of source.matchAll(INCLUDE_RE)) {
    const header = (m[2] ?? "").trim();
    const unsafe =
      header === "" ||
      header.startsWith("/") ||
      header.startsWith("~") ||
      header.includes("\\") ||
      header.includes(":") ||
      header.split("/").includes("..");
    if (unsafe) {
      const line = source.slice(0, m.index).split("\n").length;
      problems.push({ line, header });
    }
  }
  // Includes built with macros (#include SOME_MACRO) can hide a path: refuse them too.
  const macroRe = /^[ \t]*#[ \t]*include[ \t]+[A-Za-z_]/gm;
  for (const m of source.matchAll(macroRe)) {
    problems.push({ line: source.slice(0, m.index).split("\n").length, header: "(macro)" });
  }
  return problems.sort((a, b) => a.line - b.line);
}
