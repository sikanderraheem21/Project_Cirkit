// The SG90 micro servo, standing on its bottom cover the way its drawing shows it from above: the
// blue case in three shells, the two mounting ears, the white horn on the output shaft, the label,
// and the short brown, red and orange cable that ends in the black 3-pin connector the jumper
// wires plug into.
//
// Real sizes (Tower Pro SG90 data sheet), times MM: case 22.2 x 11.8 x 22.7 mm, 32.2 mm across the
// ears, ears 15.9 mm above the bottom and 2.5 mm thick, about 32 mm to the top of the horn.
// Not real: the cable is 250 mm long on the real part. Here it is as short as the drawing has it,
// so the connector sits at the layout's pins, and the connector is 10 mm long, not 14.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - ExtrudeGeometry pulls a Shape along its own z. With a bevel it grows the outline by
//   `bevelSize + bevelOffset` and adds `bevelThickness` at both ends, so `bevelOffset = -bevelSize`
//   keeps the outline and the piece is `depth + 2 * bevelThickness` thick. `curveSegments` is the
//   number of points on each curve of the outline. It turns an anticlockwise outline round and
//   then turns the holes to match, so an outline drawn anticlockwise is right whichever way its
//   holes are drawn. It is not indexed, so every face is flat until the normals are redone, and
//   its UVs are in the shape's own units (src/geometries/ExtrudeGeometry.js).
// - Path.absarc() joins itself to the path's last point with a line. An arc from a to b with
//   `aClockwise` false always goes the anticlockwise way round, however a and b compare
//   (src/extras/core/Path.js, src/extras/curves/EllipseCurve.js).
// - LatheGeometry(points, segments) turns a profile of (radius, height) points about the y axis.
//   Its faces look outwards when the profile runs up the outside and then in across the top
//   (src/geometries/LatheGeometry.js).
// - TubeGeometry(path, tubularSegments, radius, radialSegments) has open ends
//   (src/geometries/TubeGeometry.js). CatmullRomCurve3 is "centripetal" unless told otherwise: it
//   passes through every point without loops (src/extras/curves/CatmullRomCurve3.js).
// - mergeGeometries() wants every geometry indexed or none, and the same attributes on all of
//   them. toCreasedNormals(geometry, angle) gives smooth normals except where two faces meet at
//   more than the angle; it works on a geometry that is not indexed
//   (examples/jsm/utils/BufferGeometryUtils.js). BufferGeometry.toNonIndexed() keeps the normals
//   a box, a cylinder or a tube was made with (src/core/BufferGeometry.js).
// - A vertex colour is used as it is (linear), and `new Color("#rrggbb")` turns an sRGB colour
//   into linear, so its r, g, b can go straight into a `color` attribute (src/math/Color.js).
// - A roughness map multiplies the material's roughness by its green channel
//   (src/renderers/shaders/ShaderChunk/roughnessmap_fragment.glsl.js).
// - A transparent material still writes depth (`depthWrite` true) and is drawn after every
//   opaque one (src/materials/Material.js, src/renderers/webgl/WebGLRenderLists.js). ShapeGeometry
//   faces +z and its UVs are the shape's own x and y (src/geometries/ShapeGeometry.js).
import {
  BackSide,
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  type CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  type Material,
  Path,
  RepeatWrapping,
  Shape,
  ShapeGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { type Kit, MM, PITCH } from "../kit";
import { absGlossy, BLACK_PLASTIC, nylon, rubber, steel } from "../materials";
import type { ModelBuilder, Socket } from "./types";

const mm = (n: number) => n * MM;

// Where things are in the drawing (public/parts/servo-sg90.svg), in canvas units.
/** The output shaft's axis. */
const SX = 91.47;
const SZ = 59.77;
/** The middle of the case: the drawing's ears reach from x = 49.2 to 170.1. */
const CX = 109.65;

const BODY_L = mm(22.2);
const BODY_W = mm(11.8);
const X0 = CX - BODY_L / 2;
const X1 = CX + BODY_L / 2;
const EAR_REACH = mm(4.86);
/** The seam between the bottom cover and the middle shell. */
const Y_SEAM_LOW = mm(5.5);
const Y_EAR = mm(15.9);
/** The top of the ears, and the seam under the gear cover. */
const Y_SEAM_HIGH = mm(18.4);
const Y_TOP = mm(22.7);
/** The top of the round gear housing. */
const Y_BUMP = mm(26.7);

const SHAFT_R = mm(2.4);
const HUB_R = mm(3.5);
const HUB_Y0 = Y_BUMP + 3.5;
const HUB_Y1 = HUB_Y0 + mm(3.6);
/** The screw's head sits in a well in the top of the hub. */
const WELL = 2.6;
/** The arm in the drawing points up and to the right. */
const HORN_ANGLE = -Math.PI / 4;
const ARM_REACH = 53.7;

/** The connector lies on the desk: a 2.54 mm square for each wire. */
const PLUG_L = mm(10);
const PLUG_T = mm(2.54);
const PLUG_Y = PLUG_T / 2;
const WIRE_R = mm(0.6);
/** The cable leaves through a notch at the top of the bottom cover. */
const NOTCH_Y = Y_SEAM_LOW - WIRE_R - 0.6;

const BLUE = "#1552dc";
const BROWN = "#6a3a20";
const RED = "#c8231d";
const ORANGE = "#ee8718";
/** Inside a hole. The same shade as the inside of a jumper wire's plug (wires.ts). */
const BLACK = "#08080a";

/** The same "random" numbers every time, so every servo gets the same texture. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/**
 * Ready to be fused with other pieces: no index. A box, a cylinder or a tube keeps the normals
 * it was made with, which are already right.
 */
function loose(geometry: BufferGeometry): BufferGeometry {
  if (!geometry.index) return geometry;
  const copy = geometry.toNonIndexed();
  geometry.dispose();
  return copy;
}

/**
 * Redo the normals of an outline pulled up or a profile turned round: smooth where the surface
 * curves, sharp at real edges.
 */
function crease(geometry: BufferGeometry, hi: boolean): BufferGeometry {
  // High: a bevel's steps (22° and more) stay edges and curves (18° a step at most) go smooth.
  // Low has bigger steps on its curves (38° at most) and one 45° chamfer for a bevel.
  return toCreasedNormals(loose(geometry), ((hi ? 20 : 40) * Math.PI) / 180);
}

/** Paint a whole piece one colour, for a material that reads the colour from the shape. */
function paint(geometry: BufferGeometry, colour: string): BufferGeometry {
  const c = new Color(colour);
  const count = geometry.getAttribute("position").count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([c.r, c.g, c.b], i * 3);
  geometry.setAttribute("color", new BufferAttribute(colours, 3));
  return geometry;
}

/**
 * UVs that run from 0 to 1 (a lathe, a cylinder) stretched to canvas units, so a material's
 * grain comes out the same size as on an outline pulled up, whose UVs are in canvas units.
 */
function spread(geometry: BufferGeometry, across: number, along: number): BufferGeometry {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * along);
  return geometry;
}

/** Still pieces that share a material become one shape: one draw for all of them. */
function fuse(pieces: BufferGeometry[]): BufferGeometry {
  const one = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return one;
}

/**
 * A flat outline pulled up from y0 to y1, with a small bevel on its top and bottom edges. The
 * outline is drawn with the shape's y pointing away from the student (-z).
 */
function pulled(
  shape: Shape,
  y0: number,
  y1: number,
  bevel: number,
  curveSegments: number,
  hi: boolean,
): BufferGeometry {
  const geometry = new ExtrudeGeometry(shape, {
    depth: y1 - y0 - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: hi ? 2 : 1,
    curveSegments,
  });
  geometry.rotateX(-Math.PI / 2).translate(0, y0 + bevel, 0);
  return crease(geometry, hi);
}

function roundedRect(cx: number, cy: number, w: number, h: number, r: number): Shape {
  const [x0, x1, y0, y1] = [cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2];
  const shape = new Shape();
  shape.moveTo(x0 + r, y0);
  shape.lineTo(x1 - r, y0);
  shape.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x1, y1 - r);
  shape.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x0 + r, y1);
  shape.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x0, y0 + r);
  shape.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** Two circles on one line with straight sides between them: the gear housing and the horn. */
function teardrop(
  shape: Shape,
  r1: number,
  r2: number,
  apart: number,
  place: (along: number, across: number) => [number, number],
  turn: number,
) {
  // Where the straight sides touch the circles.
  const lean = Math.asin((r1 - r2) / apart);
  const a = Math.PI / 2 - lean;
  shape.absarc(...place(0, 0), r1, turn + a, turn - a, false);
  shape.absarc(...place(apart, 0), r2, turn - a, turn + a, false);
  shape.closePath();
}

/** The left mounting ear: a tab with a screw hole that is slotted open to its outer edge. */
function earShape(): Shape {
  const cy = -SZ;
  const tip = X0 - EAR_REACH;
  const root = X0 + 2;
  const half = mm(4.9);
  const corner = mm(1);
  const holeX = tip + mm(2.3);
  const holeR = mm(1.1);
  const slot = mm(0.5);
  const a = Math.asin(slot / holeR);
  const shape = new Shape();
  shape.moveTo(root, cy - half);
  shape.lineTo(tip + corner, cy - half);
  shape.absarc(tip + corner, cy - half + corner, corner, -Math.PI / 2, -Math.PI, true);
  shape.lineTo(tip, cy - slot);
  shape.lineTo(holeX - holeR * Math.cos(a), cy - slot);
  shape.absarc(holeX, cy, holeR, Math.PI + a, Math.PI - a, false);
  shape.lineTo(tip, cy + slot);
  shape.lineTo(tip, cy + half - corner);
  shape.absarc(tip + corner, cy + half - corner, corner, Math.PI, Math.PI / 2, true);
  shape.lineTo(root, cy + half);
  shape.closePath();
  return shape;
}

/** The whole blue case as one shape. */
function caseGeometry(hi: boolean): BufferGeometry {
  const outline = roundedRect(CX, -SZ, BODY_L, BODY_W, mm(1.1));
  const seam = hi ? 0.7 : 0.5;
  const leftEar = pulled(earShape(), Y_EAR, Y_SEAM_HIGH, 0.6, hi ? 18 : 8, hi);
  // The right ear is the left one turned half a turn about the middle of the case.
  const rightEar = leftEar.clone().translate(-CX, 0, -SZ).rotateY(Math.PI).translate(CX, 0, SZ);
  const housing = new Shape();
  teardrop(housing, mm(5.5), mm(3), mm(5.8), (along) => [SX + along, -SZ], 0);
  // The ring the shaft comes out of.
  const collar = new LatheGeometry(
    [
      new Vector2(mm(3.3), Y_BUMP - 1),
      new Vector2(mm(3.3), Y_BUMP + 0.7),
      new Vector2(mm(3.3) - 0.5, Y_BUMP + 1.2),
      new Vector2(SHAFT_R + 0.4, Y_BUMP + 1.2),
    ],
    hi ? 28 : 12,
  ).translate(SX, 0, SZ);
  // The ears and the housing come first, so the case never shows through them.
  return fuse([
    leftEar,
    rightEar,
    pulled(housing, Y_TOP - 3, Y_BUMP, hi ? 1.5 : 1, hi ? 22 : 7, hi),
    crease(collar, hi),
    pulled(outline, 0, Y_SEAM_LOW, seam, hi ? 6 : 3, hi),
    pulled(outline, Y_SEAM_LOW, Y_SEAM_HIGH, seam, hi ? 6 : 3, hi),
    pulled(outline, Y_SEAM_HIGH, Y_TOP, seam, hi ? 6 : 3, hi),
  ]);
}

/** The horn: an arm with a row of small holes on a hub that slides over the shaft. */
function hornGeometry(hi: boolean): BufferGeometry {
  const arm = new Shape();
  teardrop(arm, 10.4, 5.8, ARM_REACH, (along) => [0, along], Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const hole = new Path();
    hole.absarc(0, ARM_REACH - i * 7.1, mm(0.5), 0, Math.PI * 2, true);
    arm.holes.push(hole);
  }
  const hub = new LatheGeometry(
    [
      new Vector2(SHAFT_R - 0.5, HUB_Y0),
      new Vector2(HUB_R - 0.8, HUB_Y0),
      new Vector2(HUB_R, HUB_Y0 + 0.8),
      new Vector2(HUB_R, HUB_Y1 - 0.8),
      new Vector2(HUB_R - 0.8, HUB_Y1),
      new Vector2(6.4, HUB_Y1),
      new Vector2(5.7, HUB_Y1 - 0.6),
      new Vector2(5.7, HUB_Y1 - WELL),
      new Vector2(0, HUB_Y1 - WELL),
    ],
    hi ? 32 : 12,
  );
  return fuse([
    pulled(arm, HUB_Y1 - 6.3, HUB_Y1 - 0.8, 0.5, hi ? 20 : 6, hi),
    crease(spread(hub, Math.PI * 2 * HUB_R, mm(11)), hi),
  ]);
}

/** The head of the small screw that holds the horn. */
function screwGeometry(hi: boolean): BufferGeometry {
  const y = HUB_Y1 - WELL;
  const head = new LatheGeometry(
    [
      new Vector2(4.5, y),
      new Vector2(4.5, y + 1),
      new Vector2(3.9, y + 1.8),
      new Vector2(2.4, y + 2.25),
      new Vector2(0, y + 2.3),
    ],
    hi ? 20 : 8,
  );
  return crease(head, hi);
}

/** The cross a screwdriver fits: two dark bars let into the top of the screw's head. */
function crossGeometry(): BufferGeometry {
  const bar = () => loose(new BoxGeometry(5.4, 0.6, 0.8).translate(0, HUB_Y1 - WELL + 2.1, 0));
  return fuse([bar(), bar().rotateY(Math.PI / 2)]);
}

/** The shaft, and on a good screen the gears that show faintly through the gear cover. */
function whiteGeometry(hi: boolean): BufferGeometry {
  const post = (r: number, y0: number, y1: number, x: number, sides: number) =>
    loose(new CylinderGeometry(r, r, y1 - y0, sides).translate(x, (y0 + y1) / 2, SZ));
  const pieces = [post(SHAFT_R, Y_BUMP - 4, HUB_Y0 + 3, SX, hi ? 24 : 10)];
  if (hi) {
    pieces.push(
      post(mm(4.6), Y_SEAM_HIGH + 4, Y_SEAM_HIGH + 9, SX, 20),
      post(mm(2.5), Y_SEAM_HIGH + 6, Y_SEAM_HIGH + 12, SX + mm(5.8), 18),
      post(mm(3.6), Y_SEAM_HIGH + 2.5, Y_SEAM_HIGH + 6, SX + mm(10.4), 18),
    );
  }
  return fuse(pieces);
}

/** The three wires of the cable, from inside the case to inside the connector. */
function cablePaths(pinZ: readonly number[]): CatmullRomCurve3[] {
  return pinZ.map((z, i) => {
    const side = (i - 1) * WIRE_R * 2.04;
    return new CatmullRomCurve3([
      new Vector3(X0 + 5, NOTCH_Y, SZ + side),
      new Vector3(X0 - 3, NOTCH_Y - 0.4, SZ + side),
      new Vector3(X0 - 12, NOTCH_Y - 7, SZ + side * 1.02 + 0.9),
      new Vector3(PLUG_L + 8, PLUG_Y + 0.9, SZ + side + (z - SZ - side) * 0.72),
      new Vector3(PLUG_L + 1.5, PLUG_Y, z),
      new Vector3(PLUG_L - 4, PLUG_Y, z),
    ]);
  });
}

/**
 * Everything matt that is not the case: the cable, the dark openings (the cable's notch, the
 * connector's three holes and three windows) and, on a good screen, the circuit board and the
 * position sensor inside. Each piece carries its own colour.
 */
function paintedGeometry(hi: boolean, pinZ: readonly number[]): BufferGeometry {
  const block = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    loose(new BoxGeometry(w, h, d).translate(x, y, z));
  const wires = cablePaths(pinZ).map((path, i) =>
    paint(
      loose(new TubeGeometry(path, hi ? 26 : 10, WIRE_R, hi ? 10 : 5)),
      [BROWN, RED, ORANGE][i] ?? RED,
    ),
  );
  const pieces = [
    ...wires,
    paint(block(0.5, WIRE_R * 2 + 1.2, WIRE_R * 6 + 2.4, X0 - 0.02, NOTCH_Y, SZ), BLACK),
    ...pinZ.flatMap((z) => [
      paint(block(0.4, 4.4, 4.4, 0.14, PLUG_Y, z), BLACK),
      paint(block(5.4, 0.4, 3.4, 9.2, PLUG_T - 0.14, z), BLACK),
    ]),
  ];
  if (hi) {
    pieces.push(
      paint(block(BODY_L - 10, 2.4, BODY_W - 9, CX, 8, SZ), "#1d6b3c"),
      paint(
        loose(new CylinderGeometry(13, 13, 28, 18).translate(SX, Y_SEAM_LOW + 16, SZ)),
        "#2b2622",
      ),
    );
  }
  return fuse(pieces);
}

/**
 * The still metal: the spring contact in each of the connector's windows and, on a good screen,
 * the motor and the four long screws that show through the case.
 */
function metalGeometry(hi: boolean, pinZ: readonly number[]): BufferGeometry {
  const pieces = pinZ.map((z) =>
    loose(new BoxGeometry(3.2, 0.3, 1.7).translate(9.6, PLUG_T - 0.02, z)),
  );
  if (hi) {
    const rod = (r: number, y0: number, y1: number, x: number, z: number, sides: number) =>
      loose(new CylinderGeometry(r, r, y1 - y0, sides).translate(x, (y0 + y1) / 2, z));
    pieces.push(rod(13, Y_SEAM_LOW + 2.5, Y_SEAM_HIGH - 3, X1 - 19, SZ, 20));
    for (const x of [X0 + 6, X1 - 6]) {
      for (const z of [SZ - BODY_W / 2 + 6, SZ + BODY_W / 2 - 6]) {
        pieces.push(rod(1.7, 1.5, Y_TOP - 3, x, z, 8));
      }
    }
  }
  return fuse(pieces);
}

const LABEL_W = mm(16.5);
const LABEL_H = mm(10);

/** The sticker's outline, with UVs that run from 0 to 1 across it. */
function labelGeometry(hi: boolean): BufferGeometry {
  const geometry = new ShapeGeometry(roundedRect(0, 0, LABEL_W, LABEL_H, mm(0.8)), hi ? 5 : 2);
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) / LABEL_W + 0.5, uv.getY(i) / LABEL_H + 0.5);
  }
  return geometry;
}

/** The silver sticker on the side of the case. */
function labelTexture(kit: Kit): CanvasTexture {
  return kit.texture("servo-label", 512, 310, (ctx, w, h) => {
    const foil = ctx.createLinearGradient(0, 0, w, h);
    foil.addColorStop(0, "#d3d6da");
    foil.addColorStop(0.45, "#eef0f2");
    foil.addColorStop(1, "#c9cdd2");
    ctx.fillStyle = foil;
    ctx.fillRect(0, 0, w, h);
    // The fine lines of brushed foil.
    const rand = seeded(11);
    for (let y = 0; y < h; y++) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(255,255,255,0.10)" : "rgba(60,70,80,0.07)";
      ctx.fillRect(0, y, w, 1);
    }
    const ink = "#173a9c";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = ink;
    ctx.font = "italic 900 62px Arial, Helvetica, sans-serif";
    ctx.fillText("Tower Pro", w / 2, 84);
    ctx.fillRect(40, 102, w - 80, 4);
    ctx.fillStyle = "#15171c";
    ctx.font = "900 112px Arial, Helvetica, sans-serif";
    ctx.fillText("SG90", w / 2, 208);
    ctx.fillStyle = ink;
    ctx.font = "700 40px Arial, Helvetica, sans-serif";
    ctx.fillText("Micro Servo 9g", w / 2, 268);
  });
}

/** Moulded plastic is never evenly shiny: soft patches that break up the highlight. */
function grainTexture(kit: Kit): CanvasTexture {
  const texture = kit.texture(
    "servo-grain",
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = "rgb(128,128,128)";
      ctx.fillRect(0, 0, w, h);
      const rand = seeded(5);
      for (let i = 0; i < 70; i++) {
        const [x, y, r] = [rand() * w, rand() * h, 8 + rand() * 26];
        const tone = rand() > 0.5 ? "215,215,215" : "60,60,60";
        const blot = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        blot.addColorStop(0, `rgba(${tone},0.3)`);
        blot.addColorStop(1, `rgba(${tone},0)`);
        ctx.fillStyle = blot;
        // Drawn again past every edge, so the texture repeats without a line.
        for (const dx of [-w, 0, w]) {
          for (const dy of [-h, 0, h]) {
            ctx.save();
            ctx.translate(x + dx, y + dy);
            ctx.fillRect(-r, -r, r * 2, r * 2);
            ctx.restore();
          }
        }
      }
    },
    false,
  );
  texture.wrapS = texture.wrapT = RepeatWrapping;
  // The case's UVs are in canvas units: one copy of the texture every 12 mm.
  texture.repeat.set(1 / mm(12), 1 / mm(12));
  return texture;
}

export const buildServo: ModelBuilder = (kit, spec) => {
  const hi = kit.tier === "high";
  const { layout } = spec;
  const group = new Group();
  const pinAt = (id: string, fallback: number) => layout.pins[id]?.[1] ?? fallback;
  // The connector's holes, in the cable's order: brown, red, orange.
  const pinZ = [pinAt("GND", 50), pinAt("V+", 59.5), pinAt("SIG", 69)];
  const plugZ = (Math.min(...pinZ) + Math.max(...pinZ)) / 2;

  const add = (geometry: BufferGeometry, material: Material, parent: Group = group) => {
    const mesh = kit.mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  };

  // The case. On a good screen it is a little see-through, like the real one: its front is
  // blended over what is inside, and its inside faces are drawn solid so nothing behind the
  // servo shows through. (materials.ts has no see-through moulded plastic, so this one is made
  // here.)
  const shape = kit.share("servo-case", () => caseGeometry(hi));
  add(
    shape,
    hi
      ? kit.std("servo-shell", {
          color: BLUE,
          roughness: 0.52,
          roughnessMap: grainTexture(kit),
          transparent: true,
          opacity: 0.84,
        })
      : absGlossy(kit, BLUE),
  );
  if (hi) {
    const inside = add(
      shape,
      kit.std("servo-inside", { color: "#0c3aa6", roughness: 0.7, side: BackSide }),
    );
    // Light gets in through the plastic, so the inside is not in the case's own shadow.
    inside.castShadow = inside.receiveShadow = false;
  }

  // The horn's UVs are in canvas units, so the nylon's grain repeats every 38 units.
  const whitePlastic = nylon(kit, "#f1f0ea", 1 / 38);
  const metal = steel(kit);
  const white = add(
    kit.share("servo-white", () => whiteGeometry(hi)),
    whitePlastic,
  );
  const still = add(
    kit.share("servo-metal", () => metalGeometry(hi, pinZ)),
    metal,
  );
  white.receiveShadow = still.receiveShadow = false;
  // One draw for the cable and the small dark and coloured pieces: the colours are in the shape.
  add(
    kit.share("servo-painted", () => paintedGeometry(hi, pinZ)),
    kit.std("servo-painted", { vertexColors: true, roughness: 0.42 }),
  );

  // The horn is its own group on the shaft's axis, so it can be turned when servos move.
  const horn = new Group();
  horn.position.set(SX, 0, SZ);
  horn.rotation.y = HORN_ANGLE;
  add(
    kit.share("servo-horn", () => hornGeometry(hi)),
    whitePlastic,
    horn,
  );
  add(
    kit.share("servo-screw", () => screwGeometry(hi)),
    metal,
    horn,
  );
  const cross = add(kit.share("servo-cross", crossGeometry), rubber(kit, BLACK), horn);
  cross.castShadow = false;
  group.add(horn);

  // A foil sticker: half metal, so the print stays readable from every side.
  const label = add(
    kit.share("servo-label-shape", () => labelGeometry(hi)),
    kit.std("servo-label", { map: labelTexture(kit), roughness: 0.36, metalness: 0.5 }),
  );
  label.position.set(CX + 3, (Y_SEAM_LOW + Y_SEAM_HIGH) / 2, SZ + BODY_W / 2 + 0.2);
  label.castShadow = false;

  // The connector: jumper wires push into its three holes from the left. The same plastic as
  // a jumper wire's own plug (wires.ts), so the two look like one family.
  const plug = add(
    kit.box(PLUG_L, PLUG_T, Math.max(...pinZ) - Math.min(...pinZ) + PITCH, 0.8),
    kit.std("servo-plug", { color: BLACK_PLASTIC, roughness: 0.46 }),
  );
  plug.position.set(PLUG_L / 2, PLUG_Y, plugZ);

  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [px, pz]] of Object.entries(layout.pins)) {
    sockets[pin] = [{ at: new Vector3(px, PLUG_Y, pz), dir: new Vector3(-1, 0, 0) }];
  }

  return { group, sockets, height: HUB_Y1 + 1 };
};
