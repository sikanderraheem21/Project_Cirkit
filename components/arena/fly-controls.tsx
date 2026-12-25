"use client";

import { Wind } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { STICKS_HOME, type Sticks } from "@/lib/arena/machines";

/** How far a key pushes a stick from its middle (512), out of 512. */
const KEY_PUSH = 420;
const MAX_HEIGHT_CM = 120;
const START_HEIGHT_CM = Math.round((STICKS_HOME.height / 1023) * MAX_HEIGHT_CM);
const toStick = (cm: number) => Math.round((cm / MAX_HEIGHT_CM) * 1023);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "s", "a", "d"] as const;
type Key = (typeof KEYS)[number];
const asKey = (key: string): Key | null => {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return (KEYS as readonly string[]).includes(k) ? (k as Key) : null;
};
/** Typing in the code editor or moving a slider is not flying. */
const typing = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest("input, textarea, select, [contenteditable], .cm-editor") !== null;

/**
 * The remote control. The sticks are plain voltages on four of the Uno's analog pins, so this
 * only sets numbers: the student's program decides what the drone does with them.
 */
export function FlyControls({
  onSticks,
  onWind,
  onGust,
  follow,
  onFollow,
}: {
  onSticks: (sticks: Sticks) => void;
  onWind: (x: number, y: number) => void;
  onGust: () => void;
  follow: boolean;
  onFollow: (on: boolean) => void;
}) {
  const t = useTranslations("arena.fly");
  const [height, setHeight] = useState(START_HEIGHT_CM);
  const [wind, setWind] = useState(0);
  const [knob, setKnob] = useState<[number, number]>([0, 0]);
  // What the keys and the pad ask for now: lean right, lean forward, turn left, each -1 to 1.
  const lean = useRef({ keys: new Set<Key>(), pad: [0, 0] as [number, number], height });

  const send = useCallback(() => {
    const { keys, pad, height: cm } = lean.current;
    const key = (plus: Key, minus: Key) => (keys.has(plus) ? 1 : 0) - (keys.has(minus) ? 1 : 0);
    const roll = clamp(pad[0] + key("ArrowRight", "ArrowLeft"), -1, 1);
    const pitch = clamp(pad[1] + key("ArrowUp", "ArrowDown"), -1, 1);
    onSticks({
      height: toStick(cm),
      roll: Math.round(512 + roll * KEY_PUSH),
      pitch: Math.round(512 + pitch * KEY_PUSH),
      turn: Math.round(512 + key("a", "d") * KEY_PUSH),
    });
  }, [onSticks]);

  const changeHeight = useCallback(
    (cm: number) => {
      const next = clamp(cm, 5, 110);
      lean.current.height = next;
      setHeight(next);
      send();
    },
    [send],
  );

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const key = asKey(e.key);
      if (!key || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      if (key === "w" || key === "s") {
        changeHeight(lean.current.height + (key === "w" ? 5 : -5));
        return;
      }
      lean.current.keys.add(key);
      send();
    };
    const up = (e: KeyboardEvent) => {
      const key = asKey(e.key);
      if (key && lean.current.keys.delete(key)) send();
    };
    // Leaving the window with a key held would leave the stick pushed.
    const blur = () => {
      lean.current.keys.clear();
      send();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [send, changeHeight]);

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.buttons === 0 && e.pointerType === "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = clamp(((e.clientX - box.left) / box.width) * 2 - 1, -1, 1);
    const y = clamp(((e.clientY - box.top) / box.height) * 2 - 1, -1, 1);
    // Up on the pad is forward.
    lean.current.pad = [x, -y];
    setKnob([x, y]);
    send();
  };
  const release = () => {
    lean.current.pad = [0, 0];
    setKnob([0, 0]);
    send();
  };

  return (
    <section
      aria-labelledby="arena-fly-title"
      className="rounded-input border border-ws-line bg-ws-panel p-3"
    >
      <h2 id="arena-fly-title" className="eyebrow !text-ws-muted">
        {t("title")}
      </h2>
      <p className="mt-1 hidden text-xs text-ws-muted sm:block">{t("hint")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <div
          role="img"
          aria-label={t("pad")}
          dir="ltr"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag(e);
          }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && drag(e)}
          onPointerUp={release}
          onPointerCancel={release}
          className="relative size-28 shrink-0 touch-none rounded-full border border-ws-line bg-ws-bg"
        >
          <span className="absolute inset-x-1/2 top-2 bottom-2 w-px bg-ws-line" />
          <span className="absolute inset-y-1/2 start-2 end-2 h-px bg-ws-line" />
          <span
            className="absolute size-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime"
            style={{ left: `${50 + knob[0] * 34}%`, top: `${50 + knob[1] * 34}%` }}
          />
        </div>
        <div className="flex min-w-44 flex-1 flex-col gap-2 text-sm">
          <label className="flex flex-col gap-1">
            <span className="flex justify-between text-ws-muted">
              {t("height")}
              <span className="font-mono text-ws-text" dir="ltr">
                {height} cm
              </span>
            </span>
            <input
              type="range"
              min={5}
              max={110}
              step={5}
              value={height}
              onChange={(e) => changeHeight(Number(e.target.value))}
              className="min-h-11 w-full accent-lime"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="flex justify-between text-ws-muted">
              {t("wind")}
              <span className="font-mono text-ws-text">
                {wind === 0 ? t("calm") : t("windValue", { n: wind })}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.25}
              value={wind}
              onChange={(e) => {
                const next = Number(e.target.value);
                setWind(next);
                // Across the picture, so the push is easy to see.
                onWind(0, -next);
              }}
              className="min-h-11 w-full accent-lime"
            />
          </label>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          onClick={onGust}
          className="inline-flex min-h-11 items-center gap-2 rounded-button border border-ws-line px-3 text-sm font-medium hover:bg-ws-panel-2"
        >
          <Wind className="size-4" aria-hidden="true" />
          {t("gust")}
        </button>
        <label className="inline-flex min-h-11 items-center gap-2 text-sm text-ws-muted">
          <input
            type="checkbox"
            checked={follow}
            onChange={(e) => onFollow(e.target.checked)}
            className="size-4 accent-lime"
          />
          {t("follow")}
        </label>
      </div>
    </section>
  );
}
