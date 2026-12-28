// What each part of the first-circuit bench shows, in the same shape the Uno lab uses for its
// LEDs and fans, so the 2D canvas, the 3D lab and the diagram draw both the same way.
import type { OutputState } from "@/lib/workspace/circuit";
import type { BenchState } from "./solve";

export function benchOutputs(state: BenchState): Record<string, OutputState> {
  const out: Record<string, OutputState> = {};
  for (const [id, p] of Object.entries(state.parts)) {
    if (p.kind === "bulb") {
      // A bulb about to burn out flashes at full light first.
      const brightness = p.blown ? 0 : p.over ? 1 : p.brightness;
      out[id] = brightness > 0.02 ? { kind: "led", brightness } : { kind: "idle" };
    } else if (p.kind === "motor") {
      out[id] = Math.abs(p.speed) > 0.08 ? { kind: "fan", speed: p.speed } : { kind: "idle" };
    } else if (p.kind === "magnet") {
      out[id] = p.pull > 0.1 ? { kind: "magnet", pull: p.pull } : { kind: "idle" };
    } else if (p.kind === "voltmeter") {
      out[id] = { kind: "reading", unit: "V", value: p.volts };
    } else if (p.kind === "ammeter") {
      out[id] = { kind: "reading", unit: "A", value: p.amps };
    } else if (p.kind === "cell") {
      out[id] = p.hot ? { kind: "hot" } : { kind: "idle" };
    } else {
      out[id] = { kind: "idle" };
    }
  }
  return out;
}

type Reading = Extract<OutputState, { kind: "reading" }>;

/** The end of each meter's scale, as printed on its drawing: 5 V and 1 A. */
export const METER_FULL = { V: 5, A: 1 } as const;

/**
 * Where a meter's needle points: 0 is the left end of its scale, 1 the right end. It stops just
 * past either end, as a real needle does against its pin: below zero when the ends are swapped,
 * past full when there is more than the scale shows.
 */
export const needleShare = (o: Reading): number =>
  Math.max(-0.06, Math.min(1.06, o.value / METER_FULL[o.unit]));

/**
 * "1.42 V", "0.18 A": the number in a meter's window. A small current is given in milliamps
 * ("12.5 mA", a thousandth of an amp each), as a real meter's low range does: an LED's few
 * hundredths of an amp would otherwise read "0.01 A".
 */
export function readingText(o: Reading): string {
  const small = o.unit === "A" && Math.abs(o.value) < 0.1 && Math.abs(o.value) >= 0.0005;
  if (small) return `${(o.value * 1000).toFixed(1)} mA`;
  const value = Math.abs(o.value) < 0.005 ? 0 : o.value;
  return `${value.toFixed(2)} ${o.unit}`;
}
