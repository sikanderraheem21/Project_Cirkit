// Where a wire can go. While a wire is being drawn, the pins that can sensibly take its other
// end glow, and the usual one glows most. Before a start is chosen, the pins a wire can start
// from glow. A guide, not a gate: every pin can still be tapped. Pure and Zod-free, so the 2D
// canvas, the 3D lab and the voice commands all use the same answer.
//
// shortcut: it knows pin types and the safety rules, not what the code expects (it cannot say
// "the sketch reads pin 8"). Upgrade when the lab knows which pins the code uses.
import type { PinTypeLite } from "@/lib/netlist/bindings";
import { hasWire } from "@/lib/netlist/edit";
import { BOARD_ID, pinKey } from "@/lib/netlist/graph";
import type { Endpoint, Netlist } from "@/lib/netlist/schema";
import { checkSafety, type SafetyPart, type SafetyPartLookup } from "@/lib/safety/checker";

/** Uno pins a signal may use, in the order they are tried. D0 and D1 carry the serial monitor. */
export const DIGITAL_PINS = [
  "D2",
  "D3",
  "D4",
  "D5",
  "D6",
  "D7",
  "D8",
  "D9",
  "D10",
  "D11",
  "D12",
  "D13",
];
// The Uno's PWM pins, the ones marked ~ on the board.
export const PWM_PINS = ["D9", "D10", "D11", "D6", "D5", "D3"];
export const ANALOG_PINS = ["A0", "A1", "A2", "A3", "A4", "A5"];
/** Every Uno pin a wire is offered. Not 3V3 or VIN: 5V is the one supply a beginner needs. */
const BOARD_PINS = ["5V", "GND", ...DIGITAL_PINS, ...ANALOG_PINS];
/** Uno pins that take as many wires as needed. A signal pin takes one. */
const SHARED = new Set(["5V", "GND"]);

type Pin = { id: string; type: PinTypeLite };

/**
 * The Uno pins a part's pin usually goes to, best first: power to 5V, ground to GND, a signal to
 * the pins of its kind (SDA and SCL to A4 and A5, where the Uno has them). Empty for a leg with
 * no fixed job (a resistor's, a motor's).
 */
export function usualBoardPins(pin: Pin): string[] {
  switch (pin.type) {
    case "power":
      return ["5V"];
    case "ground":
      return ["GND"];
    case "analog":
      return ANALOG_PINS;
    case "i2c":
      return [/scl/i.test(pin.id) ? "A5" : "A4"];
    case "pwm":
      return PWM_PINS;
    case "digital":
      return DIGITAL_PINS;
    default:
      return [];
  }
}

const isResistor = (part: SafetyPart) => part.simModel === "resistor";

/** Whether a part's pin may go on this Uno pin. */
function fitsBoard(pin: Pin, part: SafetyPart, boardPin: string): boolean {
  switch (pin.type) {
    case "power":
      return boardPin === "5V";
    case "ground":
      return boardPin === "GND";
    case "analog":
      return ANALOG_PINS.includes(boardPin);
    case "i2c":
      return boardPin === (/scl/i.test(pin.id) ? "A5" : "A4");
    // A ~ pin is the usual place, but a plain digital pin still switches it on and off.
    case "pwm":
    case "digital":
      return DIGITAL_PINS.includes(boardPin);
    // A resistor can sit between almost anything. Other loose legs (a motor's, a battery's)
    // belong on another part, not on the Uno.
    default:
      return isResistor(part);
  }
}

/** Whether two pins of two different parts may be joined. */
function fitsPart(a: Pin, aPart: SafetyPart, b: Pin, bPart: SafetyPart): boolean {
  // A resistor goes in line with a signal or a ground leg, never on a part's power pin.
  if (isResistor(aPart)) return b.type !== "power";
  if (isResistor(bPart)) return a.type !== "power";
  // Loose legs join each other (a motor's to its driver's), and a battery's minus joins a ground.
  if (a.type === "passive") return b.type === "passive" || b.type === "ground";
  if (b.type === "passive") return a.type === "ground";
  return false;
}

function usedPins(netlist: Netlist): Set<string> {
  return new Set(netlist.wires.flatMap((w) => [pinKey(w.from), pinKey(w.to)]));
}

export type WireTargets = {
  /** The pins that can take the wire, the usual place first. */
  ends: Endpoint[];
  /** The usual place, when the start has one. */
  best: Endpoint | null;
};

/**
 * The pins a wire that starts at `from` can sensibly end on. Only free pins (5V and GND take
 * many wires), never a wire the safety check would block (a short, an LED with no resistor),
 * unless that would leave nothing to offer: then the plain fits are offered and the safety
 * check explains the problem.
 */
export function wireTargets(
  netlist: Netlist,
  from: Endpoint,
  lookup: SafetyPartLookup,
  /** The first-circuit bench: no Uno, so none of its pins is offered. */
  boardless = false,
): WireTargets {
  const used = usedPins(netlist);
  const free = (end: Endpoint) => !used.has(pinKey(end));
  const fits: Endpoint[] = [];
  let usual = false;

  if (from.c === BOARD_ID) {
    for (const c of netlist.components) {
      const part = lookup(c.part);
      for (const pin of part?.pins ?? []) {
        const end = { c: c.id, pin: pin.id };
        if (part && free(end) && fitsBoard(pin, part, from.pin)) fits.push(end);
      }
    }
  } else {
    const slug = netlist.components.find((c) => c.id === from.c)?.part;
    const part = slug ? lookup(slug) : undefined;
    const pin = part?.pins.find((p) => p.id === from.pin);
    if (!part || !pin) return { ends: [], best: null };
    const first = boardless ? [] : usualBoardPins(pin);
    // A leg with no fixed job has no usual place: every fit glows the same.
    usual = first.length > 0;
    const boardPins = boardless ? [] : [...first, ...BOARD_PINS.filter((p) => !first.includes(p))];
    for (const boardPin of boardPins) {
      const end = { c: BOARD_ID, pin: boardPin };
      if (fitsBoard(pin, part, boardPin) && (SHARED.has(boardPin) || free(end))) fits.push(end);
    }
    const taken: Endpoint[] = [];
    for (const c of netlist.components) {
      if (c.id === from.c) continue;
      const other = lookup(c.part);
      for (const p of other?.pins ?? []) {
        const end = { c: c.id, pin: p.id };
        if (other && fitsPart(pin, part, p, other)) (free(end) ? fits : taken).push(end);
      }
    }
    // With no Uno, parts side by side share a pin: when no pin is free, the wired ones are offered.
    if (boardless && fits.length === 0) fits.push(...taken);
  }

  const open = fits.filter((end) => !hasWire(netlist, from, end));
  const blocks = (n: Netlist) =>
    checkSafety(n, lookup).issues.filter((i) => i.level === "block").length;
  const now = blocks(netlist);
  const safe = open.filter(
    (to) => blocks({ ...netlist, wires: [...netlist.wires, { from, to, color: "signal" }] }) <= now,
  );
  const ends = safe.length > 0 ? safe : open;
  return { ends, best: usual ? (ends[0] ?? null) : null };
}

/**
 * The pins a new wire can start from: the free pins of one part (`only`), or of every part on
 * the bench. With every pin on the bench already wired, any of them can take another wire.
 */
export function wireStarts(
  netlist: Netlist,
  lookup: SafetyPartLookup,
  only: string | null,
): Endpoint[] {
  const used = usedPins(netlist);
  const all = netlist.components
    .filter((c) => only === null || c.id === only)
    .flatMap((c) => (lookup(c.part)?.pins ?? []).map((pin) => ({ c: c.id, pin: pin.id })));
  const free = all.filter((end) => !used.has(pinKey(end)));
  return free.length > 0 || only !== null ? free : all;
}

export type Glow = {
  /** "from": pins a wire can start at. "to": pins that can take the wire being drawn. */
  mode: "from" | "to" | null;
  /** By pin, as "led1.A". "best" is the usual place for the wire being drawn. */
  pins: ReadonlyMap<string, "best" | "good">;
  best: Endpoint | null;
  /** A wire is being drawn or was asked for (not only a part chosen), so the glow may move. */
  active: boolean;
};

const good = (ends: Endpoint[]) =>
  new Map<string, "best" | "good">(ends.map((end) => [pinKey(end), "good"] as const));
const NO_GLOW: Glow = { mode: null, pins: new Map(), best: null, active: false };

/**
 * Which pins glow right now. A wire being drawn: the pins that can take it. "Connect a wire"
 * asked for with no start yet: every pin a wire can start from. A part chosen: its free pins.
 */
export function glowFor(
  netlist: Netlist,
  lookup: SafetyPartLookup,
  state: {
    pending: Endpoint | null;
    connecting: boolean;
    selected: string | null;
    boardless?: boolean;
  },
): Glow {
  if (state.pending) {
    const { ends, best } = wireTargets(netlist, state.pending, lookup, state.boardless);
    const pins = good(ends);
    if (best) pins.set(pinKey(best), "best");
    return { mode: "to", pins, best, active: true };
  }
  if (!state.connecting && state.selected === null) return NO_GLOW;
  const starts = wireStarts(netlist, lookup, state.connecting ? null : state.selected);
  if (starts.length === 0) return NO_GLOW;
  return { mode: "from", pins: good(starts), best: null, active: state.connecting };
}
