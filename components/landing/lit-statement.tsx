"use client";

import { HeartHandshake, Languages, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { clamp01 } from "@/lib/landing/motion";
import { DISPLAY } from "./display";
import { useReducedMotion } from "./use-reduced-motion";
import { useScrollProgress } from "./use-scroll-progress";

const CHIPS = [
  { key: "chip1", Icon: HeartHandshake },
  { key: "chip2", Icon: ShieldCheck },
  { key: "chip3", Icon: Languages },
] as const;

/**
 * The mission, as one sentence whose words light up as it crosses the screen; fully lit by the
 * time it reaches the upper third, and always fully lit with reduced motion.
 */
export function LitStatement() {
  const t = useTranslations("landing.mission");
  const line = useRef<HTMLParagraphElement>(null);
  const reduced = useReducedMotion();
  const progress = useScrollProgress(line, "crossing");
  const words = [
    ...t("lead")
      .split(" ")
      .map((word) => ({ word, lead: true })),
    ...t("rest")
      .split(" ")
      .map((word) => ({ word, lead: false })),
  ];

  return (
    <section aria-label={t("label")} className="mx-auto w-full max-w-5xl px-4 py-28 sm:px-6">
      <p
        ref={line}
        className={`text-[2.25rem] text-balance sm:text-[3.75rem] rtl:text-[1.6rem] rtl:sm:text-[2.5rem] ${DISPLAY}`}
      >
        {words.map(({ word, lead }, index) => {
          const lit = reduced ? 1 : clamp01(progress * (words.length + 6) - index);
          return (
            <span
              // Words repeat, and their order is fixed.
              key={index}
              style={{ opacity: 0.18 + 0.82 * lit }}
              className={lead ? "text-ink" : "text-muted"}
            >
              {word}
              {index < words.length - 1 ? " " : null}
            </span>
          );
        })}
      </p>
      <ul className="mt-10 flex flex-wrap gap-3">
        {CHIPS.map(({ key, Icon }) => (
          <li
            key={key}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 font-semibold"
          >
            <Icon aria-hidden="true" className="size-5 text-copper" />
            {t(key)}
          </li>
        ))}
      </ul>
    </section>
  );
}
