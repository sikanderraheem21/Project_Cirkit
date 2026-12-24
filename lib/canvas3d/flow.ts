// Which wires carry current to a lit LED or a sounding buzzer, and which way it runs.
// Pure and Zod-free (no three.js, no DOM): the 3D lab draws moving dots from it.
import { layoutFor } from "@/lib/canvas/layout";
import { BOARD_ID, isGroundPin, pinKey } from "@/lib/netlist/graph";
import type { Netlist } from "@/lib/netlist/schema";

type Step = { to: string; wire: number; forward: boolean };

const BOARD_PREFIX = `${BOARD_ID}.`;

/**
 * For each wire on the path board pin → part → GND of every active part: 1 if the current runs
 * from the wire's `from` end to its `to` end, -1 if it runs the other way.
 *
 * The path goes through wires and resistors only, and stops at the board, so a part with no way
 * to ground shows no flow: the same rule the simulator uses to decide that an LED stays dark.
 */
export function currentFlow(
  netlist: Netlist,
  isResistor: (part: string) => boolean,
  active: ReadonlySet<string>,
): Map<number, 1 | -1> {
  const steps = new Map<string, Step[]>();
  const link = (a: string, b: string, wire: number) => {
    steps.set(a, [...(steps.get(a) ?? []), { to: b, wire, forward: true }]);
    steps.set(b, [...(steps.get(b) ?? []), { to: a, wire, forward: false }]);
  };
  netlist.wires.forEach((w, index) => link(pinKey(w.from), pinKey(w.to), index));
  for (const c of netlist.components) {
    if (!isResistor(c.part)) continue;
    const [a, b] = Object.keys(layoutFor(c.part)?.pins ?? {});
    if (a && b) link(`${c.id}.${a}`, `${c.id}.${b}`, -1); // -1: through the resistor, not a wire
  }

  /** Shortest way from a part's pin to a board pin the caller accepts, as the steps taken. */
  const walk = (start: string, accepts: (boardPin: string) => boolean): Step[] | null => {
    const cameBy = new Map<string, { from: string; step: Step } | null>([[start, null]]);
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i]!;
      if (at.startsWith(BOARD_PREFIX)) {
        if (!accepts(at.slice(BOARD_PREFIX.length))) continue;
        const path: Step[] = [];
        for (let back = cameBy.get(at); back; back = cameBy.get(back.from)) path.push(back.step);
        return path;
      }
      for (const step of steps.get(at) ?? []) {
        if (cameBy.has(step.to)) continue;
        cameBy.set(step.to, { from: at, step });
        queue.push(step.to);
      }
    }
    return null;
  };

  const flow = new Map<number, 1 | -1>();
  for (const c of netlist.components) {
    if (!active.has(c.id)) continue;
    const [p, q] = Object.keys(layoutFor(c.part)?.pins ?? {});
    if (!p || !q) continue;
    // One leg must reach GND and the other a pin that drives it; try both ways round.
    for (const [groundLeg, drivenLeg] of [
      [q, p],
      [p, q],
    ] as const) {
      const out = walk(`${c.id}.${groundLeg}`, isGroundPin);
      const into = walk(`${c.id}.${drivenLeg}`, (pin) => !isGroundPin(pin));
      if (!out || !into) continue;
      // Both walks start at the part. Current leaves along `out` and arrives against `into`.
      for (const s of out) if (s.wire >= 0) flow.set(s.wire, s.forward ? 1 : -1);
      for (const s of into) if (s.wire >= 0) flow.set(s.wire, s.forward ? -1 : 1);
      break;
    }
  }
  return flow;
}
