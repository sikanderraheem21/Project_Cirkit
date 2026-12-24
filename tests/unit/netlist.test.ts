import { describe, expect, it } from "vitest";
import { computeBindings, type PartLookup } from "@/lib/netlist/bindings";
import { Circuit } from "@/lib/netlist/graph";
import type { Netlist } from "@/lib/netlist/schema";
import { getPart } from "@/lib/parts";
import { getStarterProject } from "@/lib/projects";

const lookup: PartLookup = (slug) => getPart(slug);
const reference = (): Netlist =>
  structuredClone(getStarterProject("thirsty-plant-alarm")!.referenceCircuit!);

/** The scripted demo bug: the LED wire goes to D7 while the code drives D8. */
function withLedOn(pin: string): Netlist {
  const n = reference();
  for (const w of n.wires) {
    if (w.from.c === "uno" && w.from.pin === "D8" && w.to.c === "led1") w.from.pin = pin;
  }
  return n;
}

const bindingFor = (n: Netlist, id: string) =>
  computeBindings(n, lookup).find((b) => b.componentId === id)!;

describe("Circuit", () => {
  it("joins wired pins into nets", () => {
    const c = new Circuit(reference());
    expect(c.sameNet("uno.A0", "soil1.AOUT")).toBe(true);
    expect(c.sameNet("uno.A0", "uno.D8")).toBe(false);
    expect(c.boardPinsOnNet("led1.A")).toEqual(["D8"]);
  });

  it("reaches through a resistor and adds up the ohms", () => {
    const c = new Circuit(reference());
    expect(c.reach("led1.C")).toEqual([{ boardPin: "GND", ohms: 220 }]);
    expect(c.reach("led1.A")).toEqual([{ boardPin: "D8", ohms: 0 }]);
  });

  it("does not treat an LED as a wire", () => {
    const c = new Circuit(reference());
    expect(c.reach("led1.A").map((r) => r.boardPin)).not.toContain("GND");
  });

  it("finds a direct 5V to GND short", () => {
    const n = reference();
    expect(new Circuit(n).hasDirectShort()).toBe(false);
    n.wires.push({ from: { c: "uno", pin: "5V" }, to: { c: "uno", pin: "GND" }, color: "power" });
    expect(new Circuit(n).hasDirectShort()).toBe(true);
  });

  it("does not call 5V through a resistor a short", () => {
    const n = reference();
    n.components.push({ id: "r9", part: "resistor", props: { ohms: 10000 } });
    n.wires.push({ from: { c: "uno", pin: "5V" }, to: { c: "r9", pin: "1" }, color: "power" });
    n.wires.push({ from: { c: "r9", pin: "2" }, to: { c: "uno", pin: "GND" }, color: "ground" });
    expect(new Circuit(n).hasDirectShort()).toBe(false);
  });
});

describe("computeBindings on the Thirsty Plant Alarm", () => {
  it("binds the LED to D8 and grounds it through the resistor", () => {
    const led = bindingFor(reference(), "led1");
    expect(led.simModel).toBe("led");
    expect(led.signals.A).toEqual({ boardPin: "D8", ohms: 0, conflict: false });
    expect(led.grounded).toBe(true);
  });

  it("binds the soil sensor to A0, powered and grounded", () => {
    const soil = bindingFor(reference(), "soil1");
    expect(soil.signals.AOUT?.boardPin).toBe("A0");
    expect(soil.powered).toBe(true);
    expect(soil.grounded).toBe(true);
  });

  it("binds the buzzer to D9", () => {
    expect(bindingFor(reference(), "bz1").signals["+"]?.boardPin).toBe("D9");
  });

  it("skips the board and parts with no signal of their own", () => {
    const ids = computeBindings(reference(), lookup).map((b) => b.componentId);
    expect(ids).toEqual(["soil1", "led1", "r1", "bz1"]);
    expect(bindingFor(reference(), "r1").signals).toEqual({});
  });
});

describe("wiring mistakes", () => {
  it("D7 miswire: the LED follows D7, not D8 (the scripted demo bug)", () => {
    expect(bindingFor(withLedOn("D7"), "led1").signals.A?.boardPin).toBe("D7");
  });

  it("missing ground: the LED is not grounded", () => {
    const n = reference();
    n.wires = n.wires.filter((w) => !(w.from.c === "r1" && w.to.pin === "GND"));
    expect(bindingFor(n, "led1").grounded).toBe(false);
  });

  it("unpowered sensor", () => {
    const n = reference();
    n.wires = n.wires.filter((w) => !(w.to.c === "soil1" && w.to.pin === "VCC"));
    expect(bindingFor(n, "soil1").powered).toBe(false);
  });

  it("flags a signal wired to two board pins", () => {
    const n = reference();
    n.wires.push({ from: { c: "uno", pin: "D7" }, to: { c: "led1", pin: "A" }, color: "signal" });
    const a = bindingFor(n, "led1").signals.A!;
    expect(a.conflict).toBe(true);
  });

  it("an unconnected signal binds to nothing", () => {
    const n = reference();
    n.wires = n.wires.filter((w) => w.to.c !== "bz1");
    expect(bindingFor(n, "bz1").signals["+"]).toEqual({ boardPin: null, ohms: 0, conflict: false });
  });
});
