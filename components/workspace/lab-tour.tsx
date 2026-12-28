"use client";

import { Pointer, Volume2, VolumeX } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { hush, speak, type VoiceLocale } from "@/lib/voice/speech";
import { useVoice } from "@/lib/voice/store";
import { tourKey, tourSteps, type TourGoal, type TourTarget } from "@/lib/workspace/tour";

/** Where each thing a step points at is on the page. The first one that is showing is lit. */
const WHERE: Record<TourTarget, string> = {
  bench: '[data-tour="bench"]',
  switch: "[data-component][data-closed]",
  coach: '[data-testid="bench-coach"]',
  parts: '[data-tour="parts"]',
  run: '[data-tour="run"]',
  side: '[data-tour="side"]',
  views: '[data-tour="views"]',
  voice: '[data-testid="voice-mic"], [data-testid="voice-bar"]',
  save: '[data-tour="save"]',
};
/** Room round the lit thing, px. */
const PAD = 8;

type Rect = { top: number; left: number; width: number; height: number };

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function remember(key: string) {
  try {
    localStorage.setItem(key, "done");
  } catch {
    // Storage is blocked: the tour shows again next time, which is fine.
  }
}

function seen(key: string): boolean {
  try {
    return localStorage.getItem(key) === "done";
  } catch {
    return false;
  }
}

/**
 * Finds the thing a step points at, brings it into view once, then follows it every frame (the
 * lab's panels move as it loads). Null while nothing is showing: the buddy then just talks.
 */
function useTargetRect(target: TourTarget | null): Rect | null {
  const [found, setFound] = useState<{ target: TourTarget; rect: Rect } | null>(null);
  useEffect(() => {
    if (!target) return;
    let frame = 0;
    let scrolled = false;
    let last = "";
    const tick = () => {
      const element = Array.from(document.querySelectorAll<HTMLElement>(WHERE[target])).find(
        (el) => {
          const box = el.getBoundingClientRect();
          return box.width > 0 && box.height > 0;
        },
      );
      if (element) {
        if (!scrolled) {
          scrolled = true;
          element.scrollIntoView({
            block: "center",
            inline: "nearest",
            behavior: reducedMotion() ? "auto" : "smooth",
          });
        }
        const box = element.getBoundingClientRect();
        // Never wider or taller than the screen: the bench fills it on a wide screen.
        const top = Math.max(box.top - PAD, 4);
        const left = Math.max(box.left - PAD, 4);
        const rect = {
          top: Math.round(top),
          left: Math.round(left),
          width: Math.round(Math.min(box.right + PAD, window.innerWidth - 4) - left),
          height: Math.round(Math.min(box.bottom + PAD, window.innerHeight - 4) - top),
        };
        const key = `${rect.top}:${rect.left}:${rect.width}:${rect.height}`;
        if (key !== last) {
          last = key;
          setFound({ target, rect });
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return found && found.target === target ? found.rect : null;
}

/**
 * The lab's welcome tour, in the style of a game tutorial: the screen dims, one thing glows, and
 * the buddy says one short thing about it. On the first-circuit bench the student closes the
 * switch themselves and the tour moves on when the bulb's loop is closed. Shown once per device
 * (`tourKey`), and again from "Show me around" (`replay` counts those taps). Nothing in the tour
 * changes the circuit except the student's own tap on the switch.
 */
export function LabTour({
  bench,
  done,
  replay,
  auto,
}: {
  bench: boolean;
  /** Show it by itself on the first visit. Not on the bench: there the buddy's build is the welcome. */
  auto: boolean;
  /** What the student has done so far, for the steps that wait for it. */
  done: Record<TourGoal, boolean>;
  replay: number;
}) {
  const t = useTranslations("tour");
  const locale = useLocale() as VoiceLocale;
  const steps = tourSteps(bench);
  const key = tourKey(bench);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const loud = useVoice((s) => s.loud);

  // "Show me around" was tapped: start again from the top.
  const [replayed, setReplayed] = useState(replay);
  if (replay !== replayed) {
    setReplayed(replay);
    setIndex(0);
    setOpen(true);
  }

  // The first visit on this device.
  // shortcut: not shown to automated browsers (navigator.webdriver), so the lab's e2e tests are
  // not all covered by it; the tour's own test starts it from the button. Upgrade when the tests
  // can set the "seen" flag themselves.
  useEffect(() => {
    if (!auto || seen(key) || navigator.webdriver) return;
    const id = setTimeout(() => setOpen(true), 700);
    return () => clearTimeout(id);
  }, [key, auto]);

  const step = steps[Math.min(index, steps.length - 1)]!;
  const last = index >= steps.length - 1;
  const line = t(`${bench ? "bench" : "lab"}.${step.id}`);

  const close = useCallback(() => {
    remember(key);
    hush();
    setOpen(false);
  }, [key]);
  const next = useCallback(() => setIndex((i) => Math.min(i + 1, steps.length - 1)), [steps]);

  // The student did what the step asked: say well done by moving on.
  const goal = step.until ? done[step.until] : false;
  const [waitingOn, setWaitingOn] = useState<number | null>(null);
  if (open && step.until && !goal && waitingOn !== index) setWaitingOn(index);
  if (open && goal && waitingOn === index) {
    setWaitingOn(null);
    next();
  }

  // Read each line once as it appears, only when the student has turned the voice on.
  useEffect(() => {
    if (!open || !loud) return;
    hush();
    speak(line, locale);
  }, [open, loud, line, locale]);

  // Escape skips, like the Skip button.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  const rect = useTargetRect(open ? step.target : null);
  const nextRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) nextRef.current?.focus({ preventScroll: true });
  }, [open, index]);

  if (!open) return null;

  const doing = step.until !== undefined && !goal;
  // The lit thing is low on the screen: the buddy stands at the top instead.
  const high = rect !== null && rect.top + rect.height / 2 > window.innerHeight * 0.5;

  return createPortal(
    <div data-testid="lab-tour" className="pointer-events-none fixed inset-0 z-[60]">
      <Spotlight rect={rect} pointing={doing} />
      <section
        role="dialog"
        aria-label={t("label")}
        className={`pointer-events-auto fixed start-3 end-3 flex items-end gap-2 sm:end-auto sm:gap-3 lg:start-32 ${
          high ? "top-3 lg:top-6" : "bottom-3 lg:bottom-6"
        }`}
      >
        <Buddy />
        <div
          key={index}
          className="grid w-full max-w-md animate-[rise-in_0.25s_ease-out] gap-3 rounded-3xl border-2 border-lime bg-ws-panel p-4 text-ws-text shadow-lg motion-reduce:animate-none sm:p-5"
        >
          <p
            aria-live="polite"
            data-testid="tour-line"
            data-step={step.id}
            className="text-lg leading-snug font-semibold text-balance"
          >
            {line}
          </p>
          <div className="flex items-center gap-2">
            <span className="text-sm text-ws-muted tabular-nums">
              {t("step", { n: index + 1, total: steps.length })}
            </span>
            <button
              type="button"
              onClick={() => {
                if (loud) hush();
                useVoice.setState({ loud: !loud });
              }}
              aria-pressed={loud}
              aria-label={t(loud ? "readOff" : "readOn")}
              title={t(loud ? "readOff" : "readOn")}
              className="grid size-11 place-items-center rounded-full text-ws-muted hover:text-ws-text"
            >
              {loud ? (
                <Volume2 className="size-5" aria-hidden="true" />
              ) : (
                <VolumeX className="size-5" aria-hidden="true" />
              )}
            </button>
            <span className="flex-1" />
            {!last && (
              <button
                type="button"
                onClick={close}
                className="min-h-11 rounded-full px-3 text-sm text-ws-muted hover:text-ws-text"
              >
                {t("skip")}
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              data-testid="tour-next"
              onClick={last ? close : next}
              className={`min-h-11 rounded-full px-5 text-sm font-semibold ${
                doing ? "border border-ws-line text-ws-text" : "bg-lime text-ink"
              }`}
            >
              {t(last ? "done" : "next")}
            </button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}

/**
 * The dimmed screen with one lit hole. Outside the hole, taps are caught; inside, they reach the
 * lab only while the student is asked to tap it, so nothing else can be pressed by mistake.
 */
function Spotlight({ rect, pointing }: { rect: Rect | null; pointing: boolean }) {
  if (!rect) return <div className="pointer-events-auto absolute inset-0 bg-ink/70" />;
  const hole: CSSProperties = {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
  };
  const below = rect.top + rect.height / 2 < window.innerHeight * 0.5;
  return (
    <>
      {/* Four panes round the hole catch the taps (physical sides: they follow the measured box). */}
      <div className="pointer-events-auto absolute inset-x-0 top-0" style={{ height: rect.top }} />
      <div
        className="pointer-events-auto absolute inset-x-0 bottom-0"
        style={{ top: rect.top + rect.height }}
      />
      <div
        className="pointer-events-auto absolute"
        style={{ top: rect.top, height: rect.height, left: 0, width: rect.left }}
      />
      <div
        className="pointer-events-auto absolute"
        style={{ top: rect.top, height: rect.height, left: rect.left + rect.width, right: 0 }}
      />
      {!pointing && <div className="pointer-events-auto absolute" style={hole} />}
      <div aria-hidden="true" className="absolute tour-hole rounded-2xl" style={hole} />
      {pointing && (
        <span
          aria-hidden="true"
          className="absolute"
          style={{
            top: below ? rect.top + rect.height + 4 : rect.top - 52,
            left: rect.left + rect.width / 2 - 24,
          }}
        >
          <Pointer
            className={`size-12 animate-[tour-tap_0.9s_ease-in-out_infinite] fill-paper text-ink motion-reduce:animate-none ${
              below ? "" : "rotate-180"
            }`}
          />
        </span>
      )}
    </>
  );
}

/** The buddy's face: the lab's robot, drawn flat. It bobs while it talks. */
function Buddy() {
  const talking = useVoice((s) => s.talking);
  return (
    <svg
      viewBox="0 0 64 72"
      aria-hidden="true"
      className={`h-20 w-auto shrink-0 sm:h-24 ${
        talking ? "animate-[tour-tap_0.6s_ease-in-out_infinite] motion-reduce:animate-none" : ""
      }`}
    >
      <path d="M32 14V6" className="stroke-ws-text" strokeWidth={3} strokeLinecap="round" />
      <circle cx={32} cy={5} r={4} className="fill-lime" />
      <rect
        x={6}
        y={14}
        width={52}
        height={44}
        rx={14}
        className="fill-ws-panel-2 stroke-lime"
        strokeWidth={3}
      />
      <circle cx={22} cy={32} r={6} className="fill-lime" />
      <circle cx={42} cy={32} r={6} className="fill-lime" />
      <path
        d="M22 46q10 8 20 0"
        fill="none"
        className="stroke-ws-text"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <path d="M20 58v8M44 58v8" className="stroke-ws-text" strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}
