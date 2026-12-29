// Works out what a circuit with no Uno does: how much current runs through each part, which bulbs
// light and how brightly, and what gives way when a limit is passed (a bulb burns out, a fuse
// blows, a shorted cell gets hot). Deterministic code, pure and Zod-free: the lab runs it on every
// change and the unit tests run it in Node.
//
// How: every part is a resistance between two points and a cell is 1.5 V behind a small
// resistance of its own. The points joined by wires become one node, and the node voltages come
// from the usual node equations (current in = current out at every node), solved by elimination.
// So parts in a row and parts side by side are both worked out properly, not guessed.
//
// Where the numbers come from:
// - Cell: 1.5 V, and bulb: 2.5 V at 0.3 A. From the research for FR-1.3 (docs/requirements.md),
//   which names its sources.
// - Motor: 3 to 6 V and "about 150 mA", from our own library text (data/parts/gear-motor-tt.json).
// - Fuse: 0.5 A is this part's own rating (data/parts/fuse.json).
// shortcut: the numbers below marked "not sourced" are round values chosen so the lab behaves
// the way a classroom circuit does. A filament's resistance also changes as it heats, and a cell
// sags as it empties; neither is modelled. Upgrade with measured values if a teacher needs them.
import type { Netlist, NetlistComponent } from "@/lib/netlist/schema";

export type BenchKind =
  "cell" | "bulb" | "switch" | "fuse" | "motor" | "magnet" | "voltmeter" | "ammeter" | "thing";

/** Which bench part each slug is, and its two pins (for a cell and a motor: plus first). */
const PARTS: Record<string, { kind: BenchKind; pins: [string, string]; ohms?: number | null }> = {
  "cell-aa": { kind: "cell", pins: ["+", "-"] },
  "torch-bulb": { kind: "bulb", pins: ["1", "2"] },
  switch: { kind: "switch", pins: ["1", "2"] },
  fuse: { kind: "fuse", pins: ["1", "2"] },
  "gear-motor-tt": { kind: "motor", pins: ["+", "-"] },
  electromagnet: { kind: "magnet", pins: ["1", "2"] },
  voltmeter: { kind: "voltmeter", pins: ["+", "-"] },
  ammeter: { kind: "ammeter", pins: ["+", "-"] },
  // Everyday things to test. Not sourced: a coin is nearly a wire; a pencil's graphite holds the
  // current back enough that one cell lights a bulb only dimly; rubber lets nothing through.
  coin: { kind: "thing", pins: ["1", "2"], ohms: 0.02 },
  pencil: { kind: "thing", pins: ["1", "2"], ohms: 10 },
  eraser: { kind: "thing", pins: ["1", "2"], ohms: null },
};

export const benchKind = (part: string): BenchKind | null => PARTS[part]?.kind ?? null;

export const CELL_VOLTS = 1.5;
/** Not sourced: a fresh AA cell's own resistance. It sets how hard a short circuit pulls. */
const CELL_OHMS = 0.3;
export const BULB_VOLTS = 2.5;
const BULB_AMPS = 0.3;
const BULB_OHMS = BULB_VOLTS / BULB_AMPS;
const BULB_WATTS = BULB_VOLTS * BULB_AMPS;
/**
 * Not sourced: how far past its 2.5 V a torch bulb goes before the filament burns. Set so two
 * cells (3 V) are fine and three (4.5 V) are not, which is what the library's text says.
 */
const BULB_BURNS_ABOVE = BULB_VOLTS * 1.4;
export const FUSE_AMPS = 0.5;
/** Not sourced: a small fuse's own resistance, and a closed switch's. Both are nearly a wire. */
const FUSE_OHMS = 0.1;
const SWITCH_OHMS = 0.01;
/** The motor at the middle of its range: 4.5 V at about 150 mA. */
const MOTOR_OHMS = 30;
const MOTOR_FULL_VOLTS = 6;
/** Not sourced: a nail with a coil of thin wire. It takes a lot of current, as real ones do. */
const MAGNET_OHMS = 3;
const MAGNET_FULL_AMPS = 0.5;
/**
 * Not sourced: the two meters' own resistance. A voltmeter's is very high, so almost nothing
 * flows through it and it does not change the circuit it is put across; in the loop it stops the
 * current, as a real one does. An ammeter's is very low, so it does not hold the current back;
 * straight across a cell it is a short circuit, as a real one is.
 */
const VOLTMETER_OHMS = 1_000_000;
const AMMETER_OHMS = 0.05;
/** Not sourced: above this a cell is being shorted. One bulb takes about 0.2 A. */
const SHORT_AMPS = 2;
/** Keeps the equations solvable when a part is joined to nothing: a leak far too small to see. */
const LEAK = 1e-9;

export type PartState =
  | { kind: "cell"; amps: number; hot: boolean }
  | {
      kind: "bulb";
      volts: number;
      amps: number;
      /** 0 to 1: the share of its full light. */
      brightness: number;
      blown: boolean;
      /** More volts than it can take: it burns out next. */
      over: boolean;
    }
  | { kind: "switch"; closed: boolean }
  | { kind: "fuse"; amps: number; blown: boolean; over: boolean }
  /** Speed from −1 to 1: below zero it turns the other way (its wires are swapped). */
  | { kind: "motor"; volts: number; speed: number }
  /** Red end minus black end: below zero when the ends are swapped. */
  | { kind: "voltmeter"; volts: number }
  /** In at the red end and out at the black: below zero the other way. */
  | { kind: "ammeter"; amps: number }
  /** An everyday thing in the loop: whether it lets current through at all. */
  | { kind: "thing"; amps: number; insulator: boolean }
  /** Pull from 0 to 1. */
  | { kind: "magnet"; amps: number; pull: number };

/** The one thing worth saying about the bench right now (messages: `bench.note.*`). */
export type BenchNoteKey =
  | "empty"
  | "noCell"
  | "short"
  | "fuseBlown"
  | "bulbBlown"
  | "bulbBright"
  | "bulbDim"
  | "bulbsShare"
  | "motorOn"
  | "magnetOn"
  | "switchOpen"
  | "opposed"
  | "noLoop"
  | "meterInLoop"
  | "insulator";

/** The notes that mean something is working: the circuit is complete. */
export const WORKING_NOTES: ReadonlySet<BenchNoteKey> = new Set([
  "bulbBright",
  "bulbDim",
  "bulbsShare",
  "motorOn",
  "magnetOn",
]);

export type BenchState = {
  parts: Record<string, PartState>;
  /** What gives way next, by component id: fuses first (that is their job), else bulbs. */
  blowing: string[];
  note: BenchNoteKey;
  /**
   * The current in each wire, in amps, in the order of `netlist.wires`: above zero it runs from
   * the wire's `from` end to its `to` end (out of a cell's plus, the way school books draw it).
   */
  flow: number[];
};

const isOn = (c: NetlistComponent, prop: string) => Number(c.props[prop]) === 1;

/** Which parts to treat as plain wires, to ask "would it work without these in the way?". */
type Bridged = "none" | "voltmeters" | "insulators";

type Element = {
  c: NetlistComponent;
  kind: BenchKind;
  /** Node numbers of its two pins. */
  a: number;
  b: number;
  /** How easily current passes: 1 / ohms, or 0 for a gap. */
  g: number;
};

/** Solves G·v = i by elimination with pivoting. `g` and `i` are changed in place. */
export function solveLinear(g: number[][], i: number[]): number[] {
  const n = i.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(g[row]![col]!) > Math.abs(g[pivot]![col]!)) pivot = row;
    }
    [g[col], g[pivot]] = [g[pivot]!, g[col]!];
    [i[col], i[pivot]] = [i[pivot]!, i[col]!];
    const lead = g[col]![col]!;
    if (lead === 0) continue;
    for (let row = col + 1; row < n; row++) {
      const factor = g[row]![col]! / lead;
      if (factor === 0) continue;
      for (let k = col; k < n; k++) g[row]![k]! -= factor * g[col]![k]!;
      i[row]! -= factor * i[col]!;
    }
  }
  const v = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = i[row]!;
    for (let k = row + 1; k < n; k++) sum -= g[row]![k]! * v[k]!;
    v[row] = g[row]![row]! === 0 ? 0 : sum / g[row]![row]!;
  }
  return v;
}

/** The bench's parts as elements between numbered nodes: pins joined by wires share a node. */
function elementsOf(
  netlist: Netlist,
  allClosed: boolean,
  bridged: Bridged,
): { elements: Element[]; nodes: number } {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k);
    if (p === undefined || p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  for (const w of netlist.wires) {
    const a = find(`${w.from.c}.${w.from.pin}`);
    const b = find(`${w.to.c}.${w.to.pin}`);
    if (a !== b) parent.set(a, b);
  }
  const numbers = new Map<string, number>();
  const node = (key: string) => {
    const root = find(key);
    if (!numbers.has(root)) numbers.set(root, numbers.size);
    return numbers.get(root)!;
  };
  const elements: Element[] = [];
  for (const c of netlist.components) {
    const part = PARTS[c.part];
    if (!part) continue;
    const blown = isOn(c, "blown");
    const g =
      part.kind === "thing"
        ? part.ohms
          ? 1 / part.ohms
          : bridged === "insulators"
            ? 1 / SWITCH_OHMS
            : 0
        : part.kind === "voltmeter"
          ? 1 / (bridged === "voltmeters" ? SWITCH_OHMS : VOLTMETER_OHMS)
          : part.kind === "ammeter"
            ? 1 / AMMETER_OHMS
            : part.kind === "cell"
              ? 1 / CELL_OHMS
              : part.kind === "bulb"
                ? blown
                  ? 0
                  : 1 / BULB_OHMS
                : part.kind === "switch"
                  ? allClosed || isOn(c, "closed")
                    ? 1 / SWITCH_OHMS
                    : 0
                  : part.kind === "fuse"
                    ? blown
                      ? 0
                      : 1 / FUSE_OHMS
                    : part.kind === "motor"
                      ? 1 / MOTOR_OHMS
                      : 1 / MAGNET_OHMS;
    elements.push({
      c,
      kind: part.kind,
      a: node(`${c.id}.${part.pins[0]}`),
      b: node(`${c.id}.${part.pins[1]}`),
      g,
    });
  }
  return { elements, nodes: numbers.size };
}

/** Every part's state. With `allClosed`, as if every switch were closed. */
function partStates(
  netlist: Netlist,
  allClosed = false,
  /** Filled in when given: the current each pin pushes out into its wires (`id.pin` → amps). */
  pushed?: Map<string, number>,
  /** As if these were plain wires: would the circuit work without them in the way? */
  bridged: Bridged = "none",
): Record<string, PartState> {
  const { elements, nodes } = elementsOf(netlist, allClosed, bridged);
  const g = Array.from({ length: nodes }, () => new Array<number>(nodes).fill(0));
  const i = new Array<number>(nodes).fill(0);
  for (let n = 0; n < nodes; n++) g[n]![n] = LEAK;
  for (const e of elements) {
    if (e.g === 0 || e.a === e.b) continue;
    g[e.a]![e.a]! += e.g;
    g[e.b]![e.b]! += e.g;
    g[e.a]![e.b]! -= e.g;
    g[e.b]![e.a]! -= e.g;
    if (e.kind === "cell") {
      // 1.5 V behind its own resistance is the same as this much current pushed out of plus.
      i[e.a]! += CELL_VOLTS * e.g;
      i[e.b]! -= CELL_VOLTS * e.g;
    }
  }
  const v = solveLinear(g, i);

  const parts: Record<string, PartState> = {};
  for (const e of elements) {
    // A part with both pins on one node has no push across it. (A cell like that is shorted.)
    const across = e.a === e.b ? 0 : v[e.a]! - v[e.b]!;
    const through = across * e.g;
    const amps = Math.abs(through);
    if (pushed) {
      // A cell pushes current out of its plus pin; anything else takes it in at the higher pin.
      const out = e.kind === "cell" ? (e.a === e.b ? 0 : (CELL_VOLTS - across) * e.g) : -through;
      const [first, second] = PARTS[e.c.part]!.pins;
      pushed.set(`${e.c.id}.${first}`, out);
      pushed.set(`${e.c.id}.${second}`, -out);
    }
    switch (e.kind) {
      case "cell": {
        const out = (CELL_VOLTS - across) * e.g;
        parts[e.c.id] = { kind: "cell", amps: out, hot: Math.abs(out) > SHORT_AMPS };
        break;
      }
      case "bulb": {
        const volts = Math.abs(across);
        const blown = isOn(e.c, "blown");
        parts[e.c.id] = {
          kind: "bulb",
          volts,
          amps,
          brightness: Math.min(1, (volts * amps) / BULB_WATTS),
          blown,
          // A burnt-out bulb has the whole push across its gap: that is not a second burning.
          over: !blown && volts > BULB_BURNS_ABOVE,
        };
        break;
      }
      case "switch":
        parts[e.c.id] = { kind: "switch", closed: isOn(e.c, "closed") };
        break;
      case "fuse":
        parts[e.c.id] = { kind: "fuse", amps, blown: isOn(e.c, "blown"), over: amps > FUSE_AMPS };
        break;
      case "motor":
        parts[e.c.id] = {
          kind: "motor",
          volts: across,
          speed: Math.max(-1, Math.min(1, across / MOTOR_FULL_VOLTS)),
        };
        break;
      case "thing":
        parts[e.c.id] = { kind: "thing", amps, insulator: !PARTS[e.c.part]?.ohms };
        break;
      case "voltmeter":
        parts[e.c.id] = { kind: "voltmeter", volts: across };
        break;
      case "ammeter":
        parts[e.c.id] = { kind: "ammeter", amps: through };
        break;
      case "magnet":
        parts[e.c.id] = { kind: "magnet", amps, pull: Math.min(1, amps / MAGNET_FULL_AMPS) };
        break;
    }
  }
  return parts;
}

/** A bulb gives light you can see, a motor turns, a magnet pulls. */
const BULB_SHOWS = 0.02;
const MOTOR_TURNS = 0.08;
const MAGNET_PULLS = 0.1;
/** At or above this share of its full light a bulb is "bright". Two cells give about 1. */
const BRIGHT = 0.6;

function working(parts: Record<string, PartState>) {
  const all = Object.values(parts);
  return {
    bulbs: all.filter((p) => p.kind === "bulb" && p.brightness > BULB_SHOWS),
    motor: all.some((p) => p.kind === "motor" && Math.abs(p.speed) > MOTOR_TURNS),
    magnet: all.some((p) => p.kind === "magnet" && p.pull > MAGNET_PULLS),
  };
}

/** Two cells joined plus to plus, or minus to minus: they push against each other. */
function cellsOpposed(netlist: Netlist): boolean {
  const cells = new Set(
    netlist.components.filter((c) => PARTS[c.part]?.kind === "cell").map((c) => c.id),
  );
  return netlist.wires.some(
    (w) =>
      w.from.c !== w.to.c && cells.has(w.from.c) && cells.has(w.to.c) && w.from.pin === w.to.pin,
  );
}

function noteFor(netlist: Netlist, parts: Record<string, PartState>): BenchNoteKey {
  const all = Object.values(parts);
  if (all.length === 0) return "empty";
  if (all.some((p) => p.kind === "cell" && p.hot)) return "short";
  if (all.some((p) => p.kind === "fuse" && (p.blown || p.over))) return "fuseBlown";
  if (all.some((p) => p.kind === "bulb" && (p.blown || p.over))) return "bulbBlown";
  const on = working(parts);
  if (on.bulbs.length > 0) {
    if (on.bulbs.some((p) => p.kind === "bulb" && p.brightness >= BRIGHT)) return "bulbBright";
    return on.bulbs.length > 1 ? "bulbsShare" : "bulbDim";
  }
  if (on.motor) return "motorOn";
  if (on.magnet) return "magnetOn";
  if (!all.some((p) => p.kind === "cell")) return "noCell";
  // Nothing is on. Would it be, with every switch closed? Then the open switch is the reason.
  if (all.some((p) => p.kind === "switch" && !p.closed)) {
    const closed = working(partStates(netlist, true));
    if (closed.bulbs.length > 0 || closed.motor || closed.magnet) return "switchOpen";
  }
  // The two checks below ask "would it work with these out of the way?", with every switch
  // closed too, so the answer is the same before and after the student closes the switch.
  // An insulator in the loop: the current cannot get across it. That is the lesson, not a fault.
  // It comes first: a voltmeter put across the eraser is used the right way.
  if (all.some((p) => p.kind === "thing" && p.insulator)) {
    const without = working(partStates(netlist, true, undefined, "insulators"));
    if (without.bulbs.length > 0 || without.motor || without.magnet) return "insulator";
  }
  // A voltmeter in the loop: it lets almost nothing through, so nothing comes on.
  if (all.some((p) => p.kind === "voltmeter")) {
    const without = working(partStates(netlist, true, undefined, "voltmeters"));
    if (without.bulbs.length > 0 || without.motor || without.magnet) return "meterInLoop";
  }
  return cellsOpposed(netlist) ? "opposed" : "noLoop";
}

/** Less than this in a wire is not shown as flowing (the solver's tiny leak is far below it). */
const FLOWS = 0.001;

/**
 * The current in every wire. Pins joined by wires are one node to the solver, so a wire's own
 * current is worked out afterwards: along each group of joined pins, what one side pushes in
 * must cross the wire to the other side. A wire that only doubles another (a ring of wires)
 * is given none.
 */
function wireFlow(netlist: Netlist, pushed: ReadonlyMap<string, number>): number[] {
  const flow = netlist.wires.map(() => 0);
  const next = new Map<string, { to: string; wire: number }[]>();
  netlist.wires.forEach((w, wire) => {
    const a = `${w.from.c}.${w.from.pin}`;
    const b = `${w.to.c}.${w.to.pin}`;
    if (a === b) return;
    next.set(a, [...(next.get(a) ?? []), { to: b, wire }]);
    next.set(b, [...(next.get(b) ?? []), { to: a, wire }]);
  });
  const seen = new Set<string>();
  for (const root of next.keys()) {
    if (seen.has(root)) continue;
    seen.add(root);
    // Walk outwards from one pin; each pin remembers the wire it was reached by.
    const order: { pin: string; parent: string; wire: number }[] = [];
    const queue = [root];
    for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
      for (const { to, wire } of next.get(at) ?? []) {
        if (seen.has(to)) continue;
        seen.add(to);
        order.push({ pin: to, parent: at, wire });
        queue.push(to);
      }
    }
    // From the far ends inwards: what a pin and everything beyond it push out crosses its wire.
    const sum = new Map<string, number>();
    for (const { pin, parent, wire } of order.reverse()) {
      const out = (sum.get(pin) ?? 0) + (pushed.get(pin) ?? 0);
      sum.set(parent, (sum.get(parent) ?? 0) + out);
      if (Math.abs(out) < FLOWS) continue;
      const w = netlist.wires[wire]!;
      flow[wire] = `${w.from.c}.${w.from.pin}` === pin ? out : -out;
    }
  }
  return flow;
}

/** What the bench is doing right now. */
export function solveBench(netlist: Netlist): BenchState {
  const pushed = new Map<string, number>();
  const parts = partStates(netlist, false, pushed);
  const over = (kind: "fuse" | "bulb") =>
    Object.entries(parts)
      .filter(([, p]) => p.kind === kind && p.over)
      .map(([id]) => id);
  // A fuse is the thinnest wire in the loop: it goes first, and that may save the bulb.
  const fuses = over("fuse");
  return {
    parts,
    blowing: fuses.length > 0 ? fuses : over("bulb"),
    note: noteFor(netlist, parts),
    flow: wireFlow(netlist, pushed),
  };
}

/** The bench after these parts have given way: each is marked blown, and stays so until replaced. */
export function blow(netlist: Netlist, ids: readonly string[]): Netlist {
  if (ids.length === 0) return netlist;
  return {
    ...netlist,
    components: netlist.components.map((c) =>
      ids.includes(c.id) ? { ...c, props: { ...c.props, blown: 1 } } : c,
    ),
  };
}

/** Lets everything that is over its limit give way, one round after another, until it is calm. */
export function settle(netlist: Netlist): Netlist {
  let now = netlist;
  // Each round blows at least one part, so there are never more rounds than parts.
  for (let round = 0; round <= netlist.components.length; round++) {
    const { blowing } = solveBench(now);
    if (blowing.length === 0) break;
    now = blow(now, blowing);
  }
  return now;
}
