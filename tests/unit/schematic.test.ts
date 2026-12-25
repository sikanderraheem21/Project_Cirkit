import { describe, expect, it } from "vitest";
import type { Netlist, Wire } from "@/lib/netlist/schema";
import { PARTS } from "@/lib/parts";
import { getStarterProject } from "@/lib/projects";
import { buildDiagram, type Diagram, type Pt } from "@/lib/schematic/layout";
import { SYMBOL_W } from "@/lib/schematic/symbols";

const pinsOf = (slug: string) => PARTS.find((p) => p.slug === slug)?.pins;

const w = (a: string, b: string): Wire => {
  const [c1, p1] = a.split(".");
  const [c2, p2] = b.split(".");
  return { from: { c: c1!, pin: p1! }, to: { c: c2!, pin: p2! }, color: "signal" };
};
const circuit = (components: Netlist["components"], wires: Wire[]): Netlist => ({
  board: "arduino-uno",
  components,
  wires,
});

/** Straight pieces of every wire, so overlaps between different wires can be checked. */
function segments(d: Diagram): [Pt, Pt][] {
  return d.wires.flatMap((line) => line.slice(1).map((p, i) => [line[i]!, p] as [Pt, Pt]));
}

describe("buildDiagram: the Thirsty Plant Alarm", () => {
  const project = getStarterProject("thirsty-plant-alarm")!;
  const d = buildDiagram(project.referenceCircuit!, pinsOf);

  it("shows only the board pins something is wired to, digital on the right", () => {
    const side = Object.fromEntries(d.board.pins.map((p) => [p.pin, p.side]));
    expect(side).toEqual({ "5V": "left", GND: "left", A0: "left", D8: "right", D9: "right" });
  });

  it("draws D8 → LED → resistor → ground as one row, the resistor turned to meet the LED", () => {
    const led = d.symbols.find((s) => s.id === "led1")!;
    const r = d.symbols.find((s) => s.id === "r1")!;
    expect(led.y).toBe(r.y);
    expect(r.x).toBe(led.x + SYMBOL_W + 20);
    expect(led.flip).toBe(false); // anode towards the board
    expect(r.flip).toBe(true); // its pin 2 meets the LED's cathode
    // The row ends in a ground symbol after the resistor.
    expect(d.grounds).toContainEqual({ at: { x: r.x + SYMBOL_W + 10, y: r.y }, dir: "down" });
  });

  it("puts the soil sensor in a box on the analog side, with 5V and ground symbols on its pins", () => {
    const soil = d.blocks.find((b) => b.id === "soil1")!;
    expect(soil.side).toBe("left");
    expect(soil.pins.map((p) => p.pin)).toEqual(["VCC", "GND", "AOUT"]);
    const vcc = soil.pins.find((p) => p.pin === "VCC")!;
    expect(d.powers).toContainEqual({ at: vcc.at, label: "5V", dir: "right" });
  });

  it("never runs two different wires along the same line", () => {
    const horizontal = segments(d).filter(([a, b]) => a.y === b.y && a.x !== b.x);
    for (const [i, [a, b]] of horizontal.entries()) {
      for (const [c, e] of horizontal.slice(i + 1)) {
        if (a.y !== c.y) continue;
        const [l1, r1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
        const [l2, r2] = [Math.min(c.x, e.x), Math.max(c.x, e.x)];
        // Pieces on the same line may only touch at an end (the same wire continuing).
        expect(Math.min(r1, r2) - Math.max(l1, l2)).toBeLessThanOrEqual(0);
      }
    }
  });

  it("keeps everything inside the drawing's bounds", () => {
    const { x, y, w: width, h } = d.bounds;
    for (const [a, b] of segments(d)) {
      for (const p of [a, b]) {
        expect(p.x).toBeGreaterThanOrEqual(x);
        expect(p.x).toBeLessThanOrEqual(x + width);
        expect(p.y).toBeGreaterThanOrEqual(y);
        expect(p.y).toBeLessThanOrEqual(y + h);
      }
    }
  });
});

describe("buildDiagram: other circuits", () => {
  it("draws a light sensor as a row on the analog side, with 5V upright at its far end", () => {
    const d = buildDiagram(
      circuit(
        [{ id: "ldr1", part: "ldr", props: {} }],
        [w("uno.5V", "ldr1.1"), w("ldr1.2", "uno.A0")],
      ),
      pinsOf,
    );
    const ldr = d.symbols.find((s) => s.id === "ldr1")!;
    expect(ldr.kind).toBe("ldr");
    expect(d.powers).toContainEqual({ at: { x: ldr.x - 10, y: ldr.y }, label: "5V", dir: "up" });
  });

  it("marks a branching wire with a dot", () => {
    const d = buildDiagram(
      circuit(
        [
          { id: "led1", part: "led-red", props: {} },
          { id: "led2", part: "led-green", props: {} },
        ],
        [
          w("uno.D8", "led1.A"),
          w("uno.D8", "led2.A"),
          w("led1.C", "uno.GND"),
          w("led2.C", "uno.GND"),
        ],
      ),
      pinsOf,
    );
    expect(d.junctions).toHaveLength(1);
    expect(d.grounds.filter((g) => g.dir === "down")).toHaveLength(2);
  });

  it("names a connection with tags when a wire would have to cross the board", () => {
    // TRIG on a digital pin pulls the sensor to the right; ECHO goes to A0 on the left.
    const d = buildDiagram(
      circuit(
        [{ id: "us1", part: "hc-sr04", props: {} }],
        [
          w("uno.D2", "us1.TRIG"),
          w("us1.ECHO", "uno.A0"),
          w("uno.5V", "us1.VCC"),
          w("us1.GND", "uno.GND"),
        ],
      ),
      pinsOf,
    );
    expect(d.blocks[0]!.side).toBe("right");
    expect(d.tags.map((t) => t.text)).toEqual(["A0", "A0"]);
  });

  it("draws just the board for an empty circuit", () => {
    const d = buildDiagram(circuit([], []), pinsOf);
    expect(d.board.pins).toEqual([]);
    expect(d.wires).toEqual([]);
    expect(d.symbols).toEqual([]);
  });

  it("skips parts it does not know", () => {
    const d = buildDiagram(circuit([{ id: "x1", part: "flux-capacitor", props: {} }], []), pinsOf);
    expect(d.blocks).toEqual([]);
    expect(d.symbols).toEqual([]);
  });
});
