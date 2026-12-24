import { useTranslations } from "next-intl";
import { ButtonPicture, DemoCard, ScrollStage, scrollHint } from "./demo-parts";

// Four lines of the Thirsty Plant Alarm's own code (data/projects/thirsty-plant-alarm.json), and
// which of them each plain sentence explains.
const CODE = [
  "int moisture = analogRead(SENSOR);",
  "if (moisture > DRY) {",
  "  digitalWrite(LED, HIGH);",
  "}",
] as const;
const EXPLAINED = [
  { key: "explain1", from: 0.26 },
  { key: "explain2", from: 0.5 },
  { key: "explain3", from: 0.74 },
] as const;

/**
 * Step 03, played by scrolling: "Explain this code" is pressed, then the lines are explained one
 * at a time, each in one plain sentence.
 */
export function CodeDemo({ progress }: { progress: number }) {
  const how = useTranslations("landing.how");
  const t = useTranslations("landing.how.code");
  const pressed = progress >= 0.1 && progress < 0.22;
  const active = EXPLAINED.filter(({ from }) => progress >= from).length - 1;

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
      <div dir="ltr" className="grid gap-0.5 rounded-card bg-ws-bg p-3 font-mono text-[13px] sm:p-4 sm:text-sm">
        {CODE.map((line, index) => (
          <span
            key={line}
            className={`flex gap-3 rounded-input border-s-4 px-2 py-1 whitespace-pre transition-colors ${
              index === active
                ? "border-lime bg-ws-panel-2 text-ws-text"
                : "border-transparent text-ws-muted"
            }`}
          >
            <span className="text-code-comment">{index + 1}</span>
            {line}
          </span>
        ))}
      </div>
      <ButtonPicture variant="accent" pressed={pressed} className="w-full">
        {t("button")}
      </ButtonPicture>
      <DemoCard className="grid min-h-36 content-start gap-2.5">
        {EXPLAINED.map(({ key }, index) =>
          index <= active ? (
            <p
              key={key}
              className="flex items-start gap-3 motion-safe:animate-[rise-in_250ms_ease-out_both]"
            >
              <span
                dir="ltr"
                className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-lime font-mono text-xs font-medium"
              >
                {index + 1}
              </span>
              <span className={index === active ? "font-semibold" : "text-muted"}>{t(key)}</span>
            </p>
          ) : null,
        )}
      </DemoCard>
    </ScrollStage>
  );
}
