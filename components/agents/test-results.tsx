"use client";

import {
  CircleCheck,
  CircleX,
  OctagonAlert,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { SafetyReport, TestResult } from "@/lib/agents/run-schema";

type Check = TestResult["checks"][number];

/** Each test with a pass/fail mark, every failed check in plain words, then any safety problem. */
export function TestResults({
  results,
  safety,
  nameOf,
  onAskMentor,
}: {
  results: TestResult[];
  safety?: SafetyReport;
  /** A component id's part name ("Red LED"), if it is still on the board. */
  nameOf: (id: string) => string | undefined;
  /** Hands the student to a mentor (M7), offered when the AI reviewers are not sure. */
  onAskMentor?: () => void;
}) {
  const t = useTranslations("workspace.ai");
  const ts = useTranslations("workspace.safety");

  const safetyText = (issue: SafetyReport["issues"][number]) => {
    const id = issue.componentIds[0];
    const name = id ? nameOf(id) : undefined;
    const part =
      issue.rule === "unverifiedPart"
        ? String(issue.values.part)
        : id
          ? name
            ? `${id} (${name})`
            : id
          : "";
    return ts(`rule.${issue.rule}`, { ...issue.values, part });
  };

  const describe = (c: Check) => {
    if (c.parts.length === 0 && (c.expected === "HIGH" || c.expected === "tone")) {
      return t("check.nothing", { pin: c.pin });
    }
    const name = c.parts.map(nameOf).find((n) => n !== undefined);
    const thing = name ? t("check.onPin", { name, pin: c.pin }) : t("check.pin", { pin: c.pin });
    const key = {
      HIGH: "shouldOn",
      LOW: "shouldOff",
      tone: "shouldBeep",
      silent: "shouldQuiet",
    } as const;
    return t(`check.${key[c.expected]}`, { thing });
  };

  return (
    <section aria-label={t("test.title")} data-testid="test-results">
      <ul className="flex flex-col gap-2">
        {results.map((r) => (
          <li
            key={r.label}
            className={`rounded-input border px-3 py-2 ${
              r.passed ? "border-ws-line" : "border-warn-fg/60 bg-warn-bg/10"
            }`}
          >
            <p className="flex items-start gap-2 text-sm">
              {r.passed ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-lime" aria-hidden="true" />
              ) : (
                <CircleX className="mt-0.5 size-4 shrink-0 text-led-on" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1 text-ws-text" dir="auto">
                {r.label}
              </span>
              <span className="shrink-0 font-semibold text-ws-muted">
                {r.passed ? t("test.passed") : t("test.failed")}
              </span>
            </p>
            {!r.passed && (
              <ul className="mt-1 flex flex-col gap-1 ps-6">
                {r.checks
                  .filter((c) => !c.passed)
                  .map((c) => (
                    <li key={c.pin} className="text-sm text-ws-text">
                      {describe(c)}
                    </li>
                  ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {safety && safety.issues.length > 0 && (
        <div className="mt-2" data-testid="test-safety" data-safety={safety.status}>
          <p className="text-sm font-semibold text-ws-text">
            {ts(safety.status === "block" ? "statusBlock" : "statusWarn")}
          </p>
          <ul className="mt-1 flex flex-col gap-1">
            {safety.issues.map((issue, i) => (
              <li
                key={`${issue.rule}-${i}`}
                className="flex items-start gap-2 text-sm text-ws-text"
              >
                {issue.level === "block" ? (
                  <OctagonAlert className="mt-0.5 size-4 shrink-0 text-led-on" aria-hidden="true" />
                ) : (
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0 text-wire-power"
                    aria-hidden="true"
                  />
                )}
                <span>{safetyText(issue)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {safety?.review && <SafetyReviewNote review={safety.review} onAskMentor={onAskMentor} />}
    </section>
  );
}

/**
 * The AI safety reviewers' verdict, in one short note: which models ran and how stays on the
 * server. Safe is a quiet line; a problem or a doubt says why, in the student's language.
 */
function SafetyReviewNote({
  review,
  onAskMentor,
}: {
  review: NonNullable<SafetyReport["review"]>;
  onAskMentor?: () => void;
}) {
  const t = useTranslations("workspace.safety.review");
  const tAi = useTranslations("workspace.ai");

  if (review.verdict === "safe") {
    return (
      <p
        className="mt-2 flex items-center gap-2 text-sm text-ws-muted"
        data-testid="safety-review"
        data-review="safe"
      >
        <ShieldCheck className="size-4 shrink-0 text-lime" aria-hidden="true" />
        {t("safe")}
      </p>
    );
  }

  const unsafe = review.verdict === "unsafe";
  return (
    <div
      className={`mt-2 rounded-input border px-3 py-2 ${
        unsafe ? "border-led-on/60 bg-warn-bg/10" : "border-wire-power/60"
      }`}
      data-testid="safety-review"
      data-review={review.verdict}
      role="status"
    >
      <p className="flex items-start gap-2 text-sm font-semibold text-ws-text">
        {unsafe ? (
          <OctagonAlert className="mt-0.5 size-4 shrink-0 text-led-on" aria-hidden="true" />
        ) : (
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-wire-power" aria-hidden="true" />
        )}
        {t(unsafe ? "unsafeTitle" : "unsureTitle")}
      </p>
      <p className="mt-1 ps-6 text-sm text-ws-text" dir="auto">
        {review.reason || t("unsureNoReason")}
      </p>
      <p className="mt-1 ps-6 text-sm text-ws-muted">{t(unsafe ? "unsafeNext" : "unsureNext")}</p>
      {onAskMentor && (
        <button
          type="button"
          onClick={onAskMentor}
          className="ms-6 mt-2 inline-flex min-h-11 items-center gap-2 rounded-input border border-ws-line px-3 text-sm font-semibold text-ws-text hover:bg-ws-panel-2"
        >
          <UserRound className="size-4" aria-hidden="true" />
          {tAi("askMentor")}
        </button>
      )}
    </div>
  );
}
