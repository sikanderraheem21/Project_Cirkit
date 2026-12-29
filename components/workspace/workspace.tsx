"use client";

import {
  ArrowLeft,
  CircleHelp,
  Code2,
  Drone,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Redo2,
  RotateCcw,
  Sparkles,
  Square,
  Swords,
  Undo2,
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
import { BENCH_BUILD, BUILD_STEP_MS, BUILD_TALK_MS, type BuildKey } from "@/lib/bench/build";
import { benchOutputs } from "@/lib/bench/outputs";
import { solveBench, WORKING_NOTES, type BenchNoteKey } from "@/lib/bench/solve";
import { computeBindings, type PartLookup } from "@/lib/netlist/bindings";
import { parseStoredNetlist, type PinTypeOf } from "@/lib/netlist/edit";
import type { CompileDiagnostic } from "@/lib/compile/schema";
import type { Netlist } from "@/lib/netlist/schema";
import type { AskReason } from "@/lib/mentor/limits";
import { checkSafety } from "@/lib/safety/checker";
import { circuitChecks, outputStates, SENSOR_MODELS } from "@/lib/workspace/circuit";
import { cheer } from "@/lib/workspace/cheer";
import { codeKey, storageKey } from "@/lib/workspace/device";
import { unoReadings } from "@/lib/workspace/meters";
import { NEW_SLUG } from "@/lib/workspace/slugs";
import { useVoice } from "@/lib/voice/store";
import { quietly, useWorkspace, type SimProblem } from "@/lib/workspace/store";
import type { WorkspacePart, WorkspaceProject } from "@/lib/workspace/types";
import { BenchCoach } from "./bench-coach";
import { Celebrate } from "./celebrate";
import { CircuitCanvas } from "./circuit-canvas";
import { CircuitDiagram } from "./circuit-diagram";
import { CodePanel } from "./code-panel";
import { PartsPanel } from "./parts-panel";
import { SavePicture } from "./save-picture";
import { SaveProject } from "./save-project";
import { SelectionBar } from "./selection-bar";
import { SerialMonitor } from "./serial-monitor";
import { playSound, unlockAudio, useBuzzerSound } from "./use-buzzer";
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
// The welcome tour is seen once, so it stays out of first-load JavaScript too.
const LabTour = dynamic(() => import("./lab-tour").then((m) => m.LabTour), { ssr: false });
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

/** How the circuit is shown: the flat drawing, the 3D desk, or a circuit diagram with symbols. */
type CanvasView = "2d" | "3d" | "diagram";
const CANVAS_VIEWS: CanvasView[] = ["2d", "3d", "diagram"];
/** A link can open the lab straight in 3D or as a diagram: `?view=3d`, `?view=diagram`. */
const linkedView = (): CanvasView => {
  const v = new URLSearchParams(window.location.search).get("view");
  return v === "3d" || v === "diagram" ? v : "2d";
};
const never = () => () => {};

type View = "circuit" | "parts" | "code" | "help";
const VIEWS: View[] = ["circuit", "parts", "code", "help"];
/** The right-hand column on wide screens: code or the AI helper. */
type Side = "code" | "help";

/** Ready-made projects the buddy explains as the 3D lab opens (`voice.intro.*`), by slug. */
const INTROS: Record<string, "plant" | "sumo" | "drone" | undefined> = {
  "thirsty-plant-alarm": "plant",
  "sumo-robot": "sumo",
  drone: "drone",
};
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
  const tVoice = useTranslations("voice");
  const tBench = useTranslations("bench");
  const tTour = useTranslations("tour");
  // The first-circuit bench: no Uno, no code, nothing to run. The circuit works by itself.
  const bench = project.bench === true;
  /** What a ready-made project is and does: the buddy says it on arrival, and when asked. */
  const introKey = INTROS[project.slug];
  const intro = introKey && tVoice(`intro.${introKey}`);
  const partMap = useMemo(() => new Map(parts.map((p) => [p.slug, p])), [parts]);
  const board = partMap.get("arduino-uno");

  const netlist = useWorkspace((s) => s.netlist);
  const code = useWorkspace((s) => s.code);
  const status = useWorkspace((s) => s.status);
  const frame = useWorkspace((s) => s.frame);
  const sensorValues = useWorkspace((s) => s.sensorValues);
  const problem = useWorkspace((s) => s.problem);
  const ready = useWorkspace((s) => s.loadedFor === project.slug);
  // Built ahead once, for the first time 3D is opened. Going back to 2D takes the view away, as
  // before (that gives the graphics context back), and opening it again builds it then.
  const ahead = useWarm3d(ready);
  const [closed3d, setClosed3d] = useState(false);
  const isNew = project.slug === NEW_SLUG;
  // A project saved with the account lives on the server, so this device keeps no copy of it
  // (the next person on a shared phone must not find it). The AI's own lab keeps none either.
  const saved = project.saved;
  const local = !isNew && !saved;
  const [view, setView] = useState<View>(isNew ? "help" : "circuit");
  const [side, setSide] = useState<Side>(isNew || bench ? "help" : "code");
  const [muted, setMuted] = useState(false);
  // Wide screens: the code and the AI helper share one floating sheet, which can be put away.
  const [sheetOpen, setSheetOpen] = useState(!bench);
  // 2D is the default. 3D and the diagram show the same circuit from the same store; 3D can also
  // change it, the diagram only shows it.
  const linked = useSyncExternalStore(never, linkedView, () => "2d" as const);
  const [chosenView, setChosenView] = useState<CanvasView | null>(null);
  const canvasView = chosenView ?? linked;
  const show3d = canvasView === "3d";

  const loaded = useRef<{ netlist: Netlist; code: string } | null>(null);
  /** Has the circuit, or the code, been changed since this lab opened? Then every state is kept. */
  const touched = useRef({ netlist: false, code: false });
  /**
   * A saved project as it was when this page was last put away. Next keeps a page mounted but
   * hidden and runs its effects again when it is shown (Back): starting from the page's first
   * props then would bring an old circuit back, and autosave would write it over the new one.
   */
  const putAway = useRef<{ netlist: Netlist; code: string } | null>(null);

  // Start from the circuit and code saved on this device, else the project's own.
  useEffect(() => {
    const saves = project.slug !== NEW_SLUG && !project.saved;
    const saved = !saves
      ? null
      : parseStoredNetlist(localStorage.getItem(storageKey(project.slug)), new Set(partMap.keys()));
    // Every time it is opened, the first-circuit bench starts empty and the buddy builds it
    // (below): asked for by a human, 2026-12-29. Only a project saved with an account opens as
    // it was left.
    // shortcut: not for automated browsers (navigator.webdriver), like the welcome tour, so the
    // bench's e2e tests still open on the finished circuit. Upgrade with the tour's.
    const builds = bench && !project.saved && !navigator.webdriver;
    const again = project.saved ? putAway.current : null;
    const start = builds ? BENCH_BUILD[0]!.netlist : (again?.netlist ?? saved ?? project.netlist);
    const sensors: Record<string, number> = {};
    for (const c of start.components) {
      const slider = partMap.get(c.part)?.slider;
      if (slider) sensors[c.id] = slider.initial;
    }
    const savedCode = saves ? localStorage.getItem(codeKey(project.slug)) : null;
    const startCode =
      again?.code ??
      (savedCode !== null && savedCode.length <= MAX_SAVED_CODE ? savedCode : project.code);
    loaded.current = { netlist: start, code: startCode };
    touched.current = { netlist: false, code: false };
    useWorkspace.getState().init(project.slug, start, startCode, sensors, bench);
    if (builds) queueMicrotask(() => setBuildRun((n) => n + 1));
    return () => {
      const w = useWorkspace.getState();
      if (project.saved && w.loadedFor === project.slug) {
        putAway.current = { netlist: w.netlist, code: w.code };
      }
    };
  }, [project, partMap, bench]);

  // The buddy assembles the first circuit: each step puts the next part or wire on the bench and
  // says what it is for, then waits for it to be watched and read (and heard, if the voice is
  // on). The last wire closes the loop; the switch is left for the student. If the student
  // changes the bench themselves, the buddy stops: it is their bench.
  const [buildRun, setBuildRun] = useState(0);
  const [buildLine, setBuildLine] = useState<BuildKey | null>(null);
  useEffect(() => {
    if (buildRun === 0) return;
    let stopped = false;
    void (async () => {
      // On a wide screen the build is watched in 3D, where the buddy carries the parts in.
      if (window.matchMedia("(min-width: 1024px)").matches) {
        setChosenView((v) => v ?? (linkedView() === "2d" ? "3d" : v));
      }
      let placed: Netlist | null = null;
      for (const step of BENCH_BUILD) {
        const w = useWorkspace.getState();
        if (stopped) return;
        if (placed && w.netlist !== placed) break;
        // Not a step to undo: Ctrl+Z after the build must not take the buddy's circuit apart.
        if (w.netlist !== step.netlist) quietly(() => w.replaceNetlist(step.netlist));
        placed = step.netlist;
        setBuildLine(step.key);
        const began = Date.now();
        for (;;) {
          await new Promise((resolve) => setTimeout(resolve, 150));
          if (stopped) return;
          // The student did something (closed the switch): the line under the bench is theirs.
          if (useWorkspace.getState().netlist !== placed) break;
          const waited = Date.now() - began;
          const talking = useVoice.getState().talking && waited < BUILD_STEP_MS + BUILD_TALK_MS;
          if (waited >= BUILD_STEP_MS && !talking) break;
        }
      }
      if (!stopped) setBuildLine(null);
    })();
    return () => {
      stopped = true;
    };
  }, [buildRun]);

  // A sensor put on by hand, or brought back by Undo, starts where its slider shows: without a
  // value of its own it would read 0 in the program while the slider says otherwise.
  useEffect(() => {
    if (!ready) return;
    const w = useWorkspace.getState();
    for (const c of netlist.components) {
      const slider = partMap.get(c.part)?.slider;
      if (slider && w.sensorValues[c.id] === undefined) w.setSensorValue(c.id, slider.initial);
    }
  }, [netlist, ready, partMap]);

  useEffect(() => {
    // Save only real changes, never the circuit we just loaded. Once changed, going back to that
    // circuit (Undo) is saved too, or the undone part would return on the next visit.
    if (!ready || !local) return;
    touched.current.netlist ||= netlist !== loaded.current?.netlist;
    if (!touched.current.netlist) return;
    const id = setTimeout(
      () => localStorage.setItem(storageKey(project.slug), JSON.stringify(netlist)),
      300,
    );
    return () => clearTimeout(id);
  }, [netlist, ready, local, project.slug]);

  useEffect(() => {
    if (!ready || !local) return;
    touched.current.code ||= code !== loaded.current?.code;
    if (!touched.current.code) return;
    const id = setTimeout(() => {
      // Back to the project's code: forget the saved copy.
      if (code === project.code) localStorage.removeItem(codeKey(project.slug));
      else localStorage.setItem(codeKey(project.slug), code);
    }, 300);
    return () => clearTimeout(id);
  }, [code, ready, local, project.slug, project.code]);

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
  // On the first-circuit bench the circuit is worked out as it stands (lib/bench): which bulbs
  // light, what is over its limit, and the one line that says why.
  const benchState = useMemo(() => (bench ? solveBench(netlist) : null), [bench, netlist]);
  const outputs = useMemo(
    () =>
      benchState
        ? benchOutputs(benchState)
        : {
            ...outputStates(bindings, status === "running" ? frame : null),
            // A voltmeter or an ammeter beside the Uno: what it reads through the real wiring.
            ...unoReadings(netlist, lookup, status === "running" ? frame : null, sensorValues),
          },
    [benchState, bindings, frame, status, netlist, lookup, sensorValues],
  );
  // A part over its limit gives way a moment later, so the student sees the flash first. It is
  // then marked blown, and stays so until a new one is put in.
  const blowing = benchState?.blowing.join(",") ?? "";
  useEffect(() => {
    if (!blowing) return;
    const id = setTimeout(() => {
      const w = useWorkspace.getState();
      // Whatever is over its limit now: the bench may have changed in the meantime.
      const gone = solveBench(w.netlist).blowing;
      quietly(() => gone.forEach((part) => w.setPartProp(part, "blown", 1)));
      if (gone.length > 0 && !muted) playSound("pop");
    }, 650);
    return () => clearTimeout(id);
  }, [blowing, muted]);
  // The bench's sounds: a switch clicks, and the first time each kind of thing works (a bright
  // bulb, a motor, a magnet) the lab cheers. Nothing sounds for the circuit the bench opens with.
  const heard = useRef<{ closed: number; note: BenchNoteKey } | null>(null);
  const cheered = useRef(new Set<BenchNoteKey>());
  useEffect(() => {
    if (!benchState || !ready) return;
    const closed = Object.values(benchState.parts).filter(
      (p) => p.kind === "switch" && p.closed,
    ).length;
    const before = heard.current;
    heard.current = { closed, note: benchState.note };
    if (!before) return;
    if (closed !== before.closed && !muted) playSound("click");
    const works = WORKING_NOTES.has(benchState.note);
    if (works && !WORKING_NOTES.has(before.note) && !cheered.current.has(benchState.note)) {
      cheered.current.add(benchState.note);
      cheer();
    }
  }, [benchState, ready, muted]);
  // A turning motor hums, higher the faster it turns.
  const hum = benchState
    ? Object.values(benchState.parts).reduce(
        (hz, p) =>
          p.kind === "motor" && Math.abs(p.speed) > 0.08
            ? Math.max(hz, 60 + 80 * Math.abs(p.speed))
            : hz,
        0,
      )
    : 0;
  const benchLine = benchState
    ? buildLine
      ? tBench(`build.${buildLine}`)
      : tBench(`note.${benchState.note}`)
    : undefined;
  // Complete: on the first-circuit bench something works; in every other lab each part is wired
  // right and the safety check does not block it. Only then can a picture of it be saved.
  const complete = benchState
    ? WORKING_NOTES.has(benchState.note)
    : netlist.components.length > 0 &&
      checks.every((c) => c.kind === "allGood") &&
      safety.status !== "block";
  /** Counts taps on "Show me around": each one starts the welcome tour again. */
  const [tourRuns, setTourRuns] = useState(0);
  const switchClosed = useMemo(
    () => netlist.components.some((c) => c.part === "switch" && Boolean(c.props.closed)),
    [netlist],
  );
  const loudest = Object.values(outputs).reduce(
    (hz, o) => (o.kind === "buzzer" ? Math.max(hz, o.hz) : hz),
    0,
  );
  useBuzzerSound(bench ? hum : loudest, muted);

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
    setSheetOpen(true);
  };

  const resetCircuit = () => {
    if (!window.confirm(t("canvas.resetConfirm"))) return;
    if (local) localStorage.removeItem(storageKey(project.slug));
    // On the first-circuit bench, starting again means the buddy builds it again.
    if (bench && !navigator.webdriver) setBuildRun((n) => n + 1);
    else useWorkspace.getState().replaceNetlist(project.netlist);
  };

  // Escape cancels a wire being drawn or clears the selection. Ctrl+Z undoes the last change to
  // the circuit and Ctrl+Y (or Ctrl+Shift+Z) brings it back; on a Mac, Cmd.
  const root = useRef<HTMLDivElement>(null);
  const canUndo = useWorkspace((s) => s.past.length > 0);
  const canRedo = useWorkspace((s) => s.future.length > 0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useWorkspace.getState();
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y")) {
        // Next keeps the page we came from mounted but hidden: only the lab on show answers.
        if (!root.current || root.current.getClientRects().length === 0) return;
        // The code editor and text boxes have their own undo.
        const at = e.target;
        if (
          at instanceof HTMLElement &&
          (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName))
        )
          return;
        e.preventDefault();
        if (key === "y" || e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (e.key !== "Escape") return;
      if (s.pending) s.cancelWire();
      else s.select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [voiceSlot, setVoiceSlot] = useState<HTMLDivElement | null>(null);
  const hasSensors = netlist.components.some((c) => {
    const part = partMap.get(c.part);
    return part?.slider !== undefined && SENSOR_MODELS.has(part.simModel);
  });
  /** "Show on the board": the part is chosen, and the 3D view goes close to it. */
  const [focus, setFocus] = useState<{ id: string; n: number } | null>(null);
  /** One view at a time on a phone; on a wide screen every view is on show (`wide` says how). */
  const panel = (v: View, wide: string) => `${view === v ? "flex" : "hidden"} ${wide}`;
  const diagnostics = problem?.kind === "compile" ? problem.diagnostics : [];

  return (
    // A phone shows one view at a time, under tabs. A wide screen is the bench itself: the
    // circuit fills it and everything else floats over its edges as glass. The --hud-* values
    // say how much of each edge the floating parts cover, so the circuit is framed in what is left.
    <div
      ref={root}
      // Browsers allow sound only after a tap: the bench's first tap anywhere wakes it.
      onPointerDownCapture={bench ? unlockAudio : undefined}
      className={`flex min-h-dvh flex-col bg-ws-bg pb-20 text-ws-text lg:relative lg:block lg:h-dvh lg:overflow-hidden lg:pb-0 lg:[--hud-start:7.5rem] lg:[--hud-top:8.5rem] lg:[--sheet:22.5rem] xl:[--sheet:26.25rem] ${
        sheetOpen ? "lg:[--hud-end:calc(var(--sheet)+1.5rem)]" : "lg:[--hud-end:5.5rem]"
      } ${hasSensors || bench ? "lg:[--hud-bottom:9.75rem]" : "lg:[--hud-bottom:5rem]"}`}
    >
      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-ws-line bg-ws-panel px-3 py-2 sm:px-4 lg:pointer-events-none lg:absolute lg:inset-x-3 lg:top-3 lg:z-30 lg:flex-nowrap lg:justify-between lg:gap-3 lg:border-0 lg:bg-transparent lg:p-0">
        <div className="contents lg:pointer-events-auto lg:flex lg:min-w-0 lg:items-center lg:gap-1 lg:rounded-full lg:py-1 lg:ps-1 lg:pe-5 lg:hud-glass">
          <Link
            href="/"
            aria-label={t("back")}
            className="grid size-11 place-items-center rounded-input text-ws-muted hover:text-ws-text lg:rounded-full"
          >
            <ArrowLeft className="size-5 rtl:-scale-x-100" aria-hidden="true" />
          </Link>
          <LogoMark size={36} onDark />
          <h1 className="order-last min-w-0 basis-full truncate font-display text-lg sm:order-none sm:flex-1 sm:basis-auto lg:ms-2 lg:max-w-72 lg:flex-none">
            {project.title}
          </h1>
        </div>
        <nav
          aria-label={t("stepsLabel")}
          className="hidden lg:pointer-events-auto lg:rounded-full lg:p-1.5 lg:hud-glass xl:block"
        >
          <ol className="flex items-center gap-1 text-sm">
            {(["plan", "learn", "make", "build"] as const).map((step) => (
              <li
                key={step}
                aria-current={step === "make" ? "step" : undefined}
                className={`rounded-full px-3 py-1.5 ${step === "make" ? "bg-lime font-semibold text-ink" : "text-ws-muted"}`}
              >
                {t(`steps.${step}`)}
              </li>
            ))}
          </ol>
        </nav>
        {/* Nothing to run on the first-circuit bench (the circuit is always live): only the
            sound button shows there. */}
        <div
          data-tour="run"
          className={`ms-auto flex items-center gap-2 lg:pointer-events-auto lg:ms-0 lg:rounded-full lg:p-1 lg:hud-glass ${
            bench ? "" : "lg:ps-3"
          }`}
        >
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
            className="grid size-11 place-items-center rounded-input text-ws-muted hover:text-ws-text lg:rounded-full"
          >
            {muted ? (
              <VolumeX className="size-5" aria-hidden="true" />
            ) : (
              <Volume2 className="size-5" aria-hidden="true" />
            )}
          </button>
          {bench ? null : running ? (
            <button
              type="button"
              onClick={stop}
              className="inline-flex min-h-11 items-center gap-2 rounded-button border border-ws-text px-4 text-sm font-semibold lg:rounded-full lg:px-5"
            >
              <Square className="size-4" aria-hidden="true" />
              {t("stop")}
            </button>
          ) : (
            <button
              type="button"
              onClick={run}
              disabled={compiling || !code.trim() || !ready}
              className="inline-flex min-h-11 items-center gap-2 rounded-button bg-lime px-4 text-sm font-semibold text-ink disabled:opacity-50 lg:rounded-full lg:px-5 lg:shadow-[0_0_28px_-6px_var(--color-lime)]"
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

      {problem && (
        <div className="lg:pointer-events-none lg:absolute lg:start-[var(--hud-start)] lg:end-[var(--hud-end)] lg:top-[var(--hud-top)] lg:z-30 lg:flex lg:justify-center">
          <ProblemBanner problem={problem} />
        </div>
      )}

      {/* Phone and tablet: one view at a time */}
      <div
        role="tablist"
        aria-label={t("views.label")}
        className="flex gap-1 border-b border-ws-line bg-ws-panel p-1 lg:hidden"
      >
        {VIEWS.filter((v) => !bench || v !== "code").map((v) => (
          <button
            key={v}
            type="button"
            role="tab"
            id={`ws-tab-${v}`}
            aria-selected={view === v}
            aria-controls={`ws-view-${v}`}
            data-tour={v === "parts" ? "parts" : v === "help" ? "side" : undefined}
            onClick={() => chooseView(v)}
            className={`min-h-11 flex-1 rounded-full text-sm font-medium ${
              view === v ? "bg-ws-text text-ws-bg" : "text-ws-muted"
            }`}
          >
            {t(`views.${v}`)}
          </button>
        ))}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] lg:contents">
        {/* Wide screens: a rail of the parts at the side of the bench */}
        <aside
          id="ws-view-parts"
          aria-labelledby="ws-tab-parts"
          className={panel("parts", "lg:contents") + " flex-col overflow-y-auto p-4"}
        >
          <PartsPanel
            parts={partMap}
            checks={checks}
            safety={safety}
            onAskMentor={() => askMentor("safety")}
            onShowPart={(id) => {
              useWorkspace.getState().select({ kind: "component", id });
              setFocus((f) => ({ id, n: (f?.n ?? 0) + 1 }));
              chooseView("circuit");
            }}
          />
        </aside>

        {/* Wide screens: the bench, edge to edge, behind everything else */}
        <main
          id="ws-view-circuit"
          aria-labelledby="ws-tab-circuit"
          className={
            panel("circuit", "lg:block") +
            " min-h-0 min-w-0 flex-col gap-3 p-3 lg:absolute lg:inset-0 lg:p-0"
          }
        >
          {/* A round or a flight takes the bench's place: wide screens, the part the panels leave free. */}
          {ring && (
            <div className="flex min-h-0 flex-1 flex-col lg:absolute lg:start-[var(--hud-start)] lg:end-[var(--hud-end)] lg:top-[4.75rem] lg:bottom-[4.5rem] lg:z-20 lg:rounded-3xl lg:p-3 lg:hud-glass">
              <LabRing request={ring} onResult={onRingResult} onClose={closeRing} />
            </div>
          )}
          <div
            className={`${ring ? "hidden" : "flex"} min-h-11 flex-wrap items-center justify-between gap-2 lg:pointer-events-none lg:absolute lg:start-[var(--hud-start)] lg:end-[var(--hud-end)] lg:top-[4.75rem] lg:z-20 lg:flex-nowrap lg:items-start`}
          >
            <div className="lg:pointer-events-auto lg:min-w-0 lg:rounded-3xl lg:px-4 lg:py-1 lg:hud-glass">
              <SelectionBar
                parts={partMap}
                boardPins={board?.pins.map((p) => p.id) ?? []}
                typeOf={typeOf}
                hint={
                  show3d
                    ? t("canvas.hint3d")
                    : canvasView === "diagram"
                      ? t("canvas.hintDiagram")
                      : bench
                        ? tBench("hint")
                        : undefined
                }
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 lg:pointer-events-auto lg:shrink-0 lg:flex-nowrap lg:rounded-full lg:p-1 lg:hud-glass">
              <div
                role="group"
                data-tour="views"
                aria-label={t("canvas.viewLabel")}
                className="inline-flex rounded-input border border-ws-line lg:rounded-full lg:border-0"
              >
                {CANVAS_VIEWS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={canvasView === v}
                    onClick={() => {
                      setChosenView(v);
                      // Leaving 3D gives its graphics back; opening it again builds it then.
                      if (v !== "3d") setClosed3d(true);
                    }}
                    className={`min-h-11 min-w-11 rounded-input px-3 text-sm font-medium lg:rounded-full ${
                      canvasView === v ? "bg-lime text-ink" : "text-ws-muted hover:text-ws-text"
                    }`}
                  >
                    {t(`canvas.view${v === "2d" ? "2d" : v === "3d" ? "3d" : "Diagram"}`)}
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-testid="undo"
                onClick={() => useWorkspace.getState().undo()}
                disabled={!canUndo}
                aria-label={t("canvas.undo")}
                title={t("canvas.undo")}
                className="grid size-11 place-items-center rounded-input text-ws-muted hover:text-ws-text disabled:opacity-40 lg:rounded-full"
              >
                <Undo2 className="size-5 rtl:-scale-x-100" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="redo"
                onClick={() => useWorkspace.getState().redo()}
                disabled={!canRedo}
                aria-label={t("canvas.redo")}
                title={t("canvas.redo")}
                className="grid size-11 place-items-center rounded-input text-ws-muted hover:text-ws-text disabled:opacity-40 lg:rounded-full"
              >
                <Redo2 className="size-5 rtl:-scale-x-100" aria-hidden="true" />
              </button>
              {/* Not on a saved project: it has no starting circuit to go back to but its own,
                  and going back would be saved over the student's work. Undo is there instead. */}
              {!saved && (
                <button
                  type="button"
                  onClick={resetCircuit}
                  className="inline-flex min-h-11 items-center gap-2 rounded-input px-2 text-sm text-ws-muted hover:text-ws-text lg:rounded-full lg:pe-3"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  {t("canvas.resetCircuit")}
                </button>
              )}
              {ready && (
                <SaveProject
                  saved={saved?.id}
                  slug={project.slug}
                  base={saved?.base ?? project.slug}
                  title={project.title}
                  opened={project}
                  disabled={buildLine !== null}
                />
              )}
              <SavePicture
                parts={partMap}
                outputs={outputs}
                title={project.title}
                slug={project.slug}
                complete={complete}
              />
              {!isNew && (
                <button
                  type="button"
                  data-testid="tour-replay"
                  onClick={() => setTourRuns((n) => n + 1)}
                  aria-label={tTour("replay")}
                  title={tTour("replay")}
                  className="grid size-11 place-items-center rounded-input text-ws-muted hover:text-ws-text lg:rounded-full"
                >
                  <CircleHelp className="size-5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          {ready && (show3d || (ahead && !closed3d)) && (
            // Wide screens: the 3D bench is the whole screen.
            <div
              data-tour="bench"
              className={
                show3d && !ring ? "flex min-h-0 flex-1 flex-col lg:absolute lg:inset-0" : "hidden"
              }
            >
              <Lab3D
                parts={partMap}
                outputs={outputs}
                pin13={status === "running" ? (frame?.pins.D13?.duty ?? 0) : 0}
                typeOf={typeOf}
                shown={show3d && !ring}
                focus={focus}
                intro={intro}
              />
            </div>
          )}
          {ready && !show3d && !ring && (
            // Wide screens: the flat drawing (or the diagram) sits in the part the floating panels leave free.
            <div
              data-tour="bench"
              className="flex min-h-0 flex-1 flex-col lg:absolute lg:start-[var(--hud-start)] lg:end-[var(--hud-end)] lg:top-[var(--hud-top)] lg:bottom-[var(--hud-bottom)]"
            >
              {canvasView === "diagram" ? (
                <CircuitDiagram parts={partMap} outputs={outputs} />
              ) : (
                <CircuitCanvas
                  parts={partMap}
                  outputs={outputs}
                  typeOf={typeOf}
                  flow={benchState?.flow}
                />
              )}
            </div>
          )}
          {/* Not during a round or a flight: the ring is there instead. */}
          {!ring && (
            <div className="lg:pointer-events-none lg:absolute lg:start-[var(--hud-start)] lg:end-[var(--hud-end)] lg:bottom-[4.75rem] lg:z-20 lg:flex lg:justify-center">
              {benchState ? (
                <div className="flex flex-col gap-2 lg:items-center">
                  <BenchCoach note={benchState.note} line={buildLine ? benchLine : undefined} />
                </div>
              ) : (
                <WorldInputs parts={partMap} bindings={bindings} />
              )}
            </div>
          )}
        </main>

        {/* Wide screens: the code and the AI helper, on one sheet that can be put away */}
        <aside
          data-tour="side"
          aria-label={t("side.label")}
          className={`${view === "code" || view === "help" ? "flex" : "hidden"} min-h-0 min-w-0 flex-col gap-3 overflow-y-auto p-4 lg:absolute lg:end-3 lg:top-[4.75rem] lg:z-20 lg:flex lg:overflow-hidden lg:rounded-3xl lg:hud-glass ${
            sheetOpen ? "lg:bottom-3 lg:w-[var(--sheet)]" : "lg:p-1.5"
          }`}
        >
          <div
            role="tablist"
            aria-label={t("side.label")}
            className={`hidden gap-1 lg:flex ${sheetOpen ? "" : "lg:flex-col"}`}
          >
            {(["code", "help"] as const)
              .filter((v) => !bench || v !== "code")
              .map((v) => {
                const Icon = v === "code" ? Code2 : Sparkles;
                return (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    id={`ws-side-${v}`}
                    aria-selected={sheetOpen && side === v}
                    aria-controls={`ws-view-${v}`}
                    aria-label={t(`views.${v}`)}
                    title={sheetOpen ? undefined : t(`views.${v}`)}
                    onClick={() => {
                      setSide(v);
                      setSheetOpen(true);
                    }}
                    className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-medium ${
                      sheetOpen ? "flex-1" : "w-11"
                    } ${
                      sheetOpen && side === v
                        ? "bg-ws-text text-ws-bg"
                        : "text-ws-muted hover:text-ws-text"
                    }`}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {sheetOpen && t(`views.${v}`)}
                  </button>
                );
              })}
            <button
              type="button"
              onClick={() => setSheetOpen((o) => !o)}
              aria-expanded={sheetOpen}
              aria-label={t(sheetOpen ? "side.hide" : "side.show")}
              title={t(sheetOpen ? "side.hide" : "side.show")}
              className="grid size-11 shrink-0 place-items-center rounded-full text-ws-muted hover:text-ws-text"
            >
              {sheetOpen ? (
                <PanelRightClose className="size-5 rtl:-scale-x-100" aria-hidden="true" />
              ) : (
                <PanelRightOpen className="size-5 rtl:-scale-x-100" aria-hidden="true" />
              )}
            </button>
          </div>
          <div
            id="ws-view-code"
            role="tabpanel"
            aria-labelledby="ws-tab-code"
            className={
              side === "code"
                ? `flex min-h-0 flex-1 flex-col gap-3 ${sheetOpen ? "" : "lg:hidden"}`
                : "hidden"
            }
          >
            <CodePanel
              projectSlug={saved?.base ?? project.slug}
              projectCode={project.code}
              diagnostics={diagnostics}
              onRun={run}
            />
            {/* What the code prints, under the code that prints it. */}
            <SerialMonitor />
          </div>
          <div
            id="ws-view-help"
            role="tabpanel"
            aria-labelledby="ws-tab-help"
            className={
              side === "help"
                ? `flex flex-col gap-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto ${sheetOpen ? "" : "lg:hidden"}`
                : "hidden"
            }
          >
            <AiPanel
              voiceSlot={voiceSlot}
              slug={project.slug}
              title={project.title}
              canImprove={!bench}
              canBuildHere={isNew}
              parts={partMap}
              typeOf={typeOf}
              about={intro ?? benchLine}
              coach={benchLine}
              onStartHere={startFresh}
              onRun={run}
              onStop={stop}
              onShowCircuit={() => chooseView("circuit")}
              onRingTest={ringTest}
              onAskMentor={() => askMentor("failedFixes")}
            />
            <AskMentor request={askRequest} safety={safety} fallbackIdea={project.title} />
          </div>
        </aside>
      </div>
      <Celebrate muted={muted} />
      {/* The buddy shows a new student round, once. The AI's own lab starts with the AI instead. */}
      {ready && !isNew && (
        <LabTour bench={bench} auto={!bench} done={{ switchClosed }} replay={tourRuns} />
      )}
      {/* The voice bar floats here, at the bottom of the bench, whichever view is open. */}
      <div
        ref={setVoiceSlot}
        className="pointer-events-none fixed inset-x-0 bottom-3 z-40 flex justify-center px-3 lg:absolute lg:start-[var(--hud-start)] lg:end-[var(--hud-end)] lg:px-0"
      />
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
      className="border-b border-ws-line bg-warn-bg px-4 py-2 text-sm text-warn-fg lg:pointer-events-auto lg:max-w-2xl lg:rounded-card lg:border lg:shadow-lg"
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
