"use client";

import { ListChecks } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

/**
 * Guide me: the AI's steps as a checklist the student ticks off while wiring. It stays open
 * (the timeline folds), so the student can switch to the circuit and back without losing their place.
 */
export function GuideSteps({ hints }: { hints: string[] }) {
  const t = useTranslations("workspace.ai");
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());

  const toggle = (i: number) =>
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <section
      aria-labelledby="guide-steps-title"
      data-testid="guide-steps"
      className="rounded-input border border-ws-line bg-ws-panel-2 p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3
          id="guide-steps-title"
          className="flex items-center gap-2 text-sm font-semibold text-ws-text"
        >
          <ListChecks className="size-4 text-lime" aria-hidden="true" />
          {t("guideSteps")}
        </h3>
        <span className="text-xs text-ws-muted" aria-live="polite">
          {t("stepsDone", { done: done.size, total: hints.length })}
        </span>
      </div>
      <ol className="mt-2 flex flex-col">
        {hints.map((hint, i) => (
          <li key={i}>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-input py-2 pe-1 hover:bg-ws-panel">
              <input
                type="checkbox"
                checked={done.has(i)}
                onChange={() => toggle(i)}
                className="mt-0.5 size-5 shrink-0 accent-lime"
              />
              <span
                dir="auto"
                className={`text-sm ${done.has(i) ? "text-ws-muted line-through" : "text-ws-text"}`}
              >
                <span className="font-semibold">{i + 1}. </span>
                {hint}
              </span>
            </label>
          </li>
        ))}
      </ol>
    </section>
  );
}
