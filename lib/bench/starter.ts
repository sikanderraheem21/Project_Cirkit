// The circuit the first-circuit bench opens with: one cell, a switch and a bulb in a loop, with
// the switch open. One tap closes it and the bulb lights, so the first thing a student does works.
import type { Netlist } from "@/lib/netlist/schema";

export const BENCH_STARTER: Netlist = {
  board: "arduino-uno",
  components: [
    { id: "cell1", part: "cell-aa", x: 60, y: 40, props: {} },
    { id: "switch1", part: "switch", x: 320, y: 30, props: {} },
    { id: "bulb1", part: "torch-bulb", x: 200, y: 220, props: {} },
  ],
  wires: [
    { from: { c: "cell1", pin: "+" }, to: { c: "switch1", pin: "1" }, color: "power" },
    { from: { c: "switch1", pin: "2" }, to: { c: "bulb1", pin: "2" }, color: "power" },
    { from: { c: "bulb1", pin: "1" }, to: { c: "cell1", pin: "-" }, color: "ground" },
  ],
};
