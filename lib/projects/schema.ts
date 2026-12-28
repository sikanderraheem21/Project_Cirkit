import { z } from "zod";
import { LocalizedSchema } from "@/lib/i18n/localized-schema";
import { NetlistSchema } from "@/lib/netlist/schema";
import { LevelSchema } from "@/lib/parts/schema";

/** One simulator test (brief §5). Inputs are ADC values per analog pin; expectations per pin. */
export const TestScenarioSchema = z.object({
  name: z.string().min(1).max(200),
  inputs: z.record(z.string().regex(/^A[0-5]$/), z.number().int().min(0).max(1023)),
  /** Capped: the server simulates this long, and a request can carry its own tests. */
  runMs: z.number().int().positive().max(10_000),
  expect: z.record(
    z.string().regex(/^(D([0-9]|1[0-3])|A[0-5])$/),
    z.enum(["HIGH", "LOW", "tone", "silent"]),
  ),
});
export type TestScenario = z.infer<typeof TestScenarioSchema>;

export const ImpactTagSchema = z.enum([
  "saves-water",
  "safety",
  "reuses-e-waste",
  "saves-energy",
  "grows-food",
]);
export type ImpactTag = z.infer<typeof ImpactTagSchema>;

export const StarterProjectSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: LocalizedSchema,
  /** The local problem it solves, in a student's words. */
  problem: LocalizedSchema,
  impactTag: ImpactTagSchema,
  level: LevelSchema,
  timeMinutes: z.number().int().positive(),
  partSlugs: z.array(z.string()).min(1),
  /** Sense → Decide → Alert, for the plan page diagram. */
  howItWorks: z.object({ sense: LocalizedSchema, decide: LocalizedSchema, alert: LocalizedSchema }),
  /** Null until the reference design is written and tested. */
  referenceCircuit: NetlistSchema.nullable(),
  referenceCode: z.string().nullable(),
  testScenarios: z.array(TestScenarioSchema),
});
export type StarterProject = z.infer<typeof StarterProjectSchema>;
