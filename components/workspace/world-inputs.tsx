"use client";

import * as Slider from "@radix-ui/react-slider";
import { useLocale, useTranslations } from "next-intl";
import { localeDirection, type Locale } from "@/i18n/routing";
import type { Binding } from "@/lib/netlist/bindings";
import { SENSOR_MODELS, workingSensorPin } from "@/lib/workspace/circuit";
import { useWorkspace } from "@/lib/workspace/store";
import type { WorkspacePart } from "@/lib/workspace/types";

const TONE_CLASS = {
  success: "bg-success-bg text-success-fg",
  warn: "bg-warn-bg text-warn-fg",
  info: "bg-info-bg text-info-fg",
  neutral: "bg-ws-line text-ws-text",
} as const;

/** "Fake the real world": one slider per sensor on the board. */
export function WorldInputs({
  parts,
  bindings,
}: {
  parts: ReadonlyMap<string, WorkspacePart>;
  bindings: Binding[];
}) {
  const t = useTranslations("workspace.world");
  const dir = localeDirection(useLocale() as Locale);
  const netlist = useWorkspace((s) => s.netlist);
  const values = useWorkspace((s) => s.sensorValues);
  const setValue = useWorkspace((s) => s.setSensorValue);

  const sensors = netlist.components
    .map((c) => ({
      c,
      part: parts.get(c.part),
      binding: bindings.find((b) => b.componentId === c.id),
    }))
    .filter(({ part }) => part && SENSOR_MODELS.has(part.simModel) && part.slider);

  return (
    <section
      aria-labelledby="ws-world-title"
      className="rounded-input border border-ws-line bg-ws-panel p-3"
    >
      <h2 id="ws-world-title" className="eyebrow !text-ws-muted">
        {t("title")}
      </h2>
      {sensors.length === 0 && <p className="mt-2 text-sm text-ws-muted">{t("empty")}</p>}
      <div className="mt-2 flex flex-col gap-4">
        {sensors.map(({ c, part, binding }) => {
          const s = part!.slider!;
          const value = values[c.id] ?? s.initial;
          const pin = binding ? workingSensorPin(binding) : null;
          const range = s.ranges.find((r) => value <= r.max) ?? s.ranges.at(-1);
          const labelId = `ws-slider-${c.id}`;
          return (
            <div key={c.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span id={labelId} className="text-sm font-medium text-ws-text">
                  {s.label} <span className="font-mono text-xs text-ws-muted">({c.id})</span>
                </span>
                {range && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE_CLASS[range.tone]}`}
                  >
                    {range.label}
                  </span>
                )}
              </div>
              <Slider.Root
                dir={dir}
                min={s.min}
                max={s.max}
                step={s.step}
                value={[value]}
                onValueChange={([v]) => v !== undefined && setValue(c.id, v)}
                className="relative mt-2 flex h-11 touch-none items-center"
                aria-labelledby={labelId}
              >
                <Slider.Track className="relative h-1.5 grow rounded-full bg-ws-line">
                  <Slider.Range className="absolute h-full rounded-full bg-lime" />
                </Slider.Track>
                <Slider.Thumb
                  aria-labelledby={labelId}
                  data-sensor={c.id}
                  className="block size-6 rounded-full border-2 border-ws-bg bg-lime focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                />
              </Slider.Root>
              <div className="flex justify-between text-xs text-ws-muted">
                <span>{s.minLabel}</span>
                <span>{s.maxLabel}</span>
              </div>
              <p className="mt-1 text-xs text-ws-muted">
                {pin ? t("reads", { value, pin }) : t("notWired", { part: c.id })}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
