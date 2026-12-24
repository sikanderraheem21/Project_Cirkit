// Plain constants, kept apart from schema.ts so client components can import them
// without pulling Zod (~30 KB gzipped) into the browser bundle.

export const PART_CATEGORIES = [
  "boards",
  "sensors",
  "inputs",
  "outputs",
  "motors",
  "displays",
  "passives",
] as const;

export type PartCategory = (typeof PART_CATEGORIES)[number];
