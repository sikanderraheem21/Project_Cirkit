import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import blankSketch from "@/data/sketches/blank.json";
import { applyLabChange } from "@/lib/agents/lab";
import { runStage } from "@/lib/agents/orchestrator";
import { useAgentRun } from "@/lib/agents/run-store";
import type { AgentEvent, RunRequest } from "@/lib/agents/run-schema";
import type { Netlist } from "@/lib/netlist/schema";
import { getStarterProject } from "@/lib/projects";
import { useWorkspace } from "@/lib/workspace/store";

const empty = (): Netlist => ({ board: "arduino-uno", components: [], wires: [] });
const IDEA = "an alarm that tells me when my plant needs water";
const D7 = { from: { c: "uno", pin: "D7" }, to: { c: "led1", pin: "A" } };
const D8 = { from: { c: "uno", pin: "D8" }, to: { c: "led1", pin: "A" } };

const wired = (end: { c: string; pin: string }) =>
  useWorkspace
    .getState()
    .netlist.wires.some(
      (w) =>
        (w.from.c === end.c && w.from.pin === end.pin) ||
        (w.to.c === end.c && w.to.pin === end.pin),
    );

/** The browser's fetch, answered by the real orchestrator (demo mode, no pauses) as SSE. */
const fetchStub = vi.fn(async (_url: string, init: { body: string }) => {
  const req = JSON.parse(init.body) as RunRequest;
  const events: AgentEvent[] = [];
  await runStage(req, { demoMode: true, pauseMs: 0 }, (e) => events.push(e));
  const text = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");
  // Odd-sized chunks, so events arrive split across reads like on a slow phone.
  const bytes = new TextEncoder().encode(text);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 97) controller.enqueue(bytes.slice(i, i + 97));
      controller.close();
    },
  });
  return new Response(body, { status: 200 });
});

async function until(check: () => boolean, ms = 25_000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 20));
  }
}
const settled = () => useAgentRun.getState().running === null;
const waitForChoice = (id: string) =>
  until(() => settled() && useAgentRun.getState().choice?.id === id);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchStub);
  // The fastest building speed: no wait between the AI's changes, so each test fits its limit.
  useAgentRun.getState().setPace(5);
  useWorkspace.getState().init("new", empty(), blankSketch.code, {});
  useAgentRun.getState().connect({
    sensorInitial: (part) => (part === "soil-moisture-capacitive" ? 420 : undefined),
    beforeChange: () => {},
  });
});
afterEach(() => {
  useAgentRun.getState().reset();
  vi.unstubAllGlobals();
});

describe("applyLabChange (the lab's side of a lab event)", () => {
  const start = { netlist: empty(), code: "" };
  const led = { id: "led1", part: "led-red", x: 0, y: 0, props: {} };

  it("adds a part once, even if the event arrives twice", () => {
    const once = applyLabChange(start, { op: "addPart", component: led });
    expect(applyLabChange(once, { op: "addPart", component: led })).toBe(once);
  });

  it("removes a wire given either way round", () => {
    const placed = applyLabChange(start, { op: "addPart", component: led });
    const withWire = applyLabChange(placed, { op: "addWire", wire: { ...D7, color: "signal" } });
    const removed = applyLabChange(withWire, { op: "removeWire", from: D7.to, to: D7.from });
    expect(removed.netlist.wires).toHaveLength(0);
    expect(applyLabChange(start, { op: "removeWire", ...D7 })).toBe(start);
  });

  it("skips a wire to a part that is not on the bench (undone while the AI was building)", () => {
    expect(applyLabChange(start, { op: "addWire", wire: { ...D7, color: "signal" } })).toBe(start);
  });

  it("sets the code without touching the circuit", () => {
    const next = applyLabChange(start, { op: "setCode", code: "void setup(){}" });
    expect(next.code).toBe("void setup(){}");
    expect(next.netlist).toBe(start.netlist);
  });
});

describe("the run store when the answer stops half way", () => {
  it("says so instead of going quiet", async () => {
    const cut = `data: ${JSON.stringify({ type: "say", agent: "planner", tone: "info", text: "Hm" })}\n\n`;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(cut, { status: 200 })),
    );
    useAgentRun.getState().start(IDEA, "en");
    await until(() => settled() && useAgentRun.getState().error !== null);
    expect(useAgentRun.getState().error).toEqual({ reason: "offline", stage: "plan" });
  });
});

describe("the run store (demo run, end to end)", () => {
  it("plans, builds, fails on D7, lets the AI fix it, undoes and approves", async () => {
    const run = useAgentRun.getState;
    run().start(IDEA, "en");
    await waitForChoice("approvePlan");
    expect(run().plan?.title).toBe("Thirsty Plant Alarm");
    expect(useWorkspace.getState().netlist.components).toHaveLength(0);

    // Yes, build it: parts → design → test run by themselves until the student must choose.
    run().choose("build");
    await waitForChoice("helpFind");
    expect(useWorkspace.getState().netlist.components).toHaveLength(4);
    expect(useWorkspace.getState().sensorValues.soil1).toBe(420);
    expect(wired(D7.from)).toBe(true);
    expect(run().snapshots).toHaveLength(2);
    const failed = run().items.findLast((i) => i.kind === "test");
    expect(failed).toMatchObject({ kind: "test", passed: false });

    run().choose("aiFix");
    await waitForChoice("approveFix");
    expect(wired(D8.from)).toBe(true);
    expect(wired(D7.from)).toBe(false);
    expect(run().attempt).toBe(1);

    // The student checks the AI's fix and says undo: the bug is back.
    run().choose("undo");
    expect(wired(D7.from)).toBe(true);
    expect(run().looking).toBe(true);
    expect(run().items.at(-1)).toMatchObject({ kind: "note", note: "undone" });

    run().testAgain();
    await waitForChoice("helpFind");
    run().choose("aiFix");
    await waitForChoice("approveFix");
    run().choose("approve");
    expect(run().finished).toBe(true);
    expect(run().items.at(-1)).toMatchObject({ kind: "note", note: "aiFixed" });
  }, 60_000);

  it("builds at the student's pace, and the pace meter works in the middle of a build", async () => {
    const run = useAgentRun.getState();
    run.setPace(99);
    expect(useAgentRun.getState().pace).toBe(5);
    run.setPace(4); // one second between two changes
    const placed = () => useWorkspace.getState().netlist.components.length;
    run.start(IDEA, "en");
    await waitForChoice("approvePlan");
    useAgentRun.getState().choose("build");
    await until(() => placed() === 1);
    const first = Date.now();
    await until(() => placed() === 2);
    expect(Date.now() - first).toBeGreaterThanOrEqual(900);
    // The rabbit end of the meter: the rest arrives at once.
    useAgentRun.getState().setPace(5);
    await until(() => placed() === 4, 1000);
  }, 60_000);

  it("praises the student who finds the mistake themselves", async () => {
    const run = useAgentRun.getState;
    run().start(IDEA, "en");
    await waitForChoice("approvePlan");
    run().choose("build");
    await waitForChoice("helpFind");

    run().choose("iLook");
    expect(run().looking).toBe(true);
    // The student moves the LED wire from D7 to D8 on the canvas.
    const w = useWorkspace.getState();
    const index = w.netlist.wires.findIndex((x) => x.from.pin === "D7" || x.to.pin === "D7");
    w.removeWire(index);
    w.connect(D8.from, D8.to, () => "digital");

    run().testAgain();
    await until(() => settled() && run().finished);
    expect(run().items.at(-1)).toMatchObject({ kind: "note", note: "youFixed" });
    expect(run().choice).toBeNull();
  }, 60_000);

  it("asks the student to start over when the idea changes, and reports a lost connection", async () => {
    const run = useAgentRun.getState;
    run().start(IDEA, "en");
    await waitForChoice("approvePlan");
    run().choose("changeIdea");
    expect(run().idea).toBeNull();

    fetchStub.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    run().start(IDEA, "en");
    await until(() => settled() && run().error !== null);
    expect(run().error).toEqual({ reason: "offline", stage: "plan" });

    run().retry();
    await waitForChoice("approvePlan");
    expect(run().error).toBeNull();
  }, 30_000);
});

describe("the run store in Guide me mode (the student wires it)", () => {
  const reference = getStarterProject("thirsty-plant-alarm")!.referenceCircuit!;

  async function startGuide() {
    const run = useAgentRun.getState;
    run().start(IDEA, "en");
    await waitForChoice("approvePlan");
    run().choose("guide");
    await waitForChoice("testMine");
    return run;
  }

  it("keeps the hints as steps, places no parts, and praises a first-time pass", async () => {
    const run = await startGuide();
    expect(run().mode).toBe("guide");
    expect(run().hints.length).toBeGreaterThanOrEqual(4);
    // The hints live in the checklist, not in the timeline (which keeps the Planner's lines).
    const hints = new Set(run().hints);
    expect(run().items.some((i) => i.kind === "say" && hints.has(i.text))).toBe(false);
    expect(useWorkspace.getState().netlist.components).toHaveLength(0);
    expect(useWorkspace.getState().code).not.toBe(blankSketch.code);

    // The student wires the whole circuit themselves, then tests it.
    useWorkspace.getState().replaceNetlist(structuredClone(reference));
    run().choose("test");
    await until(() => settled() && run().finished);
    expect(run().items.at(-1)).toMatchObject({ kind: "note", note: "youBuilt" });
  }, 60_000);

  it("never offers an AI fix: a failed test says what is wrong and lets the student try again", async () => {
    const run = await startGuide();
    run().choose("test"); // nothing wired yet
    await until(() => settled() && run().looking);
    expect(run().choice).toBeNull();
    expect(run().items.at(-1)).toMatchObject({ kind: "note", note: "notYet" });
    expect(run().items.findLast((i) => i.kind === "test")).toMatchObject({ passed: false });

    useWorkspace.getState().replaceNetlist(structuredClone(reference));
    run().testAgain();
    await until(() => settled() && run().finished);
    expect(run().items.at(-1)).toMatchObject({ kind: "note", note: "youFixed" });
  }, 60_000);
});
