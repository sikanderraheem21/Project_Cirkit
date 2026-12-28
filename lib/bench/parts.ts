// The first-circuit bench: a lab with no Uno and no code, for the first circuits of class 5 and 6
// science (a cell, a bulb, a switch, a fuse). Plain constants, Zod-free: client code imports them.

/** The lab's address: /workspace/first-circuit. */
export const BENCH_SLUG = "first-circuit";

/** The parts this bench offers, in the order a beginner meets them. */
export const BENCH_PARTS = [
  "cell-aa",
  "torch-bulb",
  "switch",
  "fuse",
  "gear-motor-tt",
  "electromagnet",
  "voltmeter",
  "ammeter",
  "coin",
  "pencil",
  "eraser",
] as const;

/**
 * Sim models that only this bench understands. The voltmeter and the ammeter are not here: they
 * work beside the Uno too (lib/workspace/meters.ts).
 * Parts with one stay off the Uno's bench: the pin
 * simulator has no model for them, and the AI helper must not wire a loose cell to an Uno.
 */
export const BENCH_ONLY_MODELS: ReadonlySet<string> = new Set([
  "cell",
  "bulb",
  "switch",
  "fuse",
  "electromagnet",
  "object",
]);

/** The switch as drawn when it is closed (its own drawing shows it open). */
export const SWITCH_CLOSED_IMAGE = "/parts/switch-closed.svg";

/** Where the n-th part added to this bench lands: three to a row, clear of each other. */
export function benchSpot(count: number): { x: number; y: number } {
  return { x: 40 + (count % 3) * 200, y: 40 + (Math.floor(count / 3) % 4) * 150 };
}
