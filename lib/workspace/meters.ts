// What a voltmeter and an ammeter read in the Uno lab. The pin simulator only knows HIGH and LOW,
// so this works out the volts and amps round the Uno from the wiring and the pins' levels: the
// same sums as the first-circuit bench (lib/bench/solve.ts), with an LED as a one-way part.
// Pure and Zod-free: the lab runs it for every simulator frame, and it is unit-tested.
//
// shortcut: a school-level model, enough for a meter to read what a student expects. Not modelled:
// the Uno's limits (a pin's 40 mA, the 5 V pin's fuse), a push button (the lab has no press), and
// anything that changes faster than a needle shows (a PWM pin reads its average, as on a real
// meter). Upgrade when the lab gets a full circuit simulator.
import { solveLinear } from "@/lib/bench/solve";
import type { PartLookup } from "@/lib/netlist/bindings";
import { BOARD_ID } from "@/lib/netlist/graph";
import type { Netlist } from "@/lib/netlist/schema";
import type { Frame } from "@/lib/sim/protocol";
import type { OutputState } from "./circuit";

type Reading = Extract<OutputState, { kind: "reading" }>;

// None of these is sourced from a datasheet: they are typical school-book values.
const RAIL: Record<string, { volts: number; ohms: number }> = {
  "5V": { volts: 5, ohms: 0.5 },
  "3V3": { volts: 3.3, ohms: 1 },
};
const PIN_VOLTS = 5;
/** An output pin's own resistance, and the weak pull-up of INPUT_PULLUP. */
const PIN_OHMS = 25;
const PULLUP_OHMS = 35_000;
/** The same as on the bench: a voltmeter passes almost nothing, an ammeter is nearly a wire. */
const VOLTMETER_OHMS = 1_000_000;
const AMMETER_OHMS = 0.05;
/** An LED starts to pass current at about this many volts; then it is nearly a wire. */
const LED_VOLTS: Record<string, number> = { red: 1.8, yellow: 2, green: 2.1, blue: 3 };
const LED_OHMS = 10;
const BUZZER_OHMS = 500;
/** Four AA cells in a row, and one lithium cell: their marked volts, and a small resistance inside. */
const BATTERY_VOLTS: Record<string, number> = { "battery-pack-4aa": 6, "lipo-1s": 3.7 };
const BATTERY_OHMS = 0.5;
/** A sensor's track from power to ground, split at its signal pin by the lab's slider. */
const TRACK_OHMS = 10_000;
/** Any other module, between its power and ground pins: about 10 mA. */
const MODULE_OHMS = 500;
const LEAK = 1e-9;
/** analogRead's top value: the sliders are in its units. */
const ANALOG_MAX = 1023;

const isMeter = (model: string | undefined) => model === "voltmeter" || model === "ammeter";

/**
 * What each voltmeter and ammeter on the Uno's bench reads right now, by component id. With no
 * frame (the program is not running) the Uno gives no power, and only a battery on the bench
 * (the robot's, the drone's) is live.
 */
export function unoReadings(
  netlist: Netlist,
  lookup: PartLookup,
  frame: Frame | null,
  values: Record<string, number>,
): Record<string, Reading> {
  const meters = netlist.components.filter((c) => isMeter(lookup(c.part)?.simModel));
  const out: Record<string, Reading> = {};
  for (const m of meters) {
    out[m.id] = {
      kind: "reading",
      unit: lookup(m.part)?.simModel === "voltmeter" ? "V" : "A",
      value: 0,
    };
  }
  if (meters.length === 0) return out;

  // Pins joined by wires are one node. The Uno's GND is the level everything is measured from.
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k);
    if (p === undefined || p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  const wired = new Set<string>();
  for (const w of netlist.wires) {
    const a = `${w.from.c}.${w.from.pin}`;
    const b = `${w.to.c}.${w.to.pin}`;
    wired.add(a).add(b);
    if (find(a) !== find(b)) parent.set(find(a), find(b));
  }
  const ground = find(`${BOARD_ID}.GND`);
  const numbers = new Map<string, number>();
  /** A pin's node number, or -1 for ground. */
  const node = (key: string) => {
    const root = find(key);
    if (root === ground) return -1;
    if (!numbers.has(root)) numbers.set(root, numbers.size);
    return numbers.get(root)!;
  };

  type Link = { a: number; b: number; g: number };
  const links: Link[] = [];
  /** A push of `volts` behind `ohms`, from ground to a node. */
  const sources: { at: number; volts: number; ohms: number }[] = [];
  const leds: { a: number; c: number; volts: number }[] = [];
  /** A battery pack: its push between its own two ends, wherever they are wired. */
  const batteries: { a: number; b: number; volts: number }[] = [];
  const read: { id: string; a: number; b: number; ohms: number; unit: "V" | "A" }[] = [];
  const link = (c: string, a: string, b: string, ohms: number) =>
    links.push({ a: node(`${c}.${a}`), b: node(`${c}.${b}`), g: 1 / ohms });

  for (const [pin, rail] of Object.entries(RAIL)) {
    const key = `${BOARD_ID}.${pin}`;
    if (frame && wired.has(key)) sources.push({ at: node(key), ...rail });
  }
  for (const [pin, snap] of Object.entries(frame?.pins ?? {})) {
    const key = `${BOARD_ID}.${pin}`;
    if (!wired.has(key) || snap.level === "INPUT") continue;
    sources.push(
      snap.level === "INPUT_PULLUP"
        ? { at: node(key), volts: PIN_VOLTS, ohms: PULLUP_OHMS }
        : { at: node(key), volts: PIN_VOLTS * snap.duty, ohms: PIN_OHMS },
    );
  }

  for (const c of netlist.components) {
    const part = lookup(c.part);
    if (!part) continue;
    const typed = (type: string) => part.pins.find((p) => p.type === type)?.id;
    const power = typed("power");
    const earth = typed("ground");
    switch (part.simModel) {
      case "board":
      case "none":
      case "button":
        break;
      case "resistor":
        link(c.id, "1", "2", Math.max(1, Number(c.props.ohms ?? 220) || 220));
        break;
      case "led":
        leds.push({
          a: node(`${c.id}.A`),
          c: node(`${c.id}.C`),
          // Starter circuits leave the colour out of the settings: the part's name has it.
          volts:
            LED_VOLTS[String(c.props.color)] ??
            LED_VOLTS[c.part.replace("led-", "")] ??
            LED_VOLTS.red!,
        });
        break;
      case "battery": {
        const volts = BATTERY_VOLTS[c.part];
        if (volts) batteries.push({ a: node(`${c.id}.+`), b: node(`${c.id}.-`), volts });
        break;
      }
      case "buzzer":
        link(c.id, "+", "-", BUZZER_OHMS);
        break;
      case "voltmeter":
      case "ammeter": {
        const ohms = part.simModel === "voltmeter" ? VOLTMETER_OHMS : AMMETER_OHMS;
        link(c.id, "+", "-", ohms);
        const last = links.at(-1)!;
        read.push({ id: c.id, a: last.a, b: last.b, ohms, unit: out[c.id]!.unit });
        break;
      }
      default: {
        const signal = part.pins.find((p) => p.type !== "power" && p.type !== "ground")?.id;
        const sensor = part.simModel === "analog-sensor" || part.simModel === "potentiometer";
        if (sensor && power && earth && signal) {
          // The slider sets where the signal pin sits between power and ground.
          const share = Math.max(0, Math.min(1, (values[c.id] ?? 0) / ANALOG_MAX));
          link(c.id, power, signal, (1 - share) * TRACK_OHMS + 1);
          link(c.id, signal, earth, share * TRACK_OHMS + 1);
        } else if (power && earth) {
          link(c.id, power, earth, MODULE_OHMS);
        } else if (sensor && part.pins.length === 2) {
          // The light sensor: one resistor that the slider changes, wired with a 10 kΩ partner
          // to ground. Sized so the pin between them sits where analogRead says it does.
          const share = Math.max(0.001, Math.min(0.999, (values[c.id] ?? 0) / ANALOG_MAX));
          link(c.id, part.pins[0]!.id, part.pins[1]!.id, (TRACK_OHMS * (1 - share)) / share);
        }
      }
    }
  }

  const n = numbers.size;
  /** The volts at every node, with these LEDs passing current. */
  const solve = (on: readonly boolean[]) => {
    const g = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const i = new Array<number>(n).fill(0);
    for (let k = 0; k < n; k++) g[k]![k] = LEAK;
    const join = (a: number, b: number, s: number) => {
      if (a === b) return;
      if (a >= 0) g[a]![a]! += s;
      if (b >= 0) g[b]![b]! += s;
      if (a >= 0 && b >= 0) {
        g[a]![b]! -= s;
        g[b]![a]! -= s;
      }
    };
    for (const l of links) join(l.a, l.b, l.g);
    for (const s of sources) {
      if (s.at < 0) continue;
      g[s.at]![s.at]! += 1 / s.ohms;
      i[s.at]! += s.volts / s.ohms;
    }
    for (const b of batteries) {
      if (b.a === b.b) continue;
      join(b.a, b.b, 1 / BATTERY_OHMS);
      if (b.a >= 0) i[b.a]! += b.volts / BATTERY_OHMS;
      if (b.b >= 0) i[b.b]! -= b.volts / BATTERY_OHMS;
    }
    leds.forEach((d, k) => {
      if (!on[k] || d.a === d.c) return;
      // Lit: its start-up volts are used up, and the rest drives current through a small resistance.
      join(d.a, d.c, 1 / LED_OHMS);
      if (d.a >= 0) i[d.a]! += d.volts / LED_OHMS;
      if (d.c >= 0) i[d.c]! -= d.volts / LED_OHMS;
    });
    return solveLinear(g, i);
  };
  const at = (v: readonly number[], k: number) => (k < 0 ? 0 : v[k]!);

  // An LED passes current only one way and only above its start-up volts: try, look, try again.
  let on = leds.map(() => false);
  let v = solve(on);
  for (let round = 0; round < 2 * leds.length + 2; round++) {
    const next = leds.map((d) => {
      return at(v, d.a) - at(v, d.c) > d.volts;
    });
    if (next.every((lit, k) => lit === on[k])) break;
    on = next;
    v = solve(on);
  }

  for (const m of read) {
    const across = at(v, m.a) - at(v, m.b);
    out[m.id] = { kind: "reading", unit: m.unit, value: m.unit === "V" ? across : across / m.ohms };
  }
  return out;
}
