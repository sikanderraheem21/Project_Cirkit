import { useTranslations } from "next-intl";
import { beat, ScrollStage, scrollHint } from "./demo-parts";

// The three wires, in the order they are drawn: where each runs in the picture (a 320 × 170
// canvas), when it is drawn within the step, and its colour (the lab's own wire colours).
const WIRES = [
  { key: "reason1", d: "M102 52C150 52 180 36 230 36", from: 0.05, to: 0.3, stroke: "stroke-wire-power", dot: "bg-wire-power" },
  { key: "reason2", d: "M102 84C160 84 170 52 230 52", from: 0.36, to: 0.6, stroke: "stroke-wire-ground", dot: "bg-wire-ground" },
  { key: "reason3", d: "M102 116C150 116 200 122 251 122", from: 0.66, to: 0.9, stroke: "stroke-wire-signal", dot: "bg-wire-signal" },
] as const;

const PINS = [
  { y: 52, label: "5V" },
  { y: 84, label: "GND" },
  { y: 116, label: "8" },
] as const;

/**
 * Step 02, played by scrolling: in the dark lab three wires are drawn one by one, and each one's
 * reason lights up as it lands. The last wire reaches the LED.
 */
export function WireDemo({ progress }: { progress: number }) {
  const how = useTranslations("landing.how");
  const t = useTranslations("landing.how.wire");
  const drawn = WIRES.map(({ from, to }) => beat(progress, from, to));
  const lit = (drawn[2] ?? 0) >= 1;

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
      <div className="grid gap-4 rounded-card bg-ws-bg p-4 sm:p-5">
        {/* The picture keeps its left-to-right layout in both languages, like the lab's canvas. */}
        <svg viewBox="0 0 320 170" className="w-full" direction="ltr">
          <rect x={16} y={30} width={86} height={110} rx={10} strokeWidth={2} className="fill-ws-panel-2 stroke-ws-line" />
          <rect x={30} y={44} width={30} height={18} rx={4} className="fill-lime" />
          {PINS.map(({ y, label }) => (
            <g key={label}>
              <text x={92} y={y + 3.5} fontSize={10} textAnchor="end" className="fill-ws-muted font-mono">
                {label}
              </text>
              <circle cx={102} cy={y} r={4.5} className="fill-ws-muted" />
            </g>
          ))}
          <rect x={230} y={20} width={72} height={48} rx={9} strokeWidth={2.5} className="fill-ws-panel-2 stroke-wire-data" />
          <circle cx={266} cy={44} r={8} className="fill-wire-data" />
          {lit ? <circle cx={265} cy={122} r={26} className="fill-led-on" opacity={0.25} /> : null}
          <circle
            cx={265}
            cy={122}
            r={14}
            strokeWidth={2.5}
            className={`stroke-ws-line ${lit ? "fill-led-on" : "fill-led-off"}`}
          />
          {WIRES.map(({ key, d, stroke }, index) => {
            const amount = drawn[index] ?? 0;
            return amount > 0 ? (
              <path
                key={key}
                d={d}
                fill="none"
                strokeWidth={5}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray="1 1"
                strokeDashoffset={1 - amount}
                className={stroke}
              />
            ) : null;
          })}
        </svg>
        <ol className="grid gap-2">
          {WIRES.map(({ key, dot }, index) => (
            <li
              key={key}
              className={`flex items-center gap-3 text-ws-text transition-opacity duration-300 ${
                (drawn[index] ?? 0) >= 1 ? "" : "opacity-30"
              }`}
            >
              <span className={`h-1.5 w-7 shrink-0 rounded-full ${dot}`} />
              {t(key)}
            </li>
          ))}
        </ol>
      </div>
    </ScrollStage>
  );
}
