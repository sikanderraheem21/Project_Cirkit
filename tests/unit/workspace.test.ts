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
