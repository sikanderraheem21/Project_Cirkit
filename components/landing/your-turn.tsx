"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import { HomeIdeaBox } from "@/components/agents/home-idea-box";
import { buttonClasses } from "@/components/ui/button";
import { SignatureCard } from "@/components/ui/signature-card";
import { Link } from "@/i18n/navigation";
import { drop, easeInOut, easeOutBack, lerp, segment } from "@/lib/landing/motion";
import { PARTS } from "@/lib/landing/wire";
import { CircuitArt, PartArt } from "./circuit-art";
import { HEADING } from "./display";
import { TwoBeat } from "./two-beat";
import { useInView } from "./use-in-view";
import { useThreadState } from "./use-thread-state";
import { useTimeline } from "./use-timeline";

/**
 * The idea box, beside the circuit, the end of the page thread. The thread (wire-thread.tsx) runs
 * down the page into this circuit and draws its wire; once the wire is whole, the parts drop onto
 * it and the LED lights up. With no thread (reduced motion) the wire draws itself when it comes
 * into view.
 */
export function YourTurn() {
  const t = useTranslations("landing");
  const art = useRef<HTMLDivElement>(null);
  const thread = useThreadState(art);
  const inView = useInView(art, { threshold: 0.6 });
  const threaded = thread !== "none";
  const elapsed = useTimeline(threaded ? thread === "drawn" : inView, 2400);
  // The thread brings the wire whole, so its parts start at once; on its own the circuit first
  // spends 800 ms drawing the wire.
  const clock = threaded ? elapsed + 700 : elapsed;
  const wire = threaded ? (thread === "drawn" ? 1 : 0) : easeInOut(segment(elapsed, 0, 800));
  const drops = PARTS.map((part, k) => ({
    ...part,
    d: segment(clock, 700 + k * 200, 1100 + k * 200),
  }));
  const landed = drops.filter(({ d }) => d >= 1).length;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6">
      <SignatureCard
        id="start"
        // Focusable so the hero's button can move the keyboard here too (hero.tsx).
        tabIndex={-1}
        aria-labelledby="turn-title"
        className="scroll-mt-24 outline-none"
      >
        <div className="grid items-center gap-10 p-2 sm:p-6 md:grid-cols-[1fr_auto]">
          <div className="grid gap-5">
            <h2 id="turn-title" className={HEADING}>
              <TwoBeat first={t("turn.first")} second={t("turn.second")} />
            </h2>
            <p className="max-w-xl text-muted">{t("ideaHint")}</p>
            <HomeIdeaBox />
            <div className="flex flex-wrap gap-3">
              <Link href="/library" className={buttonClasses("secondary")}>
                {t("openLibrary")}
              </Link>
              <Link href="/workspace/blank" className={buttonClasses("secondary")}>
                {t("startBlank")}
              </Link>
            </div>
          </div>
          {/* Sized from the thread's width, so this wire's stroke is the hero wire's (22 units of 452). */}
          <div
            ref={art}
            data-thread-end
            className="mx-auto w-[calc(var(--thread-width,0.75rem)*20.5)] max-w-full"
          >
            <svg viewBox="30 20 452 450" className="w-full overflow-visible" aria-hidden="true">
              <CircuitArt
                cx={256}
                cy={256}
                scale={1}
                wire={wire}
                sleeves={Math.max(0, easeOutBack(segment(clock, 600, 850)))}
                parts={landed}
                lit={Math.max(0, easeOutBack(segment(clock, 2050, 2350)))}
              />
              {drops.map(({ kind, at: [x, y], d }) =>
                d > 0 && d < 1 ? (
                  <g key={kind} transform={`translate(${x} ${lerp(-60, y, drop(d))})`}>
                    <PartArt kind={kind} />
                  </g>
                ) : null,
              )}
            </svg>
          </div>
        </div>
      </SignatureCard>
    </div>
  );
}
