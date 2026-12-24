// A 12 mm tactile push button (the kind in the drawing: 12 × 12 mm body, round green plunger).
//
// The drawing shows its four legs bent out flat, so that is how it lies here: the black moulded
// base rests on the desk and the legs leave its sides 1.3 mm up, each with the small bow that
// holds the real part in a circuit board. A jumper plug fits under a leg at that height.
// Only the two left legs are pins in the lab (`layout.pins`); the right pair is the same metal
// inside the real switch, so it is drawn but takes no wire.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - ExtrudeGeometry(shape, { depth, bevelEnabled, bevelThickness, bevelSize, bevelSegments,
//   curveSegments }) is not indexed, has position, uv and (flat) normal, lies in the shape's x/y
//   and grows along +z; the bevel adds `bevelSize` around the outline and `bevelThickness` at
//   both ends. Holes in `shape.holes` must wind the other way from the outline
//   (src/geometries/ExtrudeGeometry.js, src/extras/core/Shape.js).
// - Path.absarc(x, y, radius, start, end, clockwise) (src/extras/core/Path.js).
// - LatheGeometry(points, segments) turns Vector2(radius, height) points around the Y axis; a
//   normal is the average of the two profile segments that meet at a point, so a point given
//   twice makes a crisp edge. It is indexed (src/geometries/LatheGeometry.js).
// - mergeGeometries(geometries) needs all of them indexed or none, with the same attributes,
//   and returns null when they do not match (examples/jsm/utils/BufferGeometryUtils.js).
//   RoundedBoxGeometry is not indexed (examples/jsm/geometries/RoundedBoxGeometry.js); sphere,
//   cylinder and lathe are, so everything goes through toNonIndexed() first
//   (src/core/BufferGeometry.js).
import {
  type BufferGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  type Material,
  Path,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Kit, MM } from "../kit";
import { absGlossy, absMatte, steel, tin } from "../materials";
import type { ModelBuilder, Socket } from "./types";

/** The moulded base: 12 × 12 mm, 3.4 mm tall. */
const BODY = 12 * MM;
const HALF = BODY / 2;
const BASE_H = 3.4 * MM;
/** The steel cover: 0.3 mm sheet, a little smaller than the base, with a hole for the plunger. */
const PLATE_T = 0.3 * MM;
const PLATE_HALF = 5.7 * MM;
const HOLE_R = 3.95 * MM;
const PLATE_TOP = BASE_H + PLATE_T;
/** The legs: 0.3 mm strip, 1 mm wide, leaving the base 1.3 mm above the desk. */
const LEG_T = 0.3 * MM;
const LEG_W = 1.0 * MM;
const LEG_Y = 1.3 * MM;
/** The plunger's green, from the drawing. */
const PLUNGER = "#0b7a26";
/** The plunger's top is 5.3 mm above the desk. */
const HEIGHT = 5.3 * MM;

/** Join pieces that share a material into one shape, so they cost one draw call. */
export function merged(pieces: BufferGeometry[]): BufferGeometry {
  const flat = pieces.map((g) => (g.index ? g.toNonIndexed() : g));
  return mergeGeometries(flat) ?? flat[0]!;
}

/**
 * A bent strip of sheet metal seen from the side: `line` is its centre line (x along, y up),
 * `t` its thickness. Corners are mitred so the strip keeps its thickness through a bend.
 */
export function strip(line: [number, number][], t: number): Shape {
  const top: Vector2[] = [];
  const bottom: Vector2[] = [];
  line.forEach(([x, y], i) => {
    const [px, py] = line[i - 1] ?? [x, y];
    const [nx, ny] = line[i + 1] ?? [x, y];
    // Normals of the piece before and the piece after this point.
    const before = new Vector2(-(y - py), x - px).normalize();
    const after = new Vector2(-(ny - y), nx - x).normalize();
    const mid = before.clone().add(after).normalize();
    const reach = t / 2 / Math.max(0.5, mid.dot(i === 0 ? after : before));
    top.push(new Vector2(x + mid.x * reach, y + mid.y * reach));
    bottom.push(new Vector2(x - mid.x * reach, y - mid.y * reach));
  });
  return new Shape([...top, ...bottom.reverse()]);
}

/** The black base with the four melted pegs that hold the cover down. */
function baseGeometry(kit: Kit): BufferGeometry {
  const high = kit.tier === "high";
  const box = new RoundedBoxGeometry(BODY, BASE_H, BODY, high ? 3 : 1, 0.3 * MM);
  box.translate(0, BASE_H / 2, 0);
  const pieces: BufferGeometry[] = [box];
  const at = 4.23 * MM;
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    // A peg pushed through the plate and melted flat: a low dome.
    const peg = new SphereGeometry(0.55 * MM, high ? 14 : 8, high ? 8 : 4);
    peg.scale(1, 0.45, 1).translate(sx * at, PLATE_TOP, sz * at);
    pieces.push(peg);
  }
  return merged(pieces);
}

/** The stamped cover plate, with a tab folded down over the middle of each side. */
function plateGeometry(kit: Kit): BufferGeometry {
  const high = kit.tier === "high";
  const bevel = 0.08 * MM;
  const half = PLATE_HALF - bevel;
  const r = 0.5 * MM;
  const outline = new Shape();
  outline.moveTo(-half + r, -half);
  outline.lineTo(half - r, -half);
  outline.absarc(half - r, -half + r, r, -Math.PI / 2, 0, false);
  outline.lineTo(half, half - r);
  outline.absarc(half - r, half - r, r, 0, Math.PI / 2, false);
  outline.lineTo(-half + r, half);
  outline.absarc(-half + r, half - r, r, Math.PI / 2, Math.PI, false);
  outline.lineTo(-half, -half + r);
  outline.absarc(-half + r, -half + r, r, Math.PI, Math.PI * 1.5, false);
  const hole = new Path();
  hole.absarc(0, 0, HOLE_R + bevel, 0, Math.PI * 2, true);
  outline.holes.push(hole);
  const plate = new ExtrudeGeometry(outline, {
    depth: PLATE_T - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
    curveSegments: high ? 28 : 10,
  });
  plate.rotateX(-Math.PI / 2).translate(0, BASE_H + bevel, 0);

  // A tab: out past the base's side, then folded 1.8 mm down it.
  const mid = BASE_H + PLATE_T / 2;
  const out = HALF + PLATE_T / 2 + 0.15;
  const width = 3 * MM;
  const tab = new ExtrudeGeometry(
    strip(
      [
        [PLATE_HALF - 0.4, mid],
        [out, mid],
        [out, mid - 1.8 * MM],
      ],
      PLATE_T,
    ),
    { depth: width, bevelEnabled: false },
  );
  tab.translate(0, 0, -width / 2);
  const pieces: BufferGeometry[] = [plate];
  for (let i = 0; i < 4; i++) pieces.push(tab.clone().rotateY((i * Math.PI) / 2));
  return merged(pieces);
}

/** The round plunger: a sloped collar inside the plate's hole, then the flat top you press. */
function plungerGeometry(kit: Kit): BufferGeometry {
  const collar = 3.75 * MM;
  const top = 2.9 * MM;
  const edge = 0.25 * MM;
  const y0 = BASE_H - 0.5;
  const shoulder = PLATE_TOP + 0.7 * MM;
  const profile: [number, number][] = [
    [collar, y0],
    [collar, PLATE_TOP + 0.15 * MM],
    [collar - 0.12 * MM, PLATE_TOP + 0.3 * MM],
    [top + 0.25 * MM, shoulder - 0.08 * MM],
    [top, shoulder + 0.1 * MM],
    [top, HEIGHT - edge],
    [top - edge * 0.3, HEIGHT - edge * 0.3],
    [top - edge, HEIGHT],
    [top - edge, HEIGHT],
    [0, HEIGHT - 0.06 * MM],
  ];
  return new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    kit.tier === "high" ? 48 : 18,
  );
}

/**
 * One leg, pointing along +x from the side of the base (x = 0) to its tip at x = `reach`:
 * a wide shoulder where it leaves the plastic, then the narrow strip with its bow.
 */
function legGeometry(reach: number): BufferGeometry {
  const bow = Math.min(0.42 * MM, LEG_Y - LEG_T / 2 - 0.2);
  const a = reach * 0.3;
  const b = reach * 0.72;
  const line: [number, number][] = [
    [0.3 * MM, LEG_Y],
    [a, LEG_Y],
    [a + (b - a) * 0.22, LEG_Y - bow * 0.55],
    [(a + b) / 2, LEG_Y - bow],
    [b - (b - a) * 0.22, LEG_Y - bow * 0.55],
    [b, LEG_Y],
    [reach, LEG_Y],
  ];
  const bevel = 0.12;
  const narrow = new ExtrudeGeometry(strip(line, LEG_T - bevel * 2), {
    depth: LEG_W - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 1,
  });
  narrow.translate(0, 0, -LEG_W / 2 + bevel);
  const shoulder = new RoundedBoxGeometry(0.9 * MM, LEG_T, 1.93 * MM, 1, 0.12);
  shoulder.translate(0.05 * MM, LEG_Y, 0);
  return merged([narrow, shoulder]);
}

export const buildButton: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const group = new Group();
  const cx = layout.w / 2;
  const cz = layout.h / 2;
  const add = (geometry: BufferGeometry, material: Material) =>
    group.add(kit.mesh(geometry, material, cx, 0, cz));

  add(
    kit.share("button-base", () => baseGeometry(kit)),
    absMatte(kit),
  );
  add(
    kit.share("button-plate", () => plateGeometry(kit)),
    steel(kit),
  );
  add(
    kit.share("button-plunger", () => plungerGeometry(kit)),
    absGlossy(kit, PLUNGER),
  );

  // Legs: one at each pin on the pins' side, and the same pair mirrored on the other side.
  const sockets: Record<string, Socket[]> = {};
  const pins = Object.entries(layout.pins);
  const reach = Math.max(
    4,
    cx - HALF - Math.min(...pins.map(([, [x]]) => Math.min(x, layout.w - x))),
  );
  const rows = pins.map(([, [, z]]) => z - cz);
  add(
    kit.share(`button-legs:${reach}:${rows.join(":")}`, () => {
      const leg = legGeometry(reach);
      return merged(
        rows.flatMap((z) => [
          leg.clone().translate(HALF, 0, z),
          leg.clone().rotateY(Math.PI).translate(-HALF, 0, z),
        ]),
      );
    }),
    tin(kit),
  );
  for (const [pin, [px, pz]] of pins) {
    sockets[pin] = [{ at: new Vector3(px, LEG_Y, pz), dir: new Vector3(px < cx ? -1 : 1, 0, 0) }];
  }

  return { group, sockets, height: HEIGHT };
};
