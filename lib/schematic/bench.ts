// The circuit diagram for the first-circuit bench (lib/bench), which has no Uno to lay parts
// around. Each part's symbol sits where the part sits on the bench, and each wire runs in straight
// lines with one corner, so a loop built as a loop reads as the loop in a science book.
// Pure and Zod-free, like layout.ts.
//
// shortcut: symbols are only drawn lying flat, and wires may run along each other. Upgrade to a
// tidy layout (as layout.ts has for the Uno) if diagrams of big bench circuits get hard to read.
import { layoutFor } from "@/lib/canvas/layout";
import type { Netlist } from "@/lib/netlist/schema";
import type { Diagram, DiagramSymbol, Pt } from "./layout";
import { SYMBOL_W, twoPinSymbol } from "./symbols";

/** The bench's drawings are about twice the size a symbol needs. */
const SCALE = 0.5;
const STUB = 10;
const snap = (v: number) => Math.round(v / 10) * 10;

type Box = { x1: number; x2: number; y1: number; y2: number };

/** Whether a straight piece, level or upright, runs through a box. */
function crosses(a: Pt, b: Pt, box: Box): boolean {
  const [x1, x2] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y1, y2] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  return x1 < box.x2 && x2 > box.x1 && y1 < box.y2 && y2 > box.y1;
}

export function buildBenchDiagram(netlist: Netlist): Diagram {
  const symbols: DiagramSymbol[] = [];
  /** Where each pin's wire starts, and which way it leaves the symbol. */
  const pins = new Map<string, { at: Pt; out: -1 | 1 }>();
  for (const c of netlist.components) {
    const symbol = twoPinSymbol(c.part);
    const layout = layoutFor(c.part);
    if (!symbol || !layout) continue;
    const x = snap(((c.x ?? 40) + layout.w / 2) * SCALE - SYMBOL_W / 2);
    const y = snap(((c.y ?? 40) + layout.h / 2) * SCALE);
    const [first, second] = symbol.pins;
    // Mirrored when the drawing has the first pin on its right (a cell's plus), so they agree.
    const flip = (layout.pins[first]?.[0] ?? 0) > (layout.pins[second]?.[0] ?? 0);
    symbols.push({ id: c.id, part: c.part, kind: symbol.kind, x, y, flip });
    pins.set(`${c.id}.${flip ? second : first}`, { at: { x, y }, out: -1 });
    pins.set(`${c.id}.${flip ? first : second}`, { at: { x: x + SYMBOL_W, y }, out: 1 });
  }

  // A symbol's own drawing, a little inside its ends so its own wires do not count as crossing it.
  const boxes: Box[] = symbols.map((s) => ({
    x1: s.x + 2,
    x2: s.x + SYMBOL_W - 2,
    y1: s.y - 12,
    y2: s.y + 12,
  }));
  const hits = (line: Pt[]) =>
    line
      .slice(1)
      .reduce((n, p, i) => n + boxes.filter((box) => crosses(line[i]!, p, box)).length, 0);

  const wires: Pt[][] = [];
  const used = new Map<string, number>();
  for (const w of netlist.wires) {
    const keys = [`${w.from.c}.${w.from.pin}`, `${w.to.c}.${w.to.pin}`] as const;
    const a = pins.get(keys[0]);
    const b = pins.get(keys[1]);
    if (!a || !b) continue;
    for (const key of keys) used.set(key, (used.get(key) ?? 0) + 1);
    const a1 = { x: a.at.x + a.out * STUB, y: a.at.y };
    const b1 = { x: b.at.x + b.out * STUB, y: b.at.y };
    // Down (or up) first, or along first: whichever runs through fewer symbols.
    const upright = [a.at, a1, { x: a1.x, y: b1.y }, b1, b.at];
    const level = [a.at, a1, { x: b1.x, y: a1.y }, b1, b.at];
    wires.push(hits(level) < hits(upright) ? level : upright);
  }

  // A dot where two or more wires leave the same pin.
  const junctions: Pt[] = [];
  for (const [key, count] of used) {
    const pin = pins.get(key);
    if (pin && count > 1) junctions.push({ x: pin.at.x + pin.out * STUB, y: pin.at.y });
  }

  const xs = [...symbols.flatMap((s) => [s.x, s.x + SYMBOL_W]), ...wires.flat().map((p) => p.x)];
  const ys = [...symbols.flatMap((s) => [s.y - 31, s.y + 16]), ...wires.flat().map((p) => p.y)];
  const x = (xs.length ? Math.min(...xs) : 0) - 30;
  const y = (ys.length ? Math.min(...ys) : 0) - 30;
  return {
    // No board on this bench: an empty one, which the diagram does not draw.
    board: { x: 0, y: 0, w: 0, h: 0, pins: [] },
    symbols,
    blocks: [],
    wires,
    junctions,
    powers: [],
    grounds: [],
    tags: [],
    bounds: {
      x,
      y,
      w: Math.max(240, (xs.length ? Math.max(...xs) : 0) + 30 - x),
      h: Math.max(160, (ys.length ? Math.max(...ys) : 0) + 30 - y),
    },
  };
}
