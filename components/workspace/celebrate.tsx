"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { onCheer } from "@/lib/workspace/cheer";
import { playSound } from "./use-buzzer";

const COLOURS = ["bg-lime", "bg-led-on", "bg-wire-power", "bg-paper"];
const DOTS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2;
  const far = 90 + (i % 3) * 45;
  return {
    colour: COLOURS[i % COLOURS.length]!,
    style: {
      "--dx": `${Math.round(Math.cos(angle) * far)}px`,
      "--dy": `${Math.round(Math.sin(angle) * far)}px`,
      animationDelay: `${(i % 4) * 30}ms`,
    } as CSSProperties,
  };
});

/**
 * The lab's cheer (lib/workspace/cheer.ts): a burst of colour in the middle of the bench and
 * three rising notes. Only decoration: it is hidden from screen readers and catches no taps,
 * and with reduced motion only the sound plays.
 */
export function Celebrate({ muted }: { muted: boolean }) {
  const [burst, setBurst] = useState(0);
  useEffect(
    () =>
      onCheer(() => {
        if (!muted) playSound("success");
        setBurst((n) => n + 1);
      }),
    [muted],
  );
  // The dots are taken away once they have flown.
  useEffect(() => {
    if (burst === 0) return;
    const id = setTimeout(() => setBurst(0), 1100);
    return () => clearTimeout(id);
  }, [burst]);
  if (burst === 0) return null;
  return (
    <div
      key={burst}
      aria-hidden="true"
      data-testid="celebrate"
      className="pointer-events-none fixed inset-0 z-50 grid place-items-center motion-reduce:hidden"
    >
      {DOTS.map((dot, i) => (
        <span
          key={i}
          style={dot.style}
          className={`col-start-1 row-start-1 size-3 animate-[burst_0.9s_ease-out_both] rounded-full ${dot.colour}`}
        />
      ))}
    </div>
  );
}
