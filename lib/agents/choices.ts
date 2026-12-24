// The questions the AI can ask and their options. Zod-free so the lab can import it; the words
// live in messages/*.json (workspace.ai.choice).
export const CHOICE_OPTIONS = {
  approvePlan: ["build", "changeIdea"],
  helpFind: ["aiFix", "iLook"],
  approveFix: ["approve", "undo"],
  testMine: ["test"], // Guide me: test the student's circuit
} as const;
