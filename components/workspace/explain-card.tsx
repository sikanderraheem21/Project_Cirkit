"use client";

import { Info, LoaderCircle, Locate, X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ExplainState } from "./use-explain";

/** The tutor's answer under the code: a summary, then one block per part of the code. */
export function ExplainCard({
  state,
  currentCode,
  onReveal,
  onClose,
}: {
  state: ExplainState;
  currentCode: string;
  onReveal: (from: number, to: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations("workspace.explain");
  if (state.status === "idle") return null;

  return (
    <section
      aria-labelledby="ws-explain-title"
      aria-busy={state.status === "loading"}
      data-testid="explain-card"
      className="mt-2 max-h-[45vh] min-w-0 overflow-y-auto rounded-input border border-ws-line bg-ws-panel-2 p-3 lg:max-h-[40%]"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id="ws-explain-title" className="text-sm font-semibold text-ws-text">
          {t("title")}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="-me-2 -mt-2 inline-flex size-11 shrink-0 items-center justify-center rounded-input text-ws-muted hover:text-ws-text"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div aria-live="polite">
        {state.status === "loading" && (
          <p className="flex items-center gap-2 text-sm text-ws-muted">
            <LoaderCircle
              className="size-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            {t("loading")}
          </p>
        )}

        {state.status === "error" && (
          <p role="alert" className="text-sm text-ws-text">
            {t(`error.${state.reason}`)}
          </p>
        )}

        {state.status === "done" && (
          <>
            {state.code !== currentCode && (
              <p className="mb-2 rounded-input bg-warn-bg px-2 py-1 text-xs text-warn-fg">
                {t("stale")}
              </p>
            )}
            <p className="text-sm text-ws-text" dir="auto">
              {state.explanation.summary}
            </p>
            <ol className="mt-3 space-y-3">
              {state.explanation.sections.map((s) => {
                const lines =
                  s.fromLine === s.toLine
                    ? t("line", { line: s.fromLine })
                    : t("lines", { from: s.fromLine, to: s.toLine });
                return (
                  <li key={`${s.fromLine}-${s.toLine}`} className="border-s-2 border-ws-line ps-3">
                    <div className="flex flex-wrap items-center justify-between gap-x-2">
                      <h4 className="text-sm font-semibold text-ws-text" dir="auto">
                        {s.title}
                      </h4>
                      <button
                        type="button"
                        onClick={() => onReveal(s.fromLine, s.toLine)}
                        aria-label={t("show", { lines })}
                        className="inline-flex min-h-11 items-center gap-1 rounded-input px-1 text-xs text-ws-muted hover:text-ws-text"
                      >
                        <Locate className="size-3.5" aria-hidden="true" />
                        {lines}
                      </button>
                    </div>
                    <p className="text-sm text-ws-muted" dir="auto">
                      {s.text}
                    </p>
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-ws-muted">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {state.source === "demo" ? t("sourceDemo") : t("sourceLive")}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
