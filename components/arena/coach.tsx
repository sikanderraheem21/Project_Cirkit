"use client";

import { Eye, Sparkles, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import {
  droneVerdict,
  LESSON_STEP,
  sumoVerdict,
  WATCH_FLIGHT_MS,
  type SumoLesson,
  type Verdict,
} from "@/lib/arena/coach";
import type { Machine } from "@/lib/arena/machines";
import { useArena } from "@/lib/arena/store";

type Proposal = { idea: string; changes: string[]; step: number };
type Entry = { from: "ai" | "you"; text: string; proposal?: Proposal };

/**
 * The AI helper beside the arena: it watches a run with the student, says what it saw, and
 * offers a fix with its reason. The student decides, and can always undo it. The answers are
 * recorded for the demo (and say so); what it reports about the run is real.
 */
export function Coach({
  machine,
  steps,
  rival,
  onRun,
  onShowArena,
}: {
  machine: Machine;
  /** Our own tested programs, first try first: a fix puts the next one in the editor. */
  steps: readonly string[];
  rival: string;
  onRun: () => void;
  /** On a phone the arena is another tab: go there to watch. */
  onShowArena: () => void;
}) {
  const t = useTranslations("arena.coach");
  const status = useArena((s) => s.status);
  const [log, setLog] = useState<Entry[]>([]);
  const [watching, setWatching] = useState(false);
  const [undo, setUndo] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  /** The run being watched (the store's count of runs): an older run's ending is not news. */
  const watched = useRef(0);
  const say = (...entries: Entry[]) => setLog((l) => [...l, ...entries]);
  const pending = log.at(-1)?.proposal;

  /** Turn what happened into the helper's words, with a fix when it has one. */
  const report = (v: Verdict): Entry => {
    const lesson = (m: "sumo" | "drone", key: SumoLesson, saw: string): Entry => ({
      from: "ai",
      text: saw,
      proposal: {
        idea: t(`${m}.${key as "v2"}.idea`),
        changes: (["c1", "c2", "c3"] as const).map((c) => t(`${m}.${key as "v2"}.${c}`)),
        step: LESSON_STEP[key],
      },
    });
    switch (v.kind) {
      case "sumoWon":
        return {
          from: "ai",
          text: t(v.final ? "sumo.done" : "sumo.won", { you: v.you, them: v.them }),
        };
      case "sumoLost":
        return v.lesson
          ? lesson("sumo", v.lesson, t(`sumo.${v.lesson}.saw`, { rival }))
          : { from: "ai", text: t("sumo.lost", { you: v.you, them: v.them }) };
      case "droneSteady":
        return { from: "ai", text: t(v.final ? "drone.done" : "drone.flying") };
      case "droneCrashed":
        return v.lesson
          ? lesson("drone", "v2", t("drone.v2.saw", { seconds: v.seconds }))
          : { from: "ai", text: t("drone.crashed", { seconds: v.seconds }) };
    }
  };
  // The watcher below is set up once per watch; it reaches the newest `report` through here.
  const latest = useRef(report);
  useEffect(() => {
    latest.current = report;
  });

  useEffect(() => {
    if (!watching) return;
    const check = () => {
      const { world, code, timeMs, status: now, problem, runs } = useArena.getState();
      if (runs < watched.current) {
        // Still building. If the program did not build, there will be no run to watch.
        if (now === "idle" && problem) setWatching(false);
        return;
      }
      let verdict: Verdict | null = null;
      if (world?.machine === "sumo" && world.phase === "over")
        verdict = sumoVerdict(code, world.score);
      else if (world?.machine === "drone" && (world.crashed || timeMs >= WATCH_FLIGHT_MS))
        verdict = droneVerdict(code, steps, world.crashed, timeMs);
      if (verdict) {
        setWatching(false);
        setLog((l) => [...l, latest.current(verdict)]);
      } else if (now === "idle" && (problem || world)) {
        // Stopped by hand, or the simulator stopped: nothing to report.
        setWatching(false);
      }
    };
    check();
    return useArena.subscribe(check);
  }, [watching, steps]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [log, watching]);

  const watch = () => {
    say({ from: "you", text: t("askWatch") });
    const { status: now, runs } = useArena.getState();
    // A run that is already going is the one to watch; otherwise start a new one.
    watched.current = now === "running" ? runs : runs + 1;
    if (now !== "running") onRun();
    setWatching(true);
    onShowArena();
  };
  const apply = (p: Proposal) => {
    const next = steps[p.step];
    if (next === undefined) return;
    const { code, setCode } = useArena.getState();
    // Keep the student's own program from before the first fix, so Undo gives that back.
    setUndo((u) => u ?? code);
    setCode(next);
    say({ from: "you", text: t("askApply") }, { from: "ai", text: t("applied") });
    watched.current = useArena.getState().runs + 1;
    onRun();
    setWatching(true);
    onShowArena();
  };
  const skip = () => say({ from: "you", text: t("askSkip") });
  const undoFix = () => {
    if (undo === null) return;
    useArena.getState().setCode(undo);
    setUndo(null);
    say({ from: "you", text: t("askUndo") }, { from: "ai", text: t("undone") });
  };

  return (
    <section aria-labelledby="arena-coach-title" className="flex min-h-0 flex-1 flex-col gap-3">
      <div>
        <h2 id="arena-coach-title" className="eyebrow !text-ws-muted">
          {t("title")}
        </h2>
        <p className="mt-1 text-xs text-ws-muted">{t("recorded")}</p>
      </div>
      <div
        role="log"
        aria-live="polite"
        data-testid="arena-coach-log"
        className="flex min-h-40 flex-1 flex-col gap-3 overflow-y-auto"
      >
        <Bubble from="ai">{t(`intro.${machine}`)}</Bubble>
        {log.map((entry, i) => (
          <Bubble key={i} from={entry.from} you={t("you")}>
            {entry.text}
            {entry.proposal && (
              <div className="mt-3 rounded-input border border-lime/60 bg-ws-bg p-3">
                <p className="flex items-center gap-2 text-xs font-semibold text-lime">
                  <Sparkles className="size-4" aria-hidden="true" />
                  {t("idea")}
                </p>
                <p className="mt-1">{entry.proposal.idea}</p>
                <p className="mt-3 text-xs font-semibold text-ws-muted">{t("changes")}</p>
                <ul className="mt-1 list-disc ps-5">
                  {entry.proposal.changes.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
          </Bubble>
        ))}
        {watching && (
          <p role="status" className="flex items-center gap-2 text-sm text-ws-muted">
            <Eye className="size-4 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
            {t("watching")}
          </p>
        )}
        <div ref={end} />
      </div>
      <div className="flex flex-wrap gap-2">
        {pending && !watching ? (
          <>
            <button
              type="button"
              onClick={() => apply(pending)}
              disabled={status === "compiling"}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-button bg-lime px-4 text-sm font-semibold text-ink disabled:opacity-50"
            >
              <Sparkles className="size-4" aria-hidden="true" />
              {t("apply")}
            </button>
            <button
              type="button"
              onClick={skip}
              className="min-h-11 rounded-button border border-ws-line px-4 text-sm font-medium hover:bg-ws-panel-2"
            >
              {t("skip")}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={watch}
            disabled={watching || status === "compiling"}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-button bg-lime px-4 text-sm font-semibold text-ink disabled:opacity-50"
          >
            <Eye className="size-4" aria-hidden="true" />
            {t(`watch.${machine}`)}
          </button>
        )}
        {undo !== null && !watching && (
          <button
            type="button"
            onClick={undoFix}
            className="inline-flex min-h-11 items-center gap-2 rounded-button border border-ws-line px-4 text-sm font-medium hover:bg-ws-panel-2"
          >
            <Undo2 className="size-4 rtl:-scale-x-100" aria-hidden="true" />
            {t("undo")}
          </button>
        )}
      </div>
    </section>
  );
}

function Bubble({
  from,
  you,
  children,
}: {
  from: "ai" | "you";
  you?: string;
  children: React.ReactNode;
}) {
  return from === "ai" ? (
    <div className="max-w-[92%] self-start rounded-card rounded-ss-sm border border-ws-line bg-ws-panel p-3 text-sm leading-relaxed">
      {children}
    </div>
  ) : (
    <div className="max-w-[85%] self-end rounded-card rounded-se-sm bg-ws-panel-2 px-3 py-2 text-sm">
      <span className="sr-only">{you}: </span>
      {children}
    </div>
  );
}
