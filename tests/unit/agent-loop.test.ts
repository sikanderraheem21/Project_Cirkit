import { describe, expect, it } from "vitest";
import type { Netlist } from "@/lib/netlist/schema";
import { getStarterProject } from "@/lib/projects";
import type { AgentRunner } from "@/lib/agents/live";
import { checkPlan, runLiveStage } from "@/lib/agents/live";
import { DEMO_RUNS, runStage } from "@/lib/agents/orchestrator";
import type { AgentEvent, Plan, RunRequest, RunStage } from "@/lib/agents/run-schema";
import { applyChange } from "@/lib/agents/tools";

const project = getStarterProject("thirsty-plant-alarm")!;
const empty = (): Netlist => ({ board: "arduino-uno", components: [], wires: [] });

/** A lab that applies streamed events the way the client does. */
function lab(locale: "en" | "ur" = "en", mode: "build" | "guide" = "build") {
  const state = {
    idea: "an alarm that tells me when my plant needs water",
    locale,
    mode,
    plan: null as Plan | null,
    netlist: empty(),
    code: "",
    attempt: 0,
  };
  const req = (stage: RunStage): RunRequest => ({ stage, ...state });
  async function run(stage: RunStage, env: Parameters<typeof runStage>[1] = { demoMode: true }) {
    const events: AgentEvent[] = [];
    await runStage(req(stage), env, (e) => {
      events.push(e);
      if (e.type === "plan") state.plan = e.plan;
      if (e.type === "lab") {
        if (e.change.op === "setCode") state.code = e.change.code;
        else state.netlist = applyChange(state.netlist, e.change);
      }
      if (e.type === "done") state.attempt = e.attempt;
    });
    return events;
  }
  return { state, run };
}

/** Tests that run the simulator (~3.5 s of CPU per test run, more when files run in parallel). */
const SIM_TIMEOUT = 30_000;

const last = (events: AgentEvent[]) => events.at(-1);
const choiceOf = (events: AgentEvent[]) => events.find((e) => e.type === "choice");
const testOf = (events: AgentEvent[]) => events.find((e) => e.type === "test");

describe("demo run (brief §5: the D7 → D8 fix)", () => {
  it(
    "goes from an idea to a passing, approved project",
    async () => {
      const { state, run } = lab();

      const plan = await run("plan");
      expect(state.plan?.basedOn).toBe("thirsty-plant-alarm");
      expect(choiceOf(plan)).toEqual({ type: "choice", id: "approvePlan", recommended: "build" });
      expect(last(plan)).toEqual({ type: "done", next: null, attempt: 0 });

      expect(last(await run("parts"))).toMatchObject({ type: "done", next: "design" });
      expect(state.netlist.components).toHaveLength(4);

      expect(last(await run("design"))).toMatchObject({ type: "done", next: "test" });
      expect(state.code).toBe(project.referenceCode);

      // The scripted bug: the LED is on D7, the code uses D8, so Dry soil fails.
      const first = await run("test");
      const t1 = testOf(first);
      expect(t1?.type === "test" && t1.passed).toBe(false);
      expect(choiceOf(first)).toMatchObject({ id: "helpFind", recommended: "aiFix" });

      const fix = await run("fix");
      expect(last(fix)).toEqual({ type: "done", next: "test", attempt: 1 });

      const second = await run("test");
      const t2 = testOf(second);
      expect(t2?.type === "test" && t2.passed).toBe(true);
      expect(choiceOf(second)).toMatchObject({ id: "approveFix", recommended: "approve" });
      // The fixed circuit is the tested reference circuit.
      expect(new Set(state.netlist.wires.map((w) => JSON.stringify(w)))).toEqual(
        new Set(project.referenceCircuit!.wires.map((w) => JSON.stringify(w))),
      );
    },
    SIM_TIMEOUT,
  );

  it(
    "a student who fixes the wire themselves gets a pass with no approval needed",
    async () => {
      const { state, run } = lab();
      await run("plan");
      await run("parts");
      await run("design");
      state.netlist = {
        ...state.netlist,
        wires: state.netlist.wires.map((w) =>
          w.from.pin === "D7" ? { ...w, from: { ...w.from, pin: "D8" } } : w,
        ),
      };
      const events = await run("test");
      const t = testOf(events);
      expect(t?.type === "test" && t.passed).toBe(true);
      expect(choiceOf(events)).toBeUndefined();
    },
    SIM_TIMEOUT,
  );

  it(
    "Guide me: hints and code, no parts placed, then the student's circuit is tested",
    async () => {
      const { state, run } = lab("ur", "guide");
      await run("plan");
      const guide = await run("guide");
      expect(state.netlist.components).toHaveLength(0);
      expect(state.code).toBe(project.referenceCode);
      expect(guide.filter((e) => e.type === "say").length).toBeGreaterThanOrEqual(3);
      expect(choiceOf(guide)).toMatchObject({ id: "testMine" });

      const test = await run("test");
      const t = testOf(test);
      expect(t?.type === "test" && t.passed).toBe(false);
      expect(choiceOf(test)).toBeUndefined(); // Guide me never fixes it for the student
    },
    SIM_TIMEOUT,
  );

  it("says so when the idea is not the demo project, and refuses other projects' stages", async () => {
    const { state, run } = lab();
    state.idea = "a robot that dances";
    const plan = await run("plan");
    expect(plan[0]).toMatchObject({ type: "say", text: DEMO_RUNS.en.notThisIdea });

    state.plan = { ...state.plan!, basedOn: "automatic-night-light" };
    expect(await run("parts")).toEqual([
      { type: "error", reason: "demoOnly" },
      { type: "done", next: null, attempt: 0 },
    ]);
  });

  it(
    "stops offering AI fixes after 3 tries",
    async () => {
      const { state, run } = lab();
      await run("plan");
      await run("parts");
      await run("design");
      state.attempt = 3;
      expect(choiceOf(await run("test"))).toBeUndefined();
    },
    SIM_TIMEOUT,
  );

  it("refuses later stages without a plan", async () => {
    const { run } = lab();
    expect((await run("test"))[0]).toEqual({ type: "error", reason: "invalid" });
  });
});

describe("recorded runs", () => {
  it("use the project's own tests, code and part positions", () => {
    for (const run of Object.values(DEMO_RUNS)) {
      const planEvent = run.stages.plan.find((e) => e.type === "plan");
      expect(planEvent?.type === "plan" && planEvent.plan.tests.map((t) => t.scenario)).toEqual(
        project.testScenarios,
      );
      expect(planEvent?.type === "plan" && checkPlan(planEvent.plan)).toBeNull();
      const placed = run.stages.parts.flatMap((e) =>
        e.type === "lab" && e.change.op === "addPart" ? [e.change.component] : [],
      );
      expect(placed).toEqual(project.referenceCircuit!.components);
      const code = run.stages.design.find((e) => e.type === "lab" && e.change.op === "setCode");
      expect(code?.type === "lab" && code.change.op === "setCode" && code.change.code).toBe(
        project.referenceCode,
      );
    }
  });

  it("keep Latin text inside bidi isolates in Urdu", () => {
    const texts = Object.values(DEMO_RUNS.ur.stages)
      .flat()
      .flatMap((e) =>
        e.type === "say"
          ? [e.text]
          : e.type === "lab"
            ? [e.reason]
            : e.type === "plan"
              ? [
                  e.plan.title,
                  e.plan.sense,
                  e.plan.decide,
                  e.plan.alert,
                  ...e.plan.parts.map((p) => p.job),
                  ...e.plan.tests.map((t) => t.label),
                ]
              : [],
      );
    for (const text of texts) {
      expect(text.replace(/\u2066[^\u2069]*\u2069/g, ""), text).not.toMatch(/[A-Za-z0-9]/);
    }
  });
});

describe("live stages (fake model)", () => {
  const plan = DEMO_RUNS.en.stages.plan.find((e) => e.type === "plan")!;
  const thePlan = plan.type === "plan" ? plan.plan : null!;
  const req = (stage: RunRequest["stage"], over: Partial<RunRequest> = {}): RunRequest => ({
    stage,
    idea: "plant alarm",
    locale: "en",
    mode: "build",
    plan: thePlan,
    netlist: empty(),
    code: "",
    attempt: 0,
    ...over,
  });

  /** A fake model that calls the given tools in order, then stops. */
  const scripted =
    (...calls: [string, unknown][]): AgentRunner =>
    async ({ tools }) => {
      for (const [name, input] of calls) {
        const tool = tools.find((t) => t.name === name);
        if (!tool) throw new Error(`tool ${name} not offered`);
        await tool.run(tool.parse(input));
      }
      return { ok: true };
    };

  it("the Planner's plan is checked against the library before it is shown", async () => {
    const events: AgentEvent[] = [];
    const bad = { ...thePlan, parts: [{ part: "flux-capacitor", qty: 1, job: "time travel" }] };
    const r1 = await runLiveStage(
      "plan",
      req("plan", { plan: null }),
      (e) => events.push(e),
      scripted(["submit_plan", bad]),
    );
    expect(r1).toEqual({ ok: false, reason: "badReply" });

    const r2 = await runLiveStage(
      "plan",
      req("plan", { plan: null }),
      () => {},
      scripted(["submit_plan", thePlan]),
    );
    expect(r2.ok && r2.plan).toEqual(thePlan);
  });

  it("an unsafe idea ends with a kind reason, not a plan", async () => {
    const events: AgentEvent[] = [];
    const r = await runLiveStage(
      "plan",
      req("plan", { plan: null, idea: "a lamp for the wall socket" }),
      (e) => events.push(e),
      scripted(["cannot_build", { reason: "Wall sockets are 220 V, which is dangerous." }]),
    );
    expect(r).toEqual({ ok: false, reason: "notBuildable" });
    expect(events).toContainEqual(expect.objectContaining({ type: "say", tone: "problem" }));
  });

  it("lab tools stream each change with its reason, and refuse bad pins", async () => {
    const events: AgentEvent[] = [];
    const r = await runLiveStage(
      "parts",
      req("parts"),
      (e) => events.push(e),
      scripted(
        ["place_part", { part: "led-red", reason: "A light." }],
        ["place_part", { part: "nope", reason: "x" }],
      ),
    );
    expect(r.ok && r.netlist.components.map((c) => c.part)).toEqual(["led-red"]);
    expect(events).toEqual([expect.objectContaining({ type: "lab", reason: "A light." })]);

    const design = await runLiveStage(
      "design",
      req("design", { netlist: r.ok ? r.netlist : empty() }),
      () => {},
      scripted(
        [
          "connect",
          { from: { c: "uno", pin: "D8" }, to: { c: "led1", pin: "A" }, reason: "Signal." },
        ],
        [
          "connect",
          { from: { c: "uno", pin: "D8" }, to: { c: "led1", pin: "Z" }, reason: "Bad pin." },
        ],
        ["write_code", { code: "void setup(){}\nvoid loop(){}\n", reason: "Code." }],
      ),
    );
    expect(design.ok && design.netlist.wires).toHaveLength(1);
    expect(design.ok && design.code).toContain("void loop");
  });

  it("design without code is not accepted", async () => {
    const r = await runLiveStage("design", req("design"), () => {}, scripted());
    expect(r).toEqual({ ok: false, reason: "badReply" });
  });

  it("passes on the runner's failure, and the orchestrator reports it", async () => {
    const events: AgentEvent[] = [];
    await runStage(
      req("parts"),
      { demoMode: false, runner: async () => ({ ok: false, reason: "busy" }) },
      (e) => events.push(e),
    );
    expect(events).toEqual([
      { type: "error", reason: "busy" },
      { type: "done", next: null, attempt: 0 },
    ]);
  });
});
