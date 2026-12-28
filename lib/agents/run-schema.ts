import { z } from "zod";
import {
  NetlistComponentSchema,
  NetlistSchema,
  WireSchema,
  EndpointSchema,
} from "@/lib/netlist/schema";
import { TestScenarioSchema } from "@/lib/projects/schema";
import { SafetyReviewSchema } from "@/lib/guard/schema";
import type { SafetyRule, SafetyStatus } from "@/lib/safety/checker";
import { CHOICE_OPTIONS } from "./choices";

/**
 * The agent loop's protocol (M4). The server is stateless: the lab sends its state with each
 * request, the server runs one stage and streams events back (Server-Sent Events).
 */

export const RunStageSchema = z.enum([
  "plan", // Planner: idea → plan (requirements, parts and their jobs, tests)
  "parts", // Parts: put the plan's parts on the board
  "design", // Design: wires and code
  "guide", // Guide me: hints for the student instead of changes
  "test", // Test: compile and run the plan's tests in the simulator (no AI)
  "fix", // Test: find why a test failed and fix it
  "improve", // The student asks about the circuit that is here, or asks for a change to it
]);
export type RunStage = z.infer<typeof RunStageSchema>;

export const AgentNameSchema = z.enum(["planner", "parts", "design", "test", "tutor"]);
export type AgentName = z.infer<typeof AgentNameSchema>;

const ShortText = z.string().trim().min(1).max(400);

/** A test from the plan: the scenario, and its name in the student's language. */
export const PlanTestSchema = z.object({
  label: z.string().trim().min(1).max(80),
  scenario: TestScenarioSchema,
});
export type PlanTest = z.infer<typeof PlanTestSchema>;

/** What the student sees before anything is built. */
export const PlanSchema = z.object({
  /** The starter project it is based on, if any. */
  basedOn: z.string().max(64).nullable(),
  title: z.string().trim().min(1).max(80),
  /** The three big steps: what it senses, how it decides, how it tells you. */
  sense: ShortText,
  decide: ShortText,
  alert: ShortText,
  parts: z
    .array(
      z.object({
        part: z
          .string()
          .max(64)
          .regex(/^[a-z0-9-]+$/),
        qty: z.number().int().min(1).max(10),
        job: z.string().trim().min(1).max(160),
      }),
    )
    .min(1)
    .max(10),
  tests: z.array(PlanTestSchema).min(1).max(6),
});
export type Plan = z.infer<typeof PlanSchema>;

const MAX_CODE = 16 * 1024;

export const RunRequestSchema = z.object({
  stage: RunStageSchema,
  idea: z.string().trim().min(3).max(300),
  /**
   * Plan stage: what the student wants changed in the plan they were shown (`plan`).
   * Improve stage: what the student asks about, or wants changed in, the circuit and code sent.
   */
  change: z.string().trim().min(3).max(300).optional(),
  locale: z.enum(["en", "ur"]),
  mode: z.enum(["build", "guide"]),
  plan: PlanSchema.nullable(),
  netlist: NetlistSchema,
  code: z.string().max(MAX_CODE),
  /** Fix attempts so far (at most 3, brief §5). */
  attempt: z.number().int().min(0).max(3),
});
export type RunRequest = z.infer<typeof RunRequestSchema>;

/** One change to the lab, applied on the canvas as it streams in. */
export const LabChangeSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("addPart"), component: NetlistComponentSchema }),
  z.object({ op: z.literal("addWire"), wire: WireSchema }),
  z.object({ op: z.literal("removeWire"), from: EndpointSchema, to: EndpointSchema }),
  /** Takes a part off the board, and its wires with it. */
  z.object({ op: z.literal("removePart"), id: z.string().min(1).max(40) }),
  z.object({ op: z.literal("setCode"), code: z.string().max(MAX_CODE) }),
]);
export type LabChange = z.infer<typeof LabChangeSchema>;

/** The questions the AI can ask. Their words live in messages/*.json (workspace.ai.choice). */
export const ChoiceIdSchema = z.enum([
  "approvePlan", // build | guide | changeIdea
  "helpFind", // aiFix | iLook
  "approveFix", // approve | undo
  "testMine", // test (Guide me: test the student's circuit)
]);
export type ChoiceId = z.infer<typeof ChoiceIdSchema>;

export { CHOICE_OPTIONS };
CHOICE_OPTIONS satisfies Record<ChoiceId, readonly string[]>;
export type ChoiceOption<C extends ChoiceId = ChoiceId> = (typeof CHOICE_OPTIONS)[C][number];

const LevelSchema = z.enum(["HIGH", "LOW", "tone", "silent"]);

export const TestResultSchema = z.object({
  label: z.string(),
  passed: z.boolean(),
  /** One per expected pin. The lab turns these into words ("The LED stayed off"). */
  checks: z.array(
    z.object({
      pin: z.string(),
      expected: LevelSchema,
      actual: LevelSchema,
      passed: z.boolean(),
      /** Component ids wired to the pin. */
      parts: z.array(z.string()),
    }),
  ),
  /** English reasons when it fails, for the AI that fixes it. */
  notes: z.array(z.string()),
});
export type TestResult = z.infer<typeof TestResultSchema>;

/**
 * The safety checker's result (lib/safety, M5), sent with the test results. The lab words each
 * issue from its rule and values (workspace.safety.*); the English line stays with the AI.
 */
const SAFETY_RULES = [
  "unverifiedPart",
  "noResistor",
  "ledCurrent",
  "short",
  "suppliesJoined",
  "overVoltage",
  "underVoltage",
  "pinPower",
  "analogOnDigital",
  "adultCheck",
] as const satisfies readonly SafetyRule[];
export const SafetyReportSchema = z.object({
  status: z.enum(["pass", "warn", "block"] satisfies SafetyStatus[]),
  issues: z
    .array(
      z.object({
        rule: z.enum(SAFETY_RULES),
        level: z.enum(["warn", "block"]),
        componentIds: z.array(z.string().max(40)).max(10),
        values: z.record(z.string(), z.union([z.string().max(40), z.number()])),
      }),
    )
    .max(20),
  /**
   * The AI safety reviewers' verdict (lib/guard), when the design passed its tests and the code
   * checker. It can only add a problem, never remove one.
   */
  review: SafetyReviewSchema.optional(),
});
export type SafetyReport = z.infer<typeof SafetyReportSchema>;

export const RunErrorReason = z.enum([
  "invalid", // bad request
  "demoOnly", // demo mode cannot do this
  "offline", // the AI could not be reached
  "busy", // rate limited or overloaded
  "badReply", // the AI's answer failed our checks
  "notBuildable", // the idea needs parts or power we do not have (or is unsafe)
  "unsafeIdea", // the idea needs mains or other dangerous energy: stopped before any AI (lib/safety)
  "compile", // the code does not compile
]);
export type RunErrorReason = z.infer<typeof RunErrorReason>;

export const AgentEventSchema = z.discriminatedUnion("type", [
  /** A line in the timeline: what an agent did, and why, in a few plain words. */
  z.object({
    type: z.literal("say"),
    agent: AgentNameSchema,
    tone: z.enum(["info", "good", "problem"]),
    text: ShortText,
  }),
  z.object({ type: z.literal("plan"), plan: PlanSchema }),
  z.object({ type: z.literal("lab"), change: LabChangeSchema, reason: ShortText }),
  /** `passed` is false when a test fails or the safety check blocks the circuit. */
  z.object({
    type: z.literal("test"),
    results: z.array(TestResultSchema),
    passed: z.boolean(),
    safety: SafetyReportSchema.optional(),
  }),
  /** The AI needs the student to choose. `recommended` is one of the choice's options. */
  z.object({ type: z.literal("choice"), id: ChoiceIdSchema, recommended: z.string() }),
  z.object({ type: z.literal("error"), reason: RunErrorReason }),
  /** The stage is over. `next` runs straight away unless a choice is waiting. */
  z.object({
    type: z.literal("done"),
    next: RunStageSchema.nullable(),
    attempt: z.number().int().min(0).max(3),
  }),
]);
export type AgentEvent = z.infer<typeof AgentEventSchema>;
