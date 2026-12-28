import type { PartLayout, Point } from "@/lib/canvas/layout";
import { needleShare, readingText } from "@/lib/bench/outputs";
import type { OutputState } from "@/lib/workspace/circuit";

/**
 * What a part of the first-circuit bench shows on top of its drawing (lib/bench): a burnt-out
 * bulb, a blown fuse, a shorted cell getting hot, an electromagnet pulling, a motor's wheel
 * turning, a meter's needle and number. A lit bulb uses the same glow as an LED (circuit-canvas.tsx).
 */
export function BenchOverlay({
  id,
  simModel,
  layout,
  o,
  out,
  blown,
}: {
  id: string;
  simModel: string;
  layout: PartLayout;
  /** The drawing's top-left corner on the canvas. */
  o: Point;
  out: OutputState | undefined;
  blown: boolean;
}) {
  if (simModel === "bulb" && blown && layout.glow) {
    const [gx, gy, r] = layout.glow;
    return (
      <g pointerEvents="none" data-blown={id}>
        {/* Smoked glass, and the filament broken in the middle. */}
        <circle cx={o.x + gx} cy={o.y + gy} r={r} fill="#1f2022" opacity={0.62} />
        <path
          d={`M${o.x + gx - 9} ${o.y + gy + 6}l5 -4M${o.x + gx + 9} ${o.y + gy + 6}l-5 -4`}
          stroke="#f3f1ec"
          strokeWidth={2}
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (simModel === "fuse" && blown) {
    return (
      <g pointerEvents="none" data-blown={id}>
        {/* The glass goes dark where the thin wire melted. */}
        <rect
          x={o.x + 34}
          y={o.y + 14}
          width={62}
          height={22}
          rx={3}
          fill="#2a2420"
          opacity={0.8}
        />
        <path
          d={`M${o.x + 38} ${o.y + 25}h14M${o.x + 78} ${o.y + 25}h14`}
          stroke="#8a8f93"
          strokeWidth={1.5}
        />
      </g>
    );
  }
  if (out?.kind === "reading") {
    // The needle, from its pivot under the scale, and the number in the little window.
    const angle = Math.PI * (1 - needleShare(out));
    const px = o.x + 75;
    const py = o.y + 82;
    return (
      <g pointerEvents="none" data-meter={id} data-reading={readingText(out)}>
        <line
          x1={px}
          y1={py}
          x2={px + 46 * Math.cos(angle)}
          y2={py - 46 * Math.sin(angle)}
          stroke="#d8392c"
          strokeWidth={2}
          strokeLinecap="round"
        />
        <circle cx={px} cy={py} r={4} fill="#2a2d30" />
        <text
          x={px}
          y={o.y + 114}
          textAnchor="middle"
          fontSize={11}
          fontWeight={700}
          fontFamily="ui-monospace, monospace"
          className="fill-lime"
        >
          {readingText(out)}
        </text>
      </g>
    );
  }
  if (out?.kind === "hot") {
    return (
      <rect
        pointerEvents="none"
        data-hot={id}
        x={o.x + 4}
        y={o.y + 12}
        width={layout.w - 8}
        height={layout.h - 24}
        rx={10}
        fill="var(--color-led-on)"
        opacity={0.5}
        className="animate-pulse motion-reduce:animate-none"
      />
    );
  }
  if (out?.kind === "magnet") {
    // Pull lines at the nail's point: more of them the stronger it pulls.
    const x = o.x + layout.w - 14;
    const y = o.y + 40;
    return (
      <g
        pointerEvents="none"
        data-magnet-on={id}
        className="stroke-lime"
        fill="none"
        strokeWidth={2}
        strokeLinecap="round"
      >
        <path d={`M${x + 8} ${y - 9}q6 9 0 18`} />
        {out.pull > 0.5 && <path d={`M${x + 14} ${y - 15}q10 15 0 30`} />}
        {out.pull > 0.9 && <path d={`M${x + 20} ${y - 21}q14 21 0 42`} />}
      </g>
    );
  }
  if (out?.kind === "fan" && !layout.spin) {
    // The gear motor's wheel, seen edge on: its tread runs past, faster with more volts.
    return (
      <line
        pointerEvents="none"
        data-motor-on={id}
        x1={o.x + 15}
        y1={o.y + 6}
        x2={o.x + 15}
        y2={o.y + 64}
        stroke="#f3f1ec"
        strokeWidth={18}
        strokeDasharray="3 7"
        opacity={0.5}
        className="animate-[tread_0.5s_linear_infinite] motion-reduce:animate-none"
        style={{
          animationDuration: `${(0.35 / Math.max(0.15, Math.abs(out.speed))).toFixed(2)}s`,
          animationDirection: out.speed < 0 ? "reverse" : "normal",
        }}
      />
    );
  }
  return null;
}
