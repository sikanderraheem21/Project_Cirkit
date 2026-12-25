// What the recorded helper says after watching a run. No AI here: the verdict comes from what
// really happened in the arena (the score, a crash) and from what the program does or does not
// use, and the fix it offers is one of our own tested programs. Pure and Zod-free.
// shortcut: recorded lessons only (edge sensors, eyes, calmer drone); a live agent that reads the
// run and writes its own fix is the upgrade, through lib/agents like the lab's helper.

export type SumoLesson = "v2" | "v3";
export type Verdict =
  | { kind: "sumoWon"; you: number; them: number; final: boolean }
  | { kind: "sumoLost"; you: number; them: number; lesson: SumoLesson | null }
  | { kind: "droneSteady"; final: boolean }
  | { kind: "droneCrashed"; seconds: number; lesson: "v2" | null };

/** Comments say what the code could do; only the code itself counts. */
const withoutComments = (code: string) => code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");
const same = (a: string, b: string | undefined) => b !== undefined && a.trim() === b.trim();

/** Which step of `steps` a lesson puts in the editor. */
export const LESSON_STEP: Record<SumoLesson, number> = { v2: 1, v3: 2 };

/**
 * After a sumo match. A robot that never reads its line sensors needs those first (it cannot
 * know where the edge is); one that never listens for an echo needs eyes next.
 */
export function sumoVerdict(code: string, score: readonly [number, number]): Verdict {
  const program = withoutComments(code);
  const readsLine = /\banalogRead\s*\(/.test(program);
  const hasEyes = /\bpulseIn\s*\(/.test(program);
  const [you, them] = score;
  if (you > them) return { kind: "sumoWon", you, them, final: readsLine && hasEyes };
  return { kind: "sumoLost", you, them, lesson: !readsLine ? "v2" : !hasEyes ? "v3" : null };
}

/** How long a flight is watched before it counts as steady. */
export const WATCH_FLIGHT_MS = 7000;

/** After a flight. `steps` are the recorded programs: the last one is the calm, tested one. */
export function droneVerdict(
  code: string,
  steps: readonly string[],
  crashed: boolean,
  timeMs: number,
): Verdict {
  const tuned = same(code, steps.at(-1));
  if (!crashed) return { kind: "droneSteady", final: tuned };
  // One decimal: "3.5 seconds" reads better than a long number.
  return {
    kind: "droneCrashed",
    seconds: Math.round(timeMs / 100) / 10,
    lesson: tuned ? null : "v2",
  };
}
