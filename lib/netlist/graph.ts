import type { Endpoint, Netlist } from "./schema";

/** The board is always component "uno" in a netlist. */
export const BOARD_ID = "uno";

/** "led1.A" — one pin of one component. */
export type PinKey = `${string}.${string}`;

export const pinKey = (e: Endpoint): PinKey => `${e.c}.${e.pin}`;

export function splitPinKey(key: PinKey): Endpoint {
  const dot = key.indexOf(".");
  return { c: key.slice(0, dot), pin: key.slice(dot + 1) };
}

const POWER_PINS = new Set(["5V", "3V3", "VIN"]);
export const isPowerPin = (pin: string) => POWER_PINS.has(pin);
export const isGroundPin = (pin: string) => pin === "GND";
export const isDigitalPin = (pin: string) => /^D([0-9]|1[0-3])$/.test(pin);
export const isAnalogPin = (pin: string) => /^A[0-5]$/.test(pin);

/** A path from a component pin to a board pin, and the resistance passed on the way. */
export type BoardReach = { boardPin: string; ohms: number };

/** Union-find over pin keys: pins joined by wires end up in the same net. */
class DisjointSet {
  private parent = new Map<PinKey, PinKey>();

  find(k: PinKey): PinKey {
    let root = this.parent.get(k) ?? k;
    if (root === k) {
      this.parent.set(k, k);
      return k;
    }
    root = this.find(root);
    this.parent.set(k, root); // path compression
    return root;
  }

  union(a: PinKey, b: PinKey) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/**
 * Electrical view of a netlist. Wires join pins into nets; resistors are two-terminal
 * parts that `reach()` can pass through (summing their ohms), so an LED wired
 * D8 → LED → 220 Ω → GND still counts as driven by D8 and grounded.
 */
export class Circuit {
  private readonly sets = new DisjointSet();
  private readonly members = new Map<PinKey, Set<PinKey>>();
  /** Resistor id → its two pin keys and value. */
  private readonly resistors: { id: string; a: PinKey; b: PinKey; ohms: number }[] = [];

  constructor(readonly netlist: Netlist) {
    for (const w of netlist.wires) this.sets.union(pinKey(w.from), pinKey(w.to));
    for (const c of netlist.components) {
      // An ammeter is nearly a plain wire: its two ends are one net, so an LED wired through it
      // still reaches ground, and one put straight from 5V to GND is the short circuit it is.
      if (c.part === "ammeter") this.sets.union(`${c.id}.+`, `${c.id}.-`);
      if (c.part === "resistor") {
        const ohms = typeof c.props.ohms === "number" ? c.props.ohms : 220;
        this.resistors.push({ id: c.id, a: `${c.id}.1`, b: `${c.id}.2`, ohms });
      }
    }
    const all = new Set<PinKey>();
    for (const w of netlist.wires) {
      all.add(pinKey(w.from));
      all.add(pinKey(w.to));
    }
    for (const r of this.resistors) {
      all.add(r.a);
      all.add(r.b);
    }
    for (const c of netlist.components) {
      if (c.part === "ammeter") all.add(`${c.id}.+`).add(`${c.id}.-`);
    }
    for (const k of all) {
      const root = this.sets.find(k);
      if (!this.members.has(root)) this.members.set(root, new Set());
      this.members.get(root)!.add(k);
    }
  }

  /** Every pin on the same net as `key`, including `key`. */
  net(key: PinKey): ReadonlySet<PinKey> {
    return this.members.get(this.sets.find(key)) ?? new Set([key]);
  }

  sameNet(a: PinKey, b: PinKey): boolean {
    return this.sets.find(a) === this.sets.find(b);
  }

  /** Board pins on the same net (wires only, no resistors). */
  boardPinsOnNet(key: PinKey): string[] {
    return [...this.net(key)]
      .map(splitPinKey)
      .filter((e) => e.c === BOARD_ID)
      .map((e) => e.pin)
      .sort();
  }

  /**
   * Board pins reachable from `key`, following wires and passing through resistors.
   * Breadth-first, so each board pin is reported with the fewest resistors on the way.
   */
  reach(key: PinKey): BoardReach[] {
    const found = new Map<string, number>();
    const startRoot = this.sets.find(key);
    const seen = new Set<PinKey>([startRoot]);
    let frontier: { root: PinKey; ohms: number }[] = [{ root: startRoot, ohms: 0 }];

    while (frontier.length > 0) {
      const next: typeof frontier = [];
      for (const { root, ohms } of frontier) {
        for (const pin of this.members.get(root) ?? [key]) {
          const e = splitPinKey(pin);
          if (e.c === BOARD_ID && !found.has(e.pin)) found.set(e.pin, ohms);
        }
        for (const r of this.resistors) {
          const ra = this.sets.find(r.a);
          const rb = this.sets.find(r.b);
          const other = ra === root ? rb : rb === root ? ra : null;
          if (other && !seen.has(other)) {
            seen.add(other);
            next.push({ root: other, ohms: ohms + r.ohms });
          }
        }
      }
      frontier = next;
    }
    return [...found].map(([boardPin, ohms]) => ({ boardPin, ohms }));
  }

  /** True if any power pin shares a net with GND through wires alone: a short circuit. */
  hasDirectShort(): boolean {
    const ground = `${BOARD_ID}.GND` as PinKey;
    return [...POWER_PINS].some((p) => this.sameNet(`${BOARD_ID}.${p}`, ground));
  }
}
