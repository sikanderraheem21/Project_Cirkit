import { describe, expect, it } from "vitest";
import {
  BOARD_POS,
  LAYOUTS,
  canvasBounds,
  pinDirection,
  pinPoint,
  wirePath,
} from "@/lib/canvas/layout";
import { computeBindings, type PartLookup } from "@/lib/netlist/bindings";
import {
  addComponent,
  addWire,
  defaultWireColor,
  moveComponent,
  nextComponentId,
  parseStoredNetlist,
  removeComponent,
  removeWire,
  setWireColor,
  type PinTypeOf,
} from "@/lib/netlist/edit";
import type { Endpoint, Netlist } from "@/lib/netlist/schema";
import { PARTS, getPart } from "@/lib/parts";
import { getStarterProject } from "@/lib/projects";
import type { Frame, PinSnapshot } from "@/lib/sim/protocol";
import { analogInputs, circuitChecks, outputStates } from "@/lib/workspace/circuit";
import { quietly, UNDO_STEPS, useWorkspace } from "@/lib/workspace/store";
import { glowFor, wireStarts, wireTargets } from "@/lib/workspace/targets";

const lookup: PartLookup = (slug) => getPart(slug);
const reference = (): Netlist =>
  structuredClone(getStarterProject("thirsty-plant-alarm")!.referenceCircuit!);
const typeOf: PinTypeOf = (e) => {
  const c = reference().components.find((k) => k.id === e.c);
  return getPart(c?.part ?? "")?.pins.find((p) => p.id === e.pin)?.type;
};
const KNOWN = new Set(PARTS.map((p) => p.slug));
const end = (c: string, pin: string): Endpoint => ({ c, pin });

function frame(pins: Record<string, Partial<PinSnapshot>>): Frame {
  const full: Record<string, PinSnapshot> = {};
  for (const [k, v] of Object.entries(pins)) full[k] = { level: "LOW", duty: 0, toneHz: 0, ...v };
  return { type: "frame", running: true, timeMs: 100, speedPct: 100, pins: full, serial: "" };
}

describe("undo and redo", () => {
  const empty: Netlist = { board: "arduino-uno", components: [], wires: [] };
  const open = () => {
    useWorkspace.getState().init("test", empty, "", {});
    return useWorkspace.getState();
  };
  const parts = () => useWorkspace.getState().netlist.components.map((c) => c.id);

  it("goes back through changes one at a time and forward again", () => {
    const w = open();
    expect(useWorkspace.getState().past).toEqual([]);
    const led = w.addPart("led-red", { x: 10, y: 10 });
    const res = w.addPart("resistor", { x: 60, y: 10 });
    expect(parts()).toEqual([led, res]);
    w.undo();
    expect(parts()).toEqual([led]);
    w.undo();
    expect(parts()).toEqual([]);
    w.undo(); // nothing left: stays put
    expect(parts()).toEqual([]);
    w.redo();
    w.redo();
    expect(parts()).toEqual([led, res]);
    w.redo();
    expect(parts()).toEqual([led, res]);
  });

  it("forgets what was undone once something new is done", () => {
    const w = open();
    w.addPart("led-red", { x: 10, y: 10 });
    w.undo();
    w.addPart("resistor", { x: 10, y: 10 });
    expect(useWorkspace.getState().future).toEqual([]);
    w.redo();
    expect(useWorkspace.getState().netlist.components.map((c) => c.part)).toEqual(["resistor"]);
  });

  it("takes one drag as one step, and an AI change (the whole circuit replaced) as one too", () => {
    const w = open();
    const led = w.addPart("led-red", { x: 10, y: 10 });
    for (let x = 11; x < 40; x++) w.movePart(led, { x, y: 10 });
    expect(useWorkspace.getState().past).toHaveLength(2);
    w.undo();
    expect(useWorkspace.getState().netlist.components[0]).toMatchObject({ x: 10, y: 10 });
    w.replaceNetlist(empty);
    w.undo();
    expect(parts()).toEqual([led]);
  });

  it("does not make a step of a quiet change, and starts fresh for another project", () => {
    const w = open();
    const led = w.addPart("led-red", { x: 10, y: 10 });
    quietly(() => w.setPartProp(led, "blown", 1));
    expect(useWorkspace.getState().past).toHaveLength(1);
    w.undo();
    expect(parts()).toEqual([]);
    open();
    expect(useWorkspace.getState().past).toEqual([]);
    expect(useWorkspace.getState().future).toEqual([]);
  });

  it("keeps a limit on how far back it remembers", () => {
    const w = open();
    for (let i = 0; i < UNDO_STEPS + 20; i++) w.addPart("resistor", { x: i, y: 0 });
    expect(useWorkspace.getState().past).toHaveLength(UNDO_STEPS);
  });
});

describe("part layouts", () => {
  it("cover every pin of every part that can be placed", () => {
    for (const part of PARTS.filter((p) => p.simModel !== "none")) {
      const l = LAYOUTS[part.slug];
      expect(l, part.slug).toBeDefined();
      for (const pin of part.pins) {
        const p = l!.pins[pin.id];
        expect(p, `${part.slug}.${pin.id}`).toBeDefined();
        // Pins sit on (or just at the edge of) the drawing.
        expect(p![0]).toBeGreaterThanOrEqual(-1);
        expect(p![0]).toBeLessThanOrEqual(l!.w + 1);
        expect(p![1]).toBeGreaterThanOrEqual(-1);
        expect(p![1]).toBeLessThanOrEqual(l!.h + 1);
      }
    }
  });

  it("places board pins relative to the fixed board", () => {
    const n = reference();
    const d8 = pinPoint(n, end("uno", "D8"))!;
    expect(d8.x).toBe(BOARD_POS.x + LAYOUTS["arduino-uno"]!.pins.D8![0]);
    expect(pinPoint(n, end("uno", "NOPE"))).toBeNull();
    expect(pinPoint(n, end("ghost", "A"))).toBeNull();
  });

  it("wires leave header pins straight up or down", () => {
    expect(pinDirection("arduino-uno", "D8")).toEqual({ x: 0, y: -1 });
    expect(pinDirection("arduino-uno", "A0")).toEqual({ x: 0, y: 1 });
    expect(pinDirection("soil-moisture-capacitive", "AOUT")).toEqual({ x: -1, y: 0 });
    expect(wirePath(reference(), end("uno", "D8"), end("led1", "A"))).toMatch(/^M[\d.]+ [\d.]+ C/);
  });

  it("grows the canvas to fit parts placed far away", () => {
    const n = moveComponent(reference(), "led1", { x: 1500, y: 900 });
    const b = canvasBounds(n);
    expect(b.x + b.w).toBeGreaterThanOrEqual(1540);
    expect(b.y + b.h).toBeGreaterThanOrEqual(940);
  });
});

describe("netlist edits", () => {
  it("gives new parts short unique ids", () => {
    const n = reference();
    expect(nextComponentId(n, "led-green")).toBe("led2");
    expect(nextComponentId(n, "resistor")).toBe("r2");
    expect(nextComponentId(n, "potentiometer")).toBe("pot1");
    const added = addComponent(n, "resistor", { x: 10.4, y: 20.6 }, { ohms: 220 });
    expect(added.id).toBe("r2");
    expect(added.netlist.components.at(-1)).toEqual({
      id: "r2",
      part: "resistor",
      x: 10,
      y: 21,
      props: { ohms: 220 },
    });
    expect(n.components).toHaveLength(4); // the original is untouched
  });

  it("removing a part removes its wires, and the board cannot be removed", () => {
    const n = removeComponent(reference(), "led1");
    expect(n.components.map((c) => c.id)).toEqual(["soil1", "r1", "bz1"]);
    expect(n.wires.some((w) => w.from.c === "led1" || w.to.c === "led1")).toBe(false);
    expect(removeComponent(reference(), "uno")).toEqual(reference());
  });

  it("adds wires but never duplicates or loops them", () => {
    const n = reference();
    const count = n.wires.length;
    expect(addWire(n, end("uno", "D8"), end("led1", "A"), "signal").wires).toHaveLength(count);
    expect(addWire(n, end("led1", "A"), end("uno", "D8"), "signal").wires).toHaveLength(count);
    expect(addWire(n, end("uno", "D2"), end("uno", "D2"), "signal").wires).toHaveLength(count);
    const more = addWire(n, end("uno", "D2"), end("bz1", "+"), "signal");
    expect(more.wires).toHaveLength(count + 1);
    expect(removeWire(more, count).wires).toEqual(n.wires);
    expect(setWireColor(n, 0, "data").wires[0]!.color).toBe("data");
  });

  it("picks wire colours from what the pins are", () => {
    expect(defaultWireColor(end("uno", "GND"), end("led1", "C"), typeOf)).toBe("ground");
    expect(defaultWireColor(end("uno", "5V"), end("soil1", "VCC"), typeOf)).toBe("power");
    expect(defaultWireColor(end("soil1", "AOUT"), end("uno", "A0"), typeOf)).toBe("analog");
    expect(defaultWireColor(end("uno", "D8"), end("led1", "A"), typeOf)).toBe("signal");
  });
});

describe("saved circuits", () => {
  it("round-trips a valid netlist", () => {
    expect(parseStoredNetlist(JSON.stringify(reference()), KNOWN)).toEqual(reference());
  });

  it("rejects junk and drops unknown parts with their wires", () => {
    expect(parseStoredNetlist(null, KNOWN)).toBeNull();
    expect(parseStoredNetlist("{oops", KNOWN)).toBeNull();
    expect(
      parseStoredNetlist(JSON.stringify({ board: "esp32", components: [], wires: [] }), KNOWN),
    ).toBeNull();
    expect(
      parseStoredNetlist(
        JSON.stringify({ ...reference(), components: [{ id: "Bad Id", part: "x" }] }),
        KNOWN,
      ),
    ).toBeNull();

    const n = reference();
    n.components.push({ id: "mains1", part: "mains-socket", props: {} });
    n.wires.push({ from: end("uno", "5V"), to: end("mains1", "L"), color: "power" });
    const parsed = parseStoredNetlist(JSON.stringify(n), KNOWN)!;
    expect(parsed.components.map((c) => c.id)).not.toContain("mains1");
    expect(parsed.wires).toEqual(reference().wires);
  });
});

describe("circuit checks", () => {
  it("says all good for the reference circuit", () => {
    const n = reference();
    expect(circuitChecks(n, computeBindings(n, lookup))).toEqual([{ kind: "allGood" }]);
  });

  it("finds an unpowered sensor, an LED with no ground and a loose pin", () => {
    let n = reference();
    n = { ...n, wires: n.wires.filter((w) => !(w.to.c === "soil1" && w.to.pin === "VCC")) };
    n = { ...n, wires: n.wires.filter((w) => !(w.from.c === "led1" && w.from.pin === "C")) };
    n = { ...n, wires: n.wires.filter((w) => !(w.to.c === "bz1" && w.to.pin === "+")) };
    const items = circuitChecks(n, computeBindings(n, lookup));
    expect(items).toContainEqual({ kind: "notPowered", component: "soil1" });
    expect(items).toContainEqual({ kind: "notGrounded", component: "led1" });
    expect(items).toContainEqual({ kind: "loosePin", component: "bz1", pin: "+" });
  });

  it("flags a direct short from 5V to GND", () => {
    const n = addWire(reference(), end("uno", "5V"), end("uno", "GND"), "power");
    expect(circuitChecks(n, computeBindings(n, lookup))[0]).toEqual({ kind: "short" });
  });
});

describe("sensor inputs and outputs", () => {
  it("feeds the slider value to the analog pin the sensor is wired to", () => {
    const n = reference();
    expect(analogInputs(computeBindings(n, lookup), { soil1: 600 })).toMatchObject({
      A0: 600,
      A1: 0,
    });
  });

  it("a sensor without power feeds nothing", () => {
    const n = reference();
    n.wires = n.wires.filter((w) => !(w.to.c === "soil1" && w.to.pin === "VCC"));
    expect(analogInputs(computeBindings(n, lookup), { soil1: 600 }).A0).toBe(0);
  });

  it("lights the LED and sounds the buzzer from the pins they are really wired to", () => {
    const n = reference();
    const f = frame({ D8: { level: "HIGH", duty: 1 }, D9: { toneHz: 1000 } });
    expect(outputStates(computeBindings(n, lookup), f)).toEqual({
      led1: { kind: "led", brightness: 1 },
      bz1: { kind: "buzzer", hz: 1000 },
    });
  });

  it("D7 miswire: the LED stays dark while D8 is HIGH", () => {
    const n = reference();
    for (const w of n.wires) if (w.from.c === "uno" && w.from.pin === "D8") w.from.pin = "D7";
    const f = frame({ D7: { level: "INPUT" }, D8: { level: "HIGH", duty: 1 } });
    expect(outputStates(computeBindings(n, lookup), f).led1).toEqual({
      kind: "led",
      brightness: 0,
    });
  });

  it("is idle before the simulation starts", () => {
    const n = reference();
    expect(outputStates(computeBindings(n, lookup), null).led1).toEqual({ kind: "idle" });
  });

  describe("a fan module", () => {
    const withFan = (...wires: [string, string][]): Netlist => ({
      board: "arduino-uno",
      components: [{ id: "fan1", part: "fan-module-l9110", x: 0, y: 0, props: {} }],
      wires: wires.map(([from, to]) => ({
        from: end("uno", from),
        to: end("fan1", to),
        color: "signal" as const,
      })),
    });
    const wired = withFan(["D9", "INA"], ["D10", "INB"], ["5V", "VCC"], ["GND", "GND"]);
    const fan = (n: Netlist, f: Frame | null) => outputStates(computeBindings(n, lookup), f).fan1;

    it("turns when its two inputs differ, at the speed of the difference", () => {
      const on = frame({ D9: { level: "HIGH", duty: 1 }, D10: {} });
      expect(fan(wired, on)).toEqual({ kind: "fan", speed: 1 });
      const half = frame({ D9: { duty: 0.5 }, D10: {} });
      expect(fan(wired, half)).toEqual({ kind: "fan", speed: 0.5 });
      const back = frame({ D9: {}, D10: { level: "HIGH", duty: 1 } });
      expect(fan(wired, back)).toEqual({ kind: "fan", speed: -1 });
    });

    it("stops when both inputs are the same", () => {
      expect(fan(wired, frame({ D9: {}, D10: {} }))).toEqual({ kind: "idle" });
      const both = frame({ D9: { level: "HIGH", duty: 1 }, D10: { level: "HIGH", duty: 1 } });
      expect(fan(wired, both)).toEqual({ kind: "idle" });
      expect(fan(wired, null)).toEqual({ kind: "idle" });
    });

    it("an input left unwired is pulled HIGH on the board, so it is the other way round", () => {
      const oneWire = withFan(["D9", "INA"], ["5V", "VCC"], ["GND", "GND"]);
      expect(fan(oneWire, frame({ D9: { level: "HIGH", duty: 1 } }))).toEqual({ kind: "idle" });
      expect(fan(oneWire, frame({ D9: {} }))).toEqual({ kind: "fan", speed: -1 });
    });

    it("stays still without power or ground", () => {
      const on = frame({ D9: { level: "HIGH", duty: 1 }, D10: {} });
      expect(fan(withFan(["D9", "INA"], ["D10", "INB"], ["GND", "GND"]), on)).toEqual({
        kind: "idle",
      });
      expect(fan(withFan(["D9", "INA"], ["D10", "INB"], ["5V", "VCC"]), on)).toEqual({
        kind: "idle",
      });
    });
  });
});

describe("where a wire can go", () => {
  const parts = (slug: string) => getPart(slug);
  const bench = (wires: [string, string][], ...items: [string, string][]): Netlist => ({
    board: "arduino-uno",
    components: items.map(([id, part]) => ({
      id,
      part,
      x: 0,
      y: 0,
      props: (part === "resistor" ? { ohms: 220 } : {}) as Record<string, number>,
    })),
    wires: wires.map(([from, to]) => {
      const [a, b] = [from.split("."), to.split(".")];
      return { from: end(a[0]!, a[1]!), to: end(b[0]!, b[1]!), color: "signal" as const };
    }),
  });
  const names = (ends: Endpoint[]) => ends.map((e) => `${e.c}.${e.pin}`);
  const led: [string, string] = ["led1", "led-red"];
  const r: [string, string] = ["r1", "resistor"];

  it("offers an LED's long leg the free digital pins and a resistor, the first pin as usual", () => {
    const { ends, best } = wireTargets(bench([], led, r), end("led1", "A"), parts);
    expect(names(ends)).toEqual([
      ...["D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11", "D12", "D13"].map(
        (p) => `uno.${p}`,
      ),
      "r1.1",
      "r1.2",
    ]);
    expect(best).toEqual(end("uno", "D2"));
    // A pin that already has a wire is not offered, and the next one is the usual place.
    const taken = wireTargets(bench([["uno.D2", "r1.1"]], led, r), end("led1", "A"), parts);
    expect(names(taken.ends)).not.toContain("uno.D2");
    expect(names(taken.ends)).not.toContain("r1.1");
    expect(taken.best).toEqual(end("uno", "D3"));
  });

  it("sends power to 5V, ground to GND and each signal to pins of its kind", () => {
    const n = bench([], ["soil1", "soil-moisture-capacitive"], ["lcd1", "lcd-16x2-i2c"]);
    expect(wireTargets(n, end("soil1", "VCC"), parts)).toEqual({
      ends: [end("uno", "5V")],
      best: end("uno", "5V"),
    });
    expect(wireTargets(n, end("soil1", "GND"), parts).best).toEqual(end("uno", "GND"));
    const signal = wireTargets(n, end("soil1", "AOUT"), parts);
    expect(names(signal.ends)).toEqual(["A0", "A1", "A2", "A3", "A4", "A5"].map((p) => `uno.${p}`));
    expect(signal.best).toEqual(end("uno", "A0"));
    expect(names(wireTargets(n, end("lcd1", "SDA"), parts).ends)).toEqual(["uno.A4"]);
    expect(names(wireTargets(n, end("lcd1", "SCL"), parts).ends)).toEqual(["uno.A5"]);
  });

  it("never offers a wire the safety check would block, while something else fits", () => {
    // The LED is already on pin 8: straight to GND would leave it with no resistor.
    const wired = bench([["uno.D8", "led1.A"]], led, r);
    const { ends, best } = wireTargets(wired, end("led1", "C"), parts);
    expect(names(ends)).toEqual(["r1.1", "r1.2"]);
    expect(best).toEqual(end("r1", "1"));
    // With no resistor on the bench GND is still offered: the safety check then says why not.
    const bare = wireTargets(bench([["uno.D8", "led1.A"]], led), end("led1", "C"), parts);
    expect(names(bare.ends)).toEqual(["uno.GND"]);
  });

  it("from an Uno pin, offers the free pins of that kind on the parts", () => {
    const n = bench([], led, ["bz1", "piezo-buzzer"], ["soil1", "soil-moisture-capacitive"]);
    const ground = wireTargets(n, end("uno", "GND"), parts);
    expect(names(ground.ends)).toEqual(["led1.C", "bz1.-", "soil1.GND"]);
    expect(ground.best).toBeNull();
    expect(names(wireTargets(n, end("uno", "A0"), parts).ends)).toEqual(["soil1.AOUT"]);
    expect(names(wireTargets(n, end("uno", "5V"), parts).ends)).toEqual(["soil1.VCC"]);
  });

  it("gives a resistor's leg no usual place: it fits almost anywhere", () => {
    const { ends, best } = wireTargets(bench([], led, r), end("r1", "1"), parts);
    expect(best).toBeNull();
    expect(names(ends)).toEqual(expect.arrayContaining(["uno.GND", "uno.D2", "led1.A", "led1.C"]));
    expect(names(ends)).not.toContain("r1.2");
  });

  it("starts a wire from a free pin, of one part or of any", () => {
    const n = bench([["uno.D8", "led1.A"]], led, r);
    expect(names(wireStarts(n, parts, null))).toEqual(["led1.C", "r1.1", "r1.2"]);
    expect(names(wireStarts(n, parts, "led1"))).toEqual(["led1.C"]);
    // Every pin wired: asked for by name, any pin can take another wire.
    const full = bench(
      [
        ["uno.D8", "led1.A"],
        ["led1.C", "uno.GND"],
      ],
      led,
    );
    expect(names(wireStarts(full, parts, null))).toEqual(["led1.A", "led1.C"]);
    expect(wireStarts(full, parts, "led1")).toEqual([]);
  });

  it("says which pins glow: the fits of a wire being drawn, else where one can start", () => {
    const n = bench([], led, r);
    const idle = { pending: null, connecting: false, selected: null };
    expect(glowFor(n, parts, idle).mode).toBeNull();

    const drawing = glowFor(n, parts, { ...idle, pending: end("led1", "C") });
    expect(drawing.mode).toBe("to");
    expect(drawing.pins.get("uno.GND")).toBe("best");
    expect(drawing.pins.get("r1.1")).toBe("good");
    expect(drawing.pins.has("uno.5V")).toBe(false);
    expect(drawing.active).toBe(true);

    const asked = glowFor(n, parts, { ...idle, connecting: true });
    expect(asked.mode).toBe("from");
    expect([...asked.pins.keys()]).toEqual(["led1.A", "led1.C", "r1.1", "r1.2"]);
    expect(asked.active).toBe(true);

    // A part that is only chosen shows its free pins, and stays still.
    const chosen = glowFor(n, parts, { ...idle, selected: "r1" });
    expect([...chosen.pins.keys()]).toEqual(["r1.1", "r1.2"]);
    expect(chosen.active).toBe(false);
  });
});

describe("a resistor's value", () => {
  it("is printed the way it is on a diagram", async () => {
    const { ohmsLabel, RESISTOR_VALUES } = await import("@/lib/workspace/ohms");
    expect(RESISTOR_VALUES.map(ohmsLabel)).toEqual([
      "47 Ω",
      "100 Ω",
      "220 Ω",
      "330 Ω",
      "1 kΩ",
      "10 kΩ",
    ]);
    expect(ohmsLabel("abc")).toBeNull();
    expect(ohmsLabel(0)).toBeNull();
  });

  it("offers what the parts library offers", async () => {
    const { RESISTOR_VALUES } = await import("@/lib/workspace/ohms");
    const { getPart } = await import("@/lib/parts");
    const tryIt = getPart("resistor")?.tryIt;
    expect(tryIt?.kind === "ohms" && tryIt.values).toEqual([...RESISTOR_VALUES]);
  });
});

describe("the Uno lab's voltmeter and ammeter", () => {
  type End = [string, string];
  const circuit = (parts: Record<string, string>, wires: [End, End][]): Netlist => ({
    board: "arduino-uno",
    components: Object.entries(parts).map(([id, part]) => ({
      id,
      part,
      props: getPart(part)?.defaultProps ?? {},
    })),
    wires: wires.map(([a, b]) => ({
      from: { c: a[0], pin: a[1] },
      to: { c: b[0], pin: b[1] },
      color: "signal" as const,
    })),
  });
  const high = frame({ D8: { level: "HIGH", duty: 1 } });
  const read = async (netlist: Netlist, f: Frame | null, values: Record<string, number> = {}) => {
    const { unoReadings } = await import("@/lib/workspace/meters");
    return unoReadings(netlist, lookup, f, values);
  };
  /** D8 → ammeter → 220 Ω → red LED → GND, with a voltmeter across the LED. */
  const led = circuit({ a1: "ammeter", r1: "resistor", led1: "led-red", v1: "voltmeter" }, [
    [
      ["uno", "D8"],
      ["a1", "+"],
    ],
    [
      ["a1", "-"],
      ["r1", "1"],
    ],
    [
      ["r1", "2"],
      ["led1", "A"],
    ],
    [
      ["led1", "C"],
      ["uno", "GND"],
    ],
    [
      ["v1", "+"],
      ["led1", "A"],
    ],
    [
      ["v1", "-"],
      ["led1", "C"],
    ],
  ]);

  it("reads an LED's few milliamps and its volts while the pin is HIGH", async () => {
    const out = await read(led, high);
    // (5 − 1.8) V over the pin's 25 Ω, the 220 Ω resistor and the LED's 10 Ω: about 12.5 mA.
    expect(out.a1!.value).toBeGreaterThan(0.011);
    expect(out.a1!.value).toBeLessThan(0.014);
    expect(out.v1!.value).toBeGreaterThan(1.8);
    expect(out.v1!.value).toBeLessThan(2);
    const { readingText } = await import("@/lib/bench/outputs");
    expect(readingText(out.a1!)).toMatch(/^12\.\d mA$/);
  });

  it("reads nothing while the pin is LOW, and nothing before the program runs", async () => {
    const low = await read(led, frame({ D8: { level: "LOW", duty: 0 } }));
    expect(low.a1!.value).toBeCloseTo(0, 6);
    const stopped = await read(led, null);
    expect(stopped.a1!.value).toBeCloseTo(0, 9);
    expect(stopped.v1!.value).toBeCloseTo(0, 9);
  });

  it("an LED the wrong way round passes nothing", async () => {
    const back = circuit({ a1: "ammeter", r1: "resistor", led1: "led-red" }, [
      [
        ["uno", "D8"],
        ["a1", "+"],
      ],
      [
        ["a1", "-"],
        ["r1", "1"],
      ],
      [
        ["r1", "2"],
        ["led1", "C"],
      ],
      [
        ["led1", "A"],
        ["uno", "GND"],
      ],
    ]);
    expect((await read(back, high)).a1!.value).toBeCloseTo(0, 4);
  });

  it("a voltmeter reads 5 V on the 5V pin, and a PWM pin's average", async () => {
    const rails = circuit({ v1: "voltmeter", v2: "voltmeter" }, [
      [
        ["v1", "+"],
        ["uno", "5V"],
      ],
      [
        ["v1", "-"],
        ["uno", "GND"],
      ],
      [
        ["v2", "+"],
        ["uno", "D9"],
      ],
      [
        ["v2", "-"],
        ["uno", "GND"],
      ],
    ]);
    const out = await read(rails, frame({ D9: { level: "HIGH", duty: 0.5 } }));
    expect(out.v1!.value).toBeCloseTo(5, 3);
    expect(out.v2!.value).toBeCloseTo(2.5, 3);
  });

  it("a voltmeter on a potentiometer's signal pin follows the slider", async () => {
    const pot = circuit({ pot1: "potentiometer", v1: "voltmeter" }, [
      [
        ["pot1", "VCC"],
        ["uno", "5V"],
      ],
      [
        ["pot1", "GND"],
        ["uno", "GND"],
      ],
      [
        ["v1", "+"],
        ["pot1", "SIG"],
      ],
      [
        ["v1", "-"],
        ["uno", "GND"],
      ],
    ]);
    expect((await read(pot, frame({}), { pot1: 1023 })).v1!.value).toBeCloseTo(5, 1);
    expect((await read(pot, frame({}), { pot1: 512 })).v1!.value).toBeCloseTo(2.5, 1);
    expect((await read(pot, frame({}), { pot1: 0 })).v1!.value).toBeCloseTo(0, 1);
  });

  it("an LED wired through an ammeter still lights, and the meters raise no wiring warnings", () => {
    const bindings = computeBindings(led, lookup);
    expect(outputStates(bindings, high).led1).toEqual({ kind: "led", brightness: 1 });
    expect(circuitChecks(led, bindings)).toEqual([{ kind: "allGood" }]);
  });

  it("an LED on the 5V pin lights while the board runs, as the ammeter in its loop says", async () => {
    const always = circuit({ r1: "resistor", led1: "led-red", a1: "ammeter" }, [
      [
        ["uno", "5V"],
        ["r1", "1"],
      ],
      [
        ["r1", "2"],
        ["led1", "A"],
      ],
      [
        ["led1", "C"],
        ["a1", "+"],
      ],
      [
        ["a1", "-"],
        ["uno", "GND"],
      ],
    ]);
    const bindings = computeBindings(always, lookup);
    expect(outputStates(bindings, frame({})).led1).toEqual({ kind: "led", brightness: 1 });
    expect(outputStates(bindings, null).led1).toEqual({ kind: "idle" });
    expect((await read(always, frame({}))).a1!.value).toBeGreaterThan(0.01);
  });

  it("a voltmeter on the night light's sensor pin follows the light slider", async () => {
    const night = circuit({ ldr1: "ldr", r1: "resistor", v1: "voltmeter" }, [
      [
        ["uno", "5V"],
        ["ldr1", "1"],
      ],
      [
        ["ldr1", "2"],
        ["uno", "A0"],
      ],
      [
        ["uno", "A0"],
        ["r1", "1"],
      ],
      [
        ["r1", "2"],
        ["uno", "GND"],
      ],
      [
        ["v1", "+"],
        ["uno", "A0"],
      ],
      [
        ["v1", "-"],
        ["uno", "GND"],
      ],
    ]);
    night.components.find((c) => c.id === "r1")!.props = { ohms: 10000 };
    const at = async (value: number) => (await read(night, frame({}), { ldr1: value })).v1!.value;
    expect(await at(512)).toBeCloseTo(2.5, 1);
    expect(await at(900)).toBeGreaterThan(await at(200));
  });

  it("a voltmeter across the robot's battery pack reads its 6 V, program running or not", async () => {
    const pack = circuit({ bat1: "battery-pack-4aa", v1: "voltmeter" }, [
      [
        ["v1", "+"],
        ["bat1", "+"],
      ],
      [
        ["v1", "-"],
        ["bat1", "-"],
      ],
    ]);
    expect((await read(pack, null)).v1!.value).toBeCloseTo(6, 2);
  });

  it("an ammeter straight from 5V to GND is a short circuit", () => {
    const short = circuit({ a1: "ammeter" }, [
      [
        ["a1", "+"],
        ["uno", "5V"],
      ],
      [
        ["a1", "-"],
        ["uno", "GND"],
      ],
    ]);
    expect(circuitChecks(short, computeBindings(short, lookup))).toContainEqual({ kind: "short" });
  });
});
