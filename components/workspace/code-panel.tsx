"use client";

import { Download, GraduationCap, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { LineSelection, RevealRequest } from "@/components/editor/code-editor";
import type { CompileDiagnostic } from "@/lib/compile/schema";
import { useWorkspace } from "@/lib/workspace/store";
import { CodeView } from "./code-view";
import { ExplainCard } from "./explain-card";
import { useDiagnosticText } from "./use-diagnostic-text";
import { useExplain } from "./use-explain";

// CodeMirror arrives after the page has opened; meanwhile the read-only view shows the same code.
const CodeEditor = dynamic(
  () => import("@/components/editor/code-editor").then((m) => m.CodeEditor),
  {
    ssr: false,
    loading: () => <LoadingCode />,
  },
);

function LoadingCode() {
  const code = useWorkspace((s) => s.code);
  return <CodeView code={code} />;
}

/**
 * Saves the code as an Arduino sketch file, to open in the Arduino program and send to a real
 * board. Made on the device: nothing is uploaded. The name keeps to letters, digits and
 * underscores.
 */
function downloadSketch(code: string, slug: string) {
  const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slug.replace(/[^a-z0-9]+/gi, "_") || "sketch"}.ino`;
  // In the page while it is pressed, and the file let go a moment later: some browsers drop a
  // download whose link was never attached or whose address is taken back at once.
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function CodePanel({
  projectSlug,
  projectCode,
  diagnostics,
  onRun,
}: {
  /** Starter project slug ("blank" for a blank project): the tutor looks up its title. */
  projectSlug: string;
  /** The project's own code, for "Back to the project code". */
  projectCode: string;
  diagnostics: CompileDiagnostic[];
  onRun: () => void;
}) {
  const t = useTranslations("workspace.code");
  const tx = useTranslations("workspace.explain");
  const locale = useLocale() === "ur" ? "ur" : "en";
  const code = useWorkspace((s) => s.code);
  const setCode = useWorkspace((s) => s.setCode);
  const describe = useDiagnosticText();
  const [selection, setSelection] = useState<LineSelection>(null);
  const [reveal, setReveal] = useState<RevealRequest | null>(null);
  const { state: explainState, explain, close } = useExplain();

  const editorDiagnostics = useMemo(
    () =>
      diagnostics.map((d) => {
        const { friendly, original } = describe(d);
        return { ...d, message: friendly ? `${friendly}\n\n${original}` : original };
      }),
    [diagnostics, describe],
  );

  const reset = () => {
    if (window.confirm(t("resetConfirm"))) setCode(projectCode);
  };

  return (
    <section
      aria-labelledby="ws-code-title"
      className="flex min-h-0 w-full min-w-0 flex-1 flex-col"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ws-code-title" className="eyebrow !text-ws-muted">
          {t("title")}
        </h2>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => explain({ code, locale, projectSlug, selection })}
            disabled={!code.trim() || explainState.status === "loading"}
            className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm text-ws-text hover:bg-ws-panel-2 disabled:opacity-50"
          >
            <GraduationCap className="size-4" aria-hidden="true" />
            {selection
              ? selection.from === selection.to
                ? tx("buttonLine", { line: selection.from })
                : tx("buttonLines", { from: selection.from, to: selection.to })
              : tx("button")}
          </button>
          <button
            type="button"
            data-testid="download-code"
            onClick={() => downloadSketch(code, projectSlug)}
            disabled={!code.trim()}
            className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm text-ws-muted hover:text-ws-text disabled:opacity-50"
          >
            <Download className="size-4" aria-hidden="true" />
            {t("download")}
          </button>
          {code !== projectCode && projectCode && (
            <button
              type="button"
              onClick={reset}
              className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm text-ws-muted hover:text-ws-text"
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              {t("reset")}
            </button>
          )}
        </div>
      </div>
      <p className="text-xs text-ws-muted">{t("runHint")}</p>
      <div className="mt-2 min-h-72 min-w-0 flex-1 overflow-hidden rounded-input border border-ws-line lg:min-h-0">
        <CodeEditor
          value={code}
          onChange={setCode}
          diagnostics={editorDiagnostics}
          label={t("editorLabel")}
          onRun={onRun}
          onSelectionChange={setSelection}
          reveal={reveal}
        />
      </div>
      <ExplainCard
        state={explainState}
        currentCode={code}
        onReveal={(from, to) => setReveal((r) => ({ from, to, key: (r?.key ?? 0) + 1 }))}
        onClose={close}
      />
    </section>
  );
}
