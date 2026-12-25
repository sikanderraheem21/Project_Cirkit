// What the voice is doing right now, for anything that wants to show it: the 3D lab's buddy
// moves its mouth while the helper talks and shows the helper's answer in a bubble. Zod-free;
// `speech.ts` and the microphone card set it.
import { create } from "zustand";

type Voice = {
  talking: boolean;
  /** The student is speaking right now. */
  listening: boolean;
  /** The helper's newest answer to something the student said; `n` counts them. */
  line: { text: string; n: number } | null;
  /** Counts taps on the buddy: the microphone card starts or stops listening on each. */
  taps: number;
  /** The helper reads its lines aloud (off until the student taps the speaker button on the voice bar). */
  loud: boolean;
};

export const useVoice = create<Voice>(() => ({
  talking: false,
  listening: false,
  line: null,
  taps: 0,
  loud: false,
}));
