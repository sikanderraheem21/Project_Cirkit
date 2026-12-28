// The lab's welcome tour: the buddy shows a new student round, one thing at a time, like a game
// tutorial (the pattern of our Jarso welcome tour). The steps live here and their words in
// `messages/*.json` under `tour.bench.*` and `tour.lab.*`. Plain data, Zod-free.

/** What a step points at. `components/workspace/lab-tour.tsx` knows where each one is. */
export type TourTarget =
  "bench" | "switch" | "coach" | "parts" | "run" | "side" | "views" | "voice" | "save";

/** Something the student does themselves; the tour moves on when it happens. */
export type TourGoal = "switchClosed";

export type TourStep = {
  /** Also the key of its words: `tour.<bench|lab>.<id>`. */
  id: string;
  /** Null: the buddy just talks, with nothing lit. */
  target: TourTarget | null;
  /** The student is asked to do this; taps reach the lit thing. */
  until?: TourGoal;
};

/** The first-circuit bench: no Uno, so the tour is about the loop and the switch. */
export const BENCH_TOUR: readonly TourStep[] = [
  { id: "hello", target: null },
  { id: "bench", target: "bench" },
  { id: "switch", target: "switch", until: "switchClosed" },
  { id: "coach", target: "coach" },
  { id: "parts", target: "parts" },
  { id: "views", target: "views" },
  { id: "voice", target: "voice" },
  { id: "save", target: "save" },
  { id: "finish", target: null },
];

/** Every other lab: the circuit, Run, the code and the AI helper. */
export const LAB_TOUR: readonly TourStep[] = [
  { id: "hello", target: null },
  { id: "bench", target: "bench" },
  { id: "parts", target: "parts" },
  { id: "run", target: "run" },
  { id: "side", target: "side" },
  { id: "views", target: "views" },
  { id: "voice", target: "voice" },
  { id: "save", target: "save" },
  { id: "finish", target: null },
];

export const tourSteps = (bench: boolean): readonly TourStep[] => (bench ? BENCH_TOUR : LAB_TOUR);

/** Where the device remembers that this tour was seen (or skipped). */
export const tourKey = (bench: boolean): string => `cirkit:tour:${bench ? "bench" : "lab"}`;
