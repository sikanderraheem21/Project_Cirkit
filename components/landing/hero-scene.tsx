import {
  easeInOut,
  easeOut,
  easeOutBack,
  lerp,
  segment,
} from "@/lib/landing/motion";
import { circuitPoint, LED_GAP, PARTS } from "@/lib/landing/wire";
import { CircuitArt, PartArt } from "./circuit-art";
import { KidArt, kidHands, kidPose } from "./kid-art";

// The hero in two acts, drawn from scroll progress (0 to 1).
// Act 1, the toss (0 to 0.5): the student stands alone with a handful of parts, unsure what to do
// with them, then throws them up. The view follows the parts, so she leaves the frame; the parts
// hang in the air while a jumper wire draws itself below, then drop onto it one by one. The
// checkpoint (0.5): one circuit, centred, its LED not plugged in yet. Act 2, the test (0.5 to 1):
// the circuit moves over for the simulator, the tests run, one fails, the LED is plugged in and
// lights up, every test passes, and it returns to one circuit.

const SCALE = 0.6;
const Y = 310;
/** The kid stands low in the frame, so the question bubbles have room above the head. */
const KID_GROUND = 488;
const CENTRE = 500;
const LEFT = 330;
const RIGHT = 670;
/** The labels, under the circuit and the simulator. */
const LABEL_Y = 468;
/** How far the view travels up with the parts, in scene units. */
const PAN = 460;

/** Where act 1 hands over to act 2. */
export const CHECKPOINT = 0.5;
/** From here the thread (`wire-thread.tsx`) takes the wire and unwinds it. */
export const UNWIND_START = 0.93;
/** Where the circuit sits in the scene at the checkpoint and at the end, and its scale. */
export const CIRCUIT = { x: CENTRE, y: Y, scale: SCALE } as const;
/** Each tagline pops in at its start and stays until they all leave together. */
export const taglineStarts = [0.15, 0.27, 0.42] as const;
export const taglinesLeave: readonly [number, number] = [0.46, 0.49];
/** Act 2 caption windows, matching the hero's three captions. */
export const captionWindows: readonly (readonly [number, number])[] = [
  [0.52, 0.73],
  [0.745, 0.885],
  [0.895, 1.01],
];

// Five parts: thrown together from both hands, spread out near the top of the view, then each
// falls to its place on the wire (PARTS order), so the circuit ends act 1 as act 2 begins.
const FLYERS = PARTS.map(({ kind, at }, k) => ({
  kind,
  k,
  launch: 0.1 + k * 0.006,
  apex: { x: CENTRE + (k - 2) * 74 + ((k * 37) % 11) - 5, y: 128 + ((k * 53) % 4) * 16 },
  fall: 0.3 + k * 0.03,
  // The LED lands above its place: not plugged in until the test finds it.
  target: circuitPoint(kind === "led" ? [at[0], at[1] - LED_GAP] : at, CENTRE, Y, SCALE),
}));
/** How long a part takes to fall onto the wire. */
const FALL = 0.06;
/** Where the handful sits in the cupped hands, around the point between them. */
const HELD = [
  [-13, -8],
  [13, -8],
  [0, -24],
] as const;

function Toss({ p }: { p: number }) {
  const pose = kidPose(p);
  const hands = kidHands(pose);
  const pan = PAN * easeInOut(segment(p, 0.11, 0.24));
  const kidShown = 1 - segment(p, 0.21, 0.25);
  const waiting = FLYERS.filter(({ launch }) => p < launch);
  const landed = FLYERS.filter(({ fall }) => p >= fall + FALL).length;

  return (
    <>
      <CircuitArt
        cx={CENTRE}
        cy={Y}
        scale={SCALE}
        wire={easeInOut(segment(p, 0.2, 0.31))}
        sleeves={Math.max(0, easeOutBack(segment(p, 0.3, 0.335)))}
        parts={landed}
        gap={1}
      />

      {kidShown > 0 ? (
        <g transform={`translate(0 ${pan})`} opacity={kidShown}>
          <KidArt x={CENTRE} y={KID_GROUND} pose={pose} wonder={1 - segment(p, 0.03, 0.07)} />
          {/* The handful, cupped in both hands until the throw. */}
          {waiting.slice(0, HELD.length).map(({ kind }, index) => {
            const [dx, dy] = HELD[index] ?? [0, 0];
            return (
              <g
                key={kind}
                transform={`translate(${CENTRE + hands.x + dx} ${KID_GROUND + hands.y + dy}) scale(0.3)`}
              >
                <PartArt kind={kind} />
              </g>
            );
          })}
        </g>
      ) : null}

      {FLYERS.map(({ kind, k, launch, apex, fall, target }) => {
        if (p < launch || p >= fall + FALL) return null;
        const thrown = kidHands(kidPose(launch));
        const from = k % 2 ? thrown.left : thrown.right;
        const start = { x: CENTRE + from.x, y: KID_GROUND + from.y - 8 };
        const rise = easeOut(segment(p, launch, launch + 0.09));
        const falling = segment(p, fall, fall + FALL);
        // Hanging at the top: a slow drift and a tilt, as if weightless for a moment.
        const drift = Math.sin(p * 90 + k * 1.7) * 5 * rise * (1 - falling);
        const hangX = lerp(start.x, apex.x, rise);
        const hangY = lerp(start.y, apex.y, rise) + drift;
        const x = lerp(hangX, target.x, easeOut(falling));
        const y = lerp(hangY, target.y, falling * falling);
        const tilt = Math.sin(p * 60 + k * 1.7) * 26 * rise * (1 - falling);
        const size = lerp(0.3, SCALE, rise);
        return (
          <g key={kind} transform={`translate(${x} ${y}) rotate(${tilt}) scale(${size})`}>
            <PartArt kind={kind} />
          </g>
        );
      })}
    </>
  );
}

/** The unwind start in act 2's own progress. */
const UNWIND_S = (UNWIND_START - CHECKPOINT) / (1 - CHECKPOINT);

/** The simulator's three test rows: where each sits and how long its line is. */
const ROWS = [
  { dy: -22, width: 104 },
  { dy: 10, width: 84 },
  { dy: 42, width: 116 },
] as const;

type RowState = "waiting" | "passed" | "failed";

function Simulator({
  x,
  opacity,
  rows,
  stamp,
}: {
  x: number;
  opacity: number;
  rows: readonly RowState[];
  stamp: number;
}) {
  const y = Y - 6;
  return (
    <g opacity={opacity}>
      <rect
        x={x - 100}
        y={y - 75}
        width={200}
        height={150}
        rx={16}
        strokeWidth={5}
        className="fill-ws-panel stroke-ink"
      />
      {[0, 1, 2].map((dot) => (
        <circle key={dot} cx={x - 80 + dot * 16} cy={y - 54} r={5} className="fill-ws-line" />
      ))}
      {ROWS.map(({ dy, width }, index) => {
        const state = rows[index] ?? "waiting";
        return (
          <g key={dy} transform={`translate(${x - 70} ${y + dy})`}>
            <rect x={22} y={-5} width={width} height={10} rx={5} className="fill-ws-line" />
            {state === "waiting" ? (
              <circle r={10} fill="none" strokeWidth={3} className="stroke-ws-muted" />
            ) : (
              <>
                <circle r={11.5} className={state === "passed" ? "fill-lime" : "fill-led-on"} />
                <path
                  d={state === "passed" ? "M-5 0L-1.5 4L5.5 -4" : "M-4 -4L4 4M4 -4L-4 4"}
                  fill="none"
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="stroke-ink"
                />
              </>
            )}
          </g>
        );
      })}
      {stamp > 0 ? (
        <g transform={`translate(${x + 92} ${y - 68}) scale(${stamp})`}>
          <circle r={22} strokeWidth={5} className="fill-lime stroke-ink" />
          <path
            d="M-9 0L-3 7L10 -7"
            fill="none"
            strokeWidth={6}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="stroke-ink"
          />
        </g>
      ) : null}
    </g>
  );
}

function TestLoop({ s, labels }: { s: number; labels: SceneLabels }) {
  // The circuit moves over for the simulator, and they come back together at the end.
  const split = easeInOut(segment(s, 0.03, 0.17));
  const merge = easeInOut(segment(s, 0.8, 0.86));
  const circuitX = lerp(lerp(CENTRE, LEFT, split), CENTRE, merge);
  const simX = lerp(lerp(CENTRE, RIGHT, split), CENTRE, merge);
  const simOpacity = segment(s, 0.03, 0.086) * (1 - segment(s, 0.83, 0.86));
  const labelsShown = segment(s, 0.143, 0.2) * (1 - segment(s, 0.79, 0.82));

  // Three signals hop from the circuit to the simulator, one per test. The third test fails:
  // the LED is not plugged in.
  const hops = [0, 1, 2].map((j) => ({ j, t: segment(s, 0.186 + j * 0.043, 0.257 + j * 0.043) }));
  const alarm = Math.max(0, easeOutBack(segment(s, 0.343, 0.4))) * (1 - segment(s, 0.5, 0.53));

  // The fix: the LED is pushed into its sleeve and lights up, and the failed test runs again.
  const fixed = easeInOut(segment(s, 0.5, 0.57));
  const lit = Math.max(0, easeOutBack(segment(s, 0.57, 0.63)));
  const retest = segment(s, 0.6, 0.66);
  const rows: RowState[] = hops.map(({ j, t }) =>
    t < 1 ? "waiting" : j < 2 || retest >= 1 ? "passed" : "failed",
  );
  const stamp = Math.max(0, easeOutBack(segment(s, 0.68, 0.74)));

  // The unwind: the thread takes over the wire; the parts fade away.
  const unwinding = s >= UNWIND_S;
  const dissolve = 1 - segment(s, UNWIND_S, UNWIND_S + 0.06);

  const signalFrom = circuitPoint([400, 286], circuitX, Y, SCALE);
  const signals = [...hops, { j: 2, t: retest }];
  const alarmAt = circuitPoint([466, 140], circuitX, Y, SCALE);

  return (
    <>
      <Simulator x={simX} opacity={simOpacity} rows={rows} stamp={stamp} />
      <CircuitArt
        cx={circuitX}
        cy={Y}
        scale={SCALE}
        wire={unwinding ? 0 : 1}
        partsOpacity={dissolve}
        gap={1 - fixed}
        lit={lit}
      />

      {signals.map(({ j, t }, index) => {
        if (t <= 0 || t >= 1) return null;
        const to = { x: simX - 70, y: Y - 6 + (ROWS[j]?.dy ?? 0) };
        const e = easeInOut(t);
        return (
          <circle
            // The retest reuses row 2, so the position in the list is the key.
            key={index}
            cx={lerp(signalFrom.x, to.x, e)}
            cy={lerp(signalFrom.y, to.y, e) - Math.sin(Math.PI * t) * 70}
            r={9}
            strokeWidth={4}
            className="fill-lime stroke-ink"
          />
        );
      })}

      {alarm > 0 ? (
        <g transform={`translate(${alarmAt.x} ${alarmAt.y}) scale(${alarm})`}>
          <circle r={15} strokeWidth={4} className="fill-led-on stroke-ink" />
          <path d="M0 -7L0 1" strokeWidth={4} strokeLinecap="round" className="stroke-ink" />
          <circle cy={7} r={2.3} className="fill-ink" />
        </g>
      ) : null}

      {labelsShown > 0 ? (
        <g opacity={labelsShown} className="fill-ink font-semibold" fontSize={24} textAnchor="middle">
          <text x={circuitX} y={LABEL_Y}>
            {labels.circuit}
          </text>
          <text x={simX} y={LABEL_Y}>
            {labels.simulator}
          </text>
        </g>
      ) : null}
    </>
  );
}

export type SceneLabels = { circuit: string; simulator: string };

export function HeroScene({ progress: p, labels }: { progress: number; labels: SceneLabels }) {
  return (
    // Framed tight around what the scene uses; parts fly above the frame, the kid leaves below it.
    <svg
      data-wire-scene
      viewBox="180 110 640 390"
      className="size-full overflow-visible"
      aria-hidden="true"
    >
      {p < CHECKPOINT ? (
        <Toss p={p} />
      ) : (
        <TestLoop s={segment(p, CHECKPOINT, 1)} labels={labels} />
      )}
    </svg>
  );
}
