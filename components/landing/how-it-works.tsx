"use client";

import { useTranslations } from "next-intl";
import { memo, useEffect, useRef, useState } from "react";
import { CodeDemo } from "./code-demo";
import { HEADING } from "./display";
import { PlanDemo } from "./plan-demo";
import { TestDemo } from "./test-demo";
import { TwoBeat } from "./two-beat";
import { useInView } from "./use-in-view";
import { useReducedMotion } from "./use-reduced-motion";
import { WireDemo } from "./wire-demo";

/** The four steps: each one's strings (`landing.how.<key>`) and the demo that plays it. */
const STEPS = [
  { key: "plan", Demo: PlanDemo },
  { key: "wire", Demo: WireDemo },
  { key: "code", Demo: CodeDemo },
  { key: "test", Demo: TestDemo },
] as const;
const numeral = (index: number) => String(index + 1).padStart(2, "0");

/** How much scrolling (in px) plays one step from start to finish. */
const BUDGET = 420;
/** How long the page is kept still while a step is centred or the next one is brought in. */
const SNAP_MS = 650;
/** Finger travel counts for more than wheel travel, so a swipe or two plays a step. */
const TOUCH_GAIN = 2;

/** The numerals stay Latin in both languages, drawn as outlines until their step is active. */
const OUTLINED = "text-transparent [-webkit-text-stroke:1.5px_var(--color-muted)]";

/** The lime contact that marks a step on the wire, as wide as the wire is thick. */
const CONTACT =
  "rounded-full border-ink bg-lime [border-width:calc(var(--thread-width,0.75rem)*0.22)] size-[calc(var(--thread-width,0.75rem)*1.7)]";

const Step = memo(function Step({
  index,
  progress,
  onActive,
}: {
  index: number;
  progress: number;
  onActive: (index: number) => void;
}) {
  const t = useTranslations("landing.how");
  const step = useRef<HTMLLIElement>(null);
  const centred = useInView(step, { threshold: 0, rootMargin: "-45% 0px -45% 0px" });
  const entry = STEPS[index];

  useEffect(() => {
    if (centred) onActive(index);
  }, [centred, index, onActive]);

  if (!entry) return null;
  const { key, Demo } = entry;
  return (
    <li
      ref={step}
      data-step={index}
      className="relative grid gap-8 py-14 ps-5 sm:ps-6 lg:min-h-[80svh] lg:grid-cols-[5fr_6fr] lg:items-center lg:gap-16 lg:py-16 lg:ps-0"
    >
      {/* On phones the contact sits on the route line in the gutter. */}
      <span
        aria-hidden="true"
        className="absolute start-[calc(var(--thread-width,0.5rem)/2-1rem)] top-[4.25rem] flex w-0 justify-center sm:start-[calc(var(--thread-width,0.5rem)/2-1.5rem)] lg:hidden"
      >
        <span className={`shrink-0 ${CONTACT}`} />
      </span>
      <div className="grid content-start gap-3">
        <p
          aria-hidden="true"
          lang="en"
          dir="ltr"
          className={`font-display text-6xl leading-none font-semibold rtl:text-end lg:hidden ${OUTLINED}`}
        >
          {numeral(index)}
        </p>
        <p className="eyebrow">{t(`${key}.who`)}</p>
        <h3 className={HEADING}>
          <TwoBeat first={t(`${key}.first`)} second={t(`${key}.second`)} />
        </h3>
        <p className="text-lg text-muted">{t(`${key}.line`)}</p>
      </div>
      <div className="rounded-card bg-line-soft p-4 sm:p-8">
        <Demo progress={progress} />
      </div>
    </li>
  );
});

/**
 * Four steps, each most of a screen on desktop beside a sticky rail of outlined numerals (the
 * active one fills in, a lime contact marks it on the wire); on phones they stack along a route
 * line. Either line is where the hero's unwound wire arrives.
 *
 * Each step is a picture of the app that the scroll plays: once a step is on stage, scrolling down
 * no longer moves the page but types, draws and presses inside the picture, about a screen's
 * worth of scrolling per step. Scrolling back up mid-way rewinds it. When the step is played
 * through, the page carries on to the next one by itself. Reduced motion shows every step
 * finished and holds nothing; the keyboard and assistive tech always get the plain flow.
 */
export function HowItWorks() {
  const t = useTranslations("landing.how");
  const reduced = useReducedMotion();
  const section = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [progress, setProgress] = useState<number[]>(() => STEPS.map(() => 0));
  const state = useRef({
    active: 0,
    progress: STEPS.map(() => 0),
    lockUntil: 0,
    touchY: 0,
    frame: 0,
  });

  useEffect(() => {
    state.current.active = active;
  }, [active]);

  useEffect(() => {
    if (reduced) return;
    const s = state.current;
    // This section's own steps: Next keeps earlier pages in the document, hidden (its "preserving
    // UI state" guide, read 12/25), and a hidden Home has the same markers.
    const stepAt = (index: number) =>
      section.current?.querySelector<HTMLElement>(`[data-step="${index}"]`) ?? null;
    // On stage: most of the step is on screen, so nothing is ever held somewhere else on the page.
    const onStage = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      const viewport = window.innerHeight;
      return rect.top <= viewport * 0.3 && rect.bottom >= viewport * 0.6;
    };
    const snapTo = (element: HTMLElement) => {
      s.lockUntil = performance.now() + SNAP_MS;
      element.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    const flush = () => {
      s.frame = 0;
      setProgress([...s.progress]);
    };
    /** Takes `delta` px of scrolling; true when the page should stay still. */
    const take = (delta: number): boolean => {
      if (performance.now() < s.lockUntil) return true;
      const index = s.active;
      const element = stepAt(index);
      if (!element) return false;
      const at = s.progress[index] ?? 0;
      if (at >= 1 || !onStage(element)) return false;
      if (delta <= 0 && at <= 0) return false;
      if (at <= 0) snapTo(element);
      const next = Math.min(1, Math.max(0, at + delta / BUDGET));
      s.progress[index] = next;
      if (!s.frame) s.frame = requestAnimationFrame(flush);
      if (next >= 1) {
        const following = stepAt(index + 1);
        if (following) snapTo(following);
      }
      return true;
    };
    const onWheel = (event: WheelEvent) => {
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      if (take(event.deltaY * unit)) event.preventDefault();
    };
    const onTouchStart = (event: TouchEvent) => {
      s.touchY = event.touches[0]?.clientY ?? 0;
    };
    const onTouchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY ?? s.touchY;
      const delta = (s.touchY - y) * TOUCH_GAIN;
      s.touchY = y;
      if (take(delta) && event.cancelable) event.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      if (s.frame) cancelAnimationFrame(s.frame);
    };
  }, [reduced]);

  return (
    <section
      ref={section}
      id="how"
      aria-labelledby="how-title"
      className="mx-auto w-full max-w-6xl scroll-mt-20 px-4 pt-20 sm:px-6 lg:grid lg:grid-cols-[9rem_1fr] lg:gap-10 lg:pt-10"
    >
      <h2 id="how-title" className="eyebrow lg:col-span-2">
        {t("eyebrow")}
      </h2>
      <div aria-hidden="true" className="hidden lg:block">
        <div className="sticky top-[calc(50svh-9rem)] flex gap-4">
          {/* The hero's wire arrives here as the thread (wire-thread.tsx): an ink line with a lime
              core. A lime contact marks the step. */}
          <div
            data-thread-target="desktop"
            className="relative w-[var(--thread-width,0.75rem)] shrink-0 rounded-full bg-ink after:absolute after:inset-x-[30%] after:inset-y-[0.3rem] after:rounded-full after:bg-lime data-[thread=travelling]:opacity-0"
          >
            <span
              className="absolute inset-x-0 z-10 flex h-0 items-center justify-center transition-[top] duration-500"
              style={{ top: `${((active + 0.5) / STEPS.length) * 100}%` }}
            >
              <span className={`shrink-0 ${CONTACT}`} />
            </span>
          </div>
          <ol lang="en" dir="ltr" className="grid gap-2">
            {STEPS.map(({ key }, index) => (
              <li
                key={key}
                className={`font-display text-5xl leading-tight font-semibold transition-colors duration-300 ${
                  index === active ? "text-ink" : OUTLINED
                }`}
              >
                {numeral(index)}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="relative mt-4 lg:mt-0">
        <span
          aria-hidden="true"
          data-thread-target="mobile"
          className="absolute inset-y-0 -start-4 w-[var(--thread-width,0.5rem)] rounded-full bg-ink after:absolute after:inset-x-[30%] after:inset-y-[0.2rem] after:rounded-full after:bg-lime data-[thread=travelling]:opacity-0 sm:-start-6 lg:hidden"
        />
        <ol>
          {STEPS.map(({ key }, index) => (
            <Step
              key={key}
              index={index}
              progress={reduced ? 1 : (progress[index] ?? 0)}
              onActive={setActive}
            />
          ))}
        </ol>
      </div>
    </section>
  );
}
