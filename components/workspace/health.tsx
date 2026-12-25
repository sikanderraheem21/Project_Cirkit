"use client";

import { AlertTriangle, CheckCircle2, Crosshair } from "lucide-react";
import { useTranslations } from "next-intl";
import type { SafetyResult } from "@/lib/safety/checker";
import type { CheckItem } from "@/lib/workspace/circuit";
import { SafetyCheck } from "./safety-check";

/** What still needs fixing: loose parts (the circuit check) and anything unsafe. */
export function problemCount(checks: CheckItem[], safety: SafetyResult): number {
  return (
    checks.filter((c) => c.kind !== "allGood" && c.kind !== "short").length + safety.issues.length
  );
}

/**
 * The circuit check and the safety check. On a phone they sit under the parts list. On a wide
 * screen they are one floating card, opened from the badge at the foot of the parts rail, so the
 * bench stays clear until the student wants the list.
 */
export function Health({
  open,
  checks,
  safety,
  nameOf,
  onShowPart,
  onAskMentor,
}: {
  open: boolean;
  checks: CheckItem[];
  safety: SafetyResult;
  nameOf: (id: string) => string;
  onShowPart: (id: string) => void;
  onAskMentor: () => void;
}) {
  const t = useTranslations("workspace");
  return (
    <div
      id="ws-health"
      className={`flex flex-col gap-5 ${
        open
          ? "lg:absolute lg:start-[var(--hud-start)] lg:bottom-3 lg:z-40 lg:max-h-[60dvh] lg:w-80 lg:overflow-y-auto lg:rounded-3xl lg:p-4 lg:hud-glass"
          : "lg:hidden"
      }`}
    >
      <section aria-labelledby="ws-checks-title">
        <h2 id="ws-checks-title" className="eyebrow !text-ws-muted">
          {t("checks.title")}
        </h2>
        <ul className="mt-2 flex flex-col gap-2" aria-live="polite">
          {/* A short is shown once, in the safety check below. */}
          {checks
            .filter((item) => item.kind !== "short")
            .map((item, i) => {
              const ok = item.kind === "allGood";
              const text =
                item.kind === "allGood"
                  ? t("checks.allGood")
                  : t(`checks.${item.kind}`, {
                      part: nameOf(item.component),
                      pin: "pin" in item ? item.pin : "",
                    });
              return (
                <li
                  key={i}
                  className={`flex gap-2 rounded-input p-2.5 text-sm ${
                    ok ? "bg-ws-panel-2 text-ws-text" : "bg-warn-bg text-warn-fg"
                  }`}
                >
                  {ok ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-lime" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {text}
                    {item.kind !== "allGood" && (
                      <button
                        type="button"
                        onClick={() => onShowPart(item.component)}
                        className="mt-1 flex min-h-11 items-center gap-1.5 text-xs font-semibold underline underline-offset-4"
                      >
                        <Crosshair className="size-3.5" aria-hidden="true" />
                        {t("safety.showPart")}
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
        </ul>
      </section>

      <SafetyCheck
        result={safety}
        nameOf={nameOf}
        onShowPart={onShowPart}
        onAskMentor={onAskMentor}
      />
    </div>
  );
}
