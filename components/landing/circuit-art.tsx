import {
  LED_GAP,
  PARTS,
  type PartKind,
  WIRE_CORE,
  WIRE_D,
  WIRE_STROKE,
} from "@/lib/landing/wire";

// The landing page's little circuit, drawn as SVG so every piece can move: a jumper wire shaped
// like a U (ink outline, lime core, a sleeve at each end, as in the logo), a chip and an LED on its
// ends and three parts along it. Drawn in the demo film's style: ink outlines and flat fills.
// Artwork units are 512 × 512 with the circuit centred on (256, 256); see lib/landing/wire.ts.

const RAYS = [-150, -120, -90, -60, -30] as const;

/** One part, drawn around its own centre at artwork size. `lit` (0 to 1, may overshoot) is the LED's glow. */
export function PartArt({ kind, lit = 0 }: { kind: PartKind; lit?: number }) {
  switch (kind) {
    case "chip":
      return (
        <g>
          <rect x={-50} y={-42} width={100} height={84} rx={14} className="fill-ink" />
          <rect x={-34} y={-26} width={40} height={24} rx={6} className="fill-lime" />
          <circle cx={26} cy={-14} r={6} className="fill-paper" />
          <circle cx={26} cy={8} r={6} className="fill-paper" />
          <rect x={-34} y={10} width={40} height={8} rx={4} className="fill-paper" opacity={0.35} />
        </g>
      );
    case "sensor":
      return (
        <g>
          <rect
            x={-27}
            y={-27}
            width={54}
            height={54}
            rx={13}
            strokeWidth={6}
            className="fill-wire-data stroke-ink"
          />
          <circle r={9} className="fill-paper" />
        </g>
      );
    case "resistor":
      return (
        <g>
          <rect
            x={-40}
            y={-16}
            width={80}
            height={32}
            rx={13}
            strokeWidth={6}
            className="fill-lime stroke-ink"
          />
          {[-22, -5, 16].map((x) => (
            <rect key={x} x={x} y={-16} width={7} height={32} className="fill-ink" />
          ))}
        </g>
      );
    case "buzzer":
      return (
        <g>
          <circle r={30} className="fill-ink" />
          <circle r={10} className="fill-paper" />
        </g>
      );
    case "led":
      return (
        <g>
          {lit > 0.01 ? (
            <>
              <circle cy={6} r={58 * Math.min(1.15, lit)} className="fill-led-on" opacity={0.22} />
              {RAYS.map((angle) => {
                const a = (angle * Math.PI) / 180;
                const from = 42;
                const to = 42 + 20 * lit;
                return (
                  <path
                    key={angle}
                    d={`M${Math.cos(a) * from} ${6 + Math.sin(a) * from}L${Math.cos(a) * to} ${6 + Math.sin(a) * to}`}
                    strokeWidth={7}
                    strokeLinecap="round"
                    className="stroke-led-on"
                  />
                );
              })}
            </>
          ) : null}
          <path d="M0 44L0 62" strokeWidth={8} strokeLinecap="round" className="stroke-ink" />
          <path
            d="M-24 30V2A24 24 0 0 1 24 2V30Z"
            strokeWidth={6}
            strokeLinejoin="round"
            className={`stroke-ink ${lit >= 0.5 ? "fill-led-on" : "fill-warn-bg"}`}
          />
          <rect
            x={-29}
            y={28}
            width={58}
            height={16}
            rx={5}
            strokeWidth={6}
            className="fill-paper stroke-ink"
          />
        </g>
      );
  }
}

type CircuitArtProps = {
  cx: number;
  cy: number;
  scale: number;
  /** How much of the wire is drawn, 0 to 1, from the left end. 0 hides it. */
  wire?: number;
  /** The sleeves on the wire's ends popping on, 0 to 1. */
  sleeves?: number;
  /** How many parts have landed, in `PARTS` order. */
  parts?: number;
  /** Opacity of the parts and sleeves, to fade them away while the wire stays. */
  partsOpacity?: number;
  /** 1: the LED hangs above its place, not plugged in. 0: plugged in. */
  gap?: number;
  /** The LED's glow, 0 to 1 (may overshoot as it pops on). */
  lit?: number;
  opacity?: number;
};

export function CircuitArt({
  cx,
  cy,
  scale,
  wire = 1,
  sleeves = 1,
  parts = PARTS.length,
  partsOpacity = 1,
  gap = 0,
  lit = 0,
  opacity = 1,
}: CircuitArtProps) {
  const dash = wire < 1 ? { strokeDasharray: "1 1", strokeDashoffset: 1 - wire } : {};
  return (
    <g
      transform={`translate(${cx - 256 * scale} ${cy - 256 * scale}) scale(${scale})`}
      opacity={opacity}
    >
      <ellipse
        cx={256}
        cy={446}
        rx={170 * wire}
        ry={13}
        className="fill-ink"
        opacity={0.07 * wire * partsOpacity}
      />
      {wire > 0 ? (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d={WIRE_D}
            pathLength={1}
            strokeWidth={WIRE_STROKE}
            className="stroke-ink"
            {...dash}
          />
          <path
            d={WIRE_D}
            pathLength={1}
            strokeWidth={WIRE_CORE}
            className="stroke-lime"
            {...dash}
          />
        </g>
      ) : null}
      <g opacity={partsOpacity}>
        {sleeves > 0
          ? [112, 400].map((x) => (
              <g key={x} transform={`translate(${x} 182) scale(${sleeves})`}>
                <rect
                  x={-18}
                  y={-15}
                  width={36}
                  height={30}
                  rx={8}
                  strokeWidth={6}
                  className="fill-paper stroke-ink"
                />
              </g>
            ))
          : null}
        {PARTS.slice(0, parts).map(({ kind, at: [x, y] }) => (
          <g
            key={kind}
            transform={`translate(${x} ${kind === "led" ? y - LED_GAP * gap : y})`}
          >
            <PartArt kind={kind} lit={kind === "led" ? lit : 0} />
          </g>
        ))}
      </g>
    </g>
  );
}
