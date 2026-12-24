import { describe, expect, it } from "vitest";
import { currentFlow } from "@/lib/canvas3d/flow";
import type { Netlist } from "@/lib/netlist/schema";

const isResistor = (part: string) => part === "resistor";

/** D8 → LED → 220 Ω → GND. The last wire is written "backwards" (from GND) on purpose. */
const ledCircuit = (): Netlist => ({
  board: "arduino-uno",
  components: [
    { id: "led1", part: "led-red", props: {} },
    { id: "r1", part: "resistor", props: { ohms: 220 } },
  ],
  wires: [
    { from: { c: "uno", pin: "D8" }, to: { c: "led1", pin: "A" }, color: "signal" },
    { from: { c: "led1", pin: "C" }, to: { c: "r1", pin: "2" }, color: "ground" },
    { from: { c: "uno", pin: "GND" }, to: { c: "r1", pin: "1" }, color: "ground" },
  ],
});

describe("currentFlow", () => {
  it("follows the current from the pin, through the part and its resistor, to ground", () => {
    const flow = currentFlow(ledCircuit(), isResistor, new Set(["led1"]));
    // 1: the current runs from the wire's `from` end to its `to` end; -1: the other way.
    expect([...flow].sort()).toEqual([
      [0, 1],
      [1, 1],
      [2, -1],
    ]);
  });

  it("shows nothing for a part that is off", () => {
    expect(currentFlow(ledCircuit(), isResistor, new Set()).size).toBe(0);
  });

  it("shows nothing when the part has no way to ground", () => {
    const open = ledCircuit();
    open.wires.pop();
    expect(currentFlow(open, isResistor, new Set(["led1"])).size).toBe(0);
  });

  it("does not light a wire that is only hanging off the path", () => {
    const extra = ledCircuit();
    extra.wires.push({
      from: { c: "led1", pin: "A" },
      to: { c: "uno", pin: "D7" },
      color: "signal",
    });
    const flow = currentFlow(extra, isResistor, new Set(["led1"]));
    // D8 is found first (its wire comes first), so the spare D7 wire stays dark.
    expect(flow.has(3)).toBe(false);
    expect(flow.size).toBe(3);
  });
});
