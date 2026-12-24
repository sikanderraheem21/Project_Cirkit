import { useTranslations } from "next-intl";
import { ButtonArrow } from "@/components/ui/button";
import { typed } from "@/lib/landing/motion";
import {
  beat,
  ButtonPicture,
  DemoCard,
  FieldPicture,
  FloatingChip,
  ScrollStage,
  scrollHint,
} from "./demo-parts";

const STEPS = ["sense", "decide", "alert"] as const;

/**
 * Step 01, played by scrolling: the idea is typed, "Plan it with me" is pressed, and the plan
 * arrives as three small steps: sense, decide, alert.
 */
export function PlanDemo({ progress }: { progress: number }) {
  const idea = useTranslations("landing");
  const how = useTranslations("landing.how");
  const t = useTranslations("landing.how.plan");
  const typing = progress > 0 && progress < 0.5;
  const pressed = progress >= 0.54 && progress < 0.66;
  const done = progress >= 0.66;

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
      <DemoCard className="grid gap-4">
        <FieldPicture
          label={idea("ideaLabel")}
          value={typed(idea("ideaExample1"), beat(progress, 0.04, 0.46))}
          typing={typing}
        />
        <ButtonPicture pressed={pressed} className="w-full">
          {idea("ideaStart")}
          <ButtonArrow />
        </ButtonPicture>
      </DemoCard>
      <div className="relative">
        <DemoCard className={`grid gap-3 transition-opacity ${done ? "" : "opacity-40"}`}>
          <p className="font-display text-lg font-semibold rtl:font-urdu">
            {done ? t("planTitle") : "…"}
          </p>
          <ol className="grid gap-2.5">
            {STEPS.map((step, index) => {
              const shown = beat(progress, 0.66 + index * 0.05, 0.74 + index * 0.05);
              return (
                <li
                  key={step}
                  style={{ opacity: shown, translate: `0 ${(1 - shown) * 8}px` }}
                  className="flex items-center gap-3"
                >
                  <span
                    dir="ltr"
                    className="grid size-9 shrink-0 place-items-center rounded-full bg-lime font-mono text-sm font-medium"
                  >
                    {index + 1}
                  </span>
                  <span>
                    <span className="block font-semibold">{t(step)}</span>
                    <span className="block text-sm text-muted">{t(`${step}Line`)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </DemoCard>
        <FloatingChip shown={beat(progress, 0.84, 1)} className="end-3 -top-4">
          {t("chip")}
        </FloatingChip>
      </div>
    </ScrollStage>
  );
}
