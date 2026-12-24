// The red water level sensor: ten bare tinned lines run down two thirds of the board (five sense
// lines between five power lines; water bridging them is what it measures), and the dry end has
// a transistor, three resistors, a power LED and a right-angle 3-pin header marked S, + and -.
//
// How it sits: the header is soldered through the board, so its three solder tails hold that
// end 1.2 mm off the desk and the far edge rests on the desk. The board leans by about 1.3°.
//
// The layout's pins are where the header's pins leave its strip, so a jumper plug sits against
// the strip as on the real part, and the bare pins reach 6 mm past the drawing's left edge. The
// layout spaces the pins 3.1 mm apart, not a header's 2.54 mm: the shared header is stretched
// along its row to match (its pins become 0.15 mm wider that way, which no one can see).
//
// The lab's slider for this part is "Water height", from Empty (0, t = 0) to Full (700, t = 1).
// `setValue` shows a board that has been dipped that deep: a film of water over the lines from
// the far end up to a waterline, with a few splashes above it.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - Object3D builds its matrix as position × rotation × scale (Object3D.updateMatrix,
//   Matrix4.compose), so `scale.x` stretches the header along its own row before it is turned.
// - Matrix4.makeRotationY: x' = x cos θ + z sin θ, z' = -x sin θ + z cos θ. A turn of -90° sends
//   the header's +z (the way its pins point) to -x and its row (+x) to +z.
// - Matrix4.makeRotationZ: x' = x cos θ - y sin θ, y' = x sin θ + y cos θ. A negative turn lowers
//   the +x end: that is the lean.
// - Vector3.applyMatrix4 moves a point and transformDirection turns a direction and makes it one
//   unit long again (src/math/Vector3.js): how the sockets follow the lean.
// - For the water film see soil-moisture-capacitive.ts.
import { type BufferGeometry, Group, type Matrix4 } from "three";
import { MM, PITCH } from "../kit";
import { aluminium, MASK } from "../materials";
import {
  board,
  boardArt,
  type BoardPainter,
  BOARD_T,
  type ChipPart,
  chipParts,
  fuse,
  loft,
  type Outline,
  pinHeader,
  place,
  roundRect,
  smdLed,
  solderJoints,
  TAIL,
} from "./common";
import { chipPads, printParts, sot23, sot23Pads, wetFilm } from "./soil-moisture-capacitive";
import type { ModelBuilder, PartModel, Socket } from "./types";

/** The board in the drawing ends at x = 216 and runs from z = 6 to 66. */
const EDGE = { x1: 216, z0: 6, z1: 66 };
const MID_Z = 36;
/** An angled header's legs go into the board this far behind the roots of its pins. */
const LEG_BACK = PITCH + 1.5 * MM;

/** The ten lines: 1.4 mm apart, 0.75 mm wide. Power lines start a little before sense lines. */
const LINES = 10;
const LINE_GAP = 5.2;
const LINE_W = 2.8;
/** Copper and its tin stand this far proud of the board. */
const LINE_T = 0.26;
const lineZ = (i: number) => MID_Z + (i - (LINES - 1) / 2) * LINE_GAP;
/** Where a line starts and ends along the board: even lines are power, odd lines sense. */
const lineSpan = (i: number): readonly [number, number] => (i % 2 === 0 ? [61, 209.5] : [66, 212]);
/** The power lines' shared track. */
const BUS_X = 58;

const LED_AT: readonly [number, number] = [33, 14];
const Q_AT: readonly [number, number] = [44, 36];
const HOLE = { x: 50, z: 57.5, r: 4.6 };
const PARTS: readonly ChipPart[] = [
  { kind: "resistor", size: "0805", x: 45.5, z: 14, text: "102" },
  { kind: "resistor", size: "0805", x: 33, z: 57, text: "101" },
  { kind: "resistor", size: "0805", x: 33, z: 36, turn: Math.PI / 2, text: "105" },
];
/** The LED sits on pads like an 0805 chip part's. */
const LED_PADS: readonly ChipPart[] = [
  { kind: "capacitor", size: "0805", x: LED_AT[0], z: LED_AT[1] },
];

/** The silkscreen name of each pin. */
const NAMES: Record<string, string> = { S: "S", "+": "+", "-": "−" };

/** The part that is dipped in water: the lines, to just inside the board's far edge. */
const DIPPED: Outline = [
  [60, 7.6],
  [212, 7.6],
  [214.6, 10],
  [214.6, 62],
  [212, 64.4],
  [60, 64.4],
];

function paint(
  p: BoardPainter,
  pins: readonly [string, [number, number]][],
  legX: number,
  flat: boolean,
) {
  // The lines. Power lines join a track at the dry end; each sense line dives through a via to
  // the back, where it can cross that track.
  for (let i = 0; i < LINES; i++) {
    const z = lineZ(i);
    if (i % 2 === 0) {
      p.track(
        [
          [BUS_X, z],
          [62, z],
        ],
        1.2,
      );
    } else p.via(63.4, z, 1.3);
    // A cheap phone gets the lines as print. Elsewhere they are their own raised metal.
    const [from, to] = lineSpan(i);
    if (flat) p.pad((from + to) / 2, z, to - from, LINE_W, "tin", LINE_W / 2);
  }
  p.track(
    [
      [BUS_X, lineZ(0)],
      [BUS_X, lineZ(LINES - 2)],
    ],
    1.2,
  );

  const tracks: [number, number][][] = [
    // Power: the track of the power lines, the resistor, the LED, then through to the back.
    [
      [BUS_X, lineZ(0)],
      [55, 14],
      [48.4, 14],
    ],
    [
      [35.9, 14],
      [42.6, 14],
    ],
    [
      [30.1, 14],
      [26.5, 14],
    ],
    // S to the transistor.
    [
      [legX, pins[0]?.[1][1] ?? 24.2],
      [legX + 3.2, 20.5],
      [33, 20.5],
      [41.5, 29],
      [Q_AT[0], 32.2],
    ],
    // Minus to the two resistors, and on to the transistor.
    [
      [legX, pins[2]?.[1][1] ?? 47.8],
      [legX + 3.8, 52.5],
      [24, 57],
      [30.1, 57],
    ],
    [
      [legX + 3.8, 52.5],
      [26.5, 52.5],
      [33, 46],
      [33, 38.9],
    ],
    [
      [35.9, 57],
      [Q_AT[0] - 3.6, 52],
      [Q_AT[0] - 3.6, 39.9],
    ],
    [
      [33, 33.1],
      [33, 28.4],
    ],
    [
      [Q_AT[0] + 3.6, 39.9],
      [Q_AT[0] + 3.6, 46],
    ],
  ];
  for (const track of tracks) p.track(track, 1);
  p.via(26.5, 14);
  p.via(33, 28.4);
  p.via(Q_AT[0] + 3.6, 46);

  for (const [, [, z]] of pins) p.ringPad(legX, z, 3.1, 1.5);
  chipPads(p, PARTS);
  chipPads(p, LED_PADS);
  sot23Pads(p, Q_AT[0], Q_AT[1]);

  for (const [pin, [, z]] of pins) p.text(NAMES[pin] ?? pin, 25.6, z, 6.4, { weight: 700 });
  p.text("PWR", LED_AT[0], 9.2, 2.8);
  p.text("Water Sensor", 53.3, 34.5, 4.2, { turn: -Math.PI / 2 });

  if (flat) {
    printParts(p, PARTS);
    p.draw((ctx) => {
      ctx.fillStyle = "#1e1f21";
      ctx.fillRect(Q_AT[0] - 5.5, Q_AT[1] - 2.5, 11, 5);
      ctx.fillStyle = "#e9c9c4";
      ctx.fillRect(LED_AT[0] - 2.6, LED_AT[1] - 2.2, 5.2, 4.4);
    });
  }
}

/**
 * The ten lines as raised strips with round ends. They are their own metal and not print on the
 * board for two reasons: the mask's clear coat does not cover them on the real board, and a
 * mirror-smooth pad this big throws the desk lamp back as one white blot from low down.
 */
function linesGeometry(): BufferGeometry {
  const parts: [BufferGeometry, Matrix4][] = [];
  const made: BufferGeometry[] = [];
  for (let i = 0; i < LINES; i++) {
    const [from, to] = lineSpan(i);
    const ring = (y: number, inset: number) => ({
      y,
      pts: roundRect(to - from, LINE_W, LINE_W / 2, 3, inset),
    });
    const strip = loft([ring(0, 0), ring(LINE_T - 0.1, 0), ring(LINE_T, 0.14)], { bottom: false });
    made.push(strip);
    parts.push([strip, place((from + to) / 2, BOARD_T, lineZ(i))]);
  }
  const merged = fuse(parts);
  for (const strip of made) strip.dispose();
  return merged;
}

export const buildWaterSensor: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const rich = kit.tier === "high";
  // The header's pins in the order they stand along the board's short edge.
  const pins = Object.entries(layout.pins).sort((a, b) => a[1][1] - b[1][1]);
  const [rootX, firstZ] = pins[0]?.[1] ?? [1, 24.2];
  const lastZ = pins[pins.length - 1]?.[1][1] ?? firstZ;
  const pitch = pins.length > 1 ? (lastZ - firstZ) / (pins.length - 1) : PITCH;
  const legX = rootX + LEG_BACK;
  const legs = pins.map(([, [, z]]): [number, number] => [legX, z]);

  // Everything is built on a level board whose underside is y = 0, then leaned as one piece.
  const body = new Group();
  const [bw, bd] = [EDGE.x1 - rootX, EDGE.z1 - EDGE.z0];
  body.add(
    board(kit, {
      w: layout.w,
      d: layout.h,
      outline: roundRect(bw, bd, 3, rich ? 4 : 2).map(([x, z]): [number, number] => [
        x + rootX + bw / 2,
        z + EDGE.z0 + bd / 2,
      ]),
      colour: MASK.red,
      art: boardArt(kit, spec.slug, layout.w, layout.h, MASK.red, (p) =>
        paint(p, pins, legX, !rich),
      ),
      holes: [HOLE],
    }),
  );

  const header = pinHeader(kit, pins.length, { angled: true, finish: "tin" });
  header.object.position.set(rootX, BOARD_T, firstZ);
  header.object.rotation.y = -Math.PI / 2;
  header.object.scale.x = pitch / PITCH;
  body.add(header.object);

  // Solder: a small collar where each leg enters the board, a full joint where it comes out.
  const under = solderJoints(kit, legs, { down: true });
  const over = solderJoints(kit, legs, { r: 0.75 * MM, h: 0.45 * MM });
  over.position.y = BOARD_T;
  body.add(under, over);

  if (rich) {
    const led = smdLed(kit, "#ff3a2c");
    led.position.set(LED_AT[0], BOARD_T, LED_AT[1]);
    const transistor = sot23(kit, "J3Y");
    transistor.position.set(Q_AT[0], BOARD_T, Q_AT[1]);
    const small = chipParts(kit, spec.slug, PARTS);
    small.position.y = BOARD_T;
    // Hot-air levelled tin is dull and a little streaky: the kit's brushed aluminium is that look.
    const lines = kit.mesh(kit.share("water-lines", linesGeometry), aluminium(kit, true));
    lines.castShadow = false;
    body.add(led, transistor, small, lines);
  }

  const film = rich ? wetFilm(kit, spec.slug, DIPPED, false) : null;
  if (film) {
    film.mesh.position.y = BOARD_T + LINE_T + 0.1;
    body.add(film.mesh);
  }

  // The lean: the solder tails and the far edge's underside both touch the desk.
  const lean = Math.atan2(TAIL, EDGE.x1 - legX);
  body.rotation.z = -lean;
  body.position.y = EDGE.x1 * Math.sin(lean) + 0.05;
  body.updateMatrix();
  const placed = header.sockets().map((socket) => ({
    at: socket.at.applyMatrix4(body.matrix),
    dir: socket.dir.transformDirection(body.matrix),
  }));
  // The lean moves the pins' roots a fraction of a unit along x: put them back on the layout.
  const slip = rootX - (placed[0]?.at.x ?? rootX);
  body.position.x = slip;
  const sockets: Record<string, Socket[]> = {};
  pins.forEach(([pin, [x, z]], i) => {
    const socket = placed[i];
    if (!socket) return;
    // Exactly the layout's x and z, whatever rounding the turns left behind.
    socket.at.set(x, socket.at.y, z);
    sockets[pin] = [socket];
  });

  const group = new Group();
  group.add(body);
  const model: PartModel = {
    group,
    sockets,
    height: body.position.y + BOARD_T + PITCH,
  };
  if (film) {
    // The slider's high end is "Full".
    model.setValue = (t) => film.set(t);
    model.dispose = () => film.dispose();
  }
  return model;
};
