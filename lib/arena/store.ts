// The arena's state on the page: the program being edited, what the worker last said the world
// looks like, and what the chips printed. One arena is open at a time, so one store is enough.
import { create } from "zustand";
import type { CompileDiagnostic } from "@/lib/compile/schema";
import type { Machine } from "./machines";
import type { ArenaFrame, DroneFrame, SumoFrame } from "./protocol";

export type ArenaStatus = "idle" | "compiling" | "running";
export type ArenaProblem =
  | { kind: "compile"; diagnostics: CompileDiagnostic[] }
  | { kind: "offline" }
  | { kind: "busy" }
  | { kind: "crash"; message: string };

/** Keep the serial monitor light on slow phones. */
const SERIAL_MAX_CHARS = 4000;

type ArenaState = {
  /** The machine the code belongs to: null until its page has put the starting program in. */
  machine: Machine | null;
  code: string;
  status: ArenaStatus;
  problem: ArenaProblem | null;
  world: SumoFrame | DroneFrame | null;
  timeMs: number;
  speedPct: number;
  /** What the student's own chip printed with Serial. */
  serial: string;
  /** The worker has said the run is going: only then can a frame say it has ended by itself. */
  live: boolean;
  /** Goes up by one for every run: lets a watcher tell a new run from the last one. */
  runs: number;

  setCode(code: string): void;
  setStatus(status: ArenaStatus): void;
  setProblem(problem: ArenaProblem | null): void;
  /** A new run is starting: forget the last one's world and printing. */
  begin(): void;
  applyFrame(frame: ArenaFrame): void;
  reset(machine: Machine, code: string): void;
};

export const useArena = create<ArenaState>((set) => ({
  machine: null,
  code: "",
  status: "idle",
  problem: null,
  world: null,
  timeMs: 0,
  speedPct: 0,
  serial: "",
  live: false,
  runs: 0,

  setCode: (code) => set({ code }),
  setStatus: (status) => set({ status }),
  setProblem: (problem) => set({ problem }),
  begin: () => set((s) => ({ world: null, serial: "", timeMs: 0, live: false, runs: s.runs + 1 })),
  applyFrame: (frame) =>
    set((s) => {
      // Left over from the run before this one.
      if (frame.run !== s.runs) return s;
      const printed = frame.serial[0] ?? "";
      return {
        world: frame.world,
        timeMs: frame.timeMs,
        speedPct: frame.speedPct,
        serial: printed ? (s.serial + printed).slice(-SERIAL_MAX_CHARS) : s.serial,
        live: frame.running,
        // The match ended by itself: the worker stopped, so the page is idle again. (The frame
        // that answers "load" also says "not running", before the run has begun: not an end.)
        status: s.status === "running" && s.live && !frame.running ? "idle" : s.status,
      };
    }),
  reset: (machine, code) =>
    set({
      machine,
      code,
      status: "idle",
      problem: null,
      world: null,
      timeMs: 0,
      speedPct: 0,
      serial: "",
      live: false,
    }),
}));
