"use client";

import { CircleCheck, CircleX } from "lucide-react";
import { useTranslations } from "next-intl";
import type { TestResult } from "@/lib/agents/run-schema";

type Check = TestResult["checks"][number];

/** Each test with a pass/fail mark, and every failed check in plain words. */
export function TestResults({
  results,
  nameOf,
}: {
  results: TestResult[];
  /** A component id's part name ("Red LED"), if it is still on the board. */
  nameOf: (id: string) => string | undefined;
}) {
  const t = useTranslations("workspace.ai");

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
    </section>
  );
}
