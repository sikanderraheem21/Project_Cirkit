/** Plain, read-only code with line numbers: shown while the editor loads. */
export function CodeView({ code }: { code: string }) {
  const lines = code.split("\n");
  return (
    <pre
      dir="ltr"
      aria-busy="true"
      className="h-full min-h-0 overflow-auto bg-ws-bg py-2 font-mono text-[14px] leading-[1.6] text-ws-text"
    >
      <code>
        {lines.map((line, i) => (
          <span key={i} className="flex">
            <span className="w-10 shrink-0 pe-3 text-end text-ws-muted select-none">{i + 1}</span>
            <span className={line.trimStart().startsWith("//") ? "text-code-comment" : ""}>
              {line || " "}
            </span>
          </span>
        ))}
      </code>
    </pre>
  );
}
