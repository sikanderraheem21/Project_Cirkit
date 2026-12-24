// The landing page's jumper wire as geometry: one U-shaped stroke with a part at each end and parts
// along it. The hero draws it (components/landing/circuit-art.tsx), the page thread unwinds it and
// carries it down the page (wire-thread.tsx), and the closing card ends on it (your-turn.tsx).
// Artwork units are 512 × 512 with the circuit centred on (256, 256). No React, no DOM.

export type Point = readonly [number, number];

/** From the left end (under the chip), down, along the bottom, and up to the right end (the LED). */
export const WIRE_SEGMENTS: readonly (readonly Point[])[] = [
  [
    [112, 176],
    [112, 324],
  ],
  [
    [112, 324],
    [112, 364],
    [144, 396],
    [184, 396],
  ],
  [
    [184, 396],
    [328, 396],
  ],
  [
    [328, 396],
    [368, 396],
    [400, 364],
    [400, 324],
  ],
  [
    [400, 324],
    [400, 176],
  ],
];

/** The wire's stroke in artwork units: an ink outline with a lime core. */
export const WIRE_STROKE = 22;
export const WIRE_CORE = 9;

const coord = ([x, y]: Point) => `${x} ${y}`;

/** The wire as SVG path data. */
export const WIRE_D = WIRE_SEGMENTS.map((part, index) => {
  const [start, ...rest] = part;
  const move = index === 0 && start ? `M${coord(start)}` : "";
  return `${move}${rest.length === 1 ? "L" : "C"}${rest.map(coord).join(" ")}`;
}).join("");

function pointOn(part: readonly Point[], t: number): Point {
  const [a, b, c, d] = part;
  if (!a || !b) return [0, 0];
  if (!c || !d) return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
  return [
    w[0] * a[0] + w[1] * b[0] + w[2] * c[0] + w[3] * d[0],
    w[0] * a[1] + w[1] * b[1] + w[2] * c[1] + w[3] * d[1],
  ];
}

/** The wire's length in artwork units. */
export const WIRE_LENGTH = (() => {
  let length = 0;
  for (const part of WIRE_SEGMENTS) {
    let previous = pointOn(part, 0);
    for (let step = 1; step <= 48; step++) {
      const next = pointOn(part, step / 48);
      length += Math.hypot(next[0] - previous[0], next[1] - previous[1]);
      previous = next;
    }
  }
  return length;
})();

export type PartKind = "chip" | "sensor" | "resistor" | "buzzer" | "led";

/** Where each part sits on the wire, in the order the parts land. */
export const PARTS: readonly { kind: PartKind; at: Point }[] = [
  { kind: "chip", at: [112, 122] },
  { kind: "sensor", at: [112, 286] },
  { kind: "resistor", at: [256, 396] },
  { kind: "buzzer", at: [400, 286] },
  { kind: "led", at: [400, 110] },
];

/** How far above its place the LED hangs while it is not plugged in (the mistake the test finds). */
export const LED_GAP = 44;

/** An artwork point in a scene where the circuit is centred on (cx, cy) at `scale`. */
export function circuitPoint([lx, ly]: Point, cx: number, cy: number, scale: number) {
  return { x: cx + (lx - 256) * scale, y: cy + (ly - 256) * scale };
}
