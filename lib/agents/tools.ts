import "server-only";
import { BENCH_ONLY_MODELS } from "@/lib/bench/parts";
import { BOARD_POS, BOARD_PART, layoutFor } from "@/lib/canvas/layout";
import { compileSketch } from "@/lib/compile/compile";
import type { CompileDiagnostic } from "@/lib/compile/schema";
import { computeBindings, type PartLookup } from "@/lib/netlist/bindings";
import {
  addComponent,
  addWire,
  defaultWireColor,
  hasWire,
  removeComponent,
} from "@/lib/netlist/edit";
import { BOARD_ID } from "@/lib/netlist/graph";
import type { Endpoint, Netlist, NetlistComponent, Wire } from "@/lib/netlist/schema";
import { getPart, PARTS } from "@/lib/parts";
import { normalise } from "@/lib/parts/search";
import { STARTER_PROJECTS } from "@/lib/projects";
import { checkSafety, type SafetyResult } from "@/lib/safety/checker";
import { libraryLookup } from "@/lib/safety/library";
import { runScenario } from "@/lib/sim/scenarios";
import type { LabChange, PlanTest, SafetyReport, TestResult } from "./run-schema";

/**
 * The agents' tools (brief §5). The AI only acts on the lab through these, and each one checks
 * its input against the verified library, so an agent cannot invent a part or a pin.
 * Lab tools return the new netlist plus the change to stream to the canvas.
 */

export type ToolError = { ok: false; error: string };
const fail = (error: string): ToolError => ({ ok: false, error });

const lookup: PartLookup = (slug) => getPart(slug);

// ---------------------------------------------------------------------------------------------
// Read-only tools

/** search_starter_projects: tested projects close to an idea, best match first. */
export function searchStarterProjects(query: string, locale: "en" | "ur" = "en") {
  const words = normalise(query)
    .split(/\s+/)
    .filter((w) => w.length > 2);
  return STARTER_PROJECTS.map((p) => {
    const text = normalise(
      [p.title.en, p.title.ur, p.problem.en, p.problem.ur, p.partSlugs.join(" ")].join(" "),
    );
    const score = words.filter((w) => text.includes(w)).length;
    return { slug: p.slug, title: p.title[locale], problem: p.problem[locale], score };
  })
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((p) => ({ slug: p.slug, title: p.title, problem: p.problem }));
}

/** search_parts: verified parts whose name, category or description matches. */
export function searchParts(query: string, locale: "en" | "ur" = "en") {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  return (
    PARTS.filter((p) => p.slug !== BOARD_PART)
      .filter((p) => {
        const text = normalise(
          [p.slug, p.name.en, p.name.ur, p.category, p.description.en].join(" "),
        );
        return words.length === 0 || words.some((w) => text.includes(w));
      })
      .map((p) => ({
        slug: p.slug,
        name: p.name[locale],
        category: p.category,
        // Not the first-circuit bench's own parts (a loose cell, a bulb): they have a drawing, but
        // no place beside the Uno.
        canPlace: layoutFor(p.slug) !== undefined && !BENCH_ONLY_MODELS.has(p.simModel),
      }))
      // Parts that can go on the bench first: the library also holds parts that are only there
      // to learn from (a cell, a bulb), and they must not crowd a real part out of the eight.
      .sort((a, b) => Number(b.canPlace) - Number(a.canPlace))
      .slice(0, 8)
  );
}

/** get_part: pins and limits of one verified part. */
export function getPartInfo(slug: string, locale: "en" | "ur" = "en") {
  const p = getPart(slug);
  if (!p) return fail(`"${slug}" is not in the verified parts library. Use search_parts.`);
  return {
    ok: true as const,
    slug: p.slug,
    name: p.name[locale],
    description: p.description[locale],
    pins: p.pins.map((pin) => ({ id: pin.id, type: pin.type })),
    ratedVoltage: p.ratedVoltage,
    defaultProps: p.defaultProps,
  };
}

// ---------------------------------------------------------------------------------------------
// Lab tools

type Box = { x: number; y: number; w: number; h: number };
const GAP = 24;

function boxOf(c: NetlistComponent | typeof BOARD_ID): Box | null {
  if (c === BOARD_ID) {
    const l = layoutFor(BOARD_PART)!;
    return { ...BOARD_POS, w: l.w, h: l.h };
  }
  const l = layoutFor(c.part);
  if (!l || c.x === undefined || c.y === undefined) return null;
  return { x: c.x, y: c.y, w: l.w, h: l.h };
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

/**
 * A free spot for a new part: a row above the board first (where outputs read well), then the
 * right side, then below. Never on top of another part.
 */
export function freeSpot(netlist: Netlist, part: string): { x: number; y: number } {
  const l = layoutFor(part)!;
  const board = boxOf(BOARD_ID)!;
  const taken = [board, ...netlist.components.map(boxOf).filter((b): b is Box => b !== null)];
  const candidates: { x: number; y: number }[] = [];
  for (let x = board.x - 120; x < board.x + board.w + 240; x += 40)
    candidates.push({ x, y: board.y - l.h - 60 });
  for (let y = board.y; y < board.y + board.h + 200; y += 40)
    candidates.push({ x: board.x + board.w + 60, y });
  for (let x = board.x; x < board.x + board.w + 240; x += 40)
    candidates.push({ x, y: board.y + board.h + 60 });
  const spot = candidates.find((c) => !taken.some((t) => overlaps({ ...c, w: l.w, h: l.h }, t)));
  return (
    spot ?? { x: board.x + board.w + 60, y: board.y + board.h + 60 * netlist.components.length }
  );
}

export type LabResult = { ok: true; netlist: Netlist; change: LabChange } | ToolError;

/** place_part: puts a verified part on the board in a free spot. */
export function placePart(
  netlist: Netlist,
  slug: string,
  props?: Record<string, number | string>,
  at?: { x: number; y: number },
): LabResult & { id?: string } {
  const p = getPart(slug);
  if (!p) return fail(`"${slug}" is not in the verified parts library.`);
  if (slug === BOARD_PART) return fail("The Arduino Uno is already on the board.");
  if (!layoutFor(slug) || BENCH_ONLY_MODELS.has(p.simModel))
    return fail(`${p.name.en} cannot be placed in the lab yet.`);
  if (netlist.components.length >= 12) return fail("The board is full (12 parts at most).");
  const spot = at ?? freeSpot(netlist, slug);
  const added = addComponent(netlist, slug, spot, { ...p.defaultProps, ...props });
  const component = added.netlist.components.find((c) => c.id === added.id)!;
  return {
    ok: true,
    netlist: added.netlist,
    change: { op: "addPart", component },
    id: added.id,
  };
}

/** The pins an endpoint may use: the board's pins, or the part's pins from the library. */
function checkEndpoint(netlist: Netlist, e: Endpoint): string | null {
  const part = e.c === BOARD_ID ? BOARD_PART : netlist.components.find((c) => c.id === e.c)?.part;
  if (!part) return `There is no part "${e.c}" on the board.`;
  const pins = Object.keys(layoutFor(part)?.pins ?? {});
  if (!pins.includes(e.pin)) return `${e.c} has no pin "${e.pin}". Its pins: ${pins.join(", ")}.`;
  return null;
}

const typeOf = (netlist: Netlist) => (e: Endpoint) => {
  const part = netlist.components.find((c) => c.id === e.c)?.part;
  return part ? getPart(part)?.pins.find((p) => p.id === e.pin)?.type : undefined;
};

/** connect: a wire between two pins, coloured by the team's convention. */
export function connect(netlist: Netlist, a: Endpoint, b: Endpoint): LabResult {
  const problem = checkEndpoint(netlist, a) ?? checkEndpoint(netlist, b);
  if (problem) return fail(problem);
  if (a.c === b.c && a.pin === b.pin) return fail("A wire needs two different pins.");
  if (hasWire(netlist, a, b)) return fail("That wire is already there.");
  const wire: Wire = { from: a, to: b, color: defaultWireColor(a, b, typeOf(netlist)) };
  return { ok: true, netlist: addWire(netlist, a, b, wire.color), change: { op: "addWire", wire } };
}

/** disconnect: removes the wire between two pins. */
export function disconnect(netlist: Netlist, a: Endpoint, b: Endpoint): LabResult {
  if (!hasWire(netlist, a, b)) return fail("There is no wire between those pins.");
  const same = (x: Endpoint, y: Endpoint) => x.c === y.c && x.pin === y.pin;
  const wires = netlist.wires.filter(
    (w) => !((same(w.from, a) && same(w.to, b)) || (same(w.from, b) && same(w.to, a))),
  );
  return { ok: true, netlist: { ...netlist, wires }, change: { op: "removeWire", from: a, to: b } };
}

/** Applies a streamed change to a netlist (the lab does the same on the client). */
/** remove_part: takes one part off the board, with every wire on it. Never the Uno. */
export function removePart(netlist: Netlist, id: string): LabResult {
  if (id === BOARD_ID) return fail("The Arduino Uno stays on the board.");
  if (!netlist.components.some((c) => c.id === id)) return fail(`There is no part "${id}".`);
  return { ok: true, netlist: removeComponent(netlist, id), change: { op: "removePart", id } };
}

/** check_code: does the sketch compile? The compiler's own messages when it does not. */
export async function checkCode(
  code: string,
  compile: typeof compileSketch = compileSketch,
): Promise<{ ok: true } | { ok: false; error: string; diagnostics?: CompileDiagnostic[] }> {
  const compiled = await compile(code);
  if (compiled.ok) return { ok: true };
  if (compiled.reason === "compile-error")
    return { ok: false, error: "The code does not compile.", diagnostics: compiled.diagnostics };
  // The checker could not be reached, or refused the code: not a reason to rewrite it blindly.
  return { ok: false, error: `The code checker did not answer (${compiled.reason}).` };
}

export function applyChange(netlist: Netlist, change: LabChange): Netlist {
  switch (change.op) {
    case "addPart":
      return { ...netlist, components: [...netlist.components, change.component] };
    case "addWire":
      return addWire(netlist, change.wire.from, change.wire.to, change.wire.color);
    case "removeWire": {
      const r = disconnect(netlist, change.from, change.to);
      return r.ok ? r.netlist : netlist;
    }
    case "removePart":
      return removeComponent(netlist, change.id);
    case "setCode":
      return netlist;
  }
}

// ---------------------------------------------------------------------------------------------
// Safety (no AI: the deterministic checker in lib/safety)

/** check_circuit_safety: pass, warn or block, with an English line per issue for the AI. */
export function checkCircuitSafety(netlist: Netlist): SafetyResult {
  return checkSafety(netlist, libraryLookup);
}

/** What the student's lab receives: the issues without the AI's English lines. */
export function safetyReport(result: SafetyResult): SafetyReport {
  return {
    status: result.status,
    issues: result.issues.map(({ rule, level, componentIds, values }) => ({
      rule,
      level,
      componentIds,
      values,
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// Testing (no AI: compile, then run each test in the simulator through the real wiring, then
// check safety. A circuit the safety check blocks fails, even when every test passes.)

export type TestRun =
  | { ok: true; passed: boolean; results: TestResult[]; safety: SafetyResult }
  | { ok: false; reason: "compile"; diagnostics: CompileDiagnostic[] }
  | { ok: false; reason: "offline" | "busy" | "invalid" };

export async function runTests(
  netlist: Netlist,
  code: string,
  tests: PlanTest[],
  compile: typeof compileSketch = compileSketch,
): Promise<TestRun> {
  const compiled = await compile(code);
  if (!compiled.ok) {
    if (compiled.reason === "compile-error") {
      return { ok: false, reason: "compile", diagnostics: compiled.diagnostics };
    }
    if (compiled.reason === "offline") return { ok: false, reason: "offline" };
    if (compiled.reason === "busy" || compiled.reason === "timeout")
      return { ok: false, reason: "busy" };
    return { ok: false, reason: "invalid" };
  }
  const bindings = computeBindings(netlist, lookup);
  const results = tests.map(({ label, scenario }): TestResult => {
    const r = runScenario(compiled.hex, scenario, { bindings });
    return {
      label,
      passed: r.passed,
      checks: r.checks.map((c) => ({
        pin: c.pin,
        expected: c.expected,
        actual: c.actual,
        passed: c.passed,
        parts: c.parts ?? [],
      })),
      notes: r.checks
        .filter((c) => !c.passed)
        .map((c) => c.note ?? `${c.pin} should be ${c.expected} but was ${c.actual}.`),
    };
  });
  const safety = checkCircuitSafety(netlist);
  return {
    ok: true,
    passed: results.every((r) => r.passed) && safety.status !== "block",
    results,
    safety,
  };
}
