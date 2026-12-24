// Sizes shared by the mentor forms and the server. Zod-free, so client components can import it.

export const MENTOR_LIMITS = {
  questionMin: 3,
  questionMax: 1000,
  messageMax: 1000,
  noteMax: 500,
  reportMin: 3,
  reportMax: 300,
  /** The AI's lines a question carries (the newest ones). */
  aiLines: 12,
} as const;

/** Why a student asks: the AI's hand-off reasons (brief §5) that the lab can see. */
export const ASK_REASONS = ["requested", "failedFixes", "safety"] as const;
export type AskReason = (typeof ASK_REASONS)[number];
