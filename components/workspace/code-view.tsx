"use client";

import { useTranslations } from "next-intl";
import type { CompileDiagnostic } from "@/lib/compile/schema";

/** Read-only code with line numbers. CodeMirror replaces this in M3. */
export function CodeView({
  code,
  diagnostics,
}: {
  code: string;
  diagnostics: CompileDiagnostic[];
}) {
  const t = useTranslations("workspace.code");
  const lines = code.split("\n");
  const errorLines = new Set(diagnostics.map((d) => d.line).filter((l): l is number => l !== null));

  return (
    <section aria-labelledby="ws-code-title" className="flex min-h-0 flex-col">
      <div className="flex items-baseline justify-between">
        <h2 id="ws-code-title" className="eyebrow !text-ws-muted">
          {t("title")}
        </h2>
        <span className="text-xs text-ws-muted">{t("lines", { count: lines.length })}</span>
      </div>
      <p className="mt-1 text-sm text-ws-muted">{t("readOnly")}</p>
      <pre
        dir="ltr"
        tabIndex={0}
        className="mt-2 min-h-0 flex-1 overflow-auto rounded-input border border-ws-line bg-ws-bg py-2 font-mono text-[13px] leading-relaxed text-ws-text"
      >
        <code>
          {lines.map((line, i) => (
            <span key={i} className={`flex ${errorLines.has(i + 1) ? "bg-warn-fg/40" : ""}`}>
              <span className="w-9 shrink-0 pe-3 text-end text-ws-muted select-none">{i + 1}</span>
              <span className={line.trimStart().startsWith("//") ? "text-code-comment" : ""}>
                {line || " "}
              </span>
            </span>
          ))}
        </code>
      </pre>
    </section>
  );
}
