// The first-circuit bench is not handed over ready-made: the buddy assembles it, one part and one
// wire at a time, and says what each one is for. Then the student closes the switch themselves.
// Each step is the whole bench as it stands after that step, so the lab only has to show it; in
// 3D the buddy carries each new part in and lays each new wire (lib/canvas3d/assembly.ts).
// Plain data, Zod-free. The words are `bench.build.*` in the message files.
import type { Netlist } from "@/lib/netlist/schema";
import { BENCH_STARTER } from "./starter";

export type BuildKey =
  "hello" | "cell" | "bulb" | "switch" | "wire1" | "wire2" | "wire3" | "yourTurn";

/** The bench with these parts and the first `wires` wires of the finished circuit. */
const stage = (parts: readonly string[], wires: number): Netlist => ({
  ...BENCH_STARTER,
  components: BENCH_STARTER.components.filter((c) => parts.includes(c.id)),
  wires: BENCH_STARTER.wires.slice(0, wires),
});

const ALL = ["cell1", "bulb1", "switch1"];

/** In order. The last step changes nothing: it hands the switch to the student. */
export const BENCH_BUILD: readonly { key: BuildKey; netlist: Netlist }[] = [
  { key: "hello", netlist: stage([], 0) },
  { key: "cell", netlist: stage(["cell1"], 0) },
  { key: "bulb", netlist: stage(["cell1", "bulb1"], 0) },
  { key: "switch", netlist: stage(ALL, 0) },
  { key: "wire1", netlist: stage(ALL, 1) },
  { key: "wire2", netlist: stage(ALL, 2) },
  { key: "wire3", netlist: BENCH_STARTER },
  { key: "yourTurn", netlist: BENCH_STARTER },
];

/** Where the device remembers that the buddy has built the bench once. */
export const BUILT_KEY = "cirkit:built:first-circuit";

/** Time to watch a step and read its line, before the next one. */
export const BUILD_STEP_MS = 3200;
/** A line being read aloud holds the next step back for this long at most. */
export const BUILD_TALK_MS = 12_000;
