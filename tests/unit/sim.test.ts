import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { computeBindings, type PartLookup } from "@/lib/netlist/bindings";
import type { Netlist } from "@/lib/netlist/schema";
import { getPart } from "@/lib/parts";
import { getStarterProject } from "@/lib/projects";
import { UnoSimulator } from "@/lib/sim/core";
import { FLASH_BYTES, parseIntelHex } from "@/lib/sim/hex";
import { adcChannel, pinName, portBit } from "@/lib/sim/pins";
import { runScenario } from "@/lib/sim/scenarios";

/** Simulating both scenarios takes seconds, and more on a busy machine. */
const SIM_TIMEOUT = 30_000;

const HEX = readFileSync(join(process.cwd(), "fixtures/hex/thirsty-plant-alarm.hex"), "utf8");
const project = getStarterProject("thirsty-plant-alarm")!;
const [wet, dry] = project.testScenarios;
const lookup: PartLookup = (slug) => getPart(slug);

function circuitWithLedOn(pin: string): Netlist {
  const n = structuredClone(project.referenceCircuit!);
  for (const w of n.wires) {
    if (w.from.c === "uno" && w.from.pin === "D8" && w.to.c === "led1") w.from.pin = pin;
  }
  return n;
}

describe("Intel HEX", () => {
  it("loads the compiled program", () => {
    const flash = parseIntelHex(HEX);
    expect(flash.length).toBe(FLASH_BYTES);
    // An AVR program starts with a jump (the reset vector), never blank flash.
    expect(flash[0] !== 0 || flash[1] !== 0).toBe(true);
  });

  it("rejects a bad checksum", () => {
    expect(() => parseIntelHex(":0100000000FE\n")).toThrow(/checksum/);
  });

  it("rejects a program bigger than the Uno", () => {
    // Extended address 0x10000, far past the Uno's 32 KB of flash.
    expect(() => parseIntelHex(":020000040001F9\n:01000000AA55\n")).toThrow(/too big/);
  });
});

describe("pin mapping", () => {
  it("maps Uno pins to ports both ways", () => {
    expect(portBit("D3")).toEqual({ port: "D", bit: 3 });
    expect(portBit("D8")).toEqual({ port: "B", bit: 0 });
    expect(portBit("A0")).toEqual({ port: "C", bit: 0 });
    expect(portBit("D14")).toBeNull();
    expect(portBit("5V")).toBeNull();
    expect(pinName("B", 5)).toBe("D13");
    expect(pinName("B", 6)).toBeNull();
    expect(adcChannel("A5")).toBe(5);
    expect(adcChannel("D5")).toBeNull();
  });
});

describe("UnoSimulator", () => {
  it("runs in real simulated time and reads the sensor value", () => {
    const sim = new UnoSimulator(HEX);
    sim.setAnalog("A0", 600);
    // tone(BUZZER, 1000, 200) plays for the first 200 ms of each second.
    sim.runFor(100);
    expect(sim.timeMs).toBeGreaterThanOrEqual(100);
    expect(sim.pinLevel("D8")).toBe("HIGH");
    expect(sim.toneHz("D9")).toBeGreaterThan(0);
  });

  it("captures Serial output", () => {
    const sim = new UnoSimulator(HEX);
    sim.setAnalog("A0", 350);
    sim.runFor(1500);
    expect(sim.serial).toMatch(/350/);
  });
});

describe("scenarios, code only", () => {
  it("Wet soil passes: LED off, buzzer silent", () => {
    const r = runScenario(HEX, wet!);
    expect(r.checks).toEqual([
      expect.objectContaining({ pin: "D8", actual: "LOW", passed: true }),
      expect.objectContaining({ pin: "D9", actual: "silent", passed: true }),
    ]);
    expect(r.passed).toBe(true);
  });

  it("Dry soil passes: LED on, buzzer sounds", () => {
    const r = runScenario(HEX, dry!);
    expect(r.passed).toBe(true);
  });

  it("fails when the expectation is wrong", () => {
    const r = runScenario(HEX, { ...dry!, inputs: { A0: 350 } });
    expect(r.passed).toBe(false);
    expect(r.checks.find((c) => c.pin === "D8")?.actual).toBe("LOW");
  });
});

describe("scenarios, with the circuit", () => {
  it(
    "reference circuit passes both scenarios",
    () => {
      const bindings = computeBindings(project.referenceCircuit!, lookup);
      expect(runScenario(HEX, wet!, { bindings }).passed).toBe(true);
      expect(runScenario(HEX, dry!, { bindings }).passed).toBe(true);
    },
    SIM_TIMEOUT,
  );

  it("D7 miswire: the LED stays dark when the soil is dry", () => {
    const bindings = computeBindings(circuitWithLedOn("D7"), lookup);
    const r = runScenario(HEX, dry!, { bindings });
    const led = r.checks.find((c) => c.pin === "D8")!;
    expect(led.passed).toBe(false);
    expect(led.actual).toBe("LOW");
    expect(led.note).toMatch(/led1 is on D7/);
    // The buzzer is still wired right, so it still sounds.
    expect(r.checks.find((c) => c.pin === "D9")?.passed).toBe(true);
  });

  it("a sensor with no power reads 0, so the dry alarm never starts", () => {
    const n = structuredClone(project.referenceCircuit!);
    n.wires = n.wires.filter(
      (w) =>
        !(w.to.c === "soil1" && w.to.pin === "VCC") &&
        !(w.from.c === "soil1" && w.from.pin === "VCC"),
    );
    const bindings = computeBindings(n, lookup);
    expect(runScenario(HEX, dry!, { bindings }).passed).toBe(false);
  });
});
