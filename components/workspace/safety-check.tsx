"use client";

import {
  Crosshair,
  MessageCircleQuestion,
  OctagonAlert,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { SafetyIssue, SafetyResult } from "@/lib/safety/checker";

/**
 * The lab's live safety check (M5): the deterministic checker's result in plain words, with the
 * why. A block means "not safe to build yet"; the simulator still runs, because it cannot hurt anyone.
 */
export function SafetyCheck({
  result,
  nameOf,
  onShowPart,
  onAskMentor,
}: {
  result: SafetyResult;
  /** "led1 (Red LED)" for a component id. */
  nameOf: (id: string) => string;
  onShowPart: (id: string) => void;
  /** A safety problem the student cannot fix alone: a mentor can help. */
  onAskMentor: () => void;
}) {
  const t = useTranslations("workspace.safety");

  const text = (issue: SafetyIssue) => {
    const id = issue.componentIds[0];
    const part = issue.rule === "unverifiedPart" ? String(issue.values.part) : id ? nameOf(id) : "";
    return t(`rule.${issue.rule}`, { ...issue.values, part });
  };

  return (
    <section aria-labelledby="ws-safety-title" data-safety={result.status}>
      <h2 id="ws-safety-title" className="eyebrow !text-ws-muted">
        {t("title")}
      </h2>
      <div aria-live="polite" className="mt-2 flex flex-col gap-2">
        <p
          className={`flex items-start gap-2 rounded-input p-2.5 text-sm font-semibold ${
            result.status === "block"
              ? "border border-led-on bg-ws-panel-2 text-ws-text"
              : result.status === "warn"
                ? "bg-warn-bg text-warn-fg"
                : "bg-ws-panel-2 text-ws-text"
          }`}
        >
          {result.status === "block" ? (
            <OctagonAlert className="mt-0.5 size-4 shrink-0 text-led-on" aria-hidden="true" />
          ) : result.status === "warn" ? (
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-lime" aria-hidden="true" />
          )}
          {t(
            result.status === "block"
              ? "statusBlock"
              : result.status === "warn"
                ? "statusWarn"
                : "statusPass",
          )}
        </p>

        {result.issues.length > 0 && (
          <ul className="flex flex-col gap-2">
            {result.issues.map((issue, i) => {
              const block = issue.level === "block";
              const id = issue.componentIds[0];
              return (
                <li
                  key={`${issue.rule}-${i}`}
                  className={`rounded-input p-2.5 text-sm ${
                    block ? "bg-ws-panel-2 text-ws-text" : "bg-warn-bg text-warn-fg"
                  }`}
                >
                  <span
                    className={`me-1.5 inline-block rounded-full px-2 text-xs font-semibold ${
                      block ? "bg-led-on text-ws-bg" : "bg-warn-fg text-warn-bg"
                    }`}
                  >
                    {t(block ? "levelBlock" : "levelWarn")}
                  </span>
                  {text(issue)}
                  {id && (
                    <button
                      type="button"
                      onClick={() => onShowPart(id)}
                      className={`mt-1 flex min-h-11 items-center gap-1.5 text-xs font-semibold underline underline-offset-4 ${
                        block ? "text-ws-text" : "text-warn-fg"
                      }`}
                    >
                      <Crosshair className="size-3.5" aria-hidden="true" />
                      {t("showPart")}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {result.status === "block" && (
          <>
            <p className="text-xs text-ws-muted">{t("canStillRun")}</p>
            <button
              type="button"
              onClick={onAskMentor}
              className="inline-flex min-h-11 items-center gap-2 self-start rounded-button border border-ws-line px-3 text-sm font-semibold text-ws-text hover:bg-ws-panel-2"
            >
              <MessageCircleQuestion className="size-4" aria-hidden="true" />
              {t("askMentor")}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
