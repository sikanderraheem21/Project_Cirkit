"use client";

import * as Slider from "@radix-ui/react-slider";
import { Rabbit, Turtle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";
import { localeDirection, type Locale } from "@/i18n/routing";
import { PACE_MAX, PACE_MIN, useAgentRun } from "@/lib/agents/run-store";

/**
 * How fast the AI builds: a turtle at one end, a rabbit at the other. Slower leaves time to watch
 * each part and wire go in and to hear why. It works at once, in the middle of a build too.
 */
export function PaceMeter() {
  const t = useTranslations("workspace.ai.pace");
  const dir = localeDirection(useLocale() as Locale);
  const pace = useAgentRun((s) => s.pace);
  const setPace = useAgentRun((s) => s.setPace);
  const labelId = useId();
  const whyId = useId();

  return (
    <div className="rounded-input bg-ws-panel-2 px-3 pt-2 pb-1" data-testid="pace-meter">
      <p id={labelId} className="text-sm font-semibold text-ws-text">
        {t("label")}
      </p>
      <p id={whyId} className="text-xs text-ws-muted">
        {t("why")}
      </p>
      <div className="flex items-center gap-3">
        <Turtle className="size-5 shrink-0 text-ws-muted" aria-hidden="true" />
        <span className="sr-only">{t("slow")}</span>
        <Slider.Root
          dir={dir}
          min={PACE_MIN}
          max={PACE_MAX}
          step={1}
          value={[pace]}
          onValueChange={([v]) => v !== undefined && setPace(v)}
          className="relative flex h-11 grow touch-none items-center"
          aria-labelledby={labelId}
        >
          <Slider.Track className="relative h-1.5 grow rounded-full bg-ws-line">
            <Slider.Range className="absolute h-full rounded-full bg-lime" />
          </Slider.Track>
          <Slider.Thumb
            aria-labelledby={labelId}
            aria-describedby={whyId}
            className="block size-6 rounded-full border-2 border-ws-bg bg-lime focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          />
        </Slider.Root>
        <span className="sr-only">{t("fast")}</span>
        <Rabbit className="size-5 shrink-0 text-ws-muted" aria-hidden="true" />
      </div>
    </div>
  );
}
