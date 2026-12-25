// How the AI safety reviewers' verdicts are combined. Pure and Zod-free, so it is easy to test and
// the lab can import the types.
//
// The order of trust never changes: the code checker (lib/safety) first, then the AI reviewers,
// and the stricter answer always wins. An AI can add a problem; it can never take one away.

/** What can make a design unsafe, as the reviewers name it. The lab words each one. */
export const HAZARDS = [
  "mains", // anything touching 220 V AC
  "highVoltage",
  "battery", // wrong battery, too big, opened, charged unsafely
  "heatFire", // parts that get hot, burn or could start a fire
  "movingParts", // blades, gears, motors that could catch fingers or hair
  "waterAndPower", // water near powered parts
  "overCurrent", // more current than a part or pin can take
  "shortCircuit",
  "chemical",
  "weapon",
  "other",
] as const;
export type Hazard = (typeof HAZARDS)[number];

export type Verdict = "safe" | "unsafe" | "unsure";

/** One reviewer's answer, after our checks. */
export type ReviewerVerdict = { verdict: Verdict; hazards: Hazard[]; reason: string };

/** What the student's lab is told (SafetyReport.review). */
export type SafetyReview = {
  verdict: Verdict;
  /** How many AI reviewers gave an answer (1, or 2 when the deep reviewer was asked). */
  reviewers: number;
  hazards: Hazard[];
  /** For the student, in their language. Empty when a reviewer could not be reached. */
  reason: string;
  /** Replayed in demo mode, not asked live. */
  recorded?: boolean;
};

const RANK: Record<Verdict, number> = { safe: 0, unsure: 1, unsafe: 2 };

/** No usable answer (offline, timed out, refused, or garbled): never "safe". */
export const NO_ANSWER: ReviewerVerdict = { verdict: "unsure", hazards: [], reason: "" };

/** The deep reviewer looks only when the fast one saw a problem or was not sure. */
export const needsDeepReview = (fast: ReviewerVerdict) => fast.verdict !== "safe";

/**
 * The combined review: the stricter verdict wins, the hazards add up, and the reason comes from
 * the reviewer whose verdict won (the deep one when both agree).
 */
export function combineReviews(
  fast: ReviewerVerdict,
  deep: ReviewerVerdict | null,
  answered: number,
): SafetyReview {
  const all = deep ? [deep, fast] : [fast];
  const verdict = all.reduce<Verdict>(
    (v, r) => (RANK[r.verdict] > RANK[v] ? r.verdict : v),
    "safe",
  );
  const winner =
    all.find((r) => r.verdict === verdict && r.reason) ?? all.find((r) => r.verdict === verdict)!;
  const hazards = [...new Set(all.flatMap((r) => r.hazards))].slice(0, 4);
  return { verdict, reviewers: answered, hazards, reason: verdict === "safe" ? "" : winner.reason };
}
