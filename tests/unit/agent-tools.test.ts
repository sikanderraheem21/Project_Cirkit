import { describe, expect, it } from "vitest";
import { BOARD_POS, BOARD_PART, layoutFor } from "@/lib/canvas/layout";
import type { Netlist } from "@/lib/netlist/schema";
import { getStarterProject } from "@/lib/projects";
import {
  applyChange,
  checkCode,
  connect,
  disconnect,
  getPartInfo,
  placePart,
  removePart,
  runTests,
  safetyReport,
  searchParts,
  searchStarterProjects,
} from "@/lib/agents/tools";
import type { PlanTest } from "@/lib/agents/run-schema";

const project = getStarterProject("thirsty-plant-alarm")!;
const reference = (): Netlist => structuredClone(project.referenceCircuit!);
const empty = (): Netlist => ({ board: "arduino-uno", components: [], wires: [] });
const tests: PlanTest[] = project.testScenarios.map((s) => ({ label: s.name, scenario: s }));

describe("read-only tools", () => {
  it("search_starter_projects finds the plant alarm from an idea", () => {
    expect(searchStarterProjects("tell me when my plant needs water")[0]?.slug).toBe(
      "thirsty-plant-alarm",
    );
    expect(searchStarterProjects("zz qq")).toEqual([]);
  });

  it("search_parts finds verified parts and never offers the board", () => {
    const found = searchParts("buzzer").map((p) => p.slug);
    expect(found).toContain("piezo-buzzer");
    expect(searchParts("").map((p) => p.slug)).not.toContain(BOARD_PART);
  });

  it("get_part refuses parts that are not in the library", () => {
    expect(getPartInfo("flux-capacitor")).toMatchObject({ ok: false });
    const led = getPartInfo("led-red");
    expect(led.ok && led.pins.map((p) => p.id)).toEqual(["A", "C"]);
  });
});

describe("lab tools", () => {
  it("remove_part takes a part and its wires, and never the Uno or a part that is not there", () => {
    const n = reference();
    const r = removePart(n, "bz1");
    expect(r.ok && r.change).toEqual({ op: "removePart", id: "bz1" });
    expect(r.ok && r.netlist.components.some((c) => c.id === "bz1")).toBe(false);
    expect(r.ok && r.netlist.wires.some((w) => w.from.c === "bz1" || w.to.c === "bz1")).toBe(false);
    // The stream's change does the same thing in the lab.
    expect(r.ok && applyChange(n, r.change)).toEqual(r.ok && r.netlist);
    expect(removePart(n, "uno").ok).toBe(false);
    expect(removePart(n, "ghost1").ok).toBe(false);
  });

  it("check_code passes the compiler's verdict on, and does not call a silent checker an error in the code", async () => {
    const ok = await checkCode("x", async () => ({ ok: true, hex: ":00", cached: true }) as never);
    expect(ok).toEqual({ ok: true });
    const diagnostics = [{ line: 3, column: 1, severity: "error", message: "expected ';'" }];
    const bad = await checkCode(
      "x",
      async () => ({ ok: false, reason: "compile-error", diagnostics }) as never,
    );
    expect(bad).toMatchObject({ ok: false, diagnostics });
    const away = await checkCode("x", async () => ({ ok: false, reason: "offline" }) as never);
    expect(away.ok).toBe(false);
    expect(away).not.toHaveProperty("diagnostics");
  });

  it("place_part refuses unknown parts and a second board", () => {
    expect(placePart(empty(), "flux-capacitor").ok).toBe(false);
    expect(placePart(empty(), BOARD_PART).ok).toBe(false);
  });

  it("place_part uses the part's default props and never stacks parts", () => {
    let n = empty();
    const r = placePart(n, "resistor");
    expect(r.ok && r.change.op === "addPart" && r.change.component.props).toMatchObject({
      ohms: expect.any(Number),
    });
    for (const slug of [
      "led-red",
      "resistor",
      "piezo-buzzer",
      "soil-moisture-capacitive",
      "led-green",
      "potentiometer",
    ]) {
      const placed = placePart(n, slug);
      if (!placed.ok) throw new Error(placed.error);
      n = placed.netlist;
    }
    const board = layoutFor(BOARD_PART)!;
    const boxes = [
      { ...BOARD_POS, w: board.w, h: board.h },
      ...n.components.map((c) => ({ x: c.x!, y: c.y!, ...layoutFor(c.part)! })),
    ];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i]!, boxes[j]!];
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart, `${i} and ${j} overlap`).toBe(true);
      }
  });

  it("connect checks pins against the library and colours the wire", () => {
    const placed = placePart(empty(), "led-red");
    if (!placed.ok) throw new Error(placed.error);
    const n = placed.netlist;
    expect(connect(n, { c: "led1", pin: "X" }, { c: "uno", pin: "D8" })).toMatchObject({
      ok: false,
      error: expect.stringContaining("A, C"),
    });
    expect(connect(n, { c: "led9", pin: "A" }, { c: "uno", pin: "D8" }).ok).toBe(false);
    expect(connect(n, { c: "uno", pin: "D99" }, { c: "led1", pin: "A" }).ok).toBe(false);

    const r = connect(n, { c: "led1", pin: "C" }, { c: "uno", pin: "GND" });
    expect(r.ok && r.change).toMatchObject({ op: "addWire", wire: { color: "ground" } });
    if (!r.ok) return;
    expect(connect(r.netlist, { c: "uno", pin: "GND" }, { c: "led1", pin: "C" }).ok).toBe(false);
  });

  it("disconnect removes a wire, in either direction", () => {
    const n = reference();
    expect(disconnect(n, { c: "uno", pin: "D7" }, { c: "led1", pin: "A" }).ok).toBe(false);
    const r = disconnect(n, { c: "led1", pin: "A" }, { c: "uno", pin: "D8" });
    expect(r.ok && r.netlist.wires).toHaveLength(n.wires.length - 1);
  });

  it("applyChange replays streamed changes to the same circuit", () => {
    let n = empty();
    let replay = empty();
    const placed = placePart(n, "led-red");
    if (!placed.ok) throw new Error(placed.error);
    const wired = connect(placed.netlist, { c: "uno", pin: "D8" }, { c: "led1", pin: "A" });
    if (!wired.ok) throw new Error(wired.error);
    n = wired.netlist;
    for (const change of [placed.change, wired.change]) replay = applyChange(replay, change);
    expect(replay).toEqual(n);
  });
});

// Each run simulates 2 scenarios × 3 s on the real chip (~3.5 s of CPU, more when files run in parallel).
const SIM_TIMEOUT = 30_000;

describe("runTests", () => {
  it(
    "passes the reference project (precompiled, no compiler needed)",
    async () => {
      const run = await runTests(reference(), project.referenceCode!, tests);
      expect(run.ok && run.passed).toBe(true);
      expect(run.ok && run.safety.status).toBe("pass");
    },
    SIM_TIMEOUT,
  );

  it(
    "fails a circuit the safety check blocks, even when every test passes",
    async () => {
      // The LED's cathode straight to GND: it still lights, but nothing limits the current.
      const n = reference();
      for (const w of n.wires)
        if (w.from.c === "led1" && w.from.pin === "C") w.to = { c: "uno", pin: "GND" };
      const run = await runTests(n, project.referenceCode!, tests);
      if (!run.ok) throw new Error(run.reason);
      expect(run.results.every((r) => r.passed)).toBe(true);
      expect(run.passed).toBe(false);
      expect(run.safety.status).toBe("block");
      expect(run.safety.issues[0]).toMatchObject({ rule: "noResistor", componentIds: ["led1"] });
      // The student's lab gets the rule and values; the English line stays with the AI.
      expect(safetyReport(run.safety).issues[0]).not.toHaveProperty("message");
    },
    SIM_TIMEOUT,
  );

  it(
    "the D7 miswire fails Dry soil, and says why",
    async () => {
      const n = reference();
      for (const w of n.wires) if (w.from.pin === "D8") w.from.pin = "D7";
      const run = await runTests(n, project.referenceCode!, tests);
      if (!run.ok) throw new Error(run.reason);
      expect(run.passed).toBe(false);
      // A logic bug, not a safety one.
      expect(run.safety.status).toBe("pass");
      const dry = run.results.find((r) => r.label === "Dry soil")!;
      expect(dry.passed).toBe(false);
      expect(dry.checks.find((c) => c.pin === "D8")).toMatchObject({
        expected: "HIGH",
        actual: "LOW",
        parts: [],
      });
      expect(dry.notes.join(" ")).toContain("led1 is on D7");
    },
    SIM_TIMEOUT,
  );

  it("reports compile errors and an unreachable compiler", async () => {
    const diagnostics = [
      { line: 3, column: null, severity: "error" as const, message: "expected ';'" },
    ];
    const broken = await runTests(reference(), "x", tests, async () => ({
      ok: false,
      reason: "compile-error",
      diagnostics,
    }));
    expect(broken).toEqual({ ok: false, reason: "compile", diagnostics });
    const offline = await runTests(reference(), "x", tests, async () => ({
      ok: false,
      reason: "offline",
      diagnostics: [],
    }));
    expect(offline).toEqual({ ok: false, reason: "offline" });
  });
});
