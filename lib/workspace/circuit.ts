// What the workspace derives from the circuit: checks to show, the values sensors feed into
// analog pins, and what each output part is doing in the current simulator frame.
// Zod-free and pure: used by client components and unit-tested.
import { primarySignal, type Binding } from "@/lib/netlist/bindings";
import { Circuit, isPowerPin } from "@/lib/netlist/graph";
import type { Netlist } from "@/lib/netlist/schema";
import type { Frame } from "@/lib/sim/protocol";

export type CheckItem =
  | { kind: "short" }
  | { kind: "notPowered"; component: string }
  | { kind: "notGrounded"; component: string }
  | { kind: "loosePin"; component: string; pin: string }
  | { kind: "pinConflict"; component: string; pin: string }
  | { kind: "allGood" };

/** Parts that only pass connections along: nothing to check on their own. */
const PASSIVE_MODELS = new Set(["board", "none", "resistor", "voltmeter", "ammeter"]);
export const SENSOR_MODELS = new Set(["analog-sensor", "potentiometer"]);

/**
 * Live wiring checks for the left panel. This is about whether parts can work at all;
 * electrical safety (missing resistor, too much current, mains) is lib/safety in M5.
 */
export function circuitChecks(netlist: Netlist, bindings: Binding[]): CheckItem[] {
  const items: CheckItem[] = [];
  if (new Circuit(netlist).hasDirectShort()) items.push({ kind: "short" });
  for (const b of bindings) {
    if (PASSIVE_MODELS.has(b.simModel)) continue;
    if (!b.powered) items.push({ kind: "notPowered", component: b.componentId });
    if (!b.grounded) items.push({ kind: "notGrounded", component: b.componentId });
    for (const [pin, s] of Object.entries(b.signals)) {
      if (s.conflict) items.push({ kind: "pinConflict", component: b.componentId, pin });
      else if (!s.boardPin) items.push({ kind: "loosePin", component: b.componentId, pin });
    }
  }
  return items.length ? items : [{ kind: "allGood" }];
}

/** A sensor works only with power, ground and its signal on an analog pin. */
export function workingSensorPin(b: Binding): string | null {
  if (!SENSOR_MODELS.has(b.simModel) || !b.powered || !b.grounded) return null;
  const pin = primarySignal(b)?.boardPin;
  return pin && /^A[0-5]$/.test(pin) ? pin : null;
}

/**
 * The analogRead() value for each analog pin. A pin with no working sensor reads 0
 * (a real floating pin reads noise; 0 makes the mistake easy to see in the serial monitor).
 */
export function analogInputs(
  bindings: Binding[],
  values: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = { A0: 0, A1: 0, A2: 0, A3: 0, A4: 0, A5: 0 };
  const taken = new Set<string>();
  for (const b of bindings) {
    const pin = workingSensorPin(b);
    if (!pin || taken.has(pin)) continue;
    taken.add(pin);
    out[pin] = values[b.componentId] ?? 0;
  }
  return out;
}

export type OutputState =
  | { kind: "led"; brightness: number }
  | { kind: "buzzer"; hz: number }
  /** A fan: how fast it turns, 0 to 1, and which way (−1 to 0 is the other way). */
  | { kind: "fan"; speed: number }
  /** The first-circuit bench (lib/bench): an electromagnet's pull, 0 to 1, and a shorted cell. */
  | { kind: "magnet"; pull: number }
  | { kind: "hot" }
  /** The bench's voltmeter or ammeter: what it reads (below zero when its ends are swapped). */
  | { kind: "reading"; unit: "V" | "A"; value: number }
  | { kind: "idle" };

/**
 * A fan module (L9110 driver): it turns when its two inputs differ, at the speed of the
 * difference, and stops when they are the same. An input that reaches no Uno pin counts as HIGH.
 * Codrey's write-up of the module (read 2026-12-26): both inputs are "hardwired to the positive
 * rail (VCC) ... through a couple of 10KΩ pull-up resistors", and both HIGH "puts the motor in
 * stop mode". Keyestudio KS0168 (read 2026-12-26): analogWrite(INA, 255) with INB LOW turns it
 * one way, the other way round turns it back, and both LOW stops it.
 */
function fanSpeed(b: Binding, frame: Frame): number {
  const level = (pin: "INA" | "INB") => {
    const boardPin = b.signals[pin]?.boardPin;
    if (!boardPin || isPowerPin(boardPin)) return 1;
    return frame.pins[boardPin]?.duty ?? 0;
  };
  return level("INA") - level("INB");
}

/** What each LED, buzzer and fan shows for a simulator frame, judged through the real wiring. */
export function outputStates(
  bindings: Binding[],
  frame: Frame | null,
): Record<string, OutputState> {
  const out: Record<string, OutputState> = {};
  for (const b of bindings) {
    if (b.simModel === "fan") {
      // Its power comes through VCC and GND; without both it stays still.
      const speed = frame && b.powered && b.grounded ? fanSpeed(b, frame) : 0;
      out[b.componentId] = Math.abs(speed) > 0.01 ? { kind: "fan", speed } : { kind: "idle" };
      continue;
    }
    if (b.simModel !== "led" && b.simModel !== "buzzer") continue;
    const pin = primarySignal(b)?.boardPin;
    // The 5V and 3.3V pins are always on while the board runs: as good as a pin held HIGH.
    const snap = !pin
      ? undefined
      : frame && isPowerPin(pin)
        ? { duty: 1, toneHz: 0 }
        : frame?.pins[pin];
    // Current only flows if the other leg reaches ground.
    if (!snap || !b.grounded) {
      out[b.componentId] = { kind: "idle" };
    } else if (b.simModel === "led") {
      out[b.componentId] = { kind: "led", brightness: snap.duty };
    } else {
      out[b.componentId] = snap.toneHz > 0 ? { kind: "buzzer", hz: snap.toneHz } : { kind: "idle" };
    }
  }
  return out;
}
