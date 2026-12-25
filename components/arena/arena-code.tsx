"use client";

import { RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { CodeView } from "@/components/workspace/code-view";
import { useDiagnosticText } from "@/components/workspace/use-diagnostic-text";
import { useArena } from "@/lib/arena/store";

// CodeMirror arrives after the page has opened; meanwhile the read-only view shows the same code.
const CodeEditor = dynamic(
  () => import("@/components/editor/code-editor").then((m) => m.CodeEditor),
  { ssr: false, loading: () => <LoadingCode /> },
);

function LoadingCode() {
  const code = useArena((s) => s.code);
  return <CodeView code={code} />;
}

/** The student's program for the machine: the lab's own editor, with the same friendly errors. */
export function ArenaCode({ firstTry, onRun }: { firstTry: string; onRun: () => void }) {
  const t = useTranslations("arena.code");
  const code = useArena((s) => s.code);
  const setCode = useArena((s) => s.setCode);
  const problem = useArena((s) => s.problem);
  const describe = useDiagnosticText();

  const diagnostics = useMemo(
    () =>
      (problem?.kind === "compile" ? problem.diagnostics : []).map((d) => {
        const { friendly, original } = describe(d);
        return { ...d, message: friendly ? `${friendly}\n\n${original}` : original };
      }),
    [problem, describe],
  );

  return (
    <section
      aria-labelledby="arena-code-title"
      className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="arena-code-title" className="eyebrow !text-ws-muted">
          {t("title")}
        </h2>
        {code !== firstTry && (
          <button
            type="button"
            onClick={() => window.confirm(t("resetConfirm")) && setCode(firstTry)}
            className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm text-ws-muted hover:text-ws-text"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {t("reset")}
          </button>
        )}
      </div>
      <p className="text-xs text-ws-muted">{t("hint")}</p>
      <div className="mt-2 min-h-72 min-w-0 flex-1 overflow-hidden rounded-input border border-ws-line lg:min-h-0">
        <CodeEditor
          value={code}
          onChange={setCode}
          diagnostics={diagnostics}
          label={t("editorLabel")}
          onRun={onRun}
        />
      </div>
    </section>
  );
}
