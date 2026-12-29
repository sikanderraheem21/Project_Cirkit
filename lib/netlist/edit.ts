// Pure edits on a netlist, used by the circuit editor. Every function returns a new netlist.
// Zod-free (client code); parseStoredNetlist checks data read back from localStorage.
import type { PinTypeLite } from "./bindings";
import { BOARD_ID, isAnalogPin, isGroundPin, isPowerPin } from "./graph";
import type { Endpoint, Netlist, NetlistComponent, WireColor } from "./schema";

/** Short, readable ids: led1, r2, soil1 … */
const ID_PREFIX: Record<string, string> = {
  "led-red": "led",
  "led-green": "led",
  resistor: "r",
  "push-button": "btn",
  potentiometer: "pot",
  ldr: "ldr",
  "soil-moisture-capacitive": "soil",
  "water-level-sensor": "water",
  dht11: "dht",
  "hc-sr04": "sonar",
  "piezo-buzzer": "bz",
  "servo-sg90": "servo",
  "lcd-16x2-i2c": "lcd",
  "relay-module": "relay",
  "cell-aa": "cell",
  "torch-bulb": "bulb",
  switch: "switch",
  "gear-motor-tt": "motor",
  electromagnet: "magnet",
  voltmeter: "volt",
  ammeter: "amp",
};

export function nextComponentId(netlist: Netlist, part: string): string {
  const prefix = ID_PREFIX[part] ?? (part.replace(/[^a-z]/g, "").slice(0, 6) || "part");
  const used = new Set(netlist.components.map((c) => c.id));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function addComponent(
  netlist: Netlist,
  part: string,
  at: { x: number; y: number },
  props: NetlistComponent["props"] = {},
): { netlist: Netlist; id: string } {
  const id = nextComponentId(netlist, part);
  const component: NetlistComponent = { id, part, x: Math.round(at.x), y: Math.round(at.y), props };
  return { netlist: { ...netlist, components: [...netlist.components, component] }, id };
}

export function moveComponent(netlist: Netlist, id: string, to: { x: number; y: number }): Netlist {
  return {
    ...netlist,
    components: netlist.components.map((c) =>
      c.id === id ? { ...c, x: Math.round(to.x), y: Math.round(to.y) } : c,
    ),
  };
}

/** Removes a part and every wire attached to it. The board cannot be removed. */
export function removeComponent(netlist: Netlist, id: string): Netlist {
  if (id === BOARD_ID) return netlist;
  return {
    ...netlist,
    components: netlist.components.filter((c) => c.id !== id),
    wires: netlist.wires.filter((w) => w.from.c !== id && w.to.c !== id),
  };
}

/** Sets one setting of a part (a switch's `closed`, a blown bulb's `blown`). */
export function setProp(
  netlist: Netlist,
  id: string,
  key: string,
  value: number | string,
): Netlist {
  return {
    ...netlist,
    components: netlist.components.map((c) =>
      c.id === id ? { ...c, props: { ...c.props, [key]: value } } : c,
    ),
  };
}

const sameEnd = (a: Endpoint, b: Endpoint) => a.c === b.c && a.pin === b.pin;

export function hasWire(netlist: Netlist, a: Endpoint, b: Endpoint): boolean {
  return netlist.wires.some(
    (w) => (sameEnd(w.from, a) && sameEnd(w.to, b)) || (sameEnd(w.from, b) && sameEnd(w.to, a)),
  );
}

export type PinTypeOf = (end: Endpoint) => PinTypeLite | undefined;

/** The colour convention from the brief: ground grey, power orange, analog purple, data blue. */
export function defaultWireColor(a: Endpoint, b: Endpoint, typeOf: PinTypeOf): WireColor {
  const kinds = [a, b].map((e) => {
    if (e.c === BOARD_ID) {
      if (isGroundPin(e.pin)) return "ground";
      if (isPowerPin(e.pin)) return "power";
      if (isAnalogPin(e.pin)) return "analog";
      return "signal";
    }
    return typeOf(e);
  });
  if (kinds.includes("ground")) return "ground";
  if (kinds.includes("power")) return "power";
  if (kinds.includes("i2c")) return "data";
  if (kinds.includes("analog")) return "analog";
  return "signal";
}

/** Adds a wire unless it would join a pin to itself or duplicate an existing wire. */
export function addWire(netlist: Netlist, a: Endpoint, b: Endpoint, color: WireColor): Netlist {
  if (sameEnd(a, b) || hasWire(netlist, a, b)) return netlist;
  return { ...netlist, wires: [...netlist.wires, { from: a, to: b, color }] };
}

export function removeWire(netlist: Netlist, index: number): Netlist {
  return { ...netlist, wires: netlist.wires.filter((_, i) => i !== index) };
}

export function setWireColor(netlist: Netlist, index: number, color: WireColor): Netlist {
  return {
    ...netlist,
    wires: netlist.wires.map((w, i) => (i === index ? { ...w, color } : w)),
  };
}

const WIRE_COLORS = new Set<string>(["signal", "power", "data", "analog", "ground"]);
const ID_RE = /^[a-z][a-z0-9]*$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isEnd = (v: unknown): v is Endpoint =>
  isObj(v) && typeof v.c === "string" && v.c !== "" && typeof v.pin === "string" && v.pin !== "";

/**
 * Reads a netlist saved in the browser. Anything malformed gives null (start from the
 * project's circuit again). Unknown parts are dropped with their wires: only verified parts.
 */
export function parseStoredNetlist(
  raw: string | null,
  knownParts: ReadonlySet<string>,
): Netlist | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (
    !isObj(v) ||
    v.board !== "arduino-uno" ||
    !Array.isArray(v.components) ||
    !Array.isArray(v.wires)
  ) {
    return null;
  }
  const components: NetlistComponent[] = [];
  for (const c of v.components) {
    if (!isObj(c) || typeof c.id !== "string" || !ID_RE.test(c.id) || typeof c.part !== "string") {
      return null;
    }
    if (!knownParts.has(c.part) || components.some((k) => k.id === c.id)) continue;
    const props: NetlistComponent["props"] = {};
    if (isObj(c.props)) {
      for (const [k, p] of Object.entries(c.props)) {
        if (typeof p === "number" || typeof p === "string") props[k] = p;
      }
    }
    components.push({
      id: c.id,
      part: c.part,
      ...(typeof c.x === "number" && Number.isFinite(c.x) ? { x: c.x } : {}),
      ...(typeof c.y === "number" && Number.isFinite(c.y) ? { y: c.y } : {}),
      props,
    });
  }
  const ids = new Set([BOARD_ID, ...components.map((c) => c.id)]);
  const wires: Netlist["wires"] = [];
  for (const w of v.wires) {
    if (!isObj(w) || !isEnd(w.from) || !isEnd(w.to)) return null;
    if (!ids.has(w.from.c) || !ids.has(w.to.c)) continue;
    const color = typeof w.color === "string" && WIRE_COLORS.has(w.color) ? w.color : "signal";
    wires.push({
      from: { c: w.from.c, pin: w.from.pin },
      to: { c: w.to.c, pin: w.to.pin },
      color: color as WireColor,
    });
  }
  return { board: "arduino-uno", components, wires };
}
