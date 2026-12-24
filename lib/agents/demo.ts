import "server-only";
import blankEn from "@/fixtures/demo/explain/blank.en.json";
import blankUr from "@/fixtures/demo/explain/blank.ur.json";
import plantEn from "@/fixtures/demo/explain/thirsty-plant-alarm.en.json";
import plantUr from "@/fixtures/demo/explain/thirsty-plant-alarm.ur.json";
import blankSketch from "@/data/sketches/blank.json";
import { sourceHash } from "@/lib/compile/hash";
import { getStarterProject } from "@/lib/projects";
import { z } from "zod";
import { DemoExplanationSchema, type DemoExplanation, type Explanation } from "./schema";

/** Recorded explanations, validated. An invalid fixture fails the build. */
export const DEMO_EXPLANATIONS: readonly DemoExplanation[] = z
  .array(DemoExplanationSchema)
  .parse([plantEn, plantUr, blankEn, blankUr]);

/** The code a recorded explanation was written for. */
export function demoSketchCode(sketch: string): string | null {
  if (sketch === blankSketch.slug) return blankSketch.code;
  return getStarterProject(sketch)?.referenceCode ?? null;
}

let byHash: Map<string, DemoExplanation> | null = null;

/** The recorded explanation for exactly this code (ignoring line endings) and language, if any. */
export function findDemoExplanation(code: string, locale: "en" | "ur"): Explanation | null {
  if (!byHash) {
    byHash = new Map();
    for (const d of DEMO_EXPLANATIONS) {
      const source = demoSketchCode(d.sketch);
      if (source) byHash.set(`${sourceHash(source)}:${d.locale}`, d);
    }
  }
  return byHash.get(`${sourceHash(code)}:${locale}`)?.explanation ?? null;
}
