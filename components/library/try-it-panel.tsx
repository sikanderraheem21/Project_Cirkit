"use client";

import * as Slider from "@radix-ui/react-slider";
import { BadgeCheck, Info, TriangleAlert, Volume2, VolumeX } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Chip, type ChipTone } from "@/components/ui/chip";
import { SignatureCard } from "@/components/ui/signature-card";
import { localeDirection, type Locale } from "@/i18n/routing";
import { pick } from "@/lib/i18n/localized";
import type { TryIt } from "@/lib/parts/schema";
import {
  currentVerdict,
  formatOhms,
  ledCurrentMa,
  rangeFor,
  type CurrentVerdict,
} from "@/lib/parts/try-it";

type Analog = Extract<TryIt, { kind: "analog" }>;
type Digital = Extract<TryIt, { kind: "digital" }>;
type Ohms = Extract<TryIt, { kind: "ohms" }>;

const TONE_ICON: Record<ChipTone, typeof Info | null> = {
  info: Info,
  warn: TriangleAlert,
  success: BadgeCheck,
  neutral: null,
  lime: BadgeCheck,
};

function StatusChip({ tone, children }: { tone: ChipTone; children: string }) {
  const Icon = TONE_ICON[tone];
  return (
    <Chip tone={tone} icon={Icon ? <Icon aria-hidden="true" className="size-3.5" /> : undefined}>
      {children}
    </Chip>
  );
}

function CirkitSlider({
  value,
  min,
  max,
  step,
  label,
  valueText,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  label: string;
  valueText: string;
  onChange: (v: number) => void;
}) {
  const dir = localeDirection(useLocale() as Locale);
  return (
    <Slider.Root
      dir={dir}
      value={[value]}
      min={min}
      max={max}
      step={step}
      onValueChange={([v]) => v !== undefined && onChange(v)}
      className="relative flex h-11 w-full touch-none items-center select-none"
    >
      <Slider.Track className="relative h-2 grow rounded-full bg-line">
        <Slider.Range className="absolute h-full rounded-full bg-lime" />
      </Slider.Track>
      <Slider.Thumb
        aria-label={label}
        aria-valuetext={valueText}
        className="block size-7 rounded-full border-2 border-ink bg-surface shadow-[2px_2px_0_#15181B]"
      />
    </Slider.Root>
  );
}

/** The value as the Uno would print it, e.g. "analogRead(A0) = 612". Always left to right. */
function Reading({ label, value }: { label: string; value: string }) {
  return (
    <p
      dir="ltr"
      className="rounded-input bg-ws-bg px-3 py-2.5 font-mono text-[15px] text-ws-text"
      aria-live="polite"
    >
      <span className="text-code-keyword">{label}</span> <span className="text-ws-muted">=</span>{" "}
      <span className="text-code-number">{value}</span>
    </p>
  );
}

function ServoVisual({ angle }: { angle: number }) {
  // 0° points left, 180° points right, matching the slider ends.
  return (
    <svg viewBox="0 0 160 90" className="mx-auto h-24 w-auto" aria-hidden="true">
      <path
        d="M20 80 A60 60 0 0 1 140 80"
        fill="none"
        stroke="#DADDD8"
        strokeWidth="2"
        strokeDasharray="4 4"
      />
      <rect
        x="55"
        y="70"
        width="50"
        height="18"
        rx="3"
        fill="none"
        stroke="#15181B"
        strokeWidth="2.5"
      />
      <g transform={`rotate(${angle - 90} 80 80)`} className="transition-transform duration-150">
        <line
          x1="80"
          y1="80"
          x2="80"
          y2="26"
          stroke="#C8F04A"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <line
          x1="80"
          y1="80"
          x2="80"
          y2="26"
          stroke="#15181B"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
      <circle cx="80" cy="80" r="5" fill="#15181B" />
    </svg>
  );
}

function AnalogPanel({ tryIt }: { tryIt: Analog }) {
  const t = useTranslations("part.tryIt");
  const locale = useLocale();
  const [value, setValue] = useState(tryIt.initial);
  const range = rangeFor(tryIt, value);
  const shown = `${value}${tryIt.unit ? ` ${tryIt.unit}` : ""}`;

  return (
    <>
      <p className="text-[15px] text-muted">
        {tryIt.intro ? pick(tryIt.intro, locale) : t("intro")}
      </p>
      {tryIt.visual === "servo" && <ServoVisual angle={value} />}
      <div className="mt-4">
        <p className="mb-1 text-sm font-semibold">{pick(tryIt.control, locale)}</p>
        <CirkitSlider
          value={value}
          min={tryIt.min}
          max={tryIt.max}
          step={tryIt.step}
          label={pick(tryIt.control, locale)}
          valueText={`${shown}, ${pick(range.label, locale)}`}
          onChange={setValue}
        />
        <div className="flex justify-between text-[13px] text-muted">
          <span>{pick(tryIt.minLabel, locale)}</span>
          <span>{pick(tryIt.maxLabel, locale)}</span>
        </div>
      </div>
      <div className="mt-4 space-y-3">
        <Reading label={tryIt.readingLabel} value={shown} />
        <StatusChip tone={range.tone}>{pick(range.label, locale)}</StatusChip>
      </div>
    </>
  );
}

/** Each LED's colour lit and unlit. */
const LED_COLOURS = {
  "led-red": ["#FF6B57", "#5A2A24"],
  "led-green": ["#7EE07A", "#23401F"],
  "led-yellow": ["#FFD84A", "#4D3F10"],
  "led-blue": ["#6AA8FF", "#1B2F57"],
} as const;

function DigitalVisual({ visual, on }: { visual: Digital["visual"]; on: boolean }) {
  if (visual in LED_COLOURS) {
    const colour = LED_COLOURS[visual as keyof typeof LED_COLOURS][on ? 0 : 1];
    return (
      <svg viewBox="0 0 80 80" className="size-20" aria-hidden="true">
        {on && <circle cx="40" cy="34" r="30" fill={colour} opacity="0.25" />}
        <path
          d="M26 54 V34 a14 14 0 0 1 28 0 V54 z"
          fill={colour}
          stroke="#15181B"
          strokeWidth="2.5"
        />
        <line x1="22" y1="54" x2="58" y2="54" stroke="#15181B" strokeWidth="3" />
      </svg>
    );
  }
  if (visual === "fan") {
    // Three blades round a shaft; they turn while the pin is HIGH.
    return (
      <svg viewBox="0 0 80 80" className="size-20" aria-hidden="true">
        <g
          className={on ? "animate-spin motion-reduce:animate-none" : undefined}
          style={{ transformOrigin: "40px 40px", animationDuration: "0.6s" }}
          fill={on ? "#F5A623" : "#C9CED3"}
          stroke="#15181B"
          strokeWidth="2.5"
          strokeLinejoin="round"
        >
          {[0, 120, 240].map((turn) => (
            <path
              key={turn}
              d="M40 40C31 31 30 14 40 5 49 15 48 31 40 40z"
              transform={`rotate(${turn} 40 40)`}
            />
          ))}
        </g>
        <circle cx="40" cy="40" r="5" fill="#15181B" />
      </svg>
    );
  }
  if (visual === "buzzer") {
    const Icon = on ? Volume2 : VolumeX;
    return (
      <Icon
        aria-hidden="true"
        className={`size-14 ${on ? "text-ink" : "text-muted"}`}
        strokeWidth={1.75}
      />
    );
  }
  if (visual === "button") {
    return (
      <svg viewBox="0 0 80 80" className="size-20" aria-hidden="true">
        <rect
          x="14"
          y="30"
          width="52"
          height="38"
          rx="4"
          fill="none"
          stroke="#15181B"
          strokeWidth="2.5"
        />
        <circle
          cx="40"
          cy={on ? 49 : 43}
          r="13"
          fill="#C8F04A"
          stroke="#15181B"
          strokeWidth="2.5"
        />
      </svg>
    );
  }
  // relay: an open or closed switch
  return (
    <svg viewBox="0 0 100 60" className="h-16 w-auto" aria-hidden="true">
      <circle cx="18" cy="40" r="5" fill="#15181B" />
      <circle cx="82" cy="40" r="5" fill="#15181B" />
      <line
        x1="18"
        y1="40"
        x2={on ? 82 : 74}
        y2={on ? 40 : 12}
        stroke="#15181B"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <line x1="4" y1="40" x2="13" y2="40" stroke="#15181B" strokeWidth="3" />
      <line x1="87" y1="40" x2="96" y2="40" stroke="#15181B" strokeWidth="3" />
    </svg>
  );
}

function DigitalPanel({ tryIt }: { tryIt: Digital }) {
  const t = useTranslations("part.tryIt");
  const locale = useLocale();
  const [on, setOn] = useState(false);
  const isButton = tryIt.visual === "button";

  return (
    <>
      <p className="text-[15px] text-muted">
        {tryIt.intro ? pick(tryIt.intro, locale) : t("introDigital")}
      </p>
      <div className="mt-4 flex items-center gap-4">
        <div className="flex size-24 shrink-0 items-center justify-center rounded-card bg-paper">
          <DigitalVisual visual={tryIt.visual} on={on} />
        </div>
        <button
          type="button"
          aria-pressed={on}
          onClick={() => setOn((v) => !v)}
          className="inline-flex min-h-11 items-center gap-3 rounded-button border border-ink px-4 font-semibold aria-pressed:bg-ink aria-pressed:text-white"
        >
          <span
            aria-hidden="true"
            className={`relative inline-block h-6 w-10 rounded-full transition-colors ${on ? "bg-lime" : "bg-line"}`}
          >
            <span
              className={`absolute top-1 size-4 rounded-full bg-ink transition-[inset-inline-start] ${on ? "start-5" : "start-1"}`}
            />
          </span>
          {pick(tryIt.control, locale)}
          {!isButton && <span className="font-mono text-sm">{on ? t("on") : t("off")}</span>}
        </button>
      </div>
      <div className="mt-4 space-y-3">
        <Reading label={tryIt.readingLabel} value={on ? tryIt.onValue : tryIt.offValue} />
        <StatusChip tone={on ? "success" : "neutral"}>
          {pick(on ? tryIt.onLabel : tryIt.offLabel, locale)}
        </StatusChip>
      </div>
    </>
  );
}

const VERDICT_TONE: Record<CurrentVerdict, ChipTone> = {
  "too-dim": "neutral",
  safe: "success",
  warn: "warn",
  block: "warn",
};

function OhmsPanel({ tryIt }: { tryIt: Ohms }) {
  const t = useTranslations("part.tryIt");
  const [index, setIndex] = useState(Math.max(0, tryIt.values.indexOf(tryIt.initial)));
  const ohms = tryIt.values[index] ?? tryIt.initial;
  const ma = ledCurrentMa(ohms);
  const verdict = currentVerdict(ma);
  const maText = ma.toFixed(1);
  // Brightness grows with current, capped so 20 mA already looks fully on.
  const glow = Math.min(1, ma / 20);

  return (
    <>
      <p className="text-[15px] text-muted">{t("resistorIntro")}</p>
      <div className="mt-4 flex items-center gap-4">
        <div className="flex size-24 shrink-0 items-center justify-center rounded-card bg-paper">
          <svg viewBox="0 0 80 80" className="size-20" aria-hidden="true">
            <circle cx="40" cy="34" r="30" fill="#FF6B57" opacity={glow * 0.3} />
            <path
              d="M26 54 V34 a14 14 0 0 1 28 0 V54 z"
              fill={glow > 0.05 ? "#FF6B57" : "#5A2A24"}
              fillOpacity={0.35 + glow * 0.65}
              stroke="#15181B"
              strokeWidth="2.5"
            />
            <line x1="22" y1="54" x2="58" y2="54" stroke="#15181B" strokeWidth="3" />
          </svg>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[15px]">
          <dt className="text-muted">{t("resistance")}</dt>
          <dd className="font-mono font-medium" dir="ltr">
            {formatOhms(ohms)}
          </dd>
          <dt className="text-muted">{t("current")}</dt>
          <dd className="font-mono font-medium" dir="ltr">
            {t("currentValue", { ma: maText })}
          </dd>
        </dl>
      </div>
      <div className="mt-4">
        <CirkitSlider
          value={index}
          min={0}
          max={tryIt.values.length - 1}
          step={1}
          label={t("resistance")}
          valueText={`${formatOhms(ohms)}, ${t("currentValue", { ma: maText })}`}
          onChange={setIndex}
        />
        <div className="flex justify-between font-mono text-[12px] text-muted">
          {tryIt.values.map((v) => (
            <span key={v} dir="ltr">
              {formatOhms(v).replace(" ", "")}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-4">
        <StatusChip tone={VERDICT_TONE[verdict]}>{t(`verdict.${verdict}`)}</StatusChip>
      </div>
    </>
  );
}

export function TryItPanel({ tryIt }: { tryIt: TryIt }) {
  const t = useTranslations("part.tryIt");
  return (
    <SignatureCard aria-labelledby="try-it-title">
      <h2 id="try-it-title" className="text-[22px]">
        {t("title")}
      </h2>
      <div className="mt-2">
        {tryIt.kind === "analog" && <AnalogPanel tryIt={tryIt} />}
        {tryIt.kind === "digital" && <DigitalPanel tryIt={tryIt} />}
        {tryIt.kind === "ohms" && <OhmsPanel tryIt={tryIt} />}
      </div>
      <p className="mt-5 border-t border-line-soft pt-3 text-[13px] text-muted">{t("simNote")}</p>
    </SignatureCard>
  );
}
