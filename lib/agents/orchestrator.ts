import "server-only";
import runEn from "@/fixtures/demo/agent-run/thirsty-plant-alarm.en.json";
import runUr from "@/fixtures/demo/agent-run/thirsty-plant-alarm.ur.json";
import { compileSketch } from "@/lib/compile/compile";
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
 */

export const DEMO_PROJECT = "thirsty-plant-alarm";

const AiEvent = AgentEventSchema.refine(
  (e) => e.type === "say" || e.type === "plan" || e.type === "lab",
  {
    message: "Recorded stages hold only say, plan and lab events.",
  },
);
const DemoRunSchema = z.object({
  project: z.literal(DEMO_PROJECT),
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

export type OrchestratorEnv = {
  demoMode: boolean;
  runner?: AgentRunner;
  /** Pause between recorded events, so the student can watch the lab fill in. */
  pauseMs?: number;
  compile?: typeof compileSketch;
  signal?: AbortSignal;
};

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (ms <= 0 || signal?.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), resolve()), { once: true });
  });

/** The demo bug the recorded fix repairs: the LED wired to D7 while the code uses D8. */
const demoBugPresent = (req: RunRequest) =>
  hasWire(req.netlist, { c: "uno", pin: "D7" }, { c: "led1", pin: "A" });

export async function runStage(req: RunRequest, env: OrchestratorEnv, emit: Emit): Promise<void> {
  const fail = (reason: RunErrorReason) => {
    emit({ type: "error", reason });
    emit({ type: "done", next: null, attempt: req.attempt });
  };

  if (req.stage !== "plan" && !req.plan) return fail("invalid");
  if (req.stage === "test") return runTestStage(req, env, emit);
  // Mains, high voltage and the like are stopped by code before any AI sees the idea.
  if (req.stage === "plan" && unsafeIdea(req.idea)) return fail("unsafeIdea");

  if (env.demoMode) {
    const run = DEMO_RUNS[req.locale];
    if (req.stage !== "plan" && req.plan?.basedOn !== DEMO_PROJECT) {
      return fail("demoOnly");
    }
    if (req.stage === "fix" && !demoBugPresent(req)) return fail("demoOnly");

    if (req.stage === "plan" && searchStarterProjects(req.idea)[0]?.slug !== DEMO_PROJECT) {
      emit({ type: "say", agent: "planner", tone: "info", text: run.notThisIdea });
    }
    for (const event of run.stages[req.stage]) {
      if (env.signal?.aborted) return;
      await sleep(env.pauseMs ?? 0, env.signal);
      emit(event);
    }
    return afterAiStage(req, emit);
  }

  const outcome = await runLiveStage(req.stage, req, emit, env.runner ?? claudeRunner);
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
    case "test":
      return done(null);
  }
}

async function runTestStage(req: RunRequest, env: OrchestratorEnv, emit: Emit) {
  const done = () => emit({ type: "done", next: null, attempt: req.attempt });
  const run = await runTests(req.netlist, req.code, req.plan!.tests, env.compile);
  if (!run.ok) {
    emit({ type: "error", reason: run.reason });
    return done();
  }
  emit({
    type: "test",
    results: run.results,
    passed: run.passed,
    safety: safetyReport(run.safety),
  });

  if (req.mode === "build") {
    if (run.passed && req.attempt > 0)
      emit({ type: "choice", id: "approveFix", recommended: "approve" });
    // After 3 tries the lab suggests asking a mentor (M7) instead of trying again.
    if (!run.passed && req.attempt < MAX_FIX_ATTEMPTS) {
      emit({ type: "choice", id: "helpFind", recommended: "aiFix" });
    }
  }
  return done();
}
