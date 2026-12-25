// Runs test scenarios (brief §5) against a compiled program, headless. Zod-free and
// environment-free: used by unit tests now, the M4 Test agent and /api/simulate later.
import { primarySignal, type Binding } from "@/lib/netlist/bindings";
import type { TestScenario } from "@/lib/projects/schema";
import { UnoSimulator } from "./core";

type Expectation = TestScenario["expect"][string];

/** Parts whose state a scenario can observe. */
// A fan module is judged on its first input (INA): HIGH there, with INB at ground, turns it.
const OUTPUT_MODELS = new Set(["led", "buzzer", "relay", "servo", "fan"]);
const SENSOR_MODELS = new Set(["analog-sensor", "potentiometer"]);

export type ScenarioCheck = {
  pin: string;
  expected: Expectation;
  actual: Expectation;
  passed: boolean;
  /** Circuit mode only: the parts wired to this pin. */
  parts?: string[];
  /** Plain-language reason when it fails, for the Test agent and the student. */
  note?: string;
};

export type ScenarioResult = {
  name: string;
  passed: boolean;
  checks: ScenarioCheck[];
  serial: string;
  simulatedMs: number;
};

export type ScenarioOptions = {
  /**
   * Circuit mode: judge expectations by the parts actually wired to each pin, and feed
   * inputs only to sensors that are wired, powered and grounded. Without bindings,
   * expectations are judged on the chip's pins alone (code only).
   */
  bindings?: Binding[];
  /** Slice length for sampling tone detection, in simulated ms. */
  sampleMs?: number;
};

export function runScenario(
  hex: string,
  scenario: TestScenario,
  opts: ScenarioOptions = {},
): ScenarioResult {
  const { bindings, sampleMs = 5 } = opts;
  const sim = new UnoSimulator(hex);

  // Inputs: in circuit mode an analog pin only sees a value if a working sensor is on it.
  for (const [pin, value] of Object.entries(scenario.inputs)) {
    if (!bindings) {
      sim.setAnalog(pin, value);
      continue;
    }
    const sensorOk = bindings.some(
      (b) =>
        SENSOR_MODELS.has(b.simModel) &&
        primarySignal(b)?.boardPin === pin &&
        b.powered &&
        b.grounded,
    );
    sim.setAnalog(pin, sensorOk ? value : 0);
  }

  const pins = Object.keys(scenario.expect);
  const toneSeen = new Map(pins.map((p) => [p, false]));
  for (let t = 0; t < scenario.runMs; t += sampleMs) {
    sim.runFor(Math.min(sampleMs, scenario.runMs - t));
    for (const p of pins) if (sim.toneHz(p) > 0) toneSeen.set(p, true);
  }

  const checks = pins.map((pin): ScenarioCheck => {
    const expected = scenario.expect[pin]!;
    const level = sim.pinLevel(pin);
    const tone = toneSeen.get(pin) ?? false;
    const wantsTone = expected === "tone" || expected === "silent";

    let actual: Expectation = wantsTone
      ? tone
        ? "tone"
        : "silent"
      : level === "HIGH"
        ? "HIGH"
        : "LOW";
    let parts: string[] | undefined;
    let note: string | undefined;

    if (bindings) {
      const wired = bindings.filter(
        (b) => OUTPUT_MODELS.has(b.simModel) && primarySignal(b)?.boardPin === pin,
      );
      parts = wired.map((b) => b.componentId);
      const working = wired.filter((b) => b.grounded && b.powered);
      if (wired.length === 0) {
        actual = wantsTone ? "silent" : "LOW";
        const elsewhere = bindings
          .filter((b) => OUTPUT_MODELS.has(b.simModel) && primarySignal(b)?.boardPin)
          .map((b) => `${b.componentId} is on ${primarySignal(b)!.boardPin}`);
        note = `No part is connected to ${pin}${elsewhere.length ? ` (${elsewhere.join(", ")})` : ""}.`;
      } else if (working.length === 0) {
        actual = wantsTone ? "silent" : "LOW";
        note = `${parts.join(", ")} on ${pin} is not connected to GND, so it cannot work.`;
      }
    }

    const passed = actual === expected;
    return { pin, expected, actual, passed, parts, note: passed ? undefined : note };
  });

  return {
    name: scenario.name,
    passed: checks.every((c) => c.passed),
    checks,
    serial: sim.serial,
    simulatedMs: sim.timeMs,
  };
}
