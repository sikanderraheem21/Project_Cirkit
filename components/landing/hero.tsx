"use client";

import { Lightbulb } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef } from "react";
import { ButtonArrow, buttonClasses } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { BENCH_SLUG } from "@/lib/bench/parts";
import { segment } from "@/lib/landing/motion";
import { DISPLAY } from "./display";
import { captionWindows, HeroScene, taglineStarts, taglinesLeave } from "./hero-scene";
import { useReducedMotion } from "./use-reduced-motion";
import { useScrollProgress } from "./use-scroll-progress";
import { WireThread } from "./wire-thread";

/** With reduced motion the scene holds the answer to the question: the circuit lit, every test passed. */
const STILL_FRAME = 0.88;

/** Centred over the scene, where the H1 was: the last tagline, then act 2's captions. */
const OVER_SCENE = "inset-x-0 top-[27%] text-center lg:top-[17%]";

/** Where each tagline pops up: either side of the falling parts, then centred over the circuit. */
const taglinePlaces = [
  "start-4 top-[35%] text-start sm:start-[8%] lg:top-[40%]",
  "end-4 top-[44%] text-end sm:end-[8%] lg:top-[53%]",
  OVER_SCENE,
] as const;

/**
 * A tall section with a sticky stage, its content centred. The opening frame is the student, the
 * question and both ways in; scrolling plays the toss while the taglines pop up beside the parts,
 * then the test in the simulator with its captions where the question was. Reduced motion gets
 * one screen: a still frame and every line as a list.
 */
export function Hero() {
  const t = useTranslations("landing.hero");
  const rtl = useLocale() === "ur";
  const section = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const scrolled = useScrollProgress(section, "pinned", 0.18);
  const progress = reduced ? STILL_FRAME : scrolled;
  const intro = reduced ? 1 : 1 - segment(scrolled, 0, 0.05);
  const leaving = 1 - segment(progress, ...taglinesLeave);
  const title = t("title");
  // Words can repeat, so each keeps its position as its key.
  const words = title.split(" ").map((word, position) => ({ word, position }));
  const taglines = [t("tagline1"), t("tagline2"), t("tagline3")];
  const captions = [t("caption1"), t("caption2"), t("caption3")];

  return (
    <section
      ref={section}
      aria-labelledby="hero-title"
      // The page's header is sticky and 4.3125rem tall (site-header.tsx): the stage starts under it.
      className="-mt-[4.3125rem] motion-safe:h-[420svh] motion-safe:lg:h-[600svh]"
    >
      <div className="sticky top-0 flex h-svh flex-col justify-center overflow-hidden px-4 pt-[4.3125rem] motion-reduce:relative motion-reduce:h-auto motion-reduce:min-h-svh motion-reduce:py-24 sm:px-6">
        <div className="relative mx-auto w-full max-w-3xl shrink-0">
          <div
            style={{ opacity: intro, translate: `0 ${(1 - intro) * -24}px` }}
            className="grid gap-4 text-center"
          >
            <h1
              id="hero-title"
              className="text-[2.5rem] text-balance sm:text-[3.75rem] lg:text-[4.25rem] rtl:text-[1.75rem] rtl:sm:text-[2.5rem] rtl:lg:text-[3rem]"
            >
              <span className="sr-only">{title}</span>
              <span aria-hidden="true">
                {words.map(({ word, position }) => (
                  <span key={position}>
                    <span
                      style={{ animationDelay: `${position * 60}ms` }}
                      className="inline-block motion-safe:animate-[word-rise_700ms_cubic-bezier(0.16,1,0.3,1)_both]"
                    >
                      {word}
                    </span>
                    {position < words.length - 1 ? " " : null}
                  </span>
                ))}
              </span>
            </h1>
            <div inert={intro < 0.05} className="mt-2 flex flex-wrap justify-center gap-3">
              {/* The way in for the youngest: a cell, a switch and a bulb, no board and no code. */}
              <Link href={`/workspace/${BENCH_SLUG}`} className={buttonClasses("primary")}>
                <Lightbulb aria-hidden="true" className="size-4 text-lime" strokeWidth={2.5} />
                {t("firstCta")}
              </Link>
              <a
                href="#start"
                className={buttonClasses("primary")}
                // Next keeps earlier pages in the document, hidden (its "preserving UI state"
                // guide, read 12/25), so "#start" alone can find a hidden Home's card, e.g. after
                // a language switch. Go to this page's own card.
                onClick={(event) => {
                  const card = event.currentTarget
                    .closest("main")
                    ?.querySelector<HTMLElement>("#start");
                  if (!card) return;
                  event.preventDefault();
                  card.scrollIntoView();
                  card.focus({ preventScroll: true });
                }}
              >
                {t("ideaCta")}
                <ButtonArrow />
              </a>
              <Link href="/projects" className={buttonClasses("secondary")}>
                {t("tryCta")}
              </Link>
            </div>
          </div>
        </div>

        {/* Sized by the scene's frame (640 × 390), so the H1, buttons and student centre as one block. */}
        <div className="relative mx-auto aspect-[640/390] max-h-[calc(100svh-20rem)] w-full max-w-4xl">
          <HeroScene
            progress={progress}
            labels={{ circuit: t("labelCircuit"), simulator: t("labelSimulator") }}
          />
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 motion-reduce:hidden"
        >
          {taglines.map((line, index) => {
            const start = taglineStarts[index] ?? 0;
            const shown = segment(progress, start, start + 0.025) * leaving;
            // The first two slide in from their own side of the screen.
            const from = (index === 0 ? -1 : index === 1 ? 1 : 0) * (rtl ? -1 : 1);
            const last = index === taglines.length - 1;
            return (
              <p
                key={line}
                style={{
                  opacity: shown,
                  translate: `${(1 - shown) * from * 40}px ${(1 - shown) * 18}px`,
                  scale: `${0.94 + 0.06 * shown}`,
                  filter: shown < 1 ? `blur(${(1 - shown) * 6}px)` : undefined,
                }}
                className={`absolute text-[2.25rem] sm:text-[3.75rem] lg:text-[4.5rem] rtl:text-[1.75rem] rtl:sm:text-[2.75rem] rtl:lg:text-[3.25rem] ${DISPLAY} ${taglinePlaces[index] ?? ""}`}
              >
                {last ? (
                  <span className="rounded-[0.18em] bg-lime box-decoration-clone px-[0.2em]">
                    {line}
                  </span>
                ) : (
                  line
                )}
              </p>
            );
          })}
          {captions.map((caption, index) => {
            const [start, end] = captionWindows[index] ?? [0, 0];
            const shown =
              segment(progress, start, start + 0.02) * (1 - segment(progress, end - 0.02, end));
            return (
              <p
                key={caption}
                style={{ opacity: shown, translate: `0 ${(1 - shown) * 14}px` }}
                className={`absolute px-4 text-[1.75rem] text-balance sm:text-[3rem] rtl:text-[1.5rem] rtl:sm:text-[2.25rem] ${DISPLAY} ${OVER_SCENE}`}
              >
                {caption}
              </p>
            );
          })}
        </div>

        <ol
          aria-label={t("sceneList")}
          className="sr-only motion-reduce:not-sr-only motion-reduce:mx-auto motion-reduce:grid motion-reduce:max-w-md motion-reduce:gap-1 motion-reduce:text-center motion-reduce:font-semibold"
        >
          {[...taglines, ...captions].map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </div>
      <WireThread progress={progress} />
    </section>
  );
}
