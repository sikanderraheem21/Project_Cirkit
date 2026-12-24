"use client";

import { BellRing, ChevronDown, Cpu, FlaskConical, ScanEye } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Plan } from "@/lib/agents/run-schema";
import type { WorkspacePart } from "@/lib/workspace/types";

/** The plan as a picture: Sense → Decide → Alert, then each part with its one job. */
export function PlanCard({
  plan,
  parts,
  open,
}: {
  plan: Plan;
  parts: Map<string, WorkspacePart>;
  /** Folded once the student has said yes, so the current step stays in view. */
  open: boolean;
}) {
  const t = useTranslations("workspace.ai.plan");
  const steps = [
    { key: "sense", text: plan.sense, Icon: ScanEye },
    { key: "decide", text: plan.decide, Icon: Cpu },
    { key: "alert", text: plan.alert, Icon: BellRing },
  ] as const;

  return (
    <details
      key={open ? "open" : "closed"}
      open={open}
      data-testid="plan-card"
      className="group rounded-input border border-ws-line bg-ws-panel-2"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2">
        <span className="min-w-0">
          <span className="eyebrow block !text-ws-muted">{t("title")}</span>
          <span className="block font-display text-lg text-ws-text" dir="auto">
            {plan.title}
          </span>
        </span>
        <ChevronDown
          className="size-5 shrink-0 text-ws-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>

      <div className="flex flex-col gap-4 px-3 pb-3">
        <ol className="flex flex-col">
          {steps.map(({ key, text, Icon }, i) => (
            <li key={key} className="relative flex gap-3 pb-3 last:pb-0">
              {i < steps.length - 1 && (
                <span
                  className="absolute start-[19px] top-10 bottom-0 w-0.5 bg-ws-line"
                  aria-hidden="true"
                />
              )}
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-lime text-ink">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 pt-0.5">
                <span className="block text-sm font-semibold text-ws-text">{t(key)}</span>
                <span className="block text-sm text-ws-muted" dir="auto">
                  {text}
                </span>
              </span>
            </li>
          ))}
        </ol>

        <section>
          <h3 className="text-sm font-semibold text-ws-text">{t("parts")}</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {plan.parts.map((p) => {
              const info = parts.get(p.part);
              return (
                <li key={p.part} className="flex items-center gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-input bg-ws-panel p-1">
                    {info && (
                      // eslint-disable-next-line @next/next/no-img-element -- static SVG, works offline
                      <img src={info.image} alt="" className="size-10 object-contain" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ws-text">
                      {info?.name ?? p.part}
                      {p.qty > 1 && (
                        <span className="ms-1 font-normal text-ws-muted">
                          {t("qty", { qty: p.qty })}
                        </span>
                      )}
                    </span>
                    <span className="block text-sm text-ws-muted" dir="auto">
                      {p.job}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section>
          <h3 className="text-sm font-semibold text-ws-text">{t("tests")}</h3>
          <ul className="mt-2 flex flex-col gap-1">
            {plan.tests.map((test) => (
              <li key={test.label} className="flex items-start gap-2 text-sm text-ws-muted">
                <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span dir="auto">{test.label}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </details>
  );
}
