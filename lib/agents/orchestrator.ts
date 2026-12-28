import "server-only";
import nightEn from "@/fixtures/demo/agent-run/automatic-night-light.en.json";
import nightUr from "@/fixtures/demo/agent-run/automatic-night-light.ur.json";
import fanEn from "@/fixtures/demo/agent-run/hot-day-fan.en.json";
import fanUr from "@/fixtures/demo/agent-run/hot-day-fan.ur.json";
import doorEn from "@/fixtures/demo/agent-run/door-alarm.en.json";
import doorUr from "@/fixtures/demo/agent-run/door-alarm.ur.json";
import runEn from "@/fixtures/demo/agent-run/thirsty-plant-alarm.en.json";
import droneEn from "@/fixtures/demo/agent-run/drone.en.json";
import droneUr from "@/fixtures/demo/agent-run/drone.ur.json";
import sumoEn from "@/fixtures/demo/agent-run/sumo-robot.en.json";
import sumoUr from "@/fixtures/demo/agent-run/sumo-robot.ur.json";
import runUr from "@/fixtures/demo/agent-run/thirsty-plant-alarm.ur.json";
import { DRONE_BUILD, isRingBuild, SUMO_BUILD } from "@/lib/arena/builds";
import { compileSketch } from "@/lib/compile/compile";
import { combineReviews, NO_ANSWER, type SafetyReview } from "@/lib/guard/policy";
import { DEMO_REVIEW, reviewDesign } from "@/lib/guard/review";
import { unsafeIdea } from "@/lib/safety/idea";
import { hasWire } from "@/lib/netlist/edit";
import { z } from "zod";
import { MAX_FIX_ATTEMPTS } from "./lab";
import { claudeRunner, runLiveStage, type AgentRunner, type Emit } from "./live";
import {
  AgentEventSchema,
  type RunErrorReason,
  type RunRequest,
  type RunStage,
} from "./run-schema";
import { runTests, safetyReport, searchStarterProjects } from "./tools";

/**
 * Runs one stage of the agent loop and streams its events (brief §5, M4):
 *
 *   plan → [build it?] → parts → design → test → pass? → done
 *                                            └─ no → [let the AI fix it?] → fix → test (≤3)
 *   plan → [build it?] → guide (hints) → [test my circuit] → test
 *
 * Tests never use the AI: they compile the code and run the simulator through the real wiring.
 * Demo mode replays a recorded run of the Thirsty Plant Alarm, but still compiles and tests for real.
 * An idea about a door or about the dark replays the recorded Door Alarm or Automatic Night Light.
 * An idea about a robot replays the recorded Sumo Robot build instead; its test is a round in the
 * ring, which the lab runs itself where the student can watch (lib/arena/builds.ts).
 */

export const DEMO_PROJECT = "thirsty-plant-alarm";
const DOOR_PROJECT = "door-alarm";
const NIGHT_PROJECT = "automatic-night-light";
const FAN_PROJECT = "hot-day-fan";

const AiEvent = AgentEventSchema.refine(
  (e) => e.type === "say" || e.type === "plan" || e.type === "lab",
  {
    message: "Recorded stages hold only say, plan and lab events.",
  },
);
const DemoRunSchema = z.object({
  project: z.enum([
    DEMO_PROJECT,
    DOOR_PROJECT,
    NIGHT_PROJECT,
    FAN_PROJECT,
    SUMO_BUILD,
    DRONE_BUILD,
  ]),
  locale: z.enum(["en", "ur"]),
  notThisIdea: z.string().min(1),
  stages: z.object({
    plan: z.array(AiEvent),
    parts: z.array(AiEvent),
    design: z.array(AiEvent),
    guide: z.array(AiEvent),
    fix: z.array(AiEvent),
  }),
});
export type DemoRun = z.infer<typeof DemoRunSchema>;

/** The recorded runs, validated. An invalid fixture fails the build. */
export const DEMO_RUNS: Record<"en" | "ur", DemoRun> = {
  en: DemoRunSchema.parse(runEn),
  ur: DemoRunSchema.parse(runUr),
};

/** The recorded Sumo Robot build: parts and wires one by one, then a fix found in the ring. */
export const SUMO_RUNS: Record<"en" | "ur", DemoRun> = {
  en: DemoRunSchema.parse(sumoEn),
  ur: DemoRunSchema.parse(sumoUr),
};
/** The drone, assembled in the lab and flown there (docs/arena.md). */
export const DRONE_RUNS: Record<"en" | "ur", DemoRun> = {
  en: DemoRunSchema.parse(droneEn),
  ur: DemoRunSchema.parse(droneUr),
};
/** Two more starter projects, each built from its own tested circuit. Neither has a scripted bug. */
export const DOOR_RUNS: Record<"en" | "ur", DemoRun> = {
  en: DemoRunSchema.parse(doorEn),
  ur: DemoRunSchema.parse(doorUr),
};
export const NIGHT_RUNS: Record<"en" | "ur", DemoRun> = {
  en: DemoRunSchema.parse(nightEn),
  ur: DemoRunSchema.parse(nightUr),
};
export const FAN_RUNS: Record<"en" | "ur", DemoRun> = {
  en: DemoRunSchema.parse(fanEn),
  ur: DemoRunSchema.parse(fanUr),
};
const RUNS: Record<string, Record<"en" | "ur", DemoRun>> = {
  [FAN_PROJECT]: FAN_RUNS,
  [DEMO_PROJECT]: DEMO_RUNS,
  [DOOR_PROJECT]: DOOR_RUNS,
  [NIGHT_PROJECT]: NIGHT_RUNS,
  [SUMO_BUILD]: SUMO_RUNS,
  [DRONE_BUILD]: DRONE_RUNS,
};

/** Ideas the Sumo Robot answers: a robot, a ring, a fight. English, Urdu and Roman Urdu. */
const ROBOT_IDEA = /sumo|robot|wrestl|fight|battle|\bring\b|سومو|روبوٹ|کشتی|رِنگ|لڑ/i;

/** Ideas the drone answers: something that flies. English and Urdu. */
const DRONE_IDEA = /drone|copter|\bfl(y|ies|ying)\b|ڈرون|اُڑ|اڑن|اڑت/i;

/** Ideas the Door Alarm answers: a door, a cupboard, someone coming in. English and Urdu. */
const DOOR_IDEA = /door|gate|cupboard|drawer|thief|burglar|intruder|دروازہ|دروازے|الماری|چور/i;

/** Ideas the Automatic Night Light answers: the dark, the night, a lamp. English and Urdu. */
const NIGHT_IDEA = /dark|night|lamp|اندھیر|رات|نائٹ|لیمپ/i;

/** Ideas the Hot Day Fan answers: a fan, heat, keeping cool. English and Urdu. */
const FAN_IDEA = /\bfan\b|\bhot\b|heat|\bcool|temperature|پنکھا|پنکھے|گرمی|گرم|ٹھنڈ/i;

/** Ideas the Thirsty Plant Alarm answers. English and Urdu. */
const PLANT_IDEA = /plant|soil|garden|water(ing)?\b|پودا|پودے|مٹی|باغ/i;

/** The recorded project some words ask for in demo mode, or null when they name none. */
function demoProjectFor(words: string): string | null {
  if (DRONE_IDEA.test(words)) return DRONE_BUILD;
  if (ROBOT_IDEA.test(words)) return SUMO_BUILD;
  if (DOOR_IDEA.test(words)) return DOOR_PROJECT;
  if (NIGHT_IDEA.test(words)) return NIGHT_PROJECT;
  if (FAN_IDEA.test(words)) return FAN_PROJECT;
  if (PLANT_IDEA.test(words)) return DEMO_PROJECT;
  return null;
}

/**
 * Demo mode has no AI to rewrite a plan, so a change the student types can only switch to another
 * recorded project. Any other change gets this line and the same plan again.
 */
const DEMO_CANNOT_CHANGE = {
  en: "In demo mode I can only switch between my ready plans, so I cannot make that change yet. Here is the plan again.",
  ur: "ڈیمو موڈ میں میں صرف اپنے تیار منصوبوں میں سے بدل سکتا ہوں، اس لیے یہ تبدیلی ابھی نہیں کر سکتا۔ منصوبہ دوبارہ حاضر ہے۔",
} as const;

export type OrchestratorEnv = {
  demoMode: boolean;
  runner?: AgentRunner;
  /** Pause between recorded events, so the student can watch the lab fill in. */
  pauseMs?: number;
  compile?: typeof compileSketch;
  /** The AI safety review (lib/guard). Tests pass a fake. */
  review?: typeof reviewDesign;
  signal?: AbortSignal;
};

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (ms <= 0 || signal?.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });

/**
 * The bug each recorded fix repairs. Plant alarm: the LED wired to D7 while the code uses D8.
 * Sumo robot: the left motor's two wires the wrong way round on the driver.
 * Drone: the back-left motor's signal wire on D12 while the code drives D11.
 */
const DEMO_BUGS: Record<string, (req: RunRequest) => boolean> = {
  [DRONE_BUILD]: (req) =>
    hasWire(req.netlist, { c: "uno", pin: "D12" }, { c: "switches", pin: "IN4" }),
  [DEMO_PROJECT]: (req) => hasWire(req.netlist, { c: "uno", pin: "D7" }, { c: "led1", pin: "A" }),
  [SUMO_BUILD]: (req) =>
    hasWire(req.netlist, { c: "leftmotor", pin: "+" }, { c: "driver", pin: "OUT2" }) &&
    hasWire(req.netlist, { c: "leftmotor", pin: "-" }, { c: "driver", pin: "OUT1" }),
};

export async function runStage(req: RunRequest, env: OrchestratorEnv, emit: Emit): Promise<void> {
  const fail = (reason: RunErrorReason) => {
    emit({ type: "error", reason });
    emit({ type: "done", next: null, attempt: req.attempt });
  };

  // An improve stage works on whatever is on the board: a ready-made project has no plan.
  if (req.stage === "improve" ? !req.change : req.stage !== "plan" && !req.plan)
    return fail("invalid");
  if (req.stage === "test") return runTestStage(req, env, emit);
  // Mains, high voltage and the like are stopped by code before any AI sees the idea.
  // Every stage is checked: a request can start at any of them.
  if (unsafeIdea(req.idea) || unsafeIdea(req.change ?? "")) return fail("unsafeIdea");

  if (env.demoMode) {
    // The recordings cannot read a circuit or answer a question about it: that needs the AI.
    if (req.stage === "improve") return fail("demoOnly");
    // A typed change picks the project if it names one; else the plan shown stays; else the idea.
    const asked = req.change ? demoProjectFor(req.change) : null;
    const before = req.change ? req.plan?.basedOn : null;
    const project =
      req.stage === "plan"
        ? (asked ?? before ?? demoProjectFor(req.idea) ?? DEMO_PROJECT)
        : (req.plan?.basedOn ?? "");
    const run = RUNS[project]?.[req.locale];
    if (!run) return fail("demoOnly");
    if (req.stage === "fix" && !DEMO_BUGS[project]?.(req)) return fail("demoOnly");

    if (req.stage === "plan" && req.change && (!asked || asked === before)) {
      emit({ type: "say", agent: "planner", tone: "info", text: DEMO_CANNOT_CHANGE[req.locale] });
    } else if (
      req.stage === "plan" &&
      !req.change &&
      project === DEMO_PROJECT &&
      searchStarterProjects(req.idea)[0]?.slug !== DEMO_PROJECT
    ) {
      emit({ type: "say", agent: "planner", tone: "info", text: run.notThisIdea });
    }
    for (const event of run.stages[req.stage]) {
      if (env.signal?.aborted) return;
      await sleep(env.pauseMs ?? 0, env.signal);
      emit(event);
    }
    return afterAiStage(req, emit);
  }

  const outcome = await runLiveStage(req.stage, req, emit, env.runner ?? claudeRunner, env.signal);
  if (!outcome.ok) return fail(outcome.reason);
  if (req.stage === "plan" && outcome.plan) emit({ type: "plan", plan: outcome.plan });
  return afterAiStage(req, emit);
}

/** What follows an AI stage: a question for the student, or the next stage. */
function afterAiStage(req: RunRequest, emit: Emit) {
  const done = (next: RunStage | null, attempt = req.attempt) =>
    emit({ type: "done", next, attempt });
  switch (req.stage) {
    case "plan":
      emit({ type: "choice", id: "approvePlan", recommended: "build" });
      return done(null, 0);
    case "parts":
      return done("design");
    case "design":
      return done("test");
    case "guide":
      emit({ type: "choice", id: "testMine", recommended: "test" });
      return done(null);
    case "fix":
      return done("test", Math.min(req.attempt + 1, MAX_FIX_ATTEMPTS));
    case "improve":
      // No test follows: the plan's tests were written for the circuit as it was, and a change
      // the student asked for may rightly break them. The lab's own checks still run, and the
      // student runs it.
      return done(null);
    case "test":
      return done(null);
  }
}

async function runTestStage(req: RunRequest, env: OrchestratorEnv, emit: Emit) {
  const done = () => emit({ type: "done", next: null, attempt: req.attempt });
  // A ring build is tested in the lab's ring. Its plan's tests expect nothing of the pins, so
  // running them here would pass a robot that cannot move.
  if (isRingBuild(req.plan!.basedOn)) {
    emit({ type: "error", reason: "invalid" });
    return done();
  }
  const run = await runTests(req.netlist, req.code, req.plan!.tests, env.compile);
  if (!run.ok) {
    emit({ type: "error", reason: run.reason });
    return done();
  }

  // Two independent AI reviewers look at a design once it works and the code checker is happy
  // (a failing or blocked design is not finished yet). They can only add a problem.
  // The stage always ends: the review has firm time limits, and anything unexpected counts as
  // "unsure" (never "safe"), so the test result and "done" are always sent.
  let review: SafetyReview | undefined;
  if (run.passed && run.safety.status !== "block") {
    try {
      review = env.demoMode
        ? DEMO_REVIEW
        : await (env.review ?? reviewDesign)(
            {
              idea: req.idea,
              plan: req.plan!,
              netlist: req.netlist,
              code: req.code,
              locale: req.locale,
              checker: run.safety,
            },
            undefined,
            env.signal,
          );
    } catch (error) {
      console.error("[guard] review failed:", error instanceof Error ? error.message : error);
      review = combineReviews(NO_ANSWER, null, 0);
    }
    if (env.signal?.aborted) return;
  }
  const unsafe = review?.verdict === "unsafe";
  const passed = run.passed && !unsafe;
  emit({
    type: "test",
    results: run.results,
    passed,
    safety: { ...safetyReport(run.safety), review },
  });

  if (req.mode === "build") {
    if (passed && req.attempt > 0)
      emit({ type: "choice", id: "approveFix", recommended: "approve" });
    // After 3 tries the lab suggests asking a mentor (M7) instead of trying again. When only the AI
    // reviewers objected, looking yourself is recommended: the AI that fixes circuits does not
    // see the reviewers' reason (yet), but the student does, in the safety note.
    if (!passed && req.attempt < MAX_FIX_ATTEMPTS) {
      emit({ type: "choice", id: "helpFind", recommended: unsafe ? "iLook" : "aiFix" });
    }
  }
  return done();
}
