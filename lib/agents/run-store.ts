// The lab's side of the agent loop (M4). The server is stateless, so this store keeps the run:
// it sends one stage at a time to /api/agents/run, reads the event stream, applies lab changes
// to the workspace at the pace the student chose, keeps undo snapshots and runs the next stage
// unless the student must choose.
// Zod-free: the server checks every event before it sends it. Nothing here is saved (no login yet).
import { create } from "zustand";
import { isRingBuild } from "@/lib/arena/builds";
import { useVoice } from "@/lib/voice/store";
import { cheer } from "@/lib/workspace/cheer";
import { NEW_SLUG } from "@/lib/workspace/slugs";
import { useWorkspace } from "@/lib/workspace/store";
import { applyLabChange, MAX_FIX_ATTEMPTS, type LabState } from "./lab";
import type {
  AgentEvent,
  AgentName,
  ChoiceId,
  Plan,
  PlanTest,
  RunErrorReason,
  RunStage,
  SafetyReport,
  TestResult,
} from "./run-schema";

/** Lines the lab adds itself, in the student's language (workspace.ai.note.*). */
export type RunNote =
  "youLook" | "youFixed" | "youBuilt" | "notYet" | "aiFixed" | "allPassed" | "mentor" | "undone";

export type RunItem =
  | { id: number; kind: "say"; agent: AgentName; tone: "info" | "good" | "problem"; text: string }
  | { id: number; kind: "lab"; text: string }
  /** What the student asked about the circuit that is here. */
  | { id: number; kind: "ask"; text: string }
  | {
      id: number;
      kind: "test";
      results: TestResult[];
      passed: boolean;
      safety: SafetyReport | undefined;
    }
  | { id: number; kind: "note"; note: RunNote };

type NewItem = RunItem extends infer T ? (T extends RunItem ? Omit<T, "id"> : never) : never;

export type RunChoice = { id: ChoiceId; recommended: string };
export type RunMode = "build" | "guide";

/** A round in the ring, judged: the same shape the server's test stage sends. */
export type RingOutcome =
  | { ok: true; results: TestResult[]; passed: boolean; safety: SafetyReport }
  | { ok: false; reason: RunErrorReason };

/**
 * How fast the AI builds, set by the student on the pace meter: 1 is slowest, 5 is as fast as the
 * changes arrive. `gapMs` is the least time between two changes, so each part and wire can be
 * watched going in; `motion` slows the buddy's own movement in 3D (lib/canvas3d/assembly.ts).
 * At full speed (1) a part takes 0.8 to 1.2 s and a wire 0.5 to 1.2 s, so every gap but the last
 * is longer than the job it waits for.
 */
const PACES = [
  { gapMs: 4000, motion: 0.35 },
  { gapMs: 2800, motion: 0.5 },
  { gapMs: 1900, motion: 0.65 },
  { gapMs: 1000, motion: 1 },
  { gapMs: 0, motion: 1 },
] as const;
export const PACE_MIN = 1;
export const PACE_MAX = PACES.length;
const PACE_DEFAULT = 3;
const PACE_KEY = "cirkit:pace";
/** A reason being read aloud holds the next change back for this long at most. */
const MOST_TALK_MS = 12_000;

const paceOf = (pace: number) => PACES[Math.min(PACE_MAX, Math.max(PACE_MIN, pace)) - 1]!;
/** How much of its full speed the buddy moves at, for a pace. */
export const paceMotion = (pace: number): number => paceOf(pace).motion;

function savedPace(): number {
  if (typeof window === "undefined") return PACE_DEFAULT;
  try {
    const n = Number(window.localStorage.getItem(PACE_KEY));
    return Number.isInteger(n) && n >= PACE_MIN && n <= PACE_MAX ? n : PACE_DEFAULT;
  } catch {
    return PACE_DEFAULT;
  }
}

type Hooks = {
  /** A sensor's starting slider value, so a part the AI adds can be tried at once. */
  sensorInitial: (part: string) => number | undefined;
  /** Called before the AI changes the lab (stops a running simulation). */
  beforeChange: () => void;
  /** A ring build's test: the lab opens the ring, plays one round and judges it. */
  ringTest?: (tests: PlanTest[]) => Promise<RingOutcome>;
};

type RunState = {
  /** The lab this run belongs to (a project's slug), so another project never shows it. */
  where: string | null;
  idea: string | null;
  /** What the student asked to change in the plan (the plan page) or in the circuit, or null. */
  change: string | null;
  locale: "en" | "ur";
  mode: RunMode;
  plan: Plan | null;
  /** Guide me: the AI's steps for the student, kept open as a checklist (not in the timeline). */
  hints: string[];
  /** The stage being streamed, or null when the run is waiting or finished. */
  running: RunStage | null;
  attempt: number;
  choice: RunChoice | null;
  error: { reason: RunErrorReason; stage: RunStage } | null;
  items: RunItem[];
  /** The lab before each AI stage that changed it, newest last. */
  snapshots: LabState[];
  /** The student is fixing it themselves: show "Test again". */
  looking: boolean;
  finished: boolean;
  /** The building speed, PACE_MIN (slow) to PACE_MAX (fast). Kept across runs and visits. */
  pace: number;

  connect(hooks: Hooks): void;
  setPace(pace: number): void;
  /** `change`: a change to the plan the student already asked for (carried over from the plan page). */
  start(idea: string, locale: "en" | "ur", change?: string): void;
  /** Asks for a new plan with a change. The plan shown stays until the new one arrives. */
  revise(change: string): void;
  /**
   * A question about, or a change to, the circuit that is in the lab `where` now. The AI is sent
   * the circuit and the code as they are at that moment. `title` names the project for it.
   */
  improve(ask: string, locale: "en" | "ur", where: string, title: string): void;
  choose(option: string): void;
  testAgain(): void;
  undo(): void;
  retry(): void;
  reset(): void;
};

let hooks: Hooks = { sensorInitial: () => undefined, beforeChange: () => {} };
let controller: AbortController | null = null;
let nextId = 1;

const initial = {
  where: null,
  idea: null,
  change: null,
  plan: null,
  hints: [],
  running: null,
  attempt: 0,
  choice: null,
  error: null,
  items: [],
  snapshots: [],
  looking: false,
  finished: false,
} satisfies Partial<RunState>;

export const useAgentRun = create<RunState>()((set, get) => {
  const add = (item: NewItem) =>
    set((s) => ({ items: [...s.items, { ...item, id: nextId++ } as RunItem] }));
  const note = (n: RunNote) => add({ kind: "note", note: n });

  const lab = (): LabState => {
    const w = useWorkspace.getState();
    return { netlist: w.netlist, code: w.code };
  };

  const restore = (state: LabState) => {
    hooks.beforeChange();
    const w = useWorkspace.getState();
    w.replaceNetlist(state.netlist);
    w.setCode(state.code);
  };

  /** True when the lab on the screen is no longer the one this run was started in. */
  const strayed = () => {
    const where = get().where;
    return where !== null && useWorkspace.getState().loadedFor !== where;
  };

  /** One AI change on the canvas. The first one in a stage saves an undo point. */
  const applyChange = (event: Extract<AgentEvent, { type: "lab" }>, snapshotTaken: boolean) => {
    const before = lab();
    if (!snapshotTaken) set((s) => ({ snapshots: [...s.snapshots, before] }));
    hooks.beforeChange();
    const after = applyLabChange(before, event.change);
    const w = useWorkspace.getState();
    if (after.netlist !== before.netlist) w.replaceNetlist(after.netlist);
    if (after.code !== before.code) w.setCode(after.code);
    if (event.change.op === "addPart") {
      const value = hooks.sensorInitial(event.change.component.part);
      if (value !== undefined) w.setSensorValue(event.change.component.id, value);
    }
    add({ kind: "lab", text: event.reason });
  };

  /**
   * Time to watch a change and hear why, before the next one: the pace's gap (or a share of it),
   * and then until the helper has stopped talking, if its voice is on. The pace is read again
   * all the way through, so moving the meter works at once. At the fastest pace there is no wait.
   */
  const watch = async (signal: AbortSignal, share = 1) => {
    const began = Date.now();
    for (;;) {
      if (signal.aborted) return;
      const { gapMs } = paceOf(get().pace);
      if (gapMs === 0) return;
      const waited = Date.now() - began;
      const enough = gapMs * share;
      const talking = useVoice.getState().talking && waited < enough + MOST_TALK_MS;
      if (waited >= enough && !talking) return;
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  };

  const onTest = (results: TestResult[], passed: boolean, safety?: SafetyReport) => {
    add({ kind: "test", results, passed, safety });
    const { attempt, looking, mode } = get();
    if (passed) {
      // Every test passed: the lab cheers.
      cheer();
      // With attempt > 0 the AI fixed it: the server asks the student to check the fix.
      if (attempt === 0) {
        note(looking ? "youFixed" : mode === "guide" ? "youBuilt" : "allPassed");
        set({ finished: true, looking: false });
      }
    } else if (mode === "guide") {
      // Guide me: no AI fix. The checks say what is wrong; the student fixes it and tests again.
      note("notYet");
      set({ looking: true });
    } else if (attempt >= MAX_FIX_ATTEMPTS) {
      note("mentor");
      set({ looking: true });
    }
  };

  /**
   * The test of a robot built for the ring. No request to the server: the round is played here,
   * where the student can watch it, and judged by code (lib/arena/builds.ts). What follows is
   * what the server's test stage does: ask about a fix, or about the AI's fix that worked.
   */
  async function ringTest(tests: PlanTest[]) {
    controller?.abort();
    const ctrl = new AbortController();
    controller = ctrl;
    set({ running: "test", choice: null, error: null });
    const outcome: RingOutcome = (await hooks.ringTest?.(tests)) ?? {
      ok: false,
      reason: "invalid",
    };
    if (controller !== ctrl) return;
    controller = null;
    if (!outcome.ok) {
      set({ running: null, error: { reason: outcome.reason, stage: "test" } });
      return;
    }
    onTest(outcome.results, outcome.passed, outcome.safety);
    const { mode, attempt } = get();
    if (mode === "build") {
      if (outcome.passed && attempt > 0)
        set({ choice: { id: "approveFix", recommended: "approve" } });
      if (!outcome.passed && attempt < MAX_FIX_ATTEMPTS)
        set({ choice: { id: "helpFind", recommended: "aiFix" } });
    }
    set({ running: null });
  }

  async function run(stage: RunStage) {
    const s = get();
    if (!s.idea) return;
    if (stage === "test" && s.plan && isRingBuild(s.plan.basedOn)) return ringTest(s.plan.tests);
    controller?.abort();
    const ctrl = new AbortController();
    controller = ctrl;
    set({ running: stage, choice: null, error: null });

    const { netlist, code } = lab();
    let next: RunStage | null = null;
    let snapshotTaken = false;
    let failed = false;
    let ended = false;

    try {
      const response = await fetch("/api/agents/run", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          stage,
          idea: s.idea,
          change: stage === "plan" || stage === "improve" ? (s.change ?? undefined) : undefined,
          locale: s.locale,
          mode: s.mode,
          plan: s.plan,
          netlist,
          code,
          attempt: s.attempt,
        }),
        signal: ctrl.signal,
      });
      if (!response.ok || !response.body) {
        set({ error: { reason: response.status >= 500 ? "offline" : "invalid", stage } });
        failed = true;
      } else {
        for await (const event of readEvents(response.body)) {
          if (ctrl.signal.aborted) return;
          // The student opened another project: this run's changes belong to the one it was
          // started in, never to the circuit that is on the bench now.
          if (strayed()) {
            ctrl.abort();
            set({ running: null });
            return;
          }
          switch (event.type) {
            case "say":
              if (stage === "guide") set((st) => ({ hints: [...st.hints, event.text] }));
              else {
                add({ kind: "say", agent: event.agent, tone: event.tone, text: event.text });
                await watch(ctrl.signal, 0.5);
              }
              break;
            case "plan":
              set({ plan: event.plan });
              break;
            case "lab":
              applyChange(event, snapshotTaken);
              snapshotTaken = true;
              await watch(ctrl.signal);
              break;
            case "test":
              onTest(event.results, event.passed, event.safety);
              break;
            case "choice":
              set({ choice: { id: event.id, recommended: event.recommended } });
              break;
            case "error":
              set({ error: { reason: event.reason, stage } });
              failed = true;
              ended = true;
              break;
            case "done":
              ended = true;
              set({ attempt: event.attempt });
              next = event.next;
              break;
          }
        }
        // The answer stopped half way (the server ran out of time, or the connection dropped):
        // say so, or the helper would just go quiet.
        if (!ended) {
          set({ error: { reason: "offline", stage } });
          failed = true;
        }
      }
    } catch {
      if (ctrl.signal.aborted) return;
      set({ error: { reason: "offline", stage } });
      failed = true;
    }

    if (controller !== ctrl) return;
    controller = null;
    set({ running: null });
    if (next && !failed && !get().choice) void run(next);
  }

  return {
    ...initial,
    locale: "en",
    mode: "build",
    pace: savedPace(),

    connect: (h) => {
      hooks = h;
    },

    setPace: (pace) => {
      const next = Math.min(PACE_MAX, Math.max(PACE_MIN, Math.round(pace)));
      set({ pace: next });
      try {
        window.localStorage.setItem(PACE_KEY, String(next));
      } catch {
        // Storage is off (private window): the pace still holds for this visit.
      }
    },

    start: (idea, locale, change) => {
      controller?.abort();
      controller = null;
      set({
        ...initial,
        where: NEW_SLUG,
        idea: idea.trim(),
        change: change?.trim() || null,
        locale,
        mode: "build",
      });
      void run("plan");
    },

    improve: (ask, locale, where, title) => {
      const text = ask.trim().slice(0, 300);
      if (text.length < 3 || get().running) return;
      // Another project's run (or none): this lab starts its own. The same lab keeps its
      // timeline and its undo points, so one request builds on the last.
      if (get().where !== where) {
        controller?.abort();
        controller = null;
        const name = title.trim().slice(0, 300);
        set({ ...initial, where, idea: name.length >= 3 ? name : text, mode: "build" });
      }
      set({ change: text, locale, error: null, choice: null, finished: false, looking: false });
      add({ kind: "ask", text });
      void run("improve");
    },

    revise: (change) => {
      const text = change.trim();
      if (!get().idea || text.length < 3) return;
      // The planner's earlier lines go: its new ones belong to the new plan.
      set({ change: text.slice(0, 300), items: [] });
      void run("plan");
    },

    choose: (option) => {
      const { choice } = get();
      if (!choice) return;
      set({ choice: null });
      switch (`${choice.id}.${option}`) {
        case "approvePlan.build":
          set({ mode: "build" });
          return void run("parts");
        case "approvePlan.guide":
          set({ mode: "guide" });
          return void run("guide");
        case "approvePlan.changeIdea":
          return get().reset();
        case "helpFind.aiFix":
          return void run("fix");
        case "helpFind.iLook":
          note("youLook");
          return set({ looking: true });
        case "approveFix.approve":
          note("aiFixed");
          return set({ finished: true, looking: false });
        case "approveFix.undo":
          get().undo();
          return set({ looking: true });
        case "testMine.test":
          return void run("test");
      }
    },

    testAgain: () => {
      if (get().running) return;
      void run("test");
    },

    undo: () => {
      const { snapshots, running } = get();
      const last = snapshots.at(-1);
      if (!last || running) return;
      restore(last);
      set({ snapshots: snapshots.slice(0, -1), finished: false });
      note("undone");
    },

    retry: () => {
      const { error } = get();
      if (error) void run(error.stage);
    },

    reset: () => {
      controller?.abort();
      controller = null;
      set({ ...initial, mode: "build" });
    },
  };
});

/** Server-Sent Events from a fetch body: one JSON object per `data:` line. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AgentEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let end: number;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      for (const line of chunk.split("\n")) {
        if (!line.startsWith("data:")) continue;
        try {
          const event: unknown = JSON.parse(line.slice(5));
          if (isEvent(event)) yield event;
        } catch {
          // A broken line is skipped; the stream's own error or done event still arrives.
        }
      }
    }
  }
}

function isEvent(value: unknown): value is AgentEvent {
  return typeof value === "object" && value !== null && "type" in value;
}
