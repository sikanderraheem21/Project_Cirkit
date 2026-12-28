import { BENCH_ONLY_MODELS, BENCH_PARTS } from "@/lib/bench/parts";
import { pick } from "@/lib/i18n/localized";
import { PARTS } from "@/lib/parts";
import type { WorkspacePart } from "./types";

// Server only in practice: it reads the whole parts library (Zod). The lab pages call it.

/**
 * Only what the workspace needs, localised here so the browser gets plain strings. The
 * first-circuit bench gets its own few parts; every other lab gets the rest, so a loose cell or
 * bulb is never offered beside the Uno (the pin simulator has no model for them).
 */
export function workspaceParts(locale: string, bench: boolean): WorkspacePart[] {
  const benchParts: readonly string[] = BENCH_PARTS;
  return PARTS.filter((p) =>
    bench ? benchParts.includes(p.slug) : !BENCH_ONLY_MODELS.has(p.simModel),
  ).map((p) => ({
    slug: p.slug,
    name: pick(p.name, locale),
    job: pick(p.job, locale),
    category: p.category,
    simModel: p.simModel,
    image: p.image,
    pins: p.pins.map((pin) => ({ id: pin.id, type: pin.type, label: pin.label })),
    defaultProps: p.defaultProps,
    ratedVoltage: p.ratedVoltage,
    flagged: p.flagged,
    ...(p.tryIt?.kind === "analog"
      ? {
          slider: {
            label: pick(p.tryIt.control, locale),
            min: p.tryIt.min,
            max: p.tryIt.max,
            step: p.tryIt.step,
            initial: p.tryIt.initial,
            minLabel: pick(p.tryIt.minLabel, locale),
            maxLabel: pick(p.tryIt.maxLabel, locale),
            ranges: p.tryIt.ranges.map((r) => ({
              max: r.max,
              label: pick(r.label, locale),
              tone: r.tone,
            })),
          },
        }
      : {}),
  }));
}
