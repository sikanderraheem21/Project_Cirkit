import { BENCH_ONLY_MODELS } from "@/lib/bench/parts";
import "server-only";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { z } from "zod";
import { layoutFor } from "@/lib/canvas/layout";
import { EndpointSchema, type Netlist } from "@/lib/netlist/schema";
import { getPart } from "@/lib/parts";
import { getStarterProject } from "@/lib/projects";
import { TestScenarioSchema } from "@/lib/projects/schema";
import { classifyError, getClient, mainModel } from "./claude";
import { agentSystemPrompt, buildStagePrompt } from "./prompts/agents";
import {
  PlanSchema,
  type AgentEvent,
  type AgentName,
  type Plan,
  type RunRequest,
  type RunStage,
} from "./run-schema";
import {
  connect,
  disconnect,
  getPartInfo,
  placePart,
  removePart,
  runTests,
  checkCode,
  searchParts,
  searchStarterProjects,
  type LabResult,
  checkCircuitSafety,
  safetyReport,
} from "./tools";

/**
 * Live mode: each stage is one Claude tool-use run. The tools wrap lib/agents/tools.ts, change a
 * working copy of the lab, and stream each change to the student as it happens.
 */

export type Emit = (event: AgentEvent) => void;
type Failure = "offline" | "busy" | "badReply";

/** Runs the model with tools until it stops. Tests pass a fake that calls the tools itself. */
export type AgentRunner = (args: {
  system: string;
  user: string;
  tools: BetaRunnableTool[];
  maxIterations: number;
  /** Stops the run, and its cost, when the student leaves. */
  signal?: AbortSignal;
}) => Promise<{ ok: true } | { ok: false; reason: Failure }>;

export const claudeRunner: AgentRunner = async ({ system, user, tools, maxIterations, signal }) => {
  try {
    const final = await getClient().beta.messages.toolRunner(
      {
        model: mainModel(),
        max_tokens: 16000,
        max_iterations: maxIterations,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        tools,
        messages: [{ role: "user", content: user }],
      },
      // SDK 1.25 source, read 2026-12-28 (lib/tools/BetaToolRunner): the signal goes to every turn.
      { signal },
    );
    // Refused, cut off or out of turns: what it did so far is kept, but we say it did not finish.
    if (final.stop_reason !== "end_turn") {
      console.warn(`[agents] run ended early: stop_reason=${final.stop_reason}`);
      return { ok: false, reason: "badReply" };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: classifyError(error) };
  }
};

/** The lab as a live run changes it. */
type Work = {
  req: RunRequest;
  netlist: Netlist;
  code: string;
  plan: Plan | null;
  refused: string | null;
  emit: Emit;
  agent: AgentName;
};

const Reason = z
  .string()
  .min(1)
  .max(300)
  .describe("One short, friendly sentence for the student: what and why.");
const json = (value: unknown) => JSON.stringify(value);

function labTool(work: Work, result: LabResult, reason: string): string {
  if (!result.ok) return json(result);
  work.netlist = result.netlist;
  work.emit({ type: "lab", change: result.change, reason });
  return json({ ok: true });
}

/** Checks a submitted plan beyond its shape: real, placeable parts and a real starter slug. */
export function checkPlan(plan: Plan): string | null {
  for (const p of plan.parts) {
    if (!getPart(p.part)) return `"${p.part}" is not in the verified parts library.`;
    if (p.part === "arduino-uno")
      return "Leave the Arduino Uno out of the parts list: it is always there.";
    if (!layoutFor(p.part) || BENCH_ONLY_MODELS.has(getPart(p.part)!.simModel))
      return `${p.part} cannot be placed in the lab yet; choose another part.`;
  }
  if (plan.basedOn && !getStarterProject(plan.basedOn))
    return `There is no starter project "${plan.basedOn}".`;
  return null;
}

function tools(work: Work, stage: Exclude<RunStage, "test">): BetaRunnableTool[] {
  const { locale } = work.req;
  const all = {
    search_starter_projects: betaZodTool({
      name: "search_starter_projects",
      description: "Find tested starter projects close to the idea.",
      inputSchema: z.object({ query: z.string().max(300) }),
      run: ({ query }) => json(searchStarterProjects(query, locale)),
    }),
    get_starter_project: betaZodTool({
      name: "get_starter_project",
      description: "A tested starter project: its parts, circuit, code and test scenarios.",
      inputSchema: z.object({ slug: z.string().max(64) }),
      run: ({ slug }) => {
        const p = getStarterProject(slug);
        if (!p) return json({ ok: false, error: "No such starter project." });
        return json({
          slug: p.slug,
          title: p.title[locale],
          partSlugs: p.partSlugs,
          circuit: p.referenceCircuit,
          code: p.referenceCode,
          testScenarios: p.testScenarios,
        });
      },
    }),
    search_parts: betaZodTool({
      name: "search_parts",
      description: "Search the verified parts library. Only these parts may be used.",
      inputSchema: z.object({ query: z.string().max(100) }),
      run: ({ query }) => json(searchParts(query, locale)),
    }),
    get_part: betaZodTool({
      name: "get_part",
      description: "Pins, voltage and default settings of one verified part.",
      inputSchema: z.object({ slug: z.string().max(64) }),
      run: ({ slug }) => json(getPartInfo(slug, locale)),
    }),
    submit_plan: betaZodTool({
      name: "submit_plan",
      description: "Submit the plan the student will see. Call once.",
      inputSchema: z.object({
        basedOn: z
          .string()
          .nullable()
          .describe("The starter project slug it is based on, or null."),
        title: z.string().max(80),
        sense: z.string().max(300),
        decide: z.string().max(300),
        alert: z.string().max(300),
        parts: z
          .array(z.object({ part: z.string(), qty: z.number().int(), job: z.string().max(160) }))
          .max(10),
        tests: z
          .array(z.object({ label: z.string().max(80), scenario: TestScenarioSchema }))
          .max(6),
      }),
      run: (input) => {
        const parsed = PlanSchema.safeParse(input);
        if (!parsed.success) return json({ ok: false, error: parsed.error.issues[0]?.message });
        const problem = checkPlan(parsed.data);
        if (problem) return json({ ok: false, error: problem });
        work.plan = parsed.data;
        return json({ ok: true });
      },
    }),
    cannot_build: betaZodTool({
      name: "cannot_build",
      description: "Say kindly that this idea cannot be built safely with these parts, and why.",
      inputSchema: z.object({ reason: Reason }),
      run: ({ reason }) => {
        work.refused = reason;
        return json({ ok: true });
      },
    }),
    say: betaZodTool({
      name: "say",
      description: "Tell the student something short: a finding, a hint or a next step.",
      inputSchema: z.object({ text: Reason, tone: z.enum(["info", "good", "problem"]) }),
      run: ({ text, tone }) => {
        work.emit({ type: "say", agent: work.agent, tone, text });
        return json({ ok: true });
      },
    }),
    place_part: betaZodTool({
      name: "place_part",
      description: "Put one verified part on the board. Returns its component id.",
      inputSchema: z.object({
        part: z.string().max(64),
        props: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
        reason: Reason,
      }),
      run: ({ part, props, reason }) => {
        const r = placePart(work.netlist, part, props);
        const out = labTool(work, r, reason);
        return r.ok ? json({ ok: true, id: r.id }) : out;
      },
    }),
    connect: betaZodTool({
      name: "connect",
      description: 'Add a wire between two pins. The board is component "uno".',
      inputSchema: z.object({ from: EndpointSchema, to: EndpointSchema, reason: Reason }),
      run: ({ from, to, reason }) => labTool(work, connect(work.netlist, from, to), reason),
    }),
    disconnect: betaZodTool({
      name: "disconnect",
      description: "Remove the wire between two pins.",
      inputSchema: z.object({ from: EndpointSchema, to: EndpointSchema, reason: Reason }),
      run: ({ from, to, reason }) => labTool(work, disconnect(work.netlist, from, to), reason),
    }),
    remove_part: betaZodTool({
      name: "remove_part",
      description:
        "Take one part off the board by its component id. Its wires go with it. Never the Uno.",
      inputSchema: z.object({ id: z.string().max(40), reason: Reason }),
      run: ({ id, reason }) => labTool(work, removePart(work.netlist, id), reason),
    }),
    check_code: betaZodTool({
      name: "check_code",
      description:
        "Compile the sketch as it is now (after write_code). Returns ok, or the compiler's errors with line numbers.",
      inputSchema: z.object({}),
      run: async () => json(await checkCode(work.code)),
    }),
    write_code: betaZodTool({
      name: "write_code",
      description: "Replace the Arduino sketch.",
      inputSchema: z.object({
        code: z
          .string()
          .min(1)
          .max(16 * 1024),
        reason: Reason,
      }),
      run: ({ code, reason }) => {
        work.code = code;
        work.emit({ type: "lab", change: { op: "setCode", code }, reason });
        return json({ ok: true });
      },
    }),
    run_tests: betaZodTool({
      name: "run_tests",
      description:
        "Compile the code and run the plan's tests in the simulator, through the wiring.",
      inputSchema: z.object({}),
      run: async () => {
        if (!work.plan) return json({ ok: false, error: "There is no plan." });
        const r = await runTests(work.netlist, work.code, work.plan.tests);
        if (r.ok)
          work.emit({
            type: "test",
            results: r.results,
            passed: r.passed,
            safety: safetyReport(r.safety),
          });
        return json(r);
      },
    }),
    check_circuit_safety: betaZodTool({
      name: "check_circuit_safety",
      description:
        "Run Cirkit's safety checker on the circuit as it is now: resistors, LED current, shorts, voltages. Returns pass, warn or block, with the problem for each issue. A block must be fixed.",
      inputSchema: z.object({}),
      run: () => json(checkCircuitSafety(work.netlist)),
    }),
  };
  const names: Record<Exclude<RunStage, "test">, (keyof typeof all)[]> = {
    plan: [
      "search_starter_projects",
      "get_starter_project",
      "search_parts",
      "get_part",
      "submit_plan",
      "cannot_build",
    ],
    parts: ["get_part", "place_part"],
    design: ["get_part", "connect", "disconnect", "write_code", "check_circuit_safety"],
    guide: ["get_part", "say", "write_code"],
    // The circuit and code that are there, read from the request; then a change or an answer.
    improve: [
      "search_parts",
      "get_part",
      "say",
      "place_part",
      "remove_part",
      "connect",
      "disconnect",
      "write_code",
      "check_code",
      "check_circuit_safety",
    ],
    fix: [
      "get_part",
      "run_tests",
      "check_circuit_safety",
      "say",
      "connect",
      "disconnect",
      "write_code",
    ],
  };
  return names[stage].map((n) => all[n]);
}

const AGENT_FOR: Record<Exclude<RunStage, "test">, AgentName> = {
  plan: "planner",
  parts: "parts",
  design: "design",
  guide: "tutor",
  fix: "test",
  improve: "tutor",
};

export type LiveOutcome =
  | { ok: true; plan: Plan | null; netlist: Netlist; code: string }
  | { ok: false; reason: Failure | "notBuildable" };

/** Runs one AI stage live. The caller (orchestrator) decides what comes next. */
export async function runLiveStage(
  stage: Exclude<RunStage, "test">,
  req: RunRequest,
  emit: Emit,
  runner: AgentRunner = claudeRunner,
  signal?: AbortSignal,
): Promise<LiveOutcome> {
  const work: Work = {
    req,
    netlist: req.netlist,
    code: req.code,
    // A plan stage always ends with a plan submitted now, also when it revises an earlier one.
    plan: stage === "plan" ? null : req.plan,
    refused: null,
    emit,
    agent: AGENT_FOR[stage],
  };
  const result = await runner({
    system: agentSystemPrompt(stage),
    user: buildStagePrompt(req),
    tools: tools(work, stage),
    maxIterations: stage === "plan" ? 8 : 30,
    signal,
  });
  if (work.refused) {
    emit({ type: "say", agent: "planner", tone: "problem", text: work.refused });
    return { ok: false, reason: "notBuildable" };
  }
  if (!result.ok) return result;
  if (stage === "plan" && !work.plan) return { ok: false, reason: "badReply" };
  if (stage === "design" && !work.code.trim()) return { ok: false, reason: "badReply" };
  return { ok: true, plan: work.plan, netlist: work.netlist, code: work.code };
}
