// The Arduino Uno R3, at real size: the teal board (68.6 x 53.4 mm, with its notched right side
// and four mounting holes), the four black female headers the wires plug into, the ATmega328P in
// its socket, the USB-B socket and the power jack hanging over the left edge, the reset button,
// the crystal, the two capacitor cans, the small USB chip, the regulator, the two programming
// headers, the small soldered parts and the four LEDs (ON is lit, softly, all the time).
//
// Everything is placed from the part's 2D drawing (public/parts/arduino-uno.svg, whose viewBox is
// in millimetres and starts at x = -4): `X` and `Z` below turn the drawing's millimetres into the
// part's own units. The parts the drawing leaves out (crystal, cans, regulator, USB chip and the
// small parts) sit where a real R3 has them, moved a little where the drawing's print is.
//
// A wire's plug stands in a header hole, so every pin's `Socket` is at the pin's x and z from
// the layout, at the top of the header, pointing straight up. Each header is laid so its holes
// fit those pins as closely as possible (the layout rounds them to half a unit).
//
// On a cheap phone only the board, the headers, the USB socket, the power jack and the big chip
// are built; the small parts are painted flat on the board's picture.
//
// Nothing here is owned by the model: every geometry, material and texture is the kit's.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - ExtrudeGeometry pulls a shape along +z from z = 0 to `depth`; a bevel adds `bevelThickness`
//   at each end, and `bevelOffset: -bevelSize` keeps the shape's outline as the widest part. It
//   is not indexed and its normals are flat (computeVertexNormals on a geometry with no index).
//   When the outline is anticlockwise (ShapeUtils.area > 0) it reverses it and turns any
//   clockwise hole the other way; when the outline is already clockwise the holes are left as
//   given. So `alongX` always hands it an anticlockwise outline
//   (src/geometries/ExtrudeGeometry.js, src/extras/ShapeUtils.js).
// - Its UVs are the shape's own x and y on the flat faces and (x or y, 1 - z) on the walls
//   (WorldUVGenerator in the same file), in the shape's units: `alongX` scales them to one
//   repeat every 10 mm, which is what the grain of the materials expects.
// - toCreasedNormals(geometry, angle) changes a geometry with no index in place and returns it:
//   normals are smoothed across faces that meet at less than `angle` and stay crisp elsewhere
//   (examples/jsm/utils/BufferGeometryUtils.js). It makes an extrusion's rounded corners smooth.
// - BufferGeometry.rotateY uses Matrix4.makeRotationY: x' = x cos θ + z sin θ, z' = -x sin θ +
//   z cos θ. A quarter turn puts the extrusion's depth on +x and the shape's x on -z
//   (src/math/Matrix4.js).
// - CylinderGeometry(radiusTop, radiusBottom, height, radialSegments) stands on the y axis
//   (src/geometries/CylinderGeometry.js).
// - Path's `moveTo`, `lineTo` and `closePath` make straight sides; a Shape's `holes` are Paths
//   (src/extras/core/Path.js, Shape.js).
// - MeshStandardMaterial.copy (used by clone) copies `emissive` and `emissiveIntensity`, so a
//   clone of the LED epoxy can be lit on its own (src/materials/MeshStandardMaterial.js).
import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  type Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Object3D,
  Path,
  Shape,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import type { PartLayout } from "@/lib/canvas/layout";
import { type Kit, MM, PITCH, UP } from "../kit";
import { absMatte, epoxy, gold, ledEpoxy, MASK, nylon, steel, tin, withPrint } from "../materials";
import {
  block,
  board,
  boardArt,
  BOARD_T,
  type BoardPainter,
  type ChipPart,
  chipParts,
  circle,
  crystal,
  decal,
  dip,
  electrolytic,
  fuse,
  label,
  type Outline,
  pinHeader,
  place,
  roundRect,
  smdChip,
  smdLed,
  SOCKET_H,
  socketHeader,
  soic,
  solderJoints,
  tactButton,
  TAIL,
  write,
} from "./common";
import type { ModelBuilder, Socket } from "./types";

type Pt = [number, number];

const mm = (n: number) => n * MM;
/** The drawing's millimetres as the part's own units. The drawing starts at x = -4. */
const X = (x: number) => (x + 4) * MM;
const Z = (z: number) => z * MM;

/** The board's top above the desk: it stands on the solder tails under it. */
const TOP = TAIL + BOARD_T;

// ---------------------------------------------------------------------------------------------
// Where things are, in the drawing's millimetres

/** The four mounting holes, 3.2 mm across. */
const HOLES: readonly Pt[] = [
  [15.24, 2.54],
  [66.04, 17.78],
  [66.04, 45.72],
  [13.97, 50.8],
];

/**
 * The board's outline in the part's own units, anticlockwise as the student sees it (down the
 * left side first): `board` then cuts the mounting holes the right way round.
 */
const OUTLINE: Pt[] = (() => {
  const pts: Pt[] = [];
  const corner = (cx: number, cz: number, from: number) => {
    for (let i = 0; i <= 4; i++) {
      const a = ((from - (i / 4) * 90) * Math.PI) / 180;
      pts.push([X(cx + Math.cos(a)), Z(cz + Math.sin(a))]);
    }
  };
  corner(1, 52.34, 180);
  corner(65.04, 52.34, 90);
  // The notched right side: the board is 2.5 mm wider between the two slanted corners.
  pts.push(
    [X(66.04), Z(50.8)],
    [X(68.58), Z(48.26)],
    [X(68.58), Z(15.49)],
    [X(66.04), Z(12.95)],
    [X(66.04), Z(1.525)],
    [X(64.51), Z(0)],
  );
  corner(1, 1, 270);
  return pts;
})();

/**
 * The four female headers. `pins` names the layout pin in each hole (null: a hole the lab does
 * not use; "GND+0" is GND's first other place), `labels` is the print beside each hole, and
 * `at` is hole 1 in the drawing, used only if the layout has none of the pins.
 */
const HEADERS: readonly {
  pins: readonly (string | null)[];
  labels: readonly string[];
  near: boolean;
  at: Pt;
}[] = [
  {
    pins: [null, null, null, "GND", "D13", "D12", "D11", "D10", "D9", "D8"],
    labels: ["", "", "AREF", "GND", "13", "12", "~11", "~10", "~9", "8"],
    near: false,
    at: [18.96, 2.54],
  },
  {
    pins: ["D7", "D6", "D5", "D4", "D3", "D2", "D1", "D0"],
    labels: ["7", "~6", "~5", "4", "~3", "2", "TX→1", "RX←0"],
    near: false,
    at: [45.88, 2.54],
  },
  {
    pins: [null, null, null, "3V3", "5V", "GND+0", "GND+1", "VIN"],
    labels: ["", "IOREF", "RESET", "3.3V", "5V", "GND", "GND", "Vin"],
    near: true,
    at: [28.1, 50.8],
  },
  {
    pins: ["A0", "A1", "A2", "A3", "A4", "A5"],
    labels: ["A0", "A1", "A2", "A3", "A4", "A5"],
    near: true,
    at: [50.96, 50.8],
  },
];

/** A header where it lies, in the part's own units: hole 1 is at (x0, z). */
type Row = { n: number; x0: number; z: number; labels: readonly string[]; near: boolean };

/** Lay each header so its holes fit the layout's pins as closely as one pitch allows. */
function headerRows(layout: PartLayout): Row[] {
  return HEADERS.map((header) => {
    const fits: Pt[] = [];
    header.pins.forEach((ref, i) => {
      if (!ref) return;
      const [pin = "", other] = ref.split("+");
      const at = other === undefined ? layout.pins[pin] : layout.alts?.[pin]?.[Number(other)];
      if (at) fits.push([at[0] - i * PITCH, at[1]]);
    });
    const mean = (k: 0 | 1) => fits.reduce((sum, fit) => sum + fit[k], 0) / fits.length;
    return {
      n: header.pins.length,
      x0: fits.length ? mean(0) : X(header.at[0]),
      z: fits.length ? mean(1) : Z(header.at[1]),
      labels: header.labels,
      near: header.near,
    };
  });
}

/** The middle of the ATmega328P. Its legs are 2.54 mm apart, in two rows 7.62 mm apart. */
const CHIP: Pt = [46.48, 36.97];
/** The socket holds the chip this far above the board. */
const SOCKET_T = 3;
/** Leg `k` (1 to 28) of the big chip, in the part's own units. Leg 1 is at the far right. */
const leg = (k: number): Pt =>
  k <= 14
    ? [X(CHIP[0] + (7.5 - k) * 2.54), Z(CHIP[1] - 3.81)]
    : [X(CHIP[0] + (k - 21.5) * 2.54), Z(CHIP[1] + 3.81)];

/** The USB-B socket: its mouth (x), its middle (z), and its size. A real one is 12 x 10.9 mm. */
const USB = { x: -3.9, z: 15.3, l: 14.36, w: 12, h: 10.9 };
/** The middle of the USB socket's mouth above the board. */
const MOUTH_Y = 5.64;
/** The power jack: its mouth (x), its middle (z), its length, and the hole a plug goes in. */
const JACK = { x: -2.58, z: 45.61, l: 13.91, bore: 3.15, axis: 6.3 };

const RESET: Pt = [6.96, 4.53];
const CRYSTAL: Pt = [17.6, 12.5];
const USB_CHIP: Pt = [18.2, 20.6];
const REGULATOR: Pt = [19, 31];
const OP_AMP: Pt = [9, 30.5];
const DIODE: Pt = [5.5, 35.5];
const FUSE: Pt = [6, 25.2];
const CANS: readonly Pt[] = [
  [15.4, 41.6],
  [22.4, 41.6],
];
/** The two 2 x 3 programming headers: pin 1, and how the block is turned. */
const ICSP: readonly [number, number, number][] = [
  [15.1, 5.53, 0],
  [66.67, 21.12, -Math.PI / 2],
];
const LEDS = {
  on: [58.6, 16.81],
  l: [28.17, 12.29],
  tx: [28.2, 16.8],
  rx: [28.2, 19.1],
} as const satisfies Record<string, readonly [number, number]>;

const QUARTER = Math.PI / 2;
const r = (x: number, z: number, text: string, turn = 0): ChipPart => ({
  kind: "resistor",
  x: X(x),
  z: Z(z),
  text,
  turn,
});
const c = (x: number, z: number, turn = 0, size: ChipPart["size"] = "0603"): ChipPart => ({
  kind: "capacitor",
  size,
  x: X(x),
  z: Z(z),
  turn,
});
/** The chip resistors and capacitors, each between the tracks and print around it. */
const SMALL: readonly ChipPart[] = [
  r(28.17, 14.55, "102"),
  r(27.6, 22.2, "102", QUARTER),
  r(29, 22.2, "102", QUARTER),
  r(58.6, 14.5, "102"),
  r(12.3, 22.6, "220"),
  r(12.3, 24.2, "220"),
  r(59.2, 29.8, "103", QUARTER),
  r(3.6, 29.6, "103"),
  r(3.6, 31.4, "103"),
  r(42, 26, "105"),
  c(24.3, 23.5, QUARTER),
  c(12.4, 16.4),
  c(12.3, 8.3),
  c(13.2, 31, QUARTER),
  c(24.4, 31.2, QUARTER),
  c(46.48, 30.4),
  c(45.2, 26.2, QUARTER),
  c(9.5, 38.6),
  // The big chip's 16 MHz resonator, between its two clock legs.
  c(41.4, 29.9, 0, "1206"),
];

/** Small covered holes that take a track to the other side of the board. */
const VIAS: readonly Pt[] = [
  [47.6, 24.2],
  [48.4, 27.8],
  [39.6, 27.6],
  [44, 22.9],
  [34, 29.9],
  [31.2, 28.2],
  [56.64, 25.2],
  [61.7, 23.6],
  [54.1, 28.6],
  [24.6, 13.9],
  [9.3, 23.4],
  [2.2, 38.6],
  [20.3, 47.6],
  [17.6, 48.6],
  [23.6, 36.6],
  [11, 34.8],
  [13, 26.9],
  [66.6, 33.4],
  [66.6, 38.6],
  [26.4, 9.4],
];

/** The Arduino infinity sign: the drawing's path, as curves that each start where the last ended. */
const LOGO_START: Pt = [34.21393, 12.01079];
const LOGO: readonly (readonly [number, number, number, number, number, number])[] = [
  [-1.66494, -0.13263, -3.06393, 1.83547, -2.37559, 3.36182],
  [0.66469, 1.65332, 3.16984, 2.10396, 4.36378, 0.77797],
  [1.15382, -1.13053, 1.59956, -2.86476, 3.00399, -3.75901],
  [1.43669, -0.9801, 3.75169, -0.0547, 4.02384, 1.68886],
  [0.27358, 1.66961, -1.52477, 3.29596, -3.15725, 2.80101],
  [-1.20337, -0.27199, -2.06928, -1.29866, -2.56193, -2.37788],
  [-0.6046, -1.0328, -1.39499, -2.13327, -2.62797, -2.42367],
  [-0.2191, -0.0497, -0.44434, -0.0693, -0.66887, -0.0691],
];

// ---------------------------------------------------------------------------------------------
// The board's picture

/** From `a` straight along z to `turn`, then at 45° until it is in line with `b`, then on to `b`. */
function dogleg(a: Pt, b: Pt, turn: number): Pt[] {
  const way = Math.sign(b[1] - a[1]) || 1;
  return [a, [a[0], turn], [b[0], turn + way * Math.abs(b[0] - a[0])], b];
}

/** Copper, pads and white print, in the part's own units. */
function paintBoard(p: BoardPainter, rows: readonly Row[], rich: boolean) {
  const hole = (row: number, i: number): Pt => {
    const at = rows[row];
    return at ? [at.x0 + i * PITCH, at.z] : [0, 0];
  };

  // Copper under the mask: a fill under the two cans and one that cools the regulator.
  p.copper(X(12.6), Z(37.9), mm(13.6), mm(7.4), mm(0.8));
  p.copper(X(15.4), Z(26.6), mm(7.2), mm(3.2), mm(0.5));

  // D0 and D1 run straight down to the chip; D2 and D3 step round the ON light first.
  p.track(dogleg(hole(1, 7), leg(2), Z(18.2)));
  p.track(dogleg(hole(1, 6), leg(3), Z(18.2)));
  const round = (from: Pt, x: number, to: Pt) => {
    const mid: Pt = [X(x), Z(19.5)];
    p.track([...dogleg(from, mid, Z(10.9)), ...dogleg(mid, to, Z(19.5)).slice(2)]);
  };
  round(hole(1, 5), 56.3, leg(4));
  round(hole(1, 4), 55.1, leg(5));
  p.track(dogleg(hole(1, 3), leg(6), Z(19.5)));
  // D5 to D8 cross under the logo to the left half of the chip.
  p.track(dogleg(hole(1, 2), leg(11), Z(11)));
  p.track(dogleg(hole(1, 1), leg(12), Z(11)));
  p.track(dogleg(hole(1, 0), leg(13), Z(11)));
  p.track(dogleg(hole(0, 9), leg(14), Z(11)));
  // A0 to A5 go almost straight up to the chip.
  for (let i = 0; i < 6; i++) p.track(dogleg(hole(3, i), leg(23 + i), Z(46.4)));
  // 5 V: a wide track from the regulator to the power header.
  const [vx, vz] = hole(2, 4);
  p.track(
    [
      [vx, vz],
      [vx, Z(47)],
      [X(27.2), Z(47)],
      [X(27.2), Z(37.2)],
      [X(24), Z(34)],
      [X(21.3), Z(34)],
    ],
    2.4,
  );
  const short = (pts: Pt[]) => p.track(pts.map(([x, z]): Pt => [X(x), Z(z)]));
  // The chip's clock legs to the resonator, its supply legs to their capacitor, reset to ICSP.
  for (const k of [9, 10]) p.track([leg(k), [leg(k)[0], Z(30.6)]]);
  p.track([leg(7), [leg(7)[0], Z(31.2)], [X(47.2), Z(30.6)]]);
  p.track([leg(8), [leg(8)[0], Z(31.2)], [X(45.8), Z(30.6)]]);
  p.track([leg(1), [leg(1)[0], Z(29.2)], [X(64.13), Z(28)], [X(64.13), Z(26.2)]]);
  // The USB socket's data pair to the USB chip, and the USB chip to its TX and RX lights.
  short([
    [10.6, 17.9],
    [11.6, 17.9],
    [12.4, 18.7],
    [13.7, 18.7],
  ]);
  short([
    [10.6, 19.1],
    [11.4, 19.1],
    [12.2, 19.9],
    [13.7, 19.9],
  ]);
  short([
    [22.7, 18.2],
    [25, 18.2],
    [26.4, 16.8],
    [27.3, 16.8],
  ]);
  short([
    [22.7, 19.8],
    [25.6, 19.8],
    [26.3, 19.1],
    [27.3, 19.1],
  ]);
  for (const [x, z] of VIAS) p.via(X(x), Z(z));

  // Bare metal: a pad under each end of every small part, and the USB shell's two feet.
  for (const part of SMALL) {
    const [l, w] = part.size === "1206" ? [3.2, 1.6] : [1.6, 0.8];
    const upright = Math.abs(Math.sin(part.turn ?? 0)) > 0.5;
    for (const side of [-1, 1]) {
      const off = side * mm(l / 2 - 0.05);
      const [pw, pd] = upright ? [mm(w + 0.4), mm(0.85)] : [mm(0.85), mm(w + 0.4)];
      p.pad(part.x + (upright ? 0 : off), part.z + (upright ? off : 0), pw, pd);
    }
  }
  for (const [x, z] of Object.values(LEDS)) {
    for (const side of [-1, 1]) p.pad(X(x + side * 1.05), Z(z), mm(0.9), mm(1.5));
  }
  p.pad(X(REGULATOR[0]), Z(REGULATOR[1] - 2.8), mm(3.6), mm(1.9));
  for (const dx of [-2.3, 0, 2.3]) {
    p.pad(X(REGULATOR[0] + dx), Z(REGULATOR[1] + 2.85), mm(1.1), mm(1.7));
  }
  for (const side of [-1, 1]) {
    p.pad(X(DIODE[0] + side * 2.5), Z(DIODE[1]), mm(1.5), mm(1.9));
    p.pad(X(FUSE[0] + side * 2), Z(FUSE[1]), mm(1.3), mm(3.6));
    p.ringPad(X(3.84), Z(USB.z + side * 5.75), mm(1.3), 0);
  }
  // Four empty holes for a header nobody fits (JP2 on the real board).
  for (const x of [24.9, 27.44]) {
    for (const z of [26.4, 28.94]) p.ringPad(X(x), Z(z), mm(0.85), mm(0.45));
  }

  // The print. Pin names are read from the right-hand side and start (or end) at their hole.
  for (const row of rows) {
    row.labels.forEach((text, i) => {
      if (!text) return;
      const z = row.z + (row.near ? -1 : 1) * mm(1.8);
      p.text(text, row.x0 + i * PITCH, z, mm(1.6), {
        turn: -QUARTER,
        align: row.near ? "left" : "right",
      });
    });
  }
  p.line(X(28.27), Z(10.34), X(64.77), Z(10.34), mm(0.16));
  p.text("DIGITAL (PWM~)", X(49.8), Z(8.8), mm(1.5), { weight: 700 });
  p.line(X(33.9), Z(42.76), X(46.74), Z(42.76), mm(0.16));
  p.line(X(49.48), Z(42.76), X(63.85), Z(42.76), mm(0.16));
  p.text("POWER", X(41.6), Z(44.25), mm(1.5), { weight: 700 });
  p.text("ANALOG IN", X(57.3), Z(44.25), mm(1.5), { weight: 700 });

  let [x, z] = LOGO_START;
  for (const [ax, az, bx, bz, cx, cz] of LOGO) {
    let [px, pz] = [x, z];
    for (let i = 1; i <= 8; i++) {
      const t = i / 8;
      const u = 1 - t;
      const qx = x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * cx;
      const qz = z + 3 * u * u * t * az + 3 * u * t * t * bz + t * t * t * cz;
      p.line(X(px), Z(pz), X(qx), Z(qz), mm(1.03));
      [px, pz] = [qx, qz];
    }
    x += cx;
    z += cz;
  }
  p.line(X(33.23), Z(14.375), X(35.33), Z(14.375), mm(0.56));
  p.line(X(39.68), Z(14.375), X(41.43), Z(14.375), mm(0.56));
  p.line(X(40.54), Z(13.5), X(40.54), Z(15.25), mm(0.56));
  p.text("ARDUINO", X(37.5), Z(19.3), mm(2.5), { weight: 700 });
  p.frame(X(45.19), Z(11.83), mm(11), mm(5.45), mm(0.22), mm(1));
  p.text("UNO", X(50.7), Z(14.6), mm(4.1), { weight: 700 });

  p.text("ON", X(60.5), Z(LEDS.on[1]), mm(1.5), { align: "left" });
  p.text("L", X(26.5), Z(LEDS.l[1]), mm(1.5), { align: "right" });
  p.text("TX", X(26.5), Z(LEDS.tx[1]), mm(1.5), { align: "right" });
  p.text("RX", X(26.5), Z(LEDS.rx[1]), mm(1.5), { align: "right" });
  p.text("RESET", X(12.3), Z(4.6), mm(1.4), { turn: -QUARTER });
  p.text("ICSP", X(65.4), Z(28.9), mm(1.4));
  // An outline round each programming header, and a dot at its pin 1.
  p.frame(X(13.55), Z(3.98), mm(8.18), mm(5.64), mm(0.15), mm(0.3));
  p.frame(X(62.58), Z(19.57), mm(5.64), mm(8.18), mm(0.15), mm(0.3));
  p.dot(X(13.1), Z(5.53), mm(0.22));
  p.dot(X(68.1), Z(20.3), mm(0.2));

  if (!rich) p.draw(paintSmallParts);
}

/** A cheap phone gets no small parts: they are painted flat on the board, seen from above. */
function paintSmallParts(ctx: CanvasRenderingContext2D) {
  ctx.translate(X(0), 0);
  ctx.scale(MM, MM);
  const box = (colour: string, [x, z]: readonly [number, number], w: number, d: number) => {
    ctx.fillStyle = colour;
    ctx.fillRect(x - w / 2, z - d / 2, w, d);
  };
  const disc = (colour: string, [x, z]: readonly [number, number], radius: number) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, z, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  const [black, metal, pale] = ["#1e1f21", "#c5c8cc", "#e9e4cf"];
  for (const part of SMALL) {
    const [l, w] = part.size === "1206" ? [3.2, 1.6] : [1.6, 0.8];
    const upright = Math.abs(Math.sin(part.turn ?? 0)) > 0.5;
    const at: Pt = [part.x / MM - 4, part.z / MM];
    box(metal, at, upright ? w : l, upright ? l : w);
    box(
      part.kind === "resistor" ? "#151516" : "#b08e63",
      at,
      upright ? w : l * 0.6,
      upright ? l * 0.6 : w,
    );
  }
  box(metal, CRYSTAL, 6.4, 4.65);
  for (const side of [-1, 1]) disc(metal, [CRYSTAL[0] + side * 3.2, CRYSTAL[1]], 2.325);
  box(metal, USB_CHIP, 9, 5.8);
  box(metal, USB_CHIP, 5.8, 9);
  box(black, USB_CHIP, 7, 7);
  box(metal, REGULATOR, 3, 7);
  box(metal, REGULATOR, 5.3, 3.5 + 3.5);
  box(black, REGULATOR, 6.5, 3.5);
  box(metal, OP_AMP, 4.4, 6);
  box(black, OP_AMP, 5.5, 3.9);
  box(metal, DIODE, 5.2, 1.5);
  box(black, DIODE, 4.3, 2.6);
  box(metal, [DIODE[0] + 1.3, DIODE[1]], 0.45, 2.6);
  box(metal, FUSE, 4.6, 3.3);
  box("#9a8a3e", FUSE, 3.2, 3.2);
  for (const can of CANS) {
    box(black, can, 5.3, 5.3);
    disc("#d6d8d9", can, 2.5);
    ctx.fillStyle = "#19191a";
    ctx.beginPath();
    ctx.arc(can[0], can[1], 2.5, Math.PI * 0.72, Math.PI * 1.28);
    ctx.fill();
  }
  box(metal, RESET, 7.4, 5);
  box("#aeb1b5", RESET, 6, 6);
  disc("#a3231c", RESET, 1.75);
  for (const [x, z, turn] of ICSP) {
    // The same block as the real header: three pins along, two across, from pin 1.
    const along: Pt = turn ? [0, 1] : [1, 0];
    const across: Pt = turn ? [-1, 0] : [0, 1];
    const mid: Pt = [
      x + along[0] * 2.54 + across[0] * 1.27,
      z + along[1] * 2.54 + across[1] * 1.27,
    ];
    box(black, mid, turn ? 5.08 : 7.62, turn ? 7.62 : 5.08);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        const at: Pt = [
          x + (along[0] * i + across[0] * j) * 2.54,
          z + (along[1] * i + across[1] * j) * 2.54,
        ];
        box("#e3b85c", at, 0.7, 0.7);
      }
    }
  }
  box(pale, LEDS.l, 2, 1.25);
  box(pale, LEDS.tx, 2, 1.25);
  box(pale, LEDS.rx, 2, 1.25);
  box("#5dff7a", LEDS.on, 2, 1.25);
}

// ---------------------------------------------------------------------------------------------
// Shapes made here. They are drawn in millimetres and scaled to the part's units at the end.

const lifted = (pts: Outline, by: number): Pt[] => pts.map(([a, b]) => [a, b + by]);

/** A closed line through points: an outline or a hole. */
function ring<T extends Path>(path: T, pts: Outline): T {
  pts.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  path.closePath();
  return path;
}

const turnsLeft = (pts: Outline) =>
  pts.reduce((sum, [x, y], i) => {
    const [nx, ny] = pts[(i + 1) % pts.length] ?? [0, 0];
    return sum + x * ny - nx * y;
  }, 0) > 0;

/**
 * A profile pulled along +x from `x0` for `length`, its ends chamfered by `bevel`: a tube when
 * the profile has holes. Profile and holes are [z, y] points. Rounded parts come out smooth,
 * folds and chamfers crisp.
 */
function alongX(
  profile: Outline,
  holes: readonly Outline[],
  x0: number,
  length: number,
  bevel: number,
): BufferGeometry {
  // Turned a quarter so the depth runs along x, the shape's own x ends up on minus z.
  const mirrored = (pts: Outline): Pt[] => pts.map(([z, y]) => [-z, y]);
  const outer = mirrored(profile);
  // Anticlockwise: only then does ExtrudeGeometry turn the holes the right way round itself.
  const shape = ring(new Shape(), turnsLeft(outer) ? outer : outer.reverse());
  for (const hole of holes) shape.holes.push(ring(new Path(), mirrored(hole)));
  const b = Math.max(0, Math.min(bevel, length / 2 - 0.01));
  const geometry = new ExtrudeGeometry(
    shape,
    b > 0
      ? {
          depth: length - 2 * b,
          bevelEnabled: true,
          bevelThickness: b,
          bevelSize: b,
          bevelOffset: -b,
          bevelSegments: 1,
        }
      : { depth: length, bevelEnabled: false },
  );
  // One repeat of a material's grain every 10 mm.
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 10, uv.getY(i) / 10);
  geometry.translate(0, 0, b).rotateY(QUARTER).translate(x0, 0, 0);
  return toCreasedNormals(geometry, 0.5);
}

/** The mouth of a USB-B socket: nearly square, its two top corners cut off. [z, y]. */
const MOUTH: readonly Pt[] = [
  [-4.225, 1.75],
  [4.225, 1.75],
  [4.225, 7.83],
  [2.525, 9.53],
  [-2.525, 9.53],
  [-4.225, 7.83],
];

/** The USB socket's steel: the folded shell, its closed back and the two feet through the board. */
function usbShell(rich: boolean): BufferGeometry {
  const { l, w, h } = USB;
  const tube = alongX(
    lifted(roundRect(w, h, 0.9, rich ? 4 : 1), h / 2),
    [MOUTH],
    0,
    l,
    rich ? 0.25 : 0,
  );
  const back = new BoxGeometry(0.4, 8, 8.7);
  const foot = new BoxGeometry(1.6, 2.4, 0.3);
  const footX = 3.84 - USB.x;
  return fuse(
    [
      tube,
      [back, place(l - 0.3, MOUTH_Y, 0)],
      [foot, place(footX, -0.9, w / 2 - 0.15)],
      [foot, place(footX, -0.9, 0.15 - w / 2)],
    ],
    true,
  ).scale(MM, MM, MM);
}

/** The white plastic inside the USB socket: the block at the back and the tongue the plug grips. */
function usbPlastic(kit: Kit): BufferGeometry {
  const from = 8.4;
  const filling = new BoxGeometry(mm(USB.l - from - 0.5), mm(7.7), mm(8.4));
  const made = fuse([
    [kit.box(mm(7.1), mm(3.18), mm(5.6), mm(0.4)), place(mm(4.95), mm(MOUTH_Y), 0)],
    [filling, place(mm((from + USB.l - 0.5) / 2), mm(MOUTH_Y), 0)],
  ]);
  filling.dispose();
  return made;
}

/** The four gold contacts: two on top of the tongue, two under it. */
function usbContacts(): BufferGeometry {
  const strip = new BoxGeometry(5.4, 0.12, 0.9);
  const parts: [BufferGeometry, Matrix4][] = [];
  for (const y of [-1.63, 1.63]) {
    for (const z of [-1.3, 1.3]) parts.push([strip, place(4.3, MOUTH_Y + y, z)]);
  }
  return fuse(parts, true).scale(MM, MM, MM);
}

/** Cuts and seams pressed into a metal sheet: a dark line with a bright edge beside it. */
function pressed(ctx: CanvasRenderingContext2D, lines: readonly Pt[][]) {
  ctx.scale(MM, MM);
  ctx.lineJoin = ctx.lineCap = "round";
  for (const [style, shift, width] of [
    ["rgba(255,255,255,0.45)", 0.1, 0.1],
    ["rgba(18,20,24,0.9)", 0, 0.14],
  ] as const) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    for (const line of lines) {
      ctx.beginPath();
      line.forEach(([x, y], i) =>
        i ? ctx.lineTo(x + shift, y + shift) : ctx.moveTo(x + shift, y + shift),
      );
      ctx.stroke();
    }
  }
}

/** The power jack's black housing: a square front plate and the arched body behind it. */
function jackBody(rich: boolean): BufferGeometry {
  const bore = lifted(circle(JACK.bore, rich ? 28 : 12), JACK.axis);
  const arch: Pt[] = [
    [-4.2, 0],
    [4.2, 0],
  ];
  const steps = rich ? 16 : 6;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    arch.push([4.2 * Math.cos(a), JACK.axis + 4.2 * Math.sin(a)]);
  }
  const plate = lifted(roundRect(9.4, 11, 0.7, rich ? 4 : 1), 5.5);
  return fuse(
    [
      alongX(plate, [bore], 0, 3.4, rich ? 0.3 : 0),
      alongX(arch, [bore], 3.4, 7.95, 0),
      alongX(arch, [], 11.35, JACK.l - 11.35, rich ? 0.3 : 0),
    ],
    true,
  ).scale(MM, MM, MM);
}

/** The jack's metal: the centre pin, the spring that touches a plug's sleeve, the lug behind. */
function jackMetal(rich: boolean): BufferGeometry {
  const sides = rich ? 20 : 8;
  const lying = (x: number) => place(x, JACK.axis, 0, 0, 0, -QUARTER);
  return fuse(
    [
      [new CylinderGeometry(1, 1, 9.6, sides), lying(6.7)],
      [new CylinderGeometry(1, 0.55, 0.7, sides), lying(1.55)],
      [new BoxGeometry(6.5, 0.25, 1.8), place(6, JACK.axis - 2.9, 0)],
      [new BoxGeometry(0.3, 5.6, 3.2), place(JACK.l + 0.2, 1.2, 0)],
    ],
    true,
  ).scale(MM, MM, MM);
}

/** The big chip's socket: two rails the legs go into, joined by three bars. */
function dipSocket(kit: Kit): BufferGeometry {
  const rail = block(kit, mm(36.1), mm(SOCKET_T), mm(2.5), mm(0.3));
  const bar = block(kit, mm(1.6), mm(2.2), mm(5.4), mm(0.2));
  return fuse([
    [rail, place(0, 0, mm(3.81))],
    [rail, place(0, 0, -mm(3.81))],
    [bar, place(-mm(17), 0, 0)],
    [bar, place(0, 0, 0)],
    [bar, place(mm(17), 0, 0)],
  ]);
}

/**
 * The legs of the regulator and the diode, and the fuse's metal ends, as one piece. Drawn in
 * the drawing's millimetres (x moved by 4), standing on the board's top.
 */
function smallMetal(): BufferGeometry {
  const parts: [BufferGeometry, Matrix4][] = [];
  // The regulator (SOT-223): a wide tab at the far side, three legs at the near side.
  const bent = (x: number, width: number, side: 1 | -1) => {
    const [cx, cz] = [REGULATOR[0] + 4 + x, REGULATOR[1]];
    parts.push(
      [new BoxGeometry(width, 0.25, 0.85), place(cx, 0.85, cz + side * 2.1)],
      [new BoxGeometry(width, 0.85, 0.25), place(cx, 0.5, cz + side * 2.5)],
      [new BoxGeometry(width, 0.25, 1), place(cx, 0.125, cz + side * 3)],
    );
  };
  bent(0, 3, -1);
  for (const x of [-2.3, 0, 2.3]) bent(x, 0.7, 1);
  for (const side of [-1, 1]) {
    parts.push(
      [new BoxGeometry(0.25, 1.3, 1.5), place(DIODE[0] + 4 + side * 2.25, 0.65, DIODE[1])],
      [new BoxGeometry(0.8, 0.2, 1.5), place(DIODE[0] + 4 + side * 2.6, 0.1, DIODE[1])],
      [new BoxGeometry(0.7, 0.98, 3.3), place(FUSE[0] + 4 + side * 1.95, 0.49, FUSE[1])],
    );
  }
  return fuse(parts, true).scale(MM, MM, MM);
}

const CHIP_BLACK = "#1e1f21";
const CHIP_INK = "#b4b7ba";

/** A small moulded body with a marking on top. `size` is length, width, height in millimetres. */
function marked(
  kit: Kit,
  key: string,
  [l, w, h]: readonly [number, number, number],
  paint: (ctx: CanvasRenderingContext2D, w: number, d: number) => void,
): Mesh {
  const print = label(kit, `uno-${key}`, mm(l), mm(w), paint, CHIP_BLACK);
  return kit.mesh(block(kit, mm(l), mm(h), mm(w), mm(0.15)), [
    epoxy(kit),
    withPrint(kit, epoxy(kit), print),
  ]);
}

// ---------------------------------------------------------------------------------------------

/** The "L" light's colour when lit (amber, as on the real board) and how bright it glows. */
const L_GLOW = "#ff6a00";
const L_BRIGHT = 1.6;
/** How strong the glow over the painted light is on a cheap phone. */
const L_HAZE = 0.5;
/** The lit lens on a cheap phone, drawn as it is (no light falls on it). */
const L_TILE = "#ff9c3a";

export const buildUno: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const rich = kit.tier === "high";
  const rows = headerRows(layout);
  const group = new Group();

  const deck = board(kit, {
    w: layout.w,
    d: layout.h,
    outline: OUTLINE,
    colour: MASK.teal,
    art: boardArt(kit, "arduino-uno", layout.w, layout.h, MASK.teal, (p) =>
      paintBoard(p, rows, rich),
    ),
    holes: HOLES.map(([x, z]) => ({ x: X(x), z: Z(z), r: mm(1.6) })),
  });
  deck.position.y = TAIL;
  group.add(deck);

  // Everything soldered on: this group's floor is the board's top.
  const top = new Group();
  top.position.y = TOP;
  group.add(top);
  const put = <T extends Object3D>(object: T, [x, z]: readonly [number, number], turn = 0): T => {
    object.position.set(X(x), object.position.y, Z(z));
    object.rotation.y = turn;
    top.add(object);
    return object;
  };

  for (const row of rows) {
    const header = socketHeader(kit, row.n).object;
    header.position.set(row.x0, 0, row.z);
    top.add(header);
  }

  // The USB-B socket, its mouth over the board's left edge.
  const steelSheet = kit.share("uno-usb-steel", () => {
    // Bright nickel plate. The brushed steel's streaks stay in its shine only (no grooves), and
    // it is a little less of a mirror, so the flat sides stay silver whatever they face.
    const sheet = steel(kit, true, 1).clone();
    sheet.color.set("#d3d5d8");
    sheet.normalMap = null;
    sheet.roughness = 0.5;
    sheet.metalness = 0.82;
    return sheet;
  });
  const usbAt: Pt = [USB.x, USB.z];
  put(
    kit.mesh(
      kit.share(`uno-usb-shell:${rich}`, () => usbShell(rich)),
      steelSheet,
    ),
    usbAt,
  );
  put(
    kit.mesh(
      kit.share("uno-usb-plastic", () => usbPlastic(kit)),
      nylon(kit),
    ),
    usbAt,
  );

  // The power jack.
  const jackAt: Pt = [JACK.x, JACK.z];
  put(
    kit.mesh(
      kit.share(`uno-jack:${rich}`, () => jackBody(rich)),
      absMatte(kit),
    ),
    jackAt,
  );
  put(
    kit.mesh(
      kit.share(`uno-jack-metal:${rich}`, () => jackMetal(rich)),
      tin(kit),
    ),
    jackAt,
  );

  // The ATmega328P in its socket. Its notch and leg 1 are at the right, as on a real Uno, so
  // its marking reads from the far side.
  put(
    kit.mesh(
      kit.share("uno-dip-socket", () => dipSocket(kit)),
      absMatte(kit),
    ),
    CHIP,
  );
  const chip = dip(kit, 28, ["ATMEGA328P-PU", "ATMEL 1826"]);
  chip.position.y = mm(SOCKET_T);
  put(chip, CHIP, Math.PI);

  // The parts that stand up from the board are real shapes on a cheap phone too: from close up
  // a painted crystal or capacitor looks like a sticker. They sit on their painted footprints.
  // Building them adds about 0.1 s to opening the 3D view on a slow phone (measured at phone
  // size with Chrome's CPU slowed six times, development server, 2026-12-25).
  put(tactButton(kit, { colour: "#a3231c" }).object, RESET);
  put(crystal(kit, "16.000"), CRYSTAL);
  for (const can of CANS) put(electrolytic(kit, { d: mm(5), lines: ["47", "25V"] }), can);
  put(
    smdChip(kit, {
      pins: 32,
      pitch: mm(0.8),
      body: [mm(7), mm(7), mm(1)],
      span: mm(9),
      quad: true,
      lines: ["ATMEL", "MEGA16U2", "AU 1819"],
    }),
    USB_CHIP,
  );
  put(soic(kit, 8, ["LMV", "358"]), OP_AMP);
  put(
    marked(kit, "regulator", [6.5, 3.5, 1.6], (ctx, w, d) => {
      ctx.fillStyle = CHIP_INK;
      write(ctx, "NCP1117", w / 2, d * 0.33, d * 0.3, { weight: 500 });
      write(ctx, "ST50G", w / 2, d * 0.7, d * 0.3, { weight: 500 });
    }),
    REGULATOR,
  );

  // The "L" light. Arduino's documentation, read 2026-12-25: "There is a built-in LED driven by
  // digital pin 13" (docs.arduino.cc, retired boards, Uno Rev3 with long pins: the same board
  // design), and the Blink example shows "an UNO board that has D13 as the LED_BUILTIN value"
  // and says a LOW "turns the LED off". So the light follows pin 13, with nothing plugged in.
  // The same page says TX and RX "flash when data is being transmitted via the USB-to-serial
  // chip". The USB chip's firmware (arduino/ArduinoCore-avr, firmwares/atmegaxxu2/
  // arduino-usbserial, read 2026-12-25) lights TX when it passes on bytes that came from the
  // main chip and RX for bytes from the computer. So TX blinks when the program prints. RX
  // stays dark: nothing here types to the board. The documentation does not give the lights'
  // colour; TX is drawn the same amber as L.
  // The detailed board has the light as a part of its own; the plain one glows over its paint.
  let lamp: MeshStandardMaterial | null = null;
  let txLamp: MeshStandardMaterial | null = null;
  if (rich) {
    const { l, w, h } = USB;
    put(
      kit.mesh(
        kit.share("uno-usb-contacts", () => usbContacts()),
        gold(kit),
      ),
      usbAt,
    );
    // The shell is one sheet folded round: a dovetailed seam along the top, and a sprung
    // finger cut into the top (two) and each side (one) to hold the plug.
    const finger = (z: number): Pt[] => [
      [5.2, z - 0.95],
      [1.3, z - 0.95],
      [1.3, z + 0.95],
      [5.2, z + 0.95],
    ];
    const topCuts = label(kit, "uno-usb-top", mm(l), mm(w), (ctx) =>
      pressed(ctx, [
        [
          [0.3, w / 2],
          [5.6, w / 2],
          [5.1, w / 2 - 1.2],
          [7.7, w / 2 - 1.2],
          [7.2, w / 2],
          [l - 0.3, w / 2],
        ],
        finger(w / 2 - 3.3),
        finger(w / 2 + 3.3),
      ]),
    );
    const lid = decal(kit, topCuts, mm(l), mm(w));
    lid.position.y = mm(h) + 0.06;
    put(lid, [USB.x + l / 2, USB.z]);
    const sideCuts = label(kit, "uno-usb-side", mm(l), mm(h), (ctx) =>
      pressed(ctx, [
        finger(h / 2),
        [
          [l - 2.2, 0.7],
          [l - 2.2, h - 0.5],
        ],
      ]),
    );
    for (const side of [-1, 1]) {
      const cheek = decal(kit, sideCuts, mm(l), mm(h));
      cheek.position.y = mm(h / 2);
      put(cheek, [USB.x + l / 2, USB.z + side * (w / 2 + 0.02)]);
      cheek.rotation.x = side * QUARTER;
    }
    top.add(
      solderJoints(
        kit,
        [-1, 1].map((side): Pt => [X(3.84), Z(USB.z + side * 5.75)]),
        { r: mm(1.15), h: mm(0.7), tip: mm(0.5) },
      ),
    );

    for (const [x, z, turn] of ICSP) put(pinHeader(kit, 3, { rows: 2 }).object, [x, z], turn);

    put(
      marked(kit, "diode", [4.3, 2.6, 2.2], (ctx, w, d) => {
        // The pale band marks the end the current leaves by.
        ctx.fillStyle = "#c9cbcc";
        ctx.fillRect(w * 0.76, 0, w * 0.1, d);
        ctx.fillStyle = CHIP_INK;
        write(ctx, "M7", w * 0.38, d / 2, d * 0.5, { weight: 500 });
      }),
      DIODE,
    );
    put(kit.mesh(block(kit, mm(4.5), mm(0.9), mm(3.2), mm(0.2)), kit.plain("#7d7033", 0.55)), FUSE);
    top.add(
      kit.mesh(
        kit.share("uno-small-metal", () => smallMetal()),
        tin(kit),
      ),
    );
    top.add(chipParts(kit, "arduino-uno", SMALL));

    // The lights. ON glows a soft green whenever the board is on the desk; L follows pin 13;
    // TX blinks while the program prints; RX stays dark. Their clear lenses are a pale yellow.
    const lit = kit.share("uno-on-lens", () => {
      const lens: MeshStandardMaterial = ledEpoxy(kit, "#46e05c").clone();
      lens.emissiveIntensity = 1.9;
      return lens;
    });
    put(smdLed(kit, "#46e05c", "0805", lit), LEDS.on);
    lamp = ledEpoxy(kit, "#efe5bf").clone();
    lamp.emissive.set(L_GLOW);
    put(smdLed(kit, "#efe5bf", "0805", lamp), LEDS.l);
    txLamp = ledEpoxy(kit, "#efe5bf").clone();
    txLamp.emissive.set(L_GLOW);
    txLamp.emissiveIntensity = 0;
    put(smdLed(kit, "#efe5bf", "0805", txLamp), LEDS.tx);
    put(smdLed(kit, "#efe5bf", "0805"), LEDS.rx);
  }

  // A cheap phone's board has its lights painted on: there a lit "L" or "TX" is an amber tile
  // over the painted lens, with a soft glow round it.
  let haze: SpriteMaterial | null = null;
  let txHaze: SpriteMaterial | null = null;
  let tile: MeshBasicMaterial | null = null;
  const shown: Object3D[] = [];
  const txShown: Object3D[] = [];
  if (!rich) {
    const face = new MeshBasicMaterial({ color: L_TILE, toneMapped: false });
    tile = face;
    const light = (at: readonly [number, number], opacity: number, list: Object3D[]) => {
      const lens = new Mesh(
        kit.share("uno-l-tile", () => new BoxGeometry(mm(1.3), mm(0.04), mm(1.05))),
        face,
      );
      lens.position.y = mm(0.03);
      const mist = new SpriteMaterial({
        map: kit.glow,
        color: L_GLOW,
        blending: AdditiveBlending,
        depthWrite: false,
        opacity,
        toneMapped: false,
      });
      const glow = new Sprite(mist);
      glow.position.y = mm(0.2);
      glow.scale.setScalar(mm(5));
      for (const thing of [lens, glow]) {
        thing.visible = false;
        list.push(put(thing, at));
      }
      return mist;
    };
    haze = light(LEDS.l, 0, shown);
    txHaze = light(LEDS.tx, L_HAZE, txShown);
  }

  const sockets: Record<string, Socket[]> = {};
  for (const [pin, main] of Object.entries(layout.pins)) {
    sockets[pin] = [main, ...(layout.alts?.[pin] ?? [])].map(([x, z]) => ({
      at: new Vector3(x, TOP + SOCKET_H, z),
      dir: UP.clone(),
    }));
  }

  // The power jack is the tallest thing on the board: 11 mm.
  return {
    group,
    sockets,
    height: TOP + mm(11),
    lightsAt: new Vector3(X(LEDS.tx[0]), TOP, Z(LEDS.tx[1])),
    setOutput(state) {
      const b = state.kind === "led" ? Math.min(1, Math.max(0, state.brightness)) : 0;
      if (lamp) lamp.emissiveIntensity = b * L_BRIGHT;
      if (haze) haze.opacity = b * L_HAZE;
      for (const thing of shown) thing.visible = b > 0;
    },
    blink(on) {
      if (txLamp) txLamp.emissiveIntensity = on ? L_BRIGHT : 0;
      for (const thing of txShown) thing.visible = on;
    },
    dispose() {
      lamp?.dispose();
      txLamp?.dispose();
      haze?.dispose();
      txHaze?.dispose();
      tile?.dispose();
    },
  };
};
