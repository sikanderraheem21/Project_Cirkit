// Lays a circuit out as a tidy circuit diagram (schematic), the way a textbook draws it:
// - the Uno is a labelled box: digital pins on its right edge, analog pins, 5V and GND on its left;
// - two-pin parts joined end to end become one row of symbols (D8 → LED → resistor → ground);
// - parts with three or more pins become boxes whose pins face the board;
// - 5V and GND get the standard power and ground symbols instead of long wires;
// - every other connection runs in its own straight lane between the board and the parts, with a
//   dot where a wire branches. A connection that would have to cross the board gets a name tag at
//   each end instead (the usual schematic way of saying "these are joined").
// Pure and Zod-free: it runs in the browser and in unit tests.
import { BOARD_ID, isDigitalPin, isGroundPin, isPowerPin } from "@/lib/netlist/graph";
import type { Netlist } from "@/lib/netlist/schema";
import { SYMBOL_W, blockIcon, twoPinSymbol, type BlockIcon, type SymbolKind } from "./symbols";

export type Pt = { x: number; y: number };
export type Side = "left" | "right";
/** Which way a power or ground symbol points from its wire. */
export type Dir = "up" | "down" | "left" | "right";

/** A two-pin symbol drawn from x to x + SYMBOL_W at height y; mirrored when `flip`. */
export type DiagramSymbol = {
  id: string;
  part: string;
  kind: SymbolKind;
  x: number;
  y: number;
  flip: boolean;
};

/** A pin on a box: it leaves the box at `edge` and its wire starts at `at`, a short stub away. */
export type DiagramPin = { pin: string; edge: Pt; at: Pt };

export type DiagramBlock = {
  id: string;
  part: string;
  icon?: BlockIcon;
  x: number;
  y: number;
  w: number;
  h: number;
  /** The side of the board it sits on; its pins face the board. */
  side: Side;
  pins: DiagramPin[];
};

export type DiagramBoard = {
  x: number;
  y: number;
  w: number;
  h: number;
  pins: (DiagramPin & { side: Side })[];
};

export type Diagram = {
  board: DiagramBoard;
  symbols: DiagramSymbol[];
  blocks: DiagramBlock[];
  /** Wires as lines through corner points. */
  wires: Pt[][];
  /** Where a wire branches. */
  junctions: Pt[];
  /** Power symbols ("5V"): upright at the end of a row, pointing sideways on a box's or the board's pin. */
  powers: { at: Pt; label: string; dir: Dir }[];
  /** Ground symbols: hanging down at the end of a row, pointing sideways on a box's or the board's pin. */
  grounds: { at: Pt; dir: Dir }[];
  /** Name tags at both ends of a connection that is not drawn as a wire; `dir` is where the tag points. */
  tags: { at: Pt; text: string; dir: -1 | 1 }[];
  bounds: { x: number; y: number; w: number; h: number };
};

export type PinInfo = { id: string; type: string };
/** A part's pins, from the parts library. */
export type PinsOf = (part: string) => readonly PinInfo[] | undefined;

const BOARD_PART = "arduino-uno";
const BOARD_W = 110;
const BLOCK_W = 90;
const STUB = 10;
/** Room between the board and its first lane, for the board's own 5V and GND symbols. */
const LANE0 = 50;
/** Room between the last lane and the parts, for a power or ground symbol on a part's pin. */
const GAP = 40;
const LANE_STEP = 10;
const LEFT_ORDER = ["5V", "3V3", "VIN", "GND", "A0", "A1", "A2", "A3", "A4", "A5"];
const RIGHT_ORDER = Array.from({ length: 14 }, (_, i) => `D${i}`);

// Board pins sit on even tens (40, 60, …) and parts' pins on odd tens (50, 70, …), so a wire to a
// part never runs along a board pin's wire, which would look like a connection.
const snap20 = (v: number) => Math.round(v / 20) * 20;

type Key = string; // "led1.A"
const keyOf = (c: string, pin: string): Key => `${c}.${pin}`;

type NetKind = { kind: "ground" } | { kind: "power"; label: string } | { kind: "signal" };

/** Where a pin's wire starts, which side of the board it is on, and which way a name tag would point. */
type Endpoint = {
  at: Pt;
  side: Side;
  toward: -1 | 1;
  /** Extra corner points from the pin to the lane, for a row's far end. */
  path?: Pt[];
};

type Chain = { kind: "chain"; links: { id: string; part: string; entry: string; exit: string }[] };
type Block = { kind: "block"; id: string; part: string; pins: string[] };
type Item = (Chain | Block) & { side: Side; anchor: number; top: number };

/** Union-find over pin keys: pins joined by wires share a net. */
function netsOf(netlist: Netlist): (k: Key) => Key {
  const parent = new Map<Key, Key>();
  const find = (k: Key): Key => {
    const p = parent.get(k);
    if (p === undefined || p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  for (const w of netlist.wires) {
    const a = find(keyOf(w.from.c, w.from.pin));
    const b = find(keyOf(w.to.c, w.to.pin));
    if (a !== b) parent.set(a, b);
  }
  return find;
}

export function buildDiagram(netlist: Netlist, pinsOf: PinsOf): Diagram {
  const comps = netlist.components.filter((c) => c.id !== BOARD_ID && pinsOf(c.part));
  const boardPins = (pinsOf(BOARD_PART) ?? []).map((p) => p.id);
  const netOf = netsOf(netlist);

  // Every pin of every drawn part, grouped by net.
  const members = new Map<Key, Key[]>();
  const add = (k: Key) => {
    const net = netOf(k);
    const list = members.get(net) ?? [];
    list.push(k);
    members.set(net, list);
  };
  for (const pin of boardPins) add(keyOf(BOARD_ID, pin));
  for (const c of comps) for (const p of pinsOf(c.part)!) add(keyOf(c.id, p.id));

  const netPins = (k: Key) => members.get(netOf(k)) ?? [];
  const boardPinsIn = (k: Key) =>
    netPins(k)
      .filter((m) => m.startsWith(`${BOARD_ID}.`))
      .map((m) => m.slice(BOARD_ID.length + 1));
  const kindOf = (k: Key): NetKind => {
    const bp = boardPinsIn(k);
    if (bp.some(isGroundPin)) return { kind: "ground" };
    const power = bp.find(isPowerPin);
    return power ? { kind: "power", label: power } : { kind: "signal" };
  };
  const connected = (k: Key) => netPins(k).length >= 2;

  // ── The board: only the pins something is wired to.
  const shown = boardPins.filter((p) => connected(keyOf(BOARD_ID, p)));
  const left = LEFT_ORDER.filter((p) => shown.includes(p));
  const right = RIGHT_ORDER.filter((p) => shown.includes(p));
  const pinY = (i: number) => 40 + 20 * i;
  const board: DiagramBoard = {
    x: 0,
    y: 0,
    w: BOARD_W,
    h: 20 * Math.max(left.length, right.length, 1) + 50,
    pins: [
      ...left.map((pin, i) => ({
        pin,
        side: "left" as const,
        edge: { x: 0, y: pinY(i) },
        at: { x: -STUB, y: pinY(i) },
      })),
      ...right.map((pin, i) => ({
        pin,
        side: "right" as const,
        edge: { x: BOARD_W, y: pinY(i) },
        at: { x: BOARD_W + STUB, y: pinY(i) },
      })),
    ],
  };
  const boardPinAt = new Map(board.pins.map((p) => [p.pin, p]));

  // ── Rows: two-pin parts joined pin to pin by a wire that nothing else uses.
  const twoPin = new Map(comps.filter((c) => twoPinSymbol(c.part)).map((c) => [c.id, c]));
  const inline = (k: Key) => {
    const pins = netPins(k);
    if (pins.length !== 2 || kindOf(k).kind !== "signal") return false;
    const [a, b] = pins.map((m) => m.split(".")[0]!);
    return a !== b && twoPin.has(a!) && twoPin.has(b!);
  };
  const otherPin = (part: string, pin: string) => {
    const [p1, p2] = twoPinSymbol(part)!.pins;
    return pin === p1 ? p2 : p1;
  };
  /** The part on the other side of an inline wire from this pin. */
  const across = (id: string, pin: string) => {
    const k = keyOf(id, pin);
    if (!inline(k)) return null;
    const far = netPins(k).find((m) => m !== k)!;
    const dot = far.indexOf(".");
    return { id: far.slice(0, dot), pin: far.slice(dot + 1) };
  };

  // How good an end is for facing the board: a board pin best, a ground or power symbol worst.
  const endScore = (id: string, pin: string) => {
    const k = keyOf(id, pin);
    const kind = kindOf(k).kind;
    if (kind !== "signal") return 0;
    if (boardPinsIn(k).length > 0) return 3;
    return connected(k) ? 2 : 1;
  };

  const seen = new Set<string>();
  const chains: Chain[] = [];
  const walk = (startId: string, startEntry: string) => {
    const links: Chain["links"] = [];
    let id = startId;
    let entry = startEntry;
    for (;;) {
      seen.add(id);
      const part = twoPin.get(id)!.part;
      const exit = otherPin(part, entry);
      links.push({ id, part, entry, exit });
      const next = across(id, exit);
      if (!next || seen.has(next.id)) break;
      id = next.id;
      entry = next.pin;
    }
    return links;
  };
  const ends = [...twoPin.values()].filter(
    (c) => twoPinSymbol(c.part)!.pins.filter((p) => across(c.id, p)).length <= 1,
  );
  for (const c of [...ends, ...twoPin.values()]) {
    if (seen.has(c.id)) continue;
    const [p1, p2] = twoPinSymbol(c.part)!.pins;
    // Start from the pin that has no inline neighbour (one end of the row).
    const open = [p1, p2].filter((p) => !across(c.id, p));
    const candidate = open.length === 1 ? open[0]! : p1;
    const links = walk(c.id, candidate);
    // Turn the row round so its better end faces the board.
    const first = links[0]!;
    const last = links.at(-1)!;
    if (endScore(last.id, last.exit) > endScore(first.id, first.entry)) {
      links.reverse();
      for (const l of links) [l.entry, l.exit] = [l.exit, l.entry];
    }
    chains.push({ kind: "chain", links });
  }

  const blocks: Block[] = comps
    .filter((c) => !twoPin.has(c.id))
    .map((c) => ({
      kind: "block",
      id: c.id,
      part: c.part,
      pins: pinsOf(c.part)!.map((p) => p.id),
    }));

  // ── Which side of the board each row or box goes on: towards the board pins it uses.
  const outerPins = (it: Chain | Block): Key[] =>
    it.kind === "block"
      ? it.pins.map((p) => keyOf(it.id, p))
      : [
          keyOf(it.links[0]!.id, it.links[0]!.entry),
          keyOf(it.links.at(-1)!.id, it.links.at(-1)!.exit),
        ];
  const items: Item[] = [...chains, ...blocks].map((it) => {
    let toRight = 0;
    let toLeft = 0;
    for (const k of outerPins(it)) {
      if (kindOf(k).kind !== "signal") continue;
      for (const bp of boardPinsIn(k)) {
        if (isDigitalPin(bp)) toRight++;
        else toLeft++;
      }
    }
    const side: Side = toLeft > toRight ? "left" : "right";
    const ys = outerPins(it)
      .filter((k) => kindOf(k).kind === "signal")
      .flatMap(boardPinsIn)
      .map((bp) => boardPinAt.get(bp))
      .filter((p) => p?.side === side)
      .map((p) => p!.at.y);
    return { ...it, side, anchor: ys.length ? Math.min(...ys) : Infinity, top: 0 };
  });

  // ── Stack each side's rows and boxes from the top, each as close to its board pin as it can be.
  const CHAIN_H = 60;
  const blockH = (b: Block) => 20 * b.pins.length + 40;
  /** The first pin's height inside the slot: a row's line, or a box's first pin (below its name). */
  const firstPin = (it: Item) => (it.kind === "chain" ? 30 : 50);
  const slotH = (it: Item) => (it.kind === "chain" ? CHAIN_H : blockH(it) + 20);
  for (const side of ["left", "right"] as const) {
    let cursor = 0;
    const list = items
      .filter((it) => it.side === side)
      .sort(
        (a, b) =>
          a.anchor - b.anchor ||
          (a.kind === "chain" ? a.links[0]!.id : a.id).localeCompare(
            b.kind === "chain" ? b.links[0]!.id : b.id,
          ),
      );
    for (const it of list) {
      const wanted = Number.isFinite(it.anchor) ? snap20(it.anchor - firstPin(it)) : cursor;
      it.top = Math.max(cursor, wanted);
      cursor = it.top + slotH(it) + 20;
    }
  }

  // ── Every pin that needs a connection, on which side, with the wire's net.
  type Need = { net: Key; end: Endpoint; key: Key };
  const needs: Need[] = [];
  const symbols: DiagramSymbol[] = [];
  const outBlocks: DiagramBlock[] = [];
  const wires: Pt[][] = [];
  const powers: Diagram["powers"] = [];
  const grounds: Diagram["grounds"] = [];

  // Lanes are counted before the parts get their x, so place parts relative to "the item edge"
  // (ex) and shift them once the lane count is known.
  const pending: { side: Side; apply: (ex: number) => void }[] = [];

  /**
   * A pin's power or ground symbol, or its need for a wire. `out` is the way away from the part (or
   * the board); `upright` draws the textbook way (power up, ground down), where there is room.
   */
  const connect = (k: Key, at: Pt, side: Side, out: -1 | 1, upright: boolean, path?: Pt[]) => {
    if (!connected(k)) return;
    const kind = kindOf(k);
    const sideways: Dir = out === 1 ? "right" : "left";
    if (kind.kind === "power")
      powers.push({ at, label: kind.label, dir: upright ? "up" : sideways });
    else if (kind.kind === "ground") grounds.push({ at, dir: upright ? "down" : sideways });
    else needs.push({ net: netOf(k), key: k, end: { at, side, toward: out, path } });
  };

  for (const it of items) {
    const dir = it.side === "right" ? 1 : -1;
    if (it.kind === "chain") {
      const y = it.top + 30;
      pending.push({
        side: it.side,
        apply: (ex) => {
          it.links.forEach((l, i) => {
            const near = ex + dir * i * (SYMBOL_W + 20);
            const far = near + dir * SYMBOL_W;
            const [p1] = twoPinSymbol(l.part)!.pins;
            // Not mirrored when the symbol's left pin is the one on the left of the drawing.
            const leftPin = dir === 1 ? l.entry : l.exit;
            symbols.push({
              id: l.id,
              part: l.part,
              kind: twoPinSymbol(l.part)!.kind,
              x: Math.min(near, far),
              y,
              flip: leftPin !== p1,
            });
            if (i > 0)
              wires.push([
                { x: near - dir * 20, y },
                { x: near, y },
              ]);
          });
          const first = it.links[0]!;
          const last = it.links.at(-1)!;
          const end = ex + dir * (it.links.length * (SYMBOL_W + 20) - 20);
          // The end facing the board.
          const nearKey = keyOf(first.id, first.entry);
          const nearKind = kindOf(nearKey).kind;
          if (nearKind === "signal") connect(nearKey, { x: ex, y }, it.side, -dir as -1 | 1, false);
          else if (connected(nearKey)) {
            const stub = { x: ex - dir * STUB, y };
            wires.push([{ x: ex, y }, stub]);
            connect(nearKey, stub, it.side, -dir as -1 | 1, true);
          }
          // The far end: a symbol after a short stub, or a wire back under the row to its lane.
          const farKey = keyOf(last.id, last.exit);
          if (!connected(farKey)) return;
          const stub = { x: end + dir * STUB, y };
          wires.push([{ x: end, y }, stub]);
          if (kindOf(farKey).kind === "signal") {
            const under = it.top + 55;
            connect(farKey, { x: stub.x, y: under }, it.side, -dir as -1 | 1, false, [
              stub,
              { x: stub.x, y: under },
            ]);
          } else connect(farKey, stub, it.side, dir as -1 | 1, true);
        },
      });
    } else {
      const h = blockH(it);
      const boxTop = it.top + 20;
      pending.push({
        side: it.side,
        apply: (ex) => {
          const edgeX = ex + dir * STUB;
          const block: DiagramBlock = {
            id: it.id,
            part: it.part,
            icon: blockIcon(it.part),
            x: dir === 1 ? edgeX : edgeX - BLOCK_W,
            y: boxTop,
            w: BLOCK_W,
            h,
            side: it.side,
            pins: it.pins.map((pin, m) => {
              const y = boxTop + 30 + 20 * m;
              return { pin, edge: { x: edgeX, y }, at: { x: ex, y } };
            }),
          };
          outBlocks.push(block);
          for (const p of block.pins)
            connect(keyOf(it.id, p.pin), p.at, it.side, -dir as -1 | 1, false);
        },
      });
    }
  }

  // Board pins: symbols for 5V and GND, a lane for the rest.
  const boardNeeds = () => {
    for (const p of board.pins) {
      connect(keyOf(BOARD_ID, p.pin), p.at, p.side, p.side === "right" ? 1 : -1, false);
    }
  };

  // Lanes need every endpoint, and endpoints need the parts' x, which needs the lane count:
  // count the lanes from a trial placement first.
  const laneCount = { left: 0, right: 0 };
  const lanesFrom = (list: Need[]) => {
    const byNet = new Map<Key, Need[]>();
    for (const n of list) byNet.set(n.net, [...(byNet.get(n.net) ?? []), n]);
    return byNet;
  };
  const trial = () => {
    needs.length = 0;
    symbols.length = 0;
    outBlocks.length = 0;
    wires.length = 0;
    powers.length = 0;
    grounds.length = 0;
    const edge = (side: Side) =>
      side === "right"
        ? BOARD_W + LANE0 + LANE_STEP * laneCount.right + GAP
        : -LANE0 - LANE_STEP * laneCount.left - GAP;
    for (const p of pending) p.apply(edge(p.side));
    boardNeeds();
  };
  trial();
  const sideOfNet = (list: Need[]) => {
    const sides = new Set(list.map((n) => n.end.side));
    return sides.size === 1 ? [...sides][0]! : null;
  };
  for (const side of ["left", "right"] as const) {
    laneCount[side] = [...lanesFrom(needs).values()].filter(
      (l) => l.length >= 2 && sideOfNet(l) === side,
    ).length;
  }
  trial();

  // ── Draw the lanes. The net that starts highest takes the lane farthest from the board, so a
  // wire to a lower part never has to cross it.
  const junctions: Pt[] = [];
  const tags: Diagram["tags"] = [];
  const nets = [...lanesFrom(needs).entries()].filter(([, l]) => l.length >= 2);
  let tagNumber = 0;
  for (const side of ["left", "right"] as const) {
    const onSide = nets
      .filter(([, l]) => sideOfNet(l) === side)
      .sort(
        ([, a], [, b]) =>
          Math.min(...a.map((n) => n.end.at.y)) - Math.min(...b.map((n) => n.end.at.y)),
      );
    onSide.forEach(([, list], i) => {
      const dist = onSide.length - 1 - i;
      const x = side === "right" ? BOARD_W + LANE0 + LANE_STEP * dist : -LANE0 - LANE_STEP * dist;
      const ys = list.map((n) => n.end.at.y).sort((a, b) => a - b);
      wires.push([
        { x, y: ys[0]! },
        { x, y: ys.at(-1)! },
      ]);
      for (const n of list) {
        wires.push([...(n.end.path ?? []), n.end.at, { x, y: n.end.at.y }]);
      }
      // A wire that meets the lane between its ends makes a T: mark it with a dot.
      for (const y of ys.slice(1, -1)) junctions.push({ x, y });
    });
  }
  // Nets with pins on both sides of the board: a name tag at each pin instead of a wire.
  for (const [, list] of nets.filter(([, l]) => sideOfNet(l) === null)) {
    const named = list.map((n) => boardPinsIn(n.key)).find((b) => b.length > 0)?.[0];
    const text = named ?? `N${++tagNumber}`;
    for (const n of list) {
      if (n.end.path) wires.push([...n.end.path, n.end.at]);
      tags.push({ at: n.end.at, text, dir: n.end.toward });
    }
  }

  return {
    board,
    symbols,
    blocks: outBlocks,
    wires,
    junctions,
    powers,
    grounds,
    tags,
    bounds: boundsOf(board, symbols, outBlocks, wires, powers, grounds, tags),
  };
}

function boundsOf(
  board: DiagramBoard,
  symbols: DiagramSymbol[],
  blocks: DiagramBlock[],
  wires: Pt[][],
  powers: Diagram["powers"],
  grounds: Diagram["grounds"],
  tags: Diagram["tags"],
): Diagram["bounds"] {
  const xs: number[] = [board.x - 60, board.x + board.w + 60];
  const ys: number[] = [board.y - 20, board.y + board.h + 20];
  const take = (x: number[], y: number[]) => {
    xs.push(...x);
    ys.push(...y);
  };
  for (const s of symbols) take([s.x - 10, s.x + SYMBOL_W + 10], [s.y - 30, s.y + 20]);
  // A box's name is written above it, outwards from the board.
  for (const b of blocks) {
    take([b.side === "right" ? b.x + b.w + 80 : b.x - 80, b.x], [b.y - 24, b.y + b.h + 10]);
  }
  for (const line of wires) for (const p of line) take([p.x], [p.y]);
  for (const p of powers) take([p.at.x - 34, p.at.x + 34], [p.at.y - 28, p.at.y + 8]);
  for (const g of grounds) take([g.at.x - 20, g.at.x + 20], [g.at.y - 10, g.at.y + 20]);
  for (const t of tags) take([t.at.x + t.dir * 46], [t.at.y - 8, t.at.y + 8]);
  const x = Math.min(...xs) - 20;
  const y = Math.min(...ys) - 20;
  return { x, y, w: Math.max(...xs) + 20 - x, h: Math.max(...ys) + 20 - y };
}
