"use client";

import { Bot, CircleCheck, LifeBuoy, LoaderCircle, ScanSearch } from "lucide-react";
import { useTranslations } from "next-intl";
import { easeOut, easeOutBack, segment, typedAt } from "@/lib/landing/motion";
import { DemoCard, DemoStage } from "./demo-parts";
import { useTimeline } from "./use-timeline";

/**
 * Ask a mentor: the student's question types in, the AI helper says what it is looking at, then
 * answers from her own circuit, and a mentor confirms the answer.
 */
export function HelpDemo({ play }: { play: boolean }) {
  const t = useTranslations("landing.help");
  const clock = useTimeline(play, 3600);
  // The question types in by about 1.3 s; the look-up line, the reply, then the mentor's check.
  const question = typedAt(t("question"), clock, 200, 30);
  const thinking = clock >= 1500 && clock < 2300;
  const reply = easeOut(segment(clock, 2300, 2600));
  const checked = Math.max(0, easeOutBack(segment(clock, 3100, 3400)));

  return (
    <DemoStage label={t("label")}>
      <DemoCard className="grid gap-4">
        <div className="grid gap-0.5">
          <p className="flex items-center gap-2 font-display text-lg font-semibold rtl:font-urdu">
            <LifeBuoy aria-hidden="true" className="size-5" />
            {t("heading")}
          </p>
          <p className="text-sm text-muted">{t("sub")}</p>
        </div>
        <div className="grid min-h-72 content-start gap-3">
          {question ? (
            <p className="ms-8 justify-self-end rounded-2xl rounded-ee-sm bg-ink px-4 py-3 text-white">
              {question}
            </p>
          ) : null}
          {thinking ? (
            <p className="flex w-fit items-center gap-2 rounded-2xl bg-line-soft px-4 py-3 text-muted">
              <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
              {t("status")}
            </p>
          ) : null}
          {reply > 0 ? (
            <div
              style={{ opacity: reply, translate: `0 ${(1 - reply) * 10}px` }}
              className="me-8 grid gap-3 rounded-2xl rounded-es-sm border border-line bg-paper p-4"
            >
              <span className="flex w-fit items-center gap-1 rounded-full bg-info-bg px-2 py-0.5 text-xs font-semibold text-info-fg">
                <Bot aria-hidden="true" className="size-3.5" />
                {t("aiChip")}
              </span>
              <p>{t("answer")}</p>
              <p className="flex items-center gap-1.5 text-sm text-muted">
                <ScanSearch aria-hidden="true" className="size-4 shrink-0" />
                {t("looked")}
              </p>
              {checked > 0 ? (
                <p
                  style={{ opacity: Math.min(1, checked), scale: `${0.8 + 0.2 * checked}` }}
                  className="flex origin-[0_50%] items-center gap-2.5 rounded-xl bg-success-bg p-2 pe-3 text-sm text-success-fg rtl:origin-[100%_50%]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, works offline */}
                  <img
                    src="/landing/hina.svg"
                    alt=""
                    width={40}
                    height={47}
                    className="h-10 w-auto shrink-0 rounded-full bg-surface"
                  />
                  <span>
                    <span className="block font-semibold">{t("mentorName")}</span>
                    <span className="flex items-center gap-1">
                      <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
                      {t("mentorCheck")}
                    </span>
                  </span>
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </DemoCard>
    </DemoStage>
  );
}
