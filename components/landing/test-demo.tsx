import { Check, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Chip } from "@/components/ui/chip";
import { beat, DemoCard, FloatingChip, ScrollStage, scrollHint } from "./demo-parts";

const TESTS = [
  { key: "test1", from: 0.6 },
  { key: "test2", from: 0.76 },
] as const;

/**
 * Step 04, played by scrolling: the soil slider goes from wet to dry, the light comes on, both
 * tests pass and the circuit is marked safe to build.
 */
export function TestDemo({ progress }: { progress: number }) {
  const how = useTranslations("landing.how");
  const t = useTranslations("landing.how.test");
  const dryness = beat(progress, 0, 0.42);
  const on = dryness > 0.6;

  return (
    <ScrollStage
      label={t("label")}
      hint={scrollHint(progress, {
        start: how("scrollStart"),
        more: how("scrollMore"),
        done: t("done"),
      })}
      done={progress >= 1}
    >
      <DemoCard className="grid gap-3">
        <p className="font-semibold">{t("soil")}</p>
        <div className="relative h-8">
          <span className="absolute inset-x-3 top-1/2 h-2 -translate-y-1/2 rounded-full bg-line" />
          <span
            className="absolute top-1/2 -mt-3.5 -ms-3.5 size-7 rounded-full border-4 border-ink bg-lime"
            style={{ insetInlineStart: `calc(0.75rem + ${dryness} * (100% - 1.5rem))` }}
          />
        </div>
        <div className="flex justify-between text-sm text-muted">
          <span>{t("wet")}</span>
          <span>{t("dry")}</span>
        </div>
      </DemoCard>
      <div className="flex items-center gap-4 rounded-card bg-ws-bg p-4 text-ws-text">
        <svg viewBox="0 0 60 60" className="size-14 shrink-0">
          {on ? <circle cx={30} cy={30} r={28} className="fill-led-on" opacity={0.25} /> : null}
          <circle
            cx={30}
            cy={30}
            r={15}
            strokeWidth={3}
            className={`stroke-ws-line ${on ? "fill-led-on" : "fill-led-off"}`}
          />
        </svg>
        <span className="flex-1 font-semibold">{t("light")}</span>
        <Chip tone={on ? "lime" : "neutral"}>{on ? t("on") : t("off")}</Chip>
      </div>
      <div className="relative">
        <DemoCard className="grid gap-2.5">
          {TESTS.map(({ key, from }) => {
            const passed = progress >= from;
            return (
              <p key={key} className="flex items-center gap-3">
                <span
                  className={`grid size-6 shrink-0 place-items-center rounded-full border-2 ${
                    passed ? "border-ink bg-lime" : "border-border-input"
                  }`}
                >
                  {passed ? <Check aria-hidden="true" className="size-4" strokeWidth={3} /> : null}
                </span>
                <span className={passed ? "font-semibold" : "text-muted"}>{t(key)}</span>
              </p>
            );
          })}
        </DemoCard>
        <FloatingChip shown={beat(progress, 0.86, 1)} className="end-3 -top-4">
          <ShieldCheck aria-hidden="true" className="size-4" />
          {t("chip")}
        </FloatingChip>
      </div>
    </ScrollStage>
  );
}
