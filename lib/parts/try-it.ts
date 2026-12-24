import type { TryIt } from "./schema";

type AnalogTryIt = Extract<TryIt, { kind: "analog" }>;
type AnalogRange = AnalogTryIt["ranges"][number];

/** The range a value falls in. Values above the last bound count as the last range. */
export function rangeFor(tryIt: AnalogTryIt, value: number): AnalogRange {
  const sorted = [...tryIt.ranges].sort((a, b) => a.max - b.max);
  const found = sorted.find((r) => value <= r.max) ?? sorted[sorted.length - 1];
  if (!found) throw new Error("Try-it config has no ranges");
  return found;
}

/** Typical red/green LED forward voltage. */
export const LED_FORWARD_VOLTAGE = 2;

/** Current through an LED + series resistor on a 5 V pin: I = (V − Vf) / R, in mA. */
export function ledCurrentMa(ohms: number, supplyV = 5, forwardV = LED_FORWARD_VOLTAGE): number {
  if (ohms <= 0) return Infinity;
  return ((supplyV - forwardV) / ohms) * 1000;
}

export type CurrentVerdict = "too-dim" | "safe" | "warn" | "block";

/**
 * Matches the safety rules in the brief: ≤ 20 mA is fine, above 20 mA warn, above 40 mA block.
 * Below ~1 mA a standard LED is too dim to notice.
 */
export function currentVerdict(ma: number): CurrentVerdict {
  if (ma > 40) return "block";
  if (ma > 20) return "warn";
  if (ma < 1) return "too-dim";
  return "safe";
}

/** "10000" → "10 kΩ", "220" → "220 Ω". */
export function formatOhms(ohms: number): string {
  if (ohms >= 1000) return `${Number((ohms / 1000).toFixed(1))} kΩ`;
  return `${ohms} Ω`;
}
