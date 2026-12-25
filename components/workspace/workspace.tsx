"use client";

import {
  ArrowLeft,
  Drone,
  Loader2,
  Play,
  RotateCcw,
  Square,
  Swords,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { RingRequest, RingResult } from "@/components/arena/lab-ring";
import { LogoMark } from "@/components/layout/logo";
import { Link } from "@/i18n/navigation";
import type { PlanTest } from "@/lib/agents/run-schema";
import type { RingOutcome } from "@/lib/agents/run-store";
import { judgeRing } from "@/lib/arena/builds";
import { useArena } from "@/lib/arena/store";
import type { Machine } from "@/lib/arena/machines";
import { benchMachine } from "@/lib/arena/wiring";
import { computeBindings, type PartLookup } from "@/lib/netlist/bindings";
import { parseStoredNetlist, type PinTypeOf } from "@/lib/netlist/edit";
import type { CompileDiagnostic } from "@/lib/compile/schema";
import type { Netlist } from "@/lib/netlist/schema";
import type { AskReason } from "@/lib/mentor/limits";
import { checkSafety } from "@/lib/safety/checker";
import { circuitChecks, outputStates } from "@/lib/workspace/circuit";
import { NEW_SLUG } from "@/lib/workspace/slugs";
import { useWorkspace, type SimProblem } from "@/lib/workspace/store";
import type { WorkspacePart, WorkspaceProject } from "@/lib/workspace/types";
import { CircuitCanvas } from "./circuit-canvas";
import { CodePanel } from "./code-panel";
import { PartsPanel } from "./parts-panel";
import { SelectionBar } from "./selection-bar";
import { SerialMonitor } from "./serial-monitor";
import { useBuzzerSound } from "./use-buzzer";
import { useDiagnosticText } from "./use-diagnostic-text";
import { useSimulation } from "./use-simulation";
import { WorldInputs } from "./world-inputs";

// The AI tab loads after the lab, so it stays out of first-load JavaScript.
// Loaded on demand like the AI tab, so the mentor card stays out of first-load JS.
const AskMentor = dynamic(() => import("@/components/mentor/ask-mentor").then((m) => m.AskMentor), {
  ssr: false,
});
const AiPanel = dynamic(() => import("@/components/agents/ai-panel").then((m) => m.AiPanel), {
  ssr: false,
});
// The sumo ring, for a robot built on the bench (docs/arena.md). Loaded when a round is played.
const loadRing = () => import("@/components/arena/lab-ring");
const LabRing = dynamic(() => loadRing().then((m) => m.LabRing), {
  ssr: false,
  loading: Lab3DLoading,
});

// three.js is big, so the 3D view stays out of first-load JavaScript. Its code is fetched in the
// background once the lab is showing (`useWarm3d`), and on a laptop or desktop the view is then
// built hidden behind 2D, so the switch to 3D does not wait for either.
const load3d = () => import("./lab-3d");
const Lab3D = dynamic(() => load3d().then((m) => m.Lab3D), {
  ssr: false,
  loading: Lab3DLoading,
});

type Connection = { saveData?: boolean; effectiveType?: string };

/**
 * Fetch the 3D view's code while the student is still in 2D, when the browser has a quiet moment.
 * Returns true once the view should also be built ahead, hidden (`buildsAhead` in lab-3d.tsx).
 * Not for a student who asked the browser to save data, or on a 2G link: there it waits for the
 * tap, as before.
 * MDN, read 2026-12-25: `navigator.connection.saveData` is true "if the user has set a reduced
 * data usage option on the user agent"; `effectiveType` is `slow-2g`, `2g`, `3g` or `4g`. Both,
 * and `requestIdleCallback`, are "Limited availability", so each is looked for before it is used.
 */
function useWarm3d(ready: boolean): boolean {
  const [ahead, setAhead] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const link = (navigator as Navigator & { connection?: Connection }).connection;
    if (link?.saveData || link?.effectiveType?.endsWith("2g")) return;
    let gone = false;
    // A fetch that fails here is left for the switch to 3D to deal with.
    const warm = () =>
      void load3d().then(
        (m) => !gone && m.buildsAhead() && setAhead(true),
        () => undefined,
      );
    const stop = () => {
      gone = true;
      setAhead(false);
    };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 4000 });
      return () => {
        window.cancelIdleCallback(id);
        stop();
      };
    }
    const id = setTimeout(warm, 1500);
    return () => {
      clearTimeout(id);
      stop();
    };
  }, [ready]);
  return ahead;
}

function Lab3DLoading() {
  const t = useTranslations("workspace.canvas");
  return (
    <p role="status" className="min-h-96 flex-1 p-4 text-sm text-ws-muted">
      {t("loading3d")}
    </p>
  );
}

/** A link can open the lab straight in 3D: `?view=3d`. */
const startsIn3d = () => new URLSearchParams(window.location.search).get("view") === "3d";
const never = () => () => {};

type View = "circuit" | "parts" | "code" | "help";
const VIEWS: View[] = ["circuit", "parts", "code", "help"];
/** The right-hand column on wide screens: code or the AI helper. */
type Side = "code" | "help";

const storageKey = (slug: string) => `cirkit:circuit:${slug}`;
const codeKey = (slug: string) => `cirkit:code:${slug}`;
/** Same limit as the compiler: anything bigger saved on the device is ignored. */
const MAX_SAVED_CODE = 64 * 1024;

export function Workspace({
  project,
  parts,
}: {
  project: WorkspaceProject;
  parts: WorkspacePart[];
}) {
  const t = useTranslations("workspace");
  const partMap = useMemo(() => new Map(parts.map((p) => [p.slug, p])), [parts]);
  const board = partMap.get("arduino-uno");

  const netlist = useWorkspace((s) => s.netlist);
  const code = useWorkspace((s) => s.code);
  const status = useWorkspace((s) => s.status);
  const frame = useWorkspace((s) => s.frame);
  const problem = useWorkspace((s) => s.problem);
  const ready = useWorkspace((s) => s.loadedFor === project.slug);
  // Built ahead once, for the first time 3D is opened. Going back to 2D takes the view away, as
  // before (that gives the graphics context back), and opening it again builds it then.
  const ahead = useWarm3d(ready);
  const [closed3d, setClosed3d] = useState(false);
  const isNew = project.slug === NEW_SLUG;
  const [view, setView] = useState<View>(isNew ? "help" : "circuit");
  const [side, setSide] = useState<Side>(isNew ? "help" : "code");
  const [muted, setMuted] = useState(false);
  // 2D is the default. 3D shows the same circuit and changes it through the same store.
  const linked3d = useSyncExternalStore(never, startsIn3d, () => false);
  const [chosen3d, setChosen3d] = useState<boolean | null>(null);
  const show3d = chosen3d ?? linked3d;

  const loaded = useRef<{ netlist: Netlist; code: string } | null>(null);

  // Start from the circuit and code saved on this device, else the project's own.
  useEffect(() => {
    const saves = project.slug !== NEW_SLUG;
    const saved = !saves
      ? null
      : parseStoredNetlist(localStorage.getItem(storageKey(project.slug)), new Set(partMap.keys()));
    const start = saved ?? project.netlist;
    const sensors: Record<string, number> = {};
    for (const c of start.components) {
      const slider = partMap.get(c.part)?.slider;
      if (slider) sensors[c.id] = slider.initial;
    }
    const savedCode = saves ? localStorage.getItem(codeKey(project.slug)) : null;
    const startCode =
      savedCode !== null && savedCode.length <= MAX_SAVED_CODE ? savedCode : project.code;
    loaded.current = { netlist: start, code: startCode };
    useWorkspace.getState().init(project.slug, start, startCode, sensors);
  }, [project, partMap]);

  useEffect(() => {
    // Save only real changes, never the circuit we just loaded.
    if (!ready || isNew || netlist === loaded.current?.netlist) return;
    const id = setTimeout(
      () => localStorage.setItem(storageKey(project.slug), JSON.stringify(netlist)),
      300,
    );
    return () => clearTimeout(id);
  }, [netlist, ready, isNew, project.slug]);

  useEffect(() => {
    if (!ready || isNew || code === loaded.current?.code) return;
    const id = setTimeout(() => {
      // Back to the project's code: forget the saved copy.
      if (code === project.code) localStorage.removeItem(codeKey(project.slug));
      else localStorage.setItem(codeKey(project.slug), code);
    }, 300);
    return () => clearTimeout(id);
  }, [code, ready, isNew, project.slug, project.code]);

  const lookup: PartLookup = useCallback((slug) => partMap.get(slug), [partMap]);
  const typeOf: PinTypeOf = useCallback(
    (end) => {
      const c = netlist.components.find((k) => k.id === end.c);
      return c ? partMap.get(c.part)?.pins.find((p) => p.id === end.pin)?.type : undefined;
    },
    [netlist, partMap],
  );
  const bindings = useMemo(() => computeBindings(netlist, lookup), [netlist, lookup]);
  const checks = useMemo(() => circuitChecks(netlist, bindings), [netlist, bindings]);
  // The same deterministic checker the agent loop uses; the page's part data carries what it needs.
  const safety = useMemo(
    () => checkSafety(netlist, (slug) => partMap.get(slug)),
    [netlist, partMap],
  );
  const outputs = useMemo(
    () => outputStates(bindings, status === "running" ? frame : null),
    [bindings, frame, status],
  );
  const loudest = Object.values(outputs).reduce(
    (hz, o) => (o.kind === "buzzer" ? Math.max(hz, o.hz) : hz),
    0,
  );
  useBuzzerSound(loudest, muted);

  const { run: runPins, stop: stopPins } = useSimulation(code, bindings);

  // A robot or a drone on the bench runs in the arena, not on the pin simulator: its motors, its
  // rival and the air are there. The arena takes the place of the circuit while a round is on.
  const machine = useMemo(() => benchMachine(netlist), [netlist]);
  const isRobot = machine !== null;
  const [ring, setRing] = useState<RingRequest | null>(null);
  // Fetch the ring's code as soon as there is a robot, so the first round starts at once.
  useEffect(() => {
    if (isRobot) void loadRing().catch(() => undefined);
  }, [isRobot]);
  const ringStatus = useArena((s) => s.status);
  const ringWaiter = useRef<((result: RingResult) => void) | null>(null);
  const playRing = useCallback((on: Machine, test: boolean) => {
    ringWaiter.current?.({ kind: "stopped" });
    const result = new Promise<RingResult>((resolve) => {
      ringWaiter.current = resolve;
    });
    setRing((r) => ({ id: (r?.id ?? 0) + 1, machine: on, test }));
    setView("circuit");
    return result;
  }, []);
  const onRingResult = useCallback((result: RingResult) => {
    ringWaiter.current?.(result);
    ringWaiter.current = null;
  }, []);
  const closeRing = useCallback(() => {
    onRingResult({ kind: "stopped" });
    setRing(null);
  }, [onRingResult]);
  /** The AI's test of a robot or drone: one round or flight, judged by code, plus the safety check. */
  const ringTest = useCallback(
    async (tests: PlanTest[]): Promise<RingOutcome> => {
      const on = benchMachine(useWorkspace.getState().netlist);
      if (!on) return { ok: false, reason: "invalid" };
      const result = await playRing(on, true);
      if (!("machine" in result)) {
        const reason =
          result.kind === "compile" || result.kind === "offline" || result.kind === "busy"
            ? result.kind
            : "invalid";
        return { ok: false, reason };
      }
      const results = judgeRing(result, tests);
      const check = checkSafety(useWorkspace.getState().netlist, (slug) => partMap.get(slug));
      // On a phone the AI tab is its own view: go back to it for the result.
      setView("help");
      return {
        ok: true,
        results,
        passed: results.every((r) => r.passed) && check.status !== "block",
        safety: {
          status: check.status,
          issues: check.issues.map(({ rule, level, componentIds, values }) => ({
            rule,
            level,
            componentIds,
            values,
          })),
        },
      };
    },
    [playRing, partMap],
  );

  const run = useCallback(() => {
    if (machine) void playRing(machine, false);
    else runPins();
  }, [machine, playRing, runPins]);
  const stop = useCallback(() => {
    stopPins();
    if (useArena.getState().status !== "idle") closeRing();
  }, [stopPins, closeRing]);
  const running = status === "running" || (ring !== null && ringStatus === "running");
  const compiling = status === "compiling" || (ring !== null && ringStatus === "compiling");

  /** The AI is about to build a new idea here: start from an empty lab (asks if it is not empty). */
  const startFresh = () => {
    const w = useWorkspace.getState();
    const empty = w.netlist.components.length === 0 && w.code === project.code;
    if (!empty && !window.confirm(t("ai.clearConfirm"))) return false;
    stop();
    w.replaceNetlist(project.netlist);
    w.setCode(project.code);
    return true;
  };

  const chooseView = (v: View) => {
    setView(v);
    if (v === "code" || v === "help") setSide(v);
  };

  /** The AI or the safety check hands the student to a mentor: open the card on the AI tab. */
  const [askRequest, setAskRequest] = useState<{ reason: AskReason; at: number } | null>(null);
  const askMentor = (reason: AskReason) => {
    setAskRequest({ reason, at: Date.now() });
    chooseView("help");
  };

  const resetCircuit = () => {
    if (!window.confirm(t("canvas.resetConfirm"))) return;
    localStorage.removeItem(storageKey(project.slug));
    useWorkspace.getState().replaceNetlist(project.netlist);
  };

  // Escape cancels a wire being drawn or clears the selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const s = useWorkspace.getState();
      if (s.pending) s.cancelWire();
      else s.select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const panel = (v: View, extra = "") => `${view === v ? "flex" : "hidden"} lg:flex ${extra}`;
  const diagnostics = problem?.kind === "compile" ? problem.diagnostics : [];

  return (
    <div className="flex min-h-dvh flex-col bg-ws-bg text-ws-text lg:h-dvh">
      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ws-line bg-ws-panel px-3 py-2 sm:px-4">
        <Link
          href="/"
          aria-label={t("back")}
          className="grid size-11 place-items-center rounded-input text-ws-muted hover:text-ws-text"
        >
          <ArrowLeft className="size-5 rtl:-scale-x-100" aria-hidden="true" />
        </Link>
        <LogoMark size={36} onDark />
        <h1 className="order-last min-w-0 basis-full truncate font-display text-lg sm:order-none sm:flex-1 sm:basis-auto">
          {project.title}
        </h1>
        <nav aria-label={t("stepsLabel")} className="hidden xl:block">
          <ol className="flex items-center gap-1 text-sm">
            {(["plan", "learn", "make", "build"] as const).map((step) => (
              <li
                key={step}
                aria-current={step === "make" ? "step" : undefined}
                className={`rounded-full px-3 py-1 ${step === "make" ? "bg-lime font-semibold text-ink" : "text-ws-muted"}`}
              >
                {t(`steps.${step}`)}
              </li>
            ))}
          </ol>
        </nav>
        <div className="ms-auto flex items-center gap-2">
          {(running || status === "paused") && frame && (
            <span
              className="hidden font-mono text-xs text-ws-muted sm:inline"
              dir="ltr"
              data-testid="sim-speed"
            >
              {t("simTime", { seconds: (frame.timeMs / 1000).toFixed(1) })} ·{" "}
              {t("speed", { pct: frame.speedPct })}
            </span>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? t("unmute") : t("mute")}
            title={muted ? t("unmute") : t("mute")}
            aria-pressed={muted}
            className="grid size-11 place-items-center rounded-input text-ws-muted hover:text-ws-text"
          >
            {muted ? (
              <VolumeX className="size-5" aria-hidden="true" />
            ) : (
              <Volume2 className="size-5" aria-hidden="true" />
            )}
          </button>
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
              onClick={run}
              disabled={compiling || !code.trim() || !ready}
              className="inline-flex min-h-11 items-center gap-2 rounded-button bg-lime px-4 text-sm font-semibold text-ink disabled:opacity-50"
            >
              {compiling ? (
                <Loader2
                  className="size-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : machine === "sumo" ? (
                <Swords className="size-4" aria-hidden="true" />
              ) : machine === "drone" ? (
                <Drone className="size-4" aria-hidden="true" />
              ) : (
                <Play className="size-4" aria-hidden="true" />
              )}
              {compiling
                ? t("compiling")
                : machine === "sumo"
                  ? t("runRing")
                  : machine === "drone"
                    ? t("runFlight")
                    : t("run")}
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
            id={`ws-tab-${v}`}
            aria-selected={view === v}
            aria-controls={`ws-view-${v}`}
            onClick={() => chooseView(v)}
            className={`min-h-11 flex-1 rounded-full text-sm font-medium ${
              view === v ? "bg-ws-text text-ws-bg" : "text-ws-muted"
            }`}
          >
            {t(`views.${v}`)}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-[260px_minmax(0,1fr)_360px] xl:grid-cols-[260px_minmax(0,1fr)_420px]">
        <aside
          id="ws-view-parts"
          aria-labelledby="ws-tab-parts"
          className={panel("parts", "flex-col overflow-y-auto border-ws-line p-4 lg:border-e")}
        >
          <PartsPanel
            parts={partMap}
            checks={checks}
            safety={safety}
            onAskMentor={() => askMentor("safety")}
            onShowPart={(id) => {
              useWorkspace.getState().select({ kind: "component", id });
              chooseView("circuit");
            }}
          />
        </aside>

        <main
          id="ws-view-circuit"
          aria-labelledby="ws-tab-circuit"
          className={panel("circuit", "min-h-0 min-w-0 flex-col gap-3 p-3")}
        >
          {ring && <LabRing request={ring} onResult={onRingResult} onClose={closeRing} />}
          <div
            className={`${ring ? "hidden" : "flex"} min-h-11 flex-wrap items-center justify-between gap-2`}
          >
            <SelectionBar
              parts={partMap}
              boardPins={board?.pins.map((p) => p.id) ?? []}
              typeOf={typeOf}
              hint={show3d ? t("canvas.hint3d") : undefined}
            />
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label={t("canvas.viewLabel")}
                className="inline-flex rounded-input border border-ws-line"
              >
                {[false, true].map((is3d) => (
                  <button
                    key={String(is3d)}
                    type="button"
                    aria-pressed={show3d === is3d}
                    onClick={() => {
                      setChosen3d(is3d);
                      if (!is3d) setClosed3d(true);
                    }}
                    className={`min-h-11 min-w-11 rounded-input px-3 text-sm font-medium ${
                      show3d === is3d ? "bg-lime text-ink" : "text-ws-muted hover:text-ws-text"
                    }`}
                  >
                    {t(is3d ? "canvas.view3d" : "canvas.view2d")}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={resetCircuit}
                className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm text-ws-muted hover:text-ws-text"
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                {t("canvas.resetCircuit")}
              </button>
            </div>
          </div>
          {ready && (show3d || (ahead && !closed3d)) && (
            // `contents`: the view sits in the column as if this wrapper were not here.
            <div className={show3d && !ring ? "contents" : "hidden"}>
              <Lab3D
                parts={partMap}
                outputs={outputs}
                pin13={status === "running" ? (frame?.pins.D13?.duty ?? 0) : 0}
                typeOf={typeOf}
                shown={show3d && !ring}
              />
            </div>
          )}
          {ready && !show3d && !ring && (
            <CircuitCanvas parts={partMap} outputs={outputs} typeOf={typeOf} />
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 xl:grid-cols-2">
            <WorldInputs parts={partMap} bindings={bindings} />
            <SerialMonitor />
          </div>
        </main>

        <aside
          aria-label={t("side.label")}
          className={`${view === "code" || view === "help" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col gap-3 overflow-y-auto border-ws-line p-4 lg:flex lg:border-s`}
        >
          {/* Wide screens: one switch between the code and the AI helper */}
          <div role="tablist" aria-label={t("side.label")} className="hidden gap-1 lg:flex">
            {(["code", "help"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                id={`ws-side-${v}`}
                aria-selected={side === v}
                aria-controls={`ws-view-${v}`}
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
            id="ws-view-code"
            role="tabpanel"
            aria-labelledby="ws-tab-code"
            className={side === "code" ? "flex min-h-0 flex-1" : "hidden"}
          >
            <CodePanel
              projectSlug={project.slug}
              projectCode={project.code}
              diagnostics={diagnostics}
              onRun={run}
            />
          </div>
          <div
            id="ws-view-help"
            role="tabpanel"
            aria-labelledby="ws-tab-help"
            className={side === "help" ? "flex flex-col gap-4" : "hidden"}
          >
            <AiPanel
              canBuildHere={isNew}
              parts={partMap}
              onStartHere={startFresh}
              onStop={stop}
              onShowCircuit={() => chooseView("circuit")}
              onRingTest={ringTest}
              onAskMentor={() => askMentor("failedFixes")}
            />
            <AskMentor request={askRequest} safety={safety} fallbackIdea={project.title} />
          </div>
        </aside>
      </div>
    </div>
  );
}

function ProblemBanner({ problem }: { problem: SimProblem }) {
  const t = useTranslations("workspace.problems");
  const describe = useDiagnosticText();
  const text =
    problem.kind === "compile"
      ? t("compile")
      : problem.kind === "crash"
        ? t("crash", { message: problem.message })
        : t(problem.kind);
  return (
    <div
      role="alert"
      data-testid="problem-banner"
      className="border-b border-ws-line bg-warn-bg px-4 py-2 text-sm text-warn-fg"
    >
      <p className="font-medium">{text}</p>
      {problem.kind === "compile" && problem.diagnostics.length > 0 && (
        <ul className="mt-1 flex flex-col gap-1">
          {firstPerLine(problem.diagnostics).map((d, i) => {
            const { friendly, original } = describe(d);
            return (
              <li key={i}>
                {d.line !== null && (
                  <span className="font-semibold">{t("line", { line: d.line })}: </span>
                )}
                {friendly ?? (
                  <span className="font-mono text-[13px]" dir="ltr">
                    {original}
                  </span>
                )}
                {friendly && (
                  <span className="block font-mono text-xs opacity-80" dir="ltr">
                    {original}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** One message per line, at most 3: the first error usually explains the rest. */
function firstPerLine(diagnostics: CompileDiagnostic[]): CompileDiagnostic[] {
  const seen = new Set<number | null>();
  return diagnostics
    .filter((d) => d.severity === "error")
    .filter((d) => (seen.has(d.line) ? false : (seen.add(d.line), true)))
    .slice(0, 3);
}
