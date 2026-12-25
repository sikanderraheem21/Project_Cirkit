// What the voice is doing right now, for anything that wants to show it: the 3D lab's buddy
// moves its mouth while the helper talks and shows the helper's answer in a bubble. Zod-free;
// `speech.ts` and the microphone card set it.
import { create } from "zustand";

type Voice = {
  talking: boolean;
  /** The microphone is open (it stays open between sentences). */
  on: boolean;
  /** The student is speaking right now, and the words heard so far. */
  listening: boolean;
  heard: string;
  /** The helper's newest answer to something the student said; `n` counts them. */
  line: { text: string; n: number } | null;
  /** Counts taps on the buddy: the microphone card starts or stops listening on each. */
  taps: number;
};

export const useVoice = create<Voice>(() => ({
  talking: false,
  on: false,
  listening: false,
  heard: "",
  line: null,
  taps: 0,
}));
