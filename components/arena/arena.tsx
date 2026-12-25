"use client";

import { ArrowLeft, Loader2, Play, Square, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/layout/logo";
import { useDiagnosticText } from "@/components/workspace/use-diagnostic-text";
import { Link } from "@/i18n/navigation";
import { MACHINES, type Machine } from "@/lib/arena/machines";
import { useArena, type ArenaProblem } from "@/lib/arena/store";
import { ArenaCode } from "./arena-code";
import { ArenaHud } from "./arena-hud";
import { ArenaSerial } from "./arena-serial";
import { Coach } from "./coach";
import { FlyControls } from "./fly-controls";
import { RivalPicker, type Rival } from "./rival-picker";
import { useArenaRun } from "./use-arena-run";
import { WiringCard } from "./wiring-card";

// three.js is big: the picture loads after the page, so it stays out of first-load JavaScript.
const ArenaView = dynamic(() => import("./arena-view").then((m) => m.ArenaView), {
  ssr: false,
  loading: ViewLoading,
});

function ViewLoading() {
  const t = useTranslations("arena.view3d");
  return (
    <p role="status" className="min-h-96 flex-1 p-4 text-sm text-ws-muted">
      {t("loading")}
    </p>
  );
}

/** A machine and its programs. `steps` are ours and tested: first try first, best last. */
export type ArenaKit =
  | { machine: "sumo"; steps: string[]; rivals: Record<Rival, string> }
  | { machine: "drone"; steps: string[] };

type View = "arena" | "code" | "helper" | "wiring";
const VIEWS: View[] = ["arena", "code", "helper", "wiring"];
type Side = Exclude<View, "arena">;
const SIDES: Side[] = ["code", "helper", "wiring"];

/**
 * The arena: a ready-wired machine, the student's program for it, and a place to watch what the
 * program makes it do. The real compiled program runs on a simulated Uno, as in the lab.
 */
export function Arena({ kit }: { kit: ArenaKit }) {
  const t = useTranslations("arena");
  const { machine, steps } = kit;
  const firstTry = steps[0] ?? "";
  const status = useArena((s) => s.status);
  const problem = useArena((s) => s.problem);
  const ready = useArena((s) => s.machine === machine);
  const [view, setView] = useState<View>("arena");
  const [side, setSide] = useState<Side>("helper");
  const [rival, setRival] = useState<Rival>("bulldozer");
  const [follow, setFollow] = useState(true);
  const rivalName = t(`rival.${rival}`);
  const { run, stop, setSticks, setWind, gust } = useArenaRun(
    machine,
    kit.machine === "sumo" ? kit.rivals[rival] : null,
  );

  // shortcut: the program is not saved on the device, so a reload starts from the first try
  // again (what a demo wants). Save it per machine like the lab does when students keep work.
  useEffect(() => {
    useArena.getState().reset(machine, firstTry);
  }, [machine, firstTry]);

  const chooseView = (v: View) => {
    setView(v);
    if (v !== "arena") setSide(v);
  };
  const running = status === "running";
  const compiling = status === "compiling";

  return (
    <div className="flex min-h-dvh flex-col bg-ws-bg text-ws-text lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ws-line bg-ws-panel px-3 py-2 sm:px-4">
        <Link
          href="/arena"
          aria-label={t("back")}
          className="grid size-11 place-items-center rounded-input text-ws-muted hover:text-ws-text"
        >
          <ArrowLeft className="size-5 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
        <LogoMark size={36} onDark />
        <h1 className="min-w-0 truncate font-display text-lg sm:flex-1">
          {t(`machines.${machine}`)}
        </h1>
        <nav
          aria-label={t("machines.label")}
          className="order-last basis-full sm:order-none sm:basis-auto"
        >
          <ul className="inline-flex rounded-input border border-ws-line">
            {MACHINES.map((m: Machine) => (
              <li key={m}>
                <Link
                  href={`/arena/${m}`}
                  aria-current={m === machine ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-input px-3 text-sm font-medium ${
                    m === machine ? "bg-lime text-ink" : "text-ws-muted hover:text-ws-text"
                  }`}
                >
                  {t(`machines.${m}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ms-auto flex items-center gap-2">
          {running ? (
            <button
              type="button"
              onClick={stop}
              className="inline-flex min-h-11 items-center gap-2 rounded-button border border-ws-text px-4 text-sm font-semibold"
            >
              <Square className="size-4" aria-hidden="true" />
              {t("stop")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                chooseView("arena");
                void run();
              }}
              disabled={compiling || !ready}
              data-testid="arena-run"
              className="inline-flex min-h-11 items-center gap-2 rounded-button bg-lime px-4 text-sm font-semibold text-ink disabled:opacity-50"
            >
              {compiling ? (
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Play className="size-4 rtl:-scale-x-100" aria-hidden="true" />
              )}
              {compiling ? t("compiling") : t(`run.${machine}`)}
            </button>
          )}
        </div>
      </header>

      {problem && <ProblemBanner problem={problem} />}

      {/* Phone and tablet: one view at a time */}
      <div
        role="tablist"
        aria-label={t("views.label")}
        className="flex gap-1 border-b border-ws-line bg-ws-panel p-1 lg:hidden"
      >
        {VIEWS.map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            id={`arena-tab-${v}`}
            aria-selected={view === v}
            aria-controls={`arena-view-${v}`}
            onClick={() => chooseView(v)}
            className={`min-h-11 flex-1 rounded-full px-1 text-sm font-medium ${
              view === v ? "bg-ws-text text-ws-bg" : "text-ws-muted"
            }`}
          >
            {t(`views.${v}`)}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_460px]">
        <main
          id="arena-view-arena"
          aria-labelledby="arena-tab-arena"
          className={`${view === "arena" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col gap-3 p-3 lg:flex`}
        >
          {ready && (
            <ArenaView machine={machine} follow={follow}>
              <ArenaHud machine={machine} rival={rivalName} />
            </ArenaView>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-2">
            {kit.machine === "sumo" ? (
              <RivalPicker rival={rival} onChange={setRival} disabled={running || compiling} />
            ) : (
              <FlyControls
                onSticks={setSticks}
                onWind={setWind}
                onGust={gust}
                follow={follow}
                onFollow={setFollow}
              />
            )}
            <ArenaSerial />
          </div>
        </main>

        <aside
          aria-label={t("views.label")}
          className={`${view === "arena" ? "hidden" : "flex"} min-h-0 min-w-0 flex-col gap-3 overflow-y-auto border-ws-line p-4 lg:flex lg:border-s`}
        >
          {/* Wide screens: one switch between the helper, the code and the wiring */}
          <div role="tablist" aria-label={t("views.label")} className="hidden gap-1 lg:flex">
            {SIDES.map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                id={`arena-side-${v}`}
                aria-selected={side === v}
                aria-controls={`arena-view-${v}`}
                onClick={() => setSide(v)}
                className={`min-h-11 flex-1 rounded-full text-sm font-medium ${
                  side === v ? "bg-ws-text text-ws-bg" : "text-ws-muted hover:text-ws-text"
                }`}
              >
                {t(`views.${v}`)}
              </button>
            ))}
          </div>
          <div
            id="arena-view-code"
            role="tabpanel"
            aria-labelledby="arena-tab-code"
            className={side === "code" ? "flex min-h-0 flex-1" : "hidden"}
          >
            {ready && <ArenaCode firstTry={firstTry} onRun={() => void run()} />}
          </div>
          <div
            id="arena-view-helper"
            role="tabpanel"
            aria-labelledby="arena-tab-helper"
            className={side === "helper" ? "flex min-h-0 flex-1 flex-col" : "hidden"}
          >
            <Coach
              machine={machine}
              steps={steps}
              rival={rivalName}
              onRun={() => void run()}
              onShowArena={() => setView("arena")}
            />
          </div>
          <div
            id="arena-view-wiring"
            role="tabpanel"
            aria-labelledby="arena-tab-wiring"
            className={side === "wiring" ? "block" : "hidden"}
          >
            <WiringCard machine={machine} />
          </div>
        </aside>
      </div>
    </div>
  );
}

function ProblemBanner({ problem }: { problem: ArenaProblem }) {
  const t = useTranslations("arena.problems");
  const describe = useDiagnosticText();
  const first =
    problem.kind === "compile" ? problem.diagnostics.find((d) => d.line !== null) : null;
  const detail = first ? describe(first) : null;
  return (
    <div
      role="alert"
      data-testid="arena-problem"
      className="flex items-start gap-2 border-b border-ws-line bg-warn-bg px-4 py-2 text-sm text-warn-fg"
    >
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {problem.kind === "crash" ? t("crash", { message: problem.message }) : t(problem.kind)}
        </p>
        {first && detail && (
          <p className="mt-1">
            {t("line", { line: first.line ?? 0, message: detail.friendly ?? detail.original })}
          </p>
        )}
      </div>
      <button
        type="button"
        aria-label={t("dismiss")}
        onClick={() => useArena.getState().setProblem(null)}
        className="grid size-11 shrink-0 place-items-center rounded-input hover:bg-warn-fg/10"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
