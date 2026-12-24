"use client";

import { Cog, EyeOff, Plug } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/layout/logo";
import { easeInOut, easeOutBack, segment } from "@/lib/landing/motion";
import { ButtonPicture, DemoCard, FloatingChip } from "./demo-parts";
import { HEADING } from "./display";
import { TwoBeat } from "./two-beat";
import { useInView } from "./use-in-view";
import { useTimeline } from "./use-timeline";

function Phone({ who, avatar, children }: { who: string; avatar?: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-[19rem] rounded-[2.5rem] border-2 border-ink bg-surface p-2.5">
      <div className="grid min-h-[27rem] content-start gap-3 rounded-[2rem] bg-paper p-4">
        <div className="flex items-center gap-2 pb-1">
          <LogoMark size={28} label="" />
          <span className="flex-1" />
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element -- static SVG, works offline
            <img
              src={avatar}
              alt=""
              width={28}
              height={33}
              className="h-8 w-auto rounded-full bg-surface"
            />
          ) : null}
          <span className="rounded-full bg-line-soft px-2.5 py-0.5 text-xs font-semibold text-muted">
            {who}
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

/** A listing's picture: an icon on a tile, where the app shows the photo. */
function PartTile({ children }: { children: ReactNode }) {
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-input bg-line-soft text-muted">
      {children}
    </span>
  );
}

/**
 * Two phones side by side (stacked on small screens). A neighbour lists an old charger, a line
 * draws across to the student's Marketplace, the part travels along it and shows up there as a new
 * listing. The line is measured from the two elements, so it follows any layout and either
 * reading direction. The page thread (wire-thread.tsx) swings to the other margin while this
 * section passes (`data-thread-swing`).
 */
export function ReuseView() {
  const t = useTranslations("landing.reuse");
  const stage = useRef<HTMLDivElement>(null);
  const from = useRef<HTMLSpanElement>(null);
  const to = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState("");
  const play = useInView(stage, { threshold: 0.45 });
  const clock = useTimeline(play, 2800);

  useEffect(() => {
    const box = stage.current;
    const start = from.current;
    const end = to.current;
    if (!box || !start || !end) return;
    // The observer also reports once when it starts, which draws the first line.
    const observer = new ResizeObserver(() => {
      const c = box.getBoundingClientRect();
      const a = start.getBoundingClientRect();
      const b = end.getBoundingClientRect();
      const y1 = a.top + a.height / 2 - c.top;
      if (b.left >= a.right || b.right <= a.left) {
        // Side by side: leave the button on the side that faces the other phone, dip under its
        // first listing and come up into the new one from below.
        const x1 = (b.left >= a.right ? a.right : a.left) - c.left;
        const x2 = b.left + b.width / 2 - c.left;
        const y2 = b.bottom - c.top;
        setPath(`M${x1} ${y1}C${(x1 + x2) / 2} ${y1 + 70} ${x2} ${y2 + 90} ${x2} ${y2}`);
      } else {
        // Stacked: loop round the right-hand side and into the listing, clear of both screens.
        const x1 = a.right - c.left;
        const x2 = b.right - c.left;
        const y2 = b.top + b.height / 2 - c.top;
        const out = Math.max(a.right, b.right) - c.left + 28;
        setPath(`M${x1} ${y1}C${out} ${y1} ${out} ${y2} ${x2} ${y2}`);
      }
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const pressed = clock >= 300 && clock < 480;
  const listed = clock >= 500;
  const draw = easeInOut(segment(clock, 500, 1300));
  const travel = easeInOut(segment(clock, 1300, 2000));
  const partShown = clock >= 1300 && clock < 2050;
  const arrived = segment(clock, 2000, 2250);
  const isNew = Math.max(0, easeOutBack(segment(clock, 2050, 2350)));

  return (
    <section
      aria-labelledby="reuse-title"
      data-thread-swing
      className="mx-auto w-full max-w-6xl px-4 py-24 sm:px-6"
    >
      <h2 id="reuse-title" className={`mx-auto max-w-3xl text-center ${HEADING}`}>
        <TwoBeat first={t("first")} second={t("second")} />
      </h2>
      <figure aria-label={t("label")} className="mt-14">
        <div
          ref={stage}
          aria-hidden="true"
          className="pointer-events-none relative mx-auto grid max-w-3xl justify-items-center gap-20 select-none md:grid-cols-2 md:gap-28"
        >
          <Phone who={t("giver")}>
            <p className="eyebrow">{t("giveEyebrow")}</p>
            <DemoCard className="grid gap-3">
              <div className="flex items-center gap-3">
                <PartTile>
                  <Plug className="size-6" />
                </PartTile>
                <div>
                  <p className="font-semibold">{t("partName")}</p>
                  <p className="text-sm text-muted">{t("partNote")}</p>
                </div>
              </div>
              <span ref={from} className="block">
                <ButtonPicture variant="accent" pressed={pressed} className="w-full">
                  {listed ? t("listed") : t("listButton")}
                </ButtonPicture>
              </span>
            </DemoCard>
            <DemoCard className="flex items-center gap-3 py-3 text-sm text-muted sm:py-3">
              <EyeOff className="size-5 shrink-0" />
              {t("privacy")}
            </DemoCard>
          </Phone>

          <Phone who={t("student")} avatar="/landing/sara.svg">
            <div>
              <p className="eyebrow">{t("marketEyebrow")}</p>
              <p className="font-semibold">{t("marketLine")}</p>
            </div>
            <DemoCard className="flex items-center gap-3">
              <PartTile>
                <Cog className="size-6" />
              </PartTile>
              <div>
                <p className="font-semibold">{t("otherName")}</p>
                <p className="text-sm text-muted">{t("otherArea")}</p>
              </div>
            </DemoCard>
            <div ref={to} className="relative">
              <DemoCard
                className={`flex items-center gap-3 ${arrived > 0 ? "" : "border-dashed"}`}
              >
                <span
                  style={{ opacity: arrived }}
                  className="flex min-h-12 items-center gap-3"
                >
                  <PartTile>
                    <Plug className="size-6" />
                  </PartTile>
                  <span>
                    <span className="block font-semibold">{t("partName")}</span>
                    <span className="block text-sm text-muted">{t("newArea")}</span>
                  </span>
                </span>
              </DemoCard>
              <FloatingChip shown={isNew} className="-end-2 -top-3">
                {t("chipNew")}
              </FloatingChip>
            </div>
          </Phone>

          {path ? (
            <svg className="absolute inset-0 size-full overflow-visible">
              <path
                d={path}
                fill="none"
                strokeWidth={3}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - draw}
                opacity={draw > 0 ? 1 : 0}
                className="stroke-ink"
              />
            </svg>
          ) : null}
          {path && partShown ? (
            // The path's coordinates count from the stage's top-left corner in both languages.
            <span
              className="absolute size-6 rounded-full border-[3px] border-ink bg-lime"
              style={{
                top: 0,
                left: 0,
                offsetPath: `path("${path}")`,
                offsetDistance: `${travel * 100}%`,
                offsetRotate: "0deg",
              }}
            />
          ) : null}
        </div>
      </figure>
    </section>
  );
}
