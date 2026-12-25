// The sumo robot and the drone as ready-made projects: the lab opens with every part and wire in
// place, like a starter project. `data/builds/*.json` is each recorded build played to its end,
// with its wiring mistake fixed (a unit test in tests/unit/agent-loop.test.ts compares them).
// Uses Zod, so server code only: the lab page reads it and hands the lab plain data.
import { z } from "zod";
import drone from "@/data/builds/drone.json";
import sumoRobot from "@/data/builds/sumo-robot.json";
import { LocalizedSchema } from "@/lib/i18n/localized-schema";
import { NetlistSchema } from "@/lib/netlist/schema";

const ReadyBuildSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  title: LocalizedSchema,
  netlist: NetlistSchema,
  code: z.string().min(1),
});
export type ReadyBuild = z.infer<typeof ReadyBuildSchema>;

/** Validated when loaded: a broken data file fails the build, as with starter projects. */
export const READY_BUILDS: readonly ReadyBuild[] = z
  .array(ReadyBuildSchema)
  .parse([sumoRobot, drone]);

export function getReadyBuild(slug: string): ReadyBuild | undefined {
  return READY_BUILDS.find((b) => b.slug === slug);
}
