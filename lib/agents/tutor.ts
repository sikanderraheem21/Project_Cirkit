import "server-only";
import blankSketch from "@/data/sketches/blank.json";
import { getStarterProject } from "@/lib/projects";
import { isolateLatinRuns } from "./bidi";
import type { AskStructured } from "./claude";
import { findDemoExplanation } from "./demo";
import { buildExplainPrompt, TUTOR_EXPLAIN_SYSTEM } from "./prompts/tutor";
import {
  ExplanationSchema,
  ModelExplanationSchema,
  type ExplainRequest,
  type ExplainResponse,
  type Explanation,
  type LineRange,
} from "./schema";

export type TutorEnv = {
  /** Replay recorded answers only; never call the API. */
  demoMode: boolean;
  ask: AskStructured;
};

/** DEMO_MODE is on unless it is set to "false": the demo must work with no key and no internet. */
export function demoModeFromEnv(value = process.env.DEMO_MODE): boolean {
  return value?.trim().toLowerCase() !== "false";
}

const overlaps = (s: { fromLine: number; toLine: number }, r: LineRange) =>
  s.fromLine <= r.to && s.toLine >= r.from;

/** Keeps the sections that touch the selection. Null when none do. */
function forSelection(e: Explanation, selection: LineRange | null): Explanation | null {
  if (!selection) return e;
  const sections = e.sections.filter((s) => overlaps(s, selection));
  return sections.length > 0 ? { ...e, sections } : null;
}

/**
 * Checks the model's answer before a student sees it: the shape again, line numbers inside the
 * code (and the selection), lengths, and Urdu bidi isolates. Null if it is not good enough.
 */
export function cleanModelExplanation(
  output: unknown,
  lineCount: number,
  selection: LineRange | null,
  locale: "en" | "ur",
): Explanation | null {
  const shape = ModelExplanationSchema.safeParse(output);
  if (!shape.success) return null;
  const fix = (t: string) => (locale === "ur" ? isolateLatinRuns(t.trim()) : t.trim());
  const sections = shape.data.sections
    .filter((s) => s.fromLine >= 1 && s.fromLine <= s.toLine && s.fromLine <= lineCount)
    .map((s) => ({
      fromLine: s.fromLine,
      toLine: Math.min(s.toLine, lineCount),
      title: fix(s.title),
      text: fix(s.text),
    }))
    .filter((s) => !selection || overlaps(s, selection));
  const checked = ExplanationSchema.safeParse({ summary: fix(shape.data.summary), sections });
  return checked.success ? checked.data : null;
}

function projectTitle(slug: string | null, locale: "en" | "ur"): string | null {
  if (!slug) return null;
  if (slug === blankSketch.slug) return null;
  return getStarterProject(slug)?.title[locale] ?? null;
}

/**
 * Explains a sketch. Order: a recorded explanation if the code is exactly a starter sketch (free,
 * instant, works offline), then, unless in demo mode, the fast model (asked twice at most).
 * The caller has already checked the request (ExplainRequestSchema).
 */
export async function explainCode(req: ExplainRequest, env: TutorEnv): Promise<ExplainResponse> {
  const recorded = findDemoExplanation(req.code, req.locale);
  const fromRecording = recorded && forSelection(recorded, req.selection);
  if (fromRecording) return { ok: true, source: "demo", explanation: fromRecording };

  if (env.demoMode) return { ok: false, reason: "demoOnly" };

  const lineCount = req.code.replace(/\r\n?/g, "\n").split("\n").length;
  if (req.selection && req.selection.from > lineCount) {
    return { ok: false, reason: "invalid", message: "The selected lines are not in the code." };
  }
  const user = buildExplainPrompt({
    code: req.code,
    locale: req.locale,
    projectTitle: projectTitle(req.projectSlug, req.locale),
    selection: req.selection,
  });

  let reason: "offline" | "busy" | "badReply" = "badReply";
  for (let attempt = 0; attempt < 2; attempt++) {
    const answer = await env.ask({ system: TUTOR_EXPLAIN_SYSTEM, user });
    if (!answer.ok) {
      reason = answer.reason;
      // The SDK has already retried network and overload errors; only a bad answer is worth asking again.
      if (reason !== "badReply") break;
      continue;
    }
    const explanation = cleanModelExplanation(answer.output, lineCount, req.selection, req.locale);
    if (explanation) return { ok: true, source: "live", explanation };
    console.warn("[tutor] reply failed the checks; asking again");
    reason = "badReply";
  }
  return { ok: false, reason };
}
