import { z } from "zod";
import { MAX_SOURCE_BYTES } from "@/lib/compile/schema";
import { NetlistSchema, type Netlist } from "@/lib/netlist/schema";
import { getPart } from "@/lib/parts";
import { TITLE_MAX } from "./limits";

const TitleSchema = z.string().trim().min(1).max(TITLE_MAX);

/** What the lab sends to save a project: its name, where it started from, the circuit and the code. */
export const SaveSchema = z.object({
  title: TitleSchema,
  /** The lab it was started in (a starter project's slug, "blank", "new" or the first-circuit bench). */
  base: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .max(64),
  netlist: NetlistSchema,
  code: z.string().refine((s) => new TextEncoder().encode(s).length <= MAX_SOURCE_BYTES),
});
export type Save = z.infer<typeof SaveSchema>;

export const RenameSchema = z.object({ title: TitleSchema });

export const ProjectIdSchema = z.uuid();

/** What we keep in `Project.plan` for a saved circuit: only where it started from. */
export const SavedPlanSchema = z.object({ base: SaveSchema.shape.base });
/** Only verified parts may be stored (the lab can draw nothing else). */
export const knownParts = (netlist: Netlist): boolean =>
  netlist.components.every((c) => getPart(c.part) !== undefined);
