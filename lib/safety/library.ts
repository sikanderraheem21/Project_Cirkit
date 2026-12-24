// The verified parts library as the safety checker sees it. Server and tests only: the library
// loads through Zod. The lab builds the same lookup from the part data the page hands it.
import { PARTS } from "@/lib/parts";
import type { SafetyPart, SafetyPartLookup } from "./rules";

const BY_SLUG = new Map<string, SafetyPart>(
  PARTS.map((p) => [
    p.slug,
    {
      simModel: p.simModel,
      pins: p.pins.map((pin) => ({ id: pin.id, type: pin.type })),
      ratedVoltage: p.ratedVoltage,
      flagged: p.flagged,
    },
  ]),
);

export const libraryLookup: SafetyPartLookup = (slug) => BY_SLUG.get(slug);
