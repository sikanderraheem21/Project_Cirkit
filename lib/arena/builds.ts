// Lab projects that are tested in the arena, not on the chip's pins: the machine the AI and the
// student assemble from parts is put on the sumo ring or flown, driven through its real wiring.
// Zod-free (types only from the agent protocol): the lab's client code imports it.
import type { PlanTest, TestResult } from "@/lib/agents/run-schema";
import type { Machine } from "./machines";
import type { DroneFrame, SumoFrame } from "./protocol";
import type { SumoRules } from "./sumo";

/** `plan.basedOn` of the sumo robot build and of the drone build. */
export const SUMO_BUILD = "sumo-robot";
export const DRONE_BUILD = "drone";

/** Where a build is tested, or null for a project the pin simulator tests. */
export const buildMachine = (basedOn: string | null | undefined): Machine | null =>
  basedOn === SUMO_BUILD ? "sumo" : basedOn === DRONE_BUILD ? "drone" : null;
export const isRingBuild = (basedOn: string | null | undefined): boolean =>
  buildMachine(basedOn) !== null;

/**
 * The lab's test of a robot: one round against Bulldozer, starting side by side. Short enough to
 * watch, and the same every time (the arena's fixed seed), so a fix can be compared with the try
 * before it.
 */
export const RING_TEST: SumoRules = { points: 1, start: 1 };
/**
 * The lab's test of a drone: this many seconds in the air, sticks left alone. Measured on
 * 2026-12-25 with the second drone program: it is level at 0.50 m from 3.5 s on.
 */
export const FLIGHT_TEST_S = 7;

/** The last picture of a test: a finished round, or the end of a test flight. */
export type ArenaResult = SumoFrame | DroneFrame;

const flying = (f: ArenaResult): f is DroneFrame => f.machine === "drone" && !f.crashed;

/** A plan's arena tests, by `scenario.name`: what the last picture must show. */
const CHECKS: Record<string, { passed: (f: ArenaResult) => boolean; note: string }> = {
  "ring-stays": {
    passed: (f) => f.machine === "sumo" && !f.bots[0].out,
    note: "The robot left the ring.",
  },
  "ring-wins": {
    passed: (f) => f.machine === "sumo" && f.winner === 0,
    note: "The robot did not push the rival out of the ring.",
  },
  "fly-up": {
    passed: (f) => flying(f) && f.p[2] >= 0.3,
    note: "The drone is not in the air at the end of the flight.",
  },
  "fly-level": {
    // `tilt` is in degrees. A steady drone leans less than 1; one that is going over, far more.
    passed: (f) => flying(f) && f.tilt < 15,
    note: "The drone did not stay level.",
  },
};

/** Judges a finished test. No AI: it reads where the machines ended up. */
export function judgeRing(frame: ArenaResult, tests: PlanTest[]): TestResult[] {
  return tests.map(({ label, scenario }) => {
    const check = CHECKS[scenario.name];
    const passed = check?.passed(frame) ?? false;
    return {
      label,
      passed,
      checks: [],
      notes: passed ? [] : [check?.note ?? `Unknown arena test "${scenario.name}".`],
    };
  });
}
