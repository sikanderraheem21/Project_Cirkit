"use client";

import { useTranslations } from "next-intl";
import { useShallow } from "zustand/react/shallow";
import type { Machine } from "@/lib/arena/machines";
import { useArena } from "@/lib/arena/store";

const PILL = "rounded-full border border-ws-line bg-ws-bg/85 px-3 py-1 text-sm backdrop-blur-sm";
const BANNER =
  "rounded-card border-2 bg-ws-bg/90 px-6 py-3 text-center font-display text-2xl font-bold sm:text-4xl";

/**
 * What is happening, written over the picture: the score and countdown for a match, the height
 * and lean for a flight. It reads small, rounded values from the store, so it only redraws when
 * a number on screen changes, not on every frame.
 */
export function ArenaHud({ machine, rival }: { machine: Machine; rival: string }) {
  const t = useTranslations("arena");
  const running = useArena((s) => s.status === "running");
  const hasWorld = useArena((s) => s.world !== null);
  const slow = useArena((s) =>
    s.status === "running" && s.speedPct > 0 && s.speedPct < 90
      ? Math.round(s.speedPct / 5) * 5
      : 0,
  );

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between p-3">
      <div className="flex w-full flex-col items-center gap-2">
        {machine === "sumo" && <Scoreboard rival={rival} />}
        {slow > 0 && (
          <p className={`${PILL} text-xs text-ws-muted`} data-testid="arena-slow">
            {t("slow", { pct: slow })}
          </p>
        )}
      </div>
      <div role="status" aria-live="polite" className="flex flex-col items-center gap-2">
        {machine === "sumo" ? <SumoCall rival={rival} /> : <DroneCall />}
      </div>
      <div className="flex w-full justify-start">
        {/* Before the first run: say what to press, low down so it does not cover the machine. */}
        {!hasWorld && !running && (
          <p className={`${PILL} mx-auto text-ws-muted`}>{t(`hud.ready.${machine}`)}</p>
        )}
        {machine === "sumo" ? <SumoReadouts /> : <DroneReadouts />}
      </div>
    </div>
  );
}

function Scoreboard({ rival }: { rival: string }) {
  const t = useTranslations("arena.hud");
  const s = useArena(
    useShallow((a) =>
      a.world?.machine === "sumo"
        ? { on: true, you: a.world.score[0], them: a.world.score[1], round: a.world.round }
        : { on: false, you: 0, them: 0, round: 1 },
    ),
  );
  return (
    <div className="flex flex-col items-center gap-1" data-testid="arena-score">
      <p className="sr-only">{t("score", { you: s.you, them: s.them, rival })}</p>
      <div aria-hidden="true" className={`${PILL} flex items-center gap-3 font-semibold`}>
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-full bg-lime" />
          {t("you")}
        </span>
        <span className="font-mono text-lg" dir="ltr">
          {s.you} : {s.them}
        </span>
        <span className="flex items-center gap-2">
          {rival}
          <span className="size-3 rounded-full bg-led-on" />
        </span>
      </div>
      {s.on && <p className="text-xs text-ws-muted">{t("round", { n: s.round })}</p>}
    </div>
  );
}

/** The big words in the middle: the countdown, "Go!", who got the point, who won. */
function SumoCall({ rival }: { rival: string }) {
  const t = useTranslations("arena.hud");
  const s = useArena(
    useShallow((a) =>
      a.world?.machine === "sumo"
        ? {
            phase: a.world.phase,
            count: a.world.countdown,
            winner: a.world.winner,
            go: a.world.phase === "fight" && a.world.clock < 0.8,
          }
        : { phase: null, count: 0, winner: null, go: false },
    ),
  );
  if (s.phase === "countdown" && s.count > 0)
    return (
      <p className="font-display text-7xl font-bold text-lime drop-shadow-lg" dir="ltr">
        {s.count}
      </p>
    );
  if (s.go) return <p className="font-display text-6xl font-bold text-lime">{t("go")}</p>;
  if (s.phase === "point" || s.phase === "over") {
    const over = s.phase === "over";
    const text =
      s.winner === 0
        ? t(over ? "win" : "pointYou")
        : s.winner === 1
          ? t(over ? "lose" : "pointRival", { rival })
          : t("noPoint");
    return (
      <p
        data-testid="arena-call"
        className={`${BANNER} ${s.winner === 0 ? "border-lime text-lime" : "border-led-on text-ws-text"}`}
      >
        {text}
      </p>
    );
  }
  return null;
}

function DroneCall() {
  const t = useTranslations("arena.hud");
  const crashed = useArena((a) => a.world?.machine === "drone" && a.world.crashed);
  if (!crashed) return null;
  return (
    <div data-testid="arena-call" className={`${BANNER} border-led-on`}>
      <p>{t("crashed")}</p>
      <p className="mt-1 max-w-xs font-sans text-sm font-normal text-ws-muted">{t("crashedWhy")}</p>
    </div>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="text-xs text-ws-muted">{label}</dt>
      <dd className="font-mono text-sm">{value}</dd>
    </div>
  );
}

const READOUTS =
  "flex flex-col gap-0.5 rounded-input border border-ws-line bg-ws-bg/85 px-3 py-2 backdrop-blur-sm";

/** What the student's robot senses right now: the same numbers its program reads. */
function SumoReadouts() {
  const t = useTranslations("arena.hud");
  const s = useArena(
    useShallow((a) => {
      const me = a.world?.machine === "sumo" ? a.world.bots[0] : null;
      return me
        ? {
            on: true,
            cm: me.sees === null ? -1 : Math.round(me.sees * 100),
            left: me.edge[0],
            right: me.edge[1],
          }
        : { on: false, cm: -1, left: false, right: false };
    }),
  );
  if (!s.on) return null;
  const edge =
    s.left && s.right ? "edgeBoth" : s.left ? "edgeLeft" : s.right ? "edgeRight" : "edgeNone";
  return (
    <dl className={READOUTS} data-testid="arena-readouts">
      <Readout label={t("eyes")} value={s.cm < 0 ? t("eyesNothing") : t("eyesCm", { cm: s.cm })} />
      <Readout label={t("edge")} value={t(edge)} />
    </dl>
  );
}

function DroneReadouts() {
  const t = useTranslations("arena.hud");
  const s = useArena(
    useShallow((a) =>
      a.world?.machine === "drone"
        ? {
            on: true,
            cm: Math.max(0, Math.round(a.world.p[2] * 100)),
            tilt: Math.round(a.world.tilt),
            air: Math.floor(a.world.airtime),
          }
        : { on: false, cm: 0, tilt: 0, air: 0 },
    ),
  );
  if (!s.on) return null;
  return (
    <dl className={READOUTS} data-testid="arena-readouts">
      <Readout label={t("height")} value={t("cm", { n: s.cm })} />
      <Readout label={t("tilt")} value={t("degrees", { n: s.tilt })} />
      <Readout label={t("air")} value={t("seconds", { n: s.air })} />
    </dl>
  );
}
