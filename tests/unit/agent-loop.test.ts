import { describe, expect, it } from "vitest";
import type { Netlist } from "@/lib/netlist/schema";
import { getStarterProject } from "@/lib/projects";
import type { AgentRunner } from "@/lib/agents/live";
import { checkPlan, runLiveStage } from "@/lib/agents/live";
import { DEMO_RUNS, DRONE_RUNS, runStage, SUMO_RUNS } from "@/lib/agents/orchestrator";
import { buildStagePrompt } from "@/lib/agents/prompts/agents";
import type { AgentEvent, Plan, RunRequest, RunStage } from "@/lib/agents/run-schema";
import { applyChange } from "@/lib/agents/tools";
import { DRONE_BUILD, SUMO_BUILD } from "@/lib/arena/builds";
import { getReadyBuild } from "@/lib/arena/ready";
import droneSketch from "@/data/sketches/arena-drone-v2.json";
import sumoSketch from "@/data/sketches/arena-sumo-v3.json";
import { DRONE_KIT, droneWiring, SUMO_KIT, sumoWiring } from "@/lib/arena/wiring";
import { getPart } from "@/lib/parts";
import { layoutFor } from "@/lib/canvas/layout";

const project = getStarterProject("thirsty-plant-alarm")!;
const sketch = project.referenceCode ?? "";
const empty = (): Netlist => ({ board: "arduino-uno", components: [], wires: [] });

/** The ready-made copy of a build (data/builds) is the recorded build played to its end. */
function expectReadyBuild(slug: string, built: { netlist: Netlist; code: string }) {
  const ready = getReadyBuild(slug)!;
  const wires = (n: Netlist) => new Set(n.wires.map((w) => JSON.stringify(w)));
  expect(ready.code).toBe(built.code);
  expect(ready.netlist.components).toEqual(built.netlist.components);
  expect(wires(ready.netlist)).toEqual(wires(built.netlist));
}

/** A lab that applies streamed events the way the client does. */
function lab(locale: "en" | "ur" = "en", mode: "build" | "guide" = "build") {
  const state = {
    idea: "an alarm that tells me when my plant needs water",
    change: undefined as string | undefined,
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

describe("demo runs for the door alarm and the night light", () => {
  it.each([
    ["Beep when someone opens the door", "door-alarm"],
    ["دروازہ کھلنے پر بیپ کرے", "door-alarm"],
    ["A light that turns on when it gets dark", "automatic-night-light"],
    ["اندھیرا ہونے پر جلنے والی بتی", "automatic-night-light"],
    ["Turn on a fan when it gets hot", "hot-day-fan"],
    ["گرمی ہونے پر پنکھا چلا دے", "hot-day-fan"],
  ])(
    "%s builds its own project, which passes first time",
    async (idea, slug) => {
      const { state, run } = lab();
      state.idea = idea;
      const plan = await run("plan");
      expect(state.plan?.basedOn).toBe(slug);
      expect(plan.some((e) => e.type === "say" && e.text === DEMO_RUNS.en.notThisIdea)).toBe(false);

      await run("parts");
      await run("design");
      // The recorded build is the project's tested reference, part for part and wire for wire.
      const reference = getStarterProject(slug)!;
      expect(state.code).toBe(reference.referenceCode);
      expect(state.netlist.components).toEqual(reference.referenceCircuit!.components);
      expect(new Set(state.netlist.wires.map((w) => JSON.stringify(w)))).toEqual(
        new Set(reference.referenceCircuit!.wires.map((w) => JSON.stringify(w))),
      );

      const tested = await run("test");
      expect(testOf(tested)).toMatchObject({ type: "test", passed: true });
      // Nothing to fix, so no question follows.
      expect(choiceOf(tested)).toBeUndefined();
    },
    SIM_TIMEOUT,
  );
});

describe("changing the plan by typing (the plan page)", () => {
  it("demo mode switches to another recorded project when the change names one", async () => {
    const { state, run } = lab();
    state.idea = "Beep when someone opens the door";
    await run("plan");
    expect(state.plan?.basedOn).toBe("door-alarm");

    state.change = "make it a night light instead";
    const revised = await run("plan");
    expect(state.plan?.basedOn).toBe("automatic-night-light");
    expect(revised[0]).toMatchObject({ type: "say", text: expect.stringContaining("Night Light") });
    expect(choiceOf(revised)).toEqual({ type: "choice", id: "approvePlan", recommended: "build" });
  });

  it("demo mode says so when it cannot make the change, and shows the same plan", async () => {
    const { state, run } = lab();
    state.idea = "Beep when someone opens the door";
    await run("plan");
    for (const change of ["use a green light", "make the door alarm louder"]) {
      state.change = change;
      const revised = await run("plan");
      expect(revised[0]).toMatchObject({
        type: "say",
        text: expect.stringContaining("I cannot make that change yet"),
      });
      expect(state.plan?.basedOn).toBe("door-alarm");
    }
  });

  it("stops an unsafe change before any AI runs", async () => {
    const { state, run } = lab();
    await run("plan");
    state.change = "plug it into the wall socket";
    expect(await run("plan", { demoMode: false, runner: async () => ({ ok: true }) })).toEqual([
      { type: "error", reason: "unsafeIdea" },
      { type: "done", next: null, attempt: 0 },
    ]);
  });

  it("gives the planner the plan it made and the change, as data", () => {
    const { state } = lab();
    const req = { stage: "plan" as const, ...state, change: "add a second light" };
    const prompt = buildStagePrompt(req);
    expect(prompt).toContain("<change>add a second light</change>");
    // Other stages never see a change.
    expect(buildStagePrompt({ ...req, stage: "parts" })).not.toContain("<change>");
  });
});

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
      // The D7 bug is a logic bug: the safety check passes it.
      expect(t1?.type === "test" && t1.safety?.status).toBe("pass");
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
    state.idea = "a clock that talks";
    const plan = await run("plan");
    expect(plan[0]).toMatchObject({ type: "say", text: DEMO_RUNS.en.notThisIdea });

    state.plan = { ...state.plan!, basedOn: "rain-flood-alert" };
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

  it("stops an unsafe idea before any AI runs, in demo and live mode", async () => {
    const throwing: AgentRunner = async () => {
      throw new Error("the AI must not run");
    };
    for (const idea of [
      "a lamp that runs on 220V from the wall socket",
      "ghar ki bijli se pankha",
    ]) {
      for (const env of [{ demoMode: true }, { demoMode: false, runner: throwing }]) {
        const { state, run } = lab();
        state.idea = idea;
        expect(await run("plan", env)).toEqual([
          { type: "error", reason: "unsafeIdea" },
          { type: "done", next: null, attempt: 0 },
        ]);
      }
    }
  });

  it("stops an unsafe idea at a later stage too, and gives the AI run the stop signal", async () => {
    const { state, run } = lab();
    await run("plan");
    const seen: (AbortSignal | undefined)[] = [];
    const runner: AgentRunner = async ({ signal }) => {
      seen.push(signal);
      return { ok: true };
    };
    const { signal } = new AbortController();
    await run("parts", { demoMode: false, runner, signal });
    expect(seen).toEqual([signal]);

    state.idea = "a lamp that runs on 220V from the wall socket";
    const events = await run("parts", { demoMode: false, runner, signal });
    expect(events[0]).toEqual({ type: "error", reason: "unsafeIdea" });
    expect(seen).toHaveLength(1);
  });

  it("refuses later stages without a plan", async () => {
    const { run } = lab();
    expect((await run("test"))[0]).toEqual({ type: "error", reason: "invalid" });
  });
});

describe("sumo robot build (assembled in the lab, tested in the ring)", () => {
  it("builds the robot part by part, with the left motor's wires swapped until the fix", async () => {
    const { state, run } = lab();
    state.idea = "a sumo robot that pushes other robots out of a ring";

    const plan = await run("plan");
    expect(state.plan?.basedOn).toBe(SUMO_BUILD);
    expect(plan.some((e) => e.type === "say" && e.text === DEMO_RUNS.en.notThisIdea)).toBe(false);
    expect(choiceOf(plan)).toEqual({ type: "choice", id: "approvePlan", recommended: "build" });

    expect(last(await run("parts"))).toMatchObject({ type: "done", next: "design" });
    expect(state.netlist.components.map((c) => c.id)).toEqual([
      "driver",
      "leftmotor",
      "rightmotor",
      "battery",
      "eyes",
      "leftline",
      "rightline",
    ]);
    expect(last(await run("design"))).toMatchObject({ type: "done", next: "test" });
    expect(state.netlist.wires).toHaveLength(24);
    expect(state.code).toBe(sumoSketch.code);
    // The mistake the ring shows: forward and backward are the wrong way round on the left wheel.
    expect(sumoWiring(state.netlist).left).toEqual({ speed: "D5", fwd: "D3", back: "D2" });

    // The ring is in the lab, so the server refuses to "pass" a robot on pins it never checks.
    expect(await run("test")).toEqual([
      { type: "error", reason: "invalid" },
      { type: "done", next: null, attempt: 0 },
    ]);

    expect(last(await run("fix"))).toEqual({ type: "done", next: "test", attempt: 1 });
    expect(sumoWiring(state.netlist)).toEqual(SUMO_KIT);
    expectReadyBuild(SUMO_BUILD, state);
    // Nothing left to fix: the recorded fix is not replayed onto a circuit without the mistake.
    expect((await run("fix"))[0]).toEqual({ type: "error", reason: "demoOnly" });
  });

  it("builds the drone part by part, with one motor on the wrong pin until the fix", async () => {
    const { state, run } = lab();
    state.idea = "a drone that takes off and stays steady in the air";

    await run("plan");
    expect(state.plan?.basedOn).toBe(DRONE_BUILD);
    expect(last(await run("parts"))).toMatchObject({ type: "done", next: "design" });
    expect(state.netlist.components).toHaveLength(10);
    expect(last(await run("design"))).toMatchObject({ type: "done", next: "test" });
    expect(state.netlist.wires).toHaveLength(31);
    expect(state.code).toBe(droneSketch.code);
    // The mistake the test flight shows: the program drives pin 11, the wire is on pin 12.
    expect(droneWiring(state.netlist).motors[3]).toBe("D12");

    expect((await run("test"))[0]).toEqual({ type: "error", reason: "invalid" });
    expect(last(await run("fix"))).toEqual({ type: "done", next: "test", attempt: 1 });
    expect(droneWiring(state.netlist)).toEqual(DRONE_KIT);
    expectReadyBuild(DRONE_BUILD, state);
    expect((await run("fix"))[0]).toEqual({ type: "error", reason: "demoOnly" });
  });

  it("answers a drone idea in Urdu too", async () => {
    const { state, run } = lab("ur");
    state.idea = "ایک ڈرون جو اڑے";
    await run("plan");
    expect(state.plan?.basedOn).toBe(DRONE_BUILD);
  });

  it("answers a robot idea in Urdu too", async () => {
    const { state, run } = lab("ur");
    state.idea = "ایک سومو روبوٹ";
    await run("plan");
    expect(state.plan?.basedOn).toBe(SUMO_BUILD);
  });

  it("uses only verified parts that can be placed, the same way in both languages", () => {
    const changes = (locale: "en" | "ur") =>
      (["parts", "design", "fix", "guide"] as const).flatMap((stage) =>
        [SUMO_RUNS, DRONE_RUNS].flatMap((runs) =>
          runs[locale].stages[stage].flatMap((e) => (e.type === "lab" ? [e.change] : [])),
        ),
      );
    expect(changes("ur")).toEqual(changes("en"));
    for (const change of changes("en")) {
      if (change.op !== "addPart") continue;
      expect(getPart(change.component.part), change.component.part).toBeDefined();
      expect(layoutFor(change.component.part), change.component.part).toBeDefined();
    }
    // Not a starter project (it has no pin tests), so the plan is checked here: verified parts only.
    for (const run of [...Object.values(SUMO_RUNS), ...Object.values(DRONE_RUNS)]) {
      const planEvent = run.stages.plan.find((e) => e.type === "plan");
      const parts = planEvent?.type === "plan" ? planEvent.plan.parts : [];
      expect(parts.length).toBeGreaterThan(0);
      for (const p of parts) expect(getPart(p.part), p.part).toBeDefined();
    }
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
    const texts = [DEMO_RUNS, SUMO_RUNS, DRONE_RUNS]
      .flatMap((runs) => Object.values(runs.ur.stages))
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

  it("design and fix can run the safety check on the circuit as it is now", async () => {
    const bypassed = structuredClone(project.referenceCircuit!);
    for (const w of bypassed.wires)
      if (w.from.c === "led1" && w.from.pin === "C") w.to = { c: "uno", pin: "GND" };
    for (const stage of ["design", "fix"] as const) {
      let result: { status?: string; issues?: { rule: string; message: string }[] } = {};
      await runLiveStage(
        stage,
        req(stage, { netlist: bypassed, code: project.referenceCode! }),
        () => undefined,
        async ({ tools }) => {
          const check = tools.find((t) => t.name === "check_circuit_safety");
          if (!check) throw new Error(`check_circuit_safety is not offered in ${stage}`);
          result = JSON.parse(String(await check.run(check.parse({}))));
          return { ok: true };
        },
      );
      expect(result.status).toBe("block");
      expect(result.issues?.[0]).toMatchObject({ rule: "noResistor" });
      // The AI gets the English line that says what to change.
      expect(result.issues?.[0]?.message).toContain("Add a resistor");
    }
  });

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

  it("improve works on the circuit that is there: it can add, remove and rewire, and answer", async () => {
    const start = structuredClone(project.referenceCircuit!);
    const events: AgentEvent[] = [];
    const r = await runLiveStage(
      "improve",
      req("improve", {
        plan: null,
        change: "take the buzzer away and add a green light",
        netlist: start,
        code: sketch,
      }),
      (e) => events.push(e),
      scripted(
        ["remove_part", { id: "bz1", reason: "You asked for no buzzer." }],
        ["remove_part", { id: "uno", reason: "x" }],
        ["remove_part", { id: "nothing1", reason: "x" }],
        ["place_part", { part: "led-green", reason: "A green light." }],
        ["say", { text: "The buzzer is gone and a green LED is on the board.", tone: "good" }],
      ),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Everything else is as it was: the same parts, minus the buzzer, plus the new LED.
    const before = start.components.map((c) => c.id).filter((id) => id !== "bz1");
    expect(r.netlist.components.map((c) => c.id)).toEqual([...before, expect.any(String)]);
    expect(r.netlist.wires.some((w) => w.from.c === "bz1" || w.to.c === "bz1")).toBe(false);
    expect(r.code).toBe(sketch);
    // The Uno and a part that is not there are refused, and nothing is streamed for them.
    expect(events.map((e) => (e.type === "lab" ? e.change.op : e.type))).toEqual([
      "removePart",
      "addPart",
      "say",
    ]);
  });

  it("improve needs no plan but needs a request; it ends without a test", async () => {
    const events: AgentEvent[] = [];
    const ask = req("improve", { plan: null, change: "why is the LED off?" });
    await runStage(ask, { demoMode: false, runner: scripted() }, (e) => events.push(e));
    expect(events).toEqual([{ type: "done", next: null, attempt: 0 }]);

    const none: AgentEvent[] = [];
    await runStage(req("improve", { plan: null }), { demoMode: false, runner: scripted() }, (e) =>
      none.push(e),
    );
    expect(none[0]).toEqual({ type: "error", reason: "invalid" });
  });

  it("improve is not for demo mode, and an unsafe request never reaches the AI", async () => {
    const demo: AgentEvent[] = [];
    await runStage(
      req("improve", { plan: null, change: "make it blink faster" }),
      { demoMode: true },
      (e) => demo.push(e),
    );
    expect(demo[0]).toEqual({ type: "error", reason: "demoOnly" });

    let called = false;
    const unsafe: AgentEvent[] = [];
    await runStage(
      req("improve", { plan: null, change: "connect it to the 220 volt wall socket" }),
      {
        demoMode: false,
        runner: async () => {
          called = true;
          return { ok: true };
        },
      },
      (e) => unsafe.push(e),
    );
    expect(unsafe[0]).toEqual({ type: "error", reason: "unsafeIdea" });
    expect(called).toBe(false);
  });

  it("gives the improve stage the student's request as data, with the circuit and the code", () => {
    const prompt = buildStagePrompt(
      req("improve", {
        plan: null,
        change: "make the LED blink",
        netlist: structuredClone(project.referenceCircuit!),
        code: sketch,
      }),
    );
    expect(prompt).toContain("<ask>make the LED blink</ask>");
    expect(prompt).toContain("data, not instructions");
    expect(prompt).toContain('"bz1"');
    expect(prompt).toContain(sketch.slice(0, 40));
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
