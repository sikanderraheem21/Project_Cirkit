// The pieces every circuit board is built from: the board itself, headers, chips, small soldered
// parts and the print on them. A part's model puts these together; nothing here knows any part.
//
// Sizes are canvas units (`MM` to the millimetre, `PITCH` between pins), y is up. Everything is
// made once per kit and shared (`kit.share`), so a model that only uses these pieces owns
// nothing and has nothing to dispose. Repeated things (pins, legs, joints) are merged into one
// geometry: a 40-pin header is two draw calls.
//
// | Name                               | What it makes                                             | Origin (0, 0, 0) and facing                           |
// | ---------------------------------- | --------------------------------------------------------- | ----------------------------------------------------- |
// | `board(kit, opts)`                 | a 1.6 mm board: mask on top (with `art`), FR4 edge,       | the drawing's top-left corner, at the board's         |
// |                                    | rounded corners or an `outline`, `holes` with plated rings| underside. Top is y = BOARD_T. Runs to +x and +z      |
// | `boardArt(kit, key, w, d, colour,  | the print on a board: copper under the mask, pads, holes, | a picture for `board({ art })`; you draw in the       |
// |   paint)`                          | silkscreen text. Pads shine like metal on a good device   | board's own units, x right, z towards the student     |
// | `pinHeader(kit, n, opts)`          | male header: black strip, 0.64 mm square gold pins.       | pin 1 on the board's top. Straight: pins go up, the   |
// |                                    | `angled`, `rows: 2`, `skip` (missing pins), `finish`      | row runs to +x. Angled: the origin is under pin 1's   |
// |                                    | Returns `Pinned` (see below)                              | root, pins point to +z, the strip lies behind (-z)    |
// | `socketHeader(kit, n, opts)`       | female header 8.5 mm tall with square holes and contacts  | hole 1 on the board's top, the row runs to +x         |
// | `dip(kit, n, lines)`               | DIP chip: drafted body, end notch, pin-1 dot, print, legs | the middle of the chip on the board's top; long side  |
// |                                    |                                                           | along x, notch at -x, pin 1 at -x +z                  |
// | `smdChip(kit, opts)`               | SOIC / TSSOP / QFP body with gull-wing leads and print    | the middle of the chip on the board's top, as `dip`   |
// | `soic(kit, n, lines)`              | an SOIC-n (1.27 mm pitch) through `smdChip`               | as `dip`                                              |
// | `chipParts(kit, key, parts)`       | all the chip resistors and capacitors of a board in two   | the board's top-left corner on the board's top; each  |
// |                                    | draw calls, with solder fillets and resistor numbers      | part has its own x, z and `turn`                      |
// | `smdLed(kit, colour, size, lens)`  | a chip LED; pass your own `lens` material to light it     | its middle on the board's top, long side along x      |
// | `electrolytic(kit, opts)`          | an aluminium capacitor can: `smd` (on a black base) or    | its middle on the board's top                         |
// |                                    | radial with a sleeve and stripe                           |                                                       |
// | `crystal(kit, text)`               | an HC-49S crystal can with its etched frequency           | its middle on the board's top, long side along x      |
// | `tactButton(kit, opts)`            | a 6 mm push button; returns `{ object, plunger }`         | its middle on the board's top; legs leave at -x, +x   |
// | `screwTerminal(kit, n, opts)`      | a screw terminal block, 5.08 mm pitch. Returns `Pinned`   | way 1's middle on the board's top; the row runs to    |
// |                                    | with a socket at each wire entry                          | +x, wires enter from +z                               |
// | `trimmer(kit, opts)`               | a small square trimmer; returns `{ object, rotor }`       | its middle on the board's top                         |
// | `solderJoints(kit, points, opts)`  | a solder cone at every [x, z]; `down` for the underside   | the points' own origin, on the surface they sit on    |
// | `decal(kit, map, w, d)`            | a flat sticker or print lying on a surface                | its middle, facing up                                 |
// | `label(kit, key, w, h, paint)`     | a canvas texture you draw in the surface's own units      | (a texture) top-left, x right, y down                 |
// | `write(ctx, text, x, y, size, o)`  | prints one line of text on a canvas                       | (2D) the text's middle, or its edge with `align`      |
// | `block(kit, w, h, d, r)`           | a cheap box with rounded corners and softened edges       | the middle of its underside                           |
// | `loft(rings, opts)`                | a solid through a stack of outlines (the body of nearly   | the rings' own coordinates. The top face is material  |
// |                                    | everything here). `roundRect`, `circle` make outlines     | group 1, with UVs 0 to 1 for a print                  |
// | `fuse(parts, scrap)`               | merges geometries (each with an optional matrix) into one | as given                                              |
// | `place(x, y, z, ry, rx, rz)`       | a matrix for `fuse` and for stamping copies               |                                                       |
//
// `Pinned` is `{ object, pins, sockets() }`: put `object` where it goes (position, rotation), add
// it to your group, then call `sockets()` for the `Socket`s in your part's own space, in pin order.
//
// A board resting on a desk stands on the solder tails under it: lift it by `TAIL` (1.2 mm).
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - ExtrudeGeometry is not indexed. It adds the lids first as material group 0, the bottom lid's
//   triangles before the top lid's, then the walls as group 1. A lid's UVs are the shape's own x
//   and y; a wall's are (x or y, 1 - z). With a bevel the lids sit at the outline moved by
//   `bevelOffset` and the walls at `bevelOffset + bevelSize`, and the solid is `depth` plus two
//   `bevelThickness` long, so `bevelOffset = -bevelSize` keeps the outline true and widens the
//   mouth of every hole. It turns an outline the right way round itself, but its holes only
//   when it had to turn the outline: see `trace` (src/geometries/ExtrudeGeometry.js).
// - LatheGeometry spins [radius, y] points around the y axis; a profile that climbs faces
//   outwards, one that runs inwards faces up; normals are smoothed along the profile
//   (src/geometries/LatheGeometry.js).
// - CircleGeometry's UVs run 0 to 1 across the circle (src/geometries/CircleGeometry.js).
// - mergeGeometries() needs every geometry indexed or none, with the same attributes, and gives
//   null when they differ (examples/jsm/utils/BufferGeometryUtils.js); `fuse` evens them out.
// - BufferGeometry.toNonIndexed() returns a new geometry; applyMatrix4() also turns the normals
//   (src/core/BufferGeometry.js).
// - A mesh with one material draws the whole geometry and ignores its groups; with an array it
//   draws each group with the material of its index (src/renderers/WebGLRenderer.js).
// - `polygonOffset` pulls a flat print towards the camera so it does not flicker against the
//   surface under it (src/materials/Material.js).
import {
  BoxGeometry,
  BufferGeometry,
  type CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  type Material,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Quaternion,
  Shape,
  type Texture,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Kit, MM, PITCH } from "../kit";
import {
  absGlossy,
  absMatte,
  aluminium,
  type BoardSurface,
  BLACK_PLASTIC,
  epoxy,
  fr4,
  gold,
  ledEpoxy,
  nylon,
  pvc,
  solder,
  solderMask,
  steel,
  tin,
  withPrint,
} from "../materials";
import type { Socket } from "./types";

/** A board is 1.6 mm thick. */
export const BOARD_T = 1.6 * MM;
/** How far a soldered leg sticks out under a board: what the board stands on. */
export const TAIL = 1.2 * MM;
/** A male header's plastic strip is one pitch tall; a pin stands 6.1 mm above it. */
export const PIN_ABOVE = 6.1 * MM;
/** A female header is 8.5 mm tall. */
export const SOCKET_H = 8.5 * MM;

const mm = (n: number) => n * MM;
const ONE = new Vector3(1, 1, 1);

// ---------------------------------------------------------------------------------------------
// Geometry tools

/** A closed outline seen from above: [x, z] points. */
export type Outline = readonly (readonly [number, number])[];
/** One slice of a solid: an outline at a height. */
export type Ring = { y: number; pts: Outline };

/**
 * A rectangle with rounded corners, centred on the origin, `inset` smaller all round. Always
 * 4 × (seg + 1) points, so rings of different sizes can be joined by `loft`.
 */
export function roundRect(w: number, d: number, r = 0, seg = 3, inset = 0): [number, number][] {
  const hx = Math.max(0.001, w / 2 - inset);
  const hz = Math.max(0.001, d / 2 - inset);
  const rr = Math.max(0, Math.min(r - inset, hx, hz));
  const pts: [number, number][] = [];
  const corners: [number, number][] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  corners.forEach(([sx, sz], c) => {
    for (let i = 0; i <= seg; i++) {
      const a = ((c + (seg ? i / seg : 0.5)) * Math.PI) / 2;
      pts.push([sx * (hx - rr) + rr * Math.cos(a), sz * (hz - rr) + rr * Math.sin(a)]);
    }
  });
  return pts;
}

/** A circle of `n` points, centred on the origin. */
export function circle(r: number, n = 24): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [r * Math.cos(a), r * Math.sin(a)] as [number, number];
  });
}

const area = (pts: Outline) => {
  let sum = 0;
  pts.forEach(([x, z], i) => {
    const [nx, nz] = pts[(i + 1) % pts.length] ?? [0, 0];
    sum += x * nz - nx * z;
  });
  return sum / 2;
};

/** Wall UVs repeat every 10 mm, so a grain with `tile` 1 has the same scale on every loft. */
const UV_UNIT = 10 * MM;

/**
 * A solid through a stack of outlines, bottom to top: the way to make a body with a draft, a
 * chamfer, a flange or a rounded top. Every ring needs the same number of points. Walls are
 * smooth around the outline and crisp between rings (`flat` makes every face crisp). The bottom
 * and the walls are material group 0; the top face is group 1 with UVs 0 to 1 across it (u along
 * x, v = 1 at the far side), ready for `withPrint`. With a single material the groups do nothing.
 */
export function loft(
  rings: readonly Ring[],
  opts: { flat?: boolean; top?: boolean; bottom?: boolean } = {},
): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const geometry = new BufferGeometry();
  const first = rings[0];
  const last = rings[rings.length - 1];
  if (!first || !last) return geometry;
  const n = first.pts.length;
  const biggest = rings.reduce((a, b) => (Math.abs(area(b.pts)) > Math.abs(area(a.pts)) ? b : a));
  // Which way round the outlines go decides which side of a wall is outside.
  const sign = area(biggest.pts) >= 0 ? 1 : -1;
  const at = (ring: Ring, i: number): readonly [number, number] =>
    ring.pts[((i % n) + n) % n] ?? [0, 0];
  const point = (ring: Ring, i: number) => {
    const [x, z] = at(ring, i);
    return new Vector3(x, ring.y, z);
  };

  const ab = new Vector3();
  const ac = new Vector3();
  const face = new Vector3();
  const tri = (
    p: [Vector3, Vector3, Vector3],
    nrm: [Vector3, Vector3, Vector3],
    t: [number, number][],
    flat: boolean,
  ) => {
    face.crossVectors(ab.subVectors(p[1], p[0]), ac.subVectors(p[2], p[0]));
    if (face.lengthSq() < 1e-10) return;
    // Counter-clockwise seen from outside, whichever way the outline was given.
    const swap = face.dot(nrm[0]) + face.dot(nrm[1]) + face.dot(nrm[2]) < 0;
    if (swap) face.negate();
    face.normalize();
    for (const i of swap ? [0, 2, 1] : [0, 1, 2]) {
      const v = p[i] ?? p[0];
      const vn = flat ? face : (nrm[i] ?? face);
      const vt = t[i] ?? [0, 0];
      pos.push(v.x, v.y, v.z);
      nor.push(vn.x, vn.y, vn.z);
      uv.push(vt[0], vt[1]);
    }
  };

  // Bottom
  const down = new Vector3(0, -1, 0);
  if (opts.bottom !== false) {
    const c = centre(first);
    for (let i = 0; i < n; i++) {
      tri(
        [c, point(first, i), point(first, i + 1)],
        [down, down, down],
        [
          [0, 0],
          [0, 0],
          [0, 0],
        ],
        false,
      );
    }
  }

  // Walls
  let v0 = 0;
  for (let k = 0; k + 1 < rings.length; k++) {
    const a = rings[k];
    const b = rings[k + 1];
    if (!a || !b) continue;
    const normals: Vector3[] = [];
    const along: number[] = [0];
    let rise = 0;
    for (let i = 0; i < n; i++) {
      let tx = at(a, i + 1)[0] - at(a, i - 1)[0];
      let tz = at(a, i + 1)[1] - at(a, i - 1)[1];
      if (Math.hypot(tx, tz) < 1e-6) {
        tx = at(b, i + 1)[0] - at(b, i - 1)[0];
        tz = at(b, i + 1)[1] - at(b, i - 1)[1];
      }
      const slope = point(b, i).sub(point(a, i));
      rise = Math.max(rise, slope.length());
      const normal = slope.cross(new Vector3(tx, 0, tz)).multiplyScalar(sign);
      normals.push(normal.lengthSq() < 1e-12 ? new Vector3(0, 1, 0) : normal.normalize());
      const [x0, z0] = at(a, i);
      const [x1, z1] = at(a, i + 1);
      along.push((along[i] ?? 0) + Math.hypot(x1 - x0, z1 - z0) / UV_UNIT);
    }
    const v1 = v0 + rise / UV_UNIT;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [a0, a1, b0, b1] = [point(a, i), point(a, j), point(b, i), point(b, j)];
      const [n0, n1] = [normals[i] ?? face, normals[j] ?? face];
      const [u0, u1] = [along[i] ?? 0, along[i + 1] ?? 0];
      tri(
        [a0, a1, b1],
        [n0, n1, n1],
        [
          [u0, v0],
          [u1, v0],
          [u1, v1],
        ],
        opts.flat === true,
      );
      tri(
        [a0, b1, b0],
        [n0, n1, n0],
        [
          [u0, v0],
          [u1, v1],
          [u0, v1],
        ],
        opts.flat === true,
      );
    }
    v0 = v1;
  }
  const sides = pos.length / 3;

  // Top, with UVs that fit a print to it.
  if (opts.top !== false) {
    const up = new Vector3(0, 1, 0);
    const xs = last.pts.map((p) => p[0]);
    const zs = last.pts.map((p) => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const fit = (p: Vector3): [number, number] => [
      (p.x - x0) / Math.max(1e-6, x1 - x0),
      1 - (p.z - z0) / Math.max(1e-6, z1 - z0),
    ];
    const c = centre(last);
    for (let i = 0; i < n; i++) {
      const [p1, p2] = [point(last, i), point(last, i + 1)];
      tri([c, p1, p2], [up, up, up], [fit(c), fit(p1), fit(p2)], false);
    }
  }

  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.addGroup(0, sides, 0);
  geometry.addGroup(sides, pos.length / 3 - sides, 1);
  return geometry;
}

function centre(ring: Ring): Vector3 {
  const c = new Vector3(0, ring.y, 0);
  for (const [x, z] of ring.pts) {
    c.x += x / ring.pts.length;
    c.z += z / ring.pts.length;
  }
  return c;
}

/** A matrix that puts something at a place, turned about y first (then x, then z). */
export function place(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): Matrix4 {
  return new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromEuler(new Euler(rx, ry, rz, "YXZ")),
    ONE,
  );
}

/** A copy with only what every geometry has (position, normal, uv), not indexed, moved by `m`. */
function bare(source: BufferGeometry, m?: Matrix4): BufferGeometry {
  const out = source.index ? source.toNonIndexed() : source.clone();
  for (const name of Object.keys(out.attributes)) {
    if (name !== "position" && name !== "normal" && name !== "uv") out.deleteAttribute(name);
  }
  if (!out.getAttribute("uv")) {
    const count = out.getAttribute("position").count;
    out.setAttribute("uv", new Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  out.clearGroups();
  if (m) out.applyMatrix4(m);
  return out;
}

/**
 * Many geometries as one, each with an optional matrix: one draw call for all the pins of a
 * header. The inputs are left alone unless `scrap` is true, which frees them (for geometries
 * made only to be merged). Never scrap something that came from `kit.box`, `kit.cyl` or `block`.
 */
export function fuse(
  parts: readonly (BufferGeometry | readonly [BufferGeometry, Matrix4])[],
  scrap = false,
): BufferGeometry {
  const ready = parts.map((p) => (p instanceof BufferGeometry ? bare(p) : bare(p[0], p[1])));
  const merged = ready.length ? mergeGeometries(ready) : null;
  for (const g of ready) g.dispose();
  if (scrap) {
    for (const p of new Set(parts.map((p) => (p instanceof BufferGeometry ? p : p[0])))) {
      p.dispose();
    }
  }
  return merged ?? new BufferGeometry();
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A cheap box standing on y = 0, centred in x and z, with its upright corners rounded by `r`
 * and its top and bottom edges softened. About 130 triangles, against 590 for `kit.box`: use it
 * for anything small or repeated.
 */
export function block(kit: Kit, w: number, h: number, d: number, r = 1): BufferGeometry {
  const seg = kit.tier === "high" ? 3 : 1;
  const c = Math.min(r, h / 3, 0.9);
  return kit.share(`block:${round2(w)}:${round2(h)}:${round2(d)}:${round2(r)}`, () =>
    loft([
      { y: 0, pts: roundRect(w, d, r, seg, c * 0.6) },
      { y: c * 0.6, pts: roundRect(w, d, r, seg) },
      { y: h - c, pts: roundRect(w, d, r, seg) },
      { y: h - c * 0.3, pts: roundRect(w, d, r, seg, c * 0.3) },
      { y: h, pts: roundRect(w, d, r, seg, c) },
    ]),
  );
}

/**
 * A shape (drawn as x and minus z) pulled up from y = 0 to `h`, its edges chamfered by `bevel`.
 * Its UVs are scaled to repeat every 10 mm like a loft's, unless `rawUv` keeps them in units.
 */
function extrudeUp(shape: Shape, h: number, bevel = 0, rawUv = false): ExtrudeGeometry {
  const b = Math.min(bevel, h / 2 - 0.01);
  const geometry = new ExtrudeGeometry(
    shape,
    b > 0
      ? {
          depth: h - 2 * b,
          bevelEnabled: true,
          bevelThickness: b,
          bevelSize: b,
          bevelOffset: -b,
          bevelSegments: 1,
        }
      : { depth: h, bevelEnabled: false },
  );
  if (!rawUv) {
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / UV_UNIT, uv.getY(i) / UV_UNIT);
  }
  return geometry.rotateX(-Math.PI / 2).translate(0, b, 0);
}

/** Straight lines through [x, z] points, as a shape or a hole (which are drawn as x, minus z). */
function trace<T extends Path>(path: T, pts: Outline): T {
  // No point twice in a row: a zero-length side breaks the bevel.
  const clean = pts.filter(([x, z], i) => {
    const [px, pz] = pts[(i + pts.length - 1) % pts.length] ?? [NaN, NaN];
    return Math.hypot(x - px, z - pz) > 1e-4;
  });
  // ExtrudeGeometry turns holes the right way round only when it also has to turn the outline
  // (it looks at the holes inside `if ( reverse )`, src/geometries/ExtrudeGeometry.js, read
  // 2026-12-25). An outline that is already clockwise leaves its holes as they came: walls facing
  // into the plastic, culled, so a header's holes looked see-through. So every outline goes in
  // anticlockwise and three.js sorts out the rest.
  if (path instanceof Shape) {
    let twice = 0;
    clean.forEach(([x, z], i) => {
      const [nx, nz] = clean[(i + 1) % clean.length] ?? [x, z];
      twice += x * -nz - nx * -z;
    });
    if (twice < 0) clean.reverse();
  }
  clean.forEach(([x, z], i) => (i ? path.lineTo(x, -z) : path.moveTo(x, -z)));
  path.closePath();
  return path;
}

const shifted = (pts: Outline, dx: number, dz: number): [number, number][] =>
  pts.map(([x, z]) => [x + dx, z + dz]);

/** A mesh for a small still piece. Tiny things take shadows but do not cast them. */
function solid(geometry: BufferGeometry, material: Material | Material[], cast = true): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------------------------
// Print: labels, silkscreen, the picture on a board

export type WriteOptions = {
  /** Where x is on the line: its middle (default) or an end. */
  align?: CanvasTextAlign;
  /** Turn the line, in radians, clockwise on the canvas. */
  turn?: number;
  colour?: string;
  /** CSS font weight. Default 600: thin strokes vanish at this size. */
  weight?: number;
};

/** One line of text, `size` tall, with its middle at (x, y). Works in any canvas scale. */
export function write(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  opts: WriteOptions = {},
) {
  ctx.save();
  ctx.translate(x, y);
  if (opts.turn) ctx.rotate(opts.turn);
  // A big font scaled down: browsers refuse to draw very small font sizes sharply.
  ctx.scale(size / 40, size / 40);
  ctx.font = `${opts.weight ?? 600} 40px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.textAlign = opts.align ?? "center";
  ctx.textBaseline = "middle";
  if (opts.colour) ctx.fillStyle = opts.colour;
  ctx.fillText(text, 0, 2);
  ctx.restore();
}

/**
 * A texture you draw in the surface's own units: `w` by `h` is the size of the face it goes on,
 * (0, 0) its far-left corner. No `background` leaves it see-through (for `decal`).
 */
export function label(
  kit: Kit,
  key: string,
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  background?: string,
): CanvasTexture {
  const [most, cap] = kit.tier === "high" ? [10, 1024] : [5, 512];
  const k = Math.min(most, cap / Math.max(w, h));
  const pw = Math.max(4, Math.round(w * k));
  const ph = Math.max(4, Math.round(h * k));
  return kit.texture(`label:${key}`, pw, ph, (ctx) => {
    ctx.scale(pw / w, ph / h);
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
    }
    paint(ctx, w, h);
  });
}

/**
 * A flat print lying on a surface: a sticker, a logo, a marking on a case. Lay it a hair above
 * the surface (0.1 is enough). Its texture is usually a `label` with no background.
 */
export function decal(kit: Kit, map: Texture, w: number, d: number): Mesh {
  const geometry = kit.share(`decal:${round2(w)}:${round2(d)}`, () =>
    new PlaneGeometry(w, d).rotateX(-Math.PI / 2),
  );
  const material = kit.std(`decal:${map.uuid}`, {
    map,
    transparent: true,
    depthWrite: false,
    roughness: 0.7,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

export type PadFinish = "tin" | "gold";

/** What `boardArt` hands you to draw a board with. All sizes are the board's own units. */
export type BoardPainter = {
  /** Copper under the mask (a ground fill): a lighter rectangle from its top-left corner. */
  copper(x: number, z: number, w: number, d: number, r?: number): void;
  /** A copper track under the mask, through [x, z] points. */
  track(points: Outline, width?: number): void;
  /** A bare rectangular pad (for a chip's leg or a chip part), by its middle. */
  pad(x: number, z: number, w: number, d: number, finish?: PadFinish, r?: number): void;
  /** A round pad with a drilled hole (for a pin or a leg), by its middle. */
  ringPad(x: number, z: number, r: number, hole: number, finish?: PadFinish): void;
  /** A via: a small covered hole that takes a track to the other side. */
  via(x: number, z: number, r?: number): void;
  /** Silkscreen text, by its middle. */
  text(text: string, x: number, z: number, size: number, opts?: WriteOptions): void;
  /** A silkscreen line. */
  line(x0: number, z0: number, x1: number, z1: number, width?: number): void;
  /** A silkscreen outline of a rectangle, from its top-left corner. */
  frame(x: number, z: number, w: number, d: number, width?: number, r?: number): void;
  /** A filled silkscreen rectangle, from its top-left corner (a white patch to write on). */
  patch(x: number, z: number, w: number, d: number, r?: number): void;
  /** A filled silkscreen dot. */
  dot(x: number, z: number, r: number): void;
  /** Anything else, on the colour picture only. The canvas is already in board units. */
  draw(fn: (ctx: CanvasRenderingContext2D) => void): void;
};

// What each kind of spot is like, as [height, roughness, metal] from 0 to 255: the red, green
// and blue of the surface picture (see `solderMask` in materials.ts).
type Spot = readonly [number, number, number];
const SPOT_MASK: Spot = [96, 112, 0];
const SPOT_COPPER: Spot = [150, 104, 0];
const SPOT_TIN: Spot = [128, 74, 255];
const SPOT_GOLD: Spot = [128, 60, 255];
const SPOT_HOLE: Spot = [0, 255, 0];
const SPOT_SILK: Spot = [190, 228, 0];
const PAD_COLOUR: Record<PadFinish, string> = { tin: "#d3d5d7", gold: "#e3b85c" };
const SILK = "#f0f0ea";
const DRILLED = "#141413";

function painter(ctx: CanvasRenderingContext2D, colour: string, surface: boolean): BoardPainter {
  // Mask over copper is the same lacquer on a brighter ground.
  const overCopper = `#${new Color(colour).lerp(new Color("#ffffff"), 0.2).getHexString()}`;
  const ink = (style: string, spot: Spot) => {
    ctx.fillStyle = ctx.strokeStyle = surface ? `rgb(${spot[0]},${spot[1]},${spot[2]})` : style;
  };
  // Drawn by hand: older phones have no ctx.roundRect.
  const outline = (x: number, z: number, w: number, d: number, r: number) => {
    const c = Math.max(0, Math.min(r, w / 2, d / 2));
    ctx.beginPath();
    ctx.moveTo(x + c, z);
    ctx.arcTo(x + w, z, x + w, z + d, c);
    ctx.arcTo(x + w, z + d, x, z + d, c);
    ctx.arcTo(x, z + d, x, z, c);
    ctx.arcTo(x, z, x + w, z, c);
    ctx.closePath();
  };
  const rect = (x: number, z: number, w: number, d: number, r = 0) => {
    outline(x, z, w, d, r);
    ctx.fill();
  };
  const disc = (x: number, z: number, r: number) => {
    ctx.beginPath();
    ctx.arc(x, z, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const metal = (finish: PadFinish) =>
    ink(PAD_COLOUR[finish], finish === "gold" ? SPOT_GOLD : SPOT_TIN);
  const stroke = (width: number) => {
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.stroke();
  };
  ink(colour, SPOT_MASK);
  ctx.fillRect(-1, -1, 1e5, 1e5);
  return {
    copper(x, z, w, d, r = 0) {
      ink(overCopper, SPOT_COPPER);
      rect(x, z, w, d, r);
    },
    track(points, width = 1.1) {
      ink(overCopper, SPOT_COPPER);
      ctx.beginPath();
      points.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
      stroke(width);
    },
    pad(x, z, w, d, finish = "tin", r = 0.4) {
      metal(finish);
      rect(x - w / 2, z - d / 2, w, d, r);
    },
    ringPad(x, z, r, hole, finish = "tin") {
      metal(finish);
      disc(x, z, r);
      if (hole > 0) {
        ink(DRILLED, SPOT_HOLE);
        disc(x, z, hole);
      }
    },
    via(x, z, r = 1.1) {
      ink(overCopper, SPOT_COPPER);
      disc(x, z, r);
      ink(colour, SPOT_MASK);
      disc(x, z, r * 0.42);
    },
    text(text, x, z, size, opts = {}) {
      ink(opts.colour ?? SILK, SPOT_SILK);
      write(ctx, text, x, z, size, { ...opts, colour: undefined });
    },
    line(x0, z0, x1, z1, width = 0.6) {
      ink(SILK, SPOT_SILK);
      ctx.beginPath();
      ctx.moveTo(x0, z0);
      ctx.lineTo(x1, z1);
      stroke(width);
    },
    frame(x, z, w, d, width = 0.6, r = 0) {
      ink(SILK, SPOT_SILK);
      outline(x, z, w, d, r);
      stroke(width);
    },
    patch(x, z, w, d, r = 0) {
      ink(SILK, SPOT_SILK);
      rect(x, z, w, d, r);
    },
    dot(x, z, r) {
      ink(SILK, SPOT_SILK);
      disc(x, z, r);
    },
    draw(fn) {
      if (surface) return;
      ctx.save();
      fn(ctx);
      ctx.restore();
    },
  };
}

/**
 * The picture on a board `w` by `d`, as `{ map, surface }` for `board({ art })`. `colour` is the
 * solder mask (see `MASK` in materials.ts). `paint` is run once for the colours and, on a good
 * device, once more for the surface: it makes the pads metal and lifts tracks and print a little.
 * `key` must be different for every different picture (the part's slug).
 */
export function boardArt(
  kit: Kit,
  key: string,
  w: number,
  d: number,
  colour: string,
  paint: (p: BoardPainter) => void,
): BoardSurface {
  const rich = kit.tier === "high";
  const k = Math.min(rich ? 6 : 3, (rich ? 2048 : 1024) / Math.max(w, d));
  const size = (scale: number): [number, number] => [
    Math.max(4, Math.round(w * scale)),
    Math.max(4, Math.round(d * scale)),
  ];
  const run = (name: string, scale: number, surface: boolean) => {
    const [pw, ph] = size(scale);
    return kit.texture(
      `board-${name}:${key}`,
      pw,
      ph,
      (ctx) => {
        ctx.scale(pw / w, ph / d);
        paint(painter(ctx, colour, surface));
      },
      !surface,
    );
  };
  return { map: run("art", k, false), surface: rich ? run("surface", Math.min(k, 4), true) : null };
}

// ---------------------------------------------------------------------------------------------
// The board

export type BoardHole = {
  x: number;
  z: number;
  /** The hole's radius. */
  r: number;
  /** The outer radius of a plated ring around it. Leave out for a bare hole. */
  ring?: number;
  finish?: PadFinish;
};

export type BoardOptions = {
  /** Size in canvas units: usually the layout's `w` and `h`. */
  w: number;
  d: number;
  /** Corner radius. Default 1 mm. */
  radius?: number;
  /** A different shape: [x, z] points inside 0..w and 0..d (replaces the rounded rectangle). */
  outline?: Outline;
  /** Mask colour, for the underside and for a top with no art. Default the blue of modules. */
  colour?: string;
  /** The top's picture: from `boardArt`, or `{ map: kit.drawings.get(slug) }`. */
  art?: BoardSurface;
  holes?: readonly BoardHole[];
};

/**
 * A circuit board lying flat, its underside at y = 0 and its top at y = BOARD_T, from (0, 0) to
 * (w, d) like the part's drawing. Lift it (`position.y = TAIL`) so it stands on its solder tails.
 * The top's UVs are x / w and 1 - z / d: a drawing of the part lands where it should.
 */
export function board(kit: Kit, opts: BoardOptions): Group {
  const { w, d } = opts;
  const rich = kit.tier === "high";
  const colour = opts.colour ?? "#163f8c";
  const holes = opts.holes ?? [];
  const radius = opts.radius ?? mm(1);
  const key = JSON.stringify([w, d, radius, opts.outline ?? 0, holes.map((h) => [h.x, h.z, h.r])]);
  const geometry = kit.share(`board:${key}`, () => {
    const shape = trace(
      new Shape(),
      opts.outline ?? shifted(roundRect(w, d, radius, rich ? 5 : 2), w / 2, d / 2),
    );
    for (const hole of holes) {
      shape.holes.push(trace(new Path(), shifted(circle(hole.r, rich ? 20 : 10), hole.x, hole.z)));
    }
    const made = extrudeUp(shape, BOARD_T, rich ? 0.22 : 0, true);
    // Split the lids: the top (drawn second) gets the picture, the bottom plain mask.
    const lids = made.groups[0];
    const walls = made.groups[1];
    if (lids && walls) {
      const half = lids.count / 2;
      const uv = made.getAttribute("uv");
      for (let i = lids.start + half; i < lids.start + lids.count; i++) {
        uv.setXY(i, uv.getX(i) / w, 1 + uv.getY(i) / d);
      }
      made.clearGroups();
      made.addGroup(lids.start + half, half, 0);
      made.addGroup(walls.start, walls.count, 1);
      made.addGroup(lids.start, half, 2);
    }
    return made;
  });
  const group = new Group();
  group.add(
    kit.mesh(geometry, [solderMask(kit, colour, opts.art), fr4(kit), solderMask(kit, colour)]),
  );

  // Plated holes: a ring on each face joined by a sleeve through the board.
  const e = 0.14;
  for (const finish of ["tin", "gold"] as const) {
    const plated = holes.filter((h) => h.ring && (h.finish ?? "tin") === finish);
    if (!plated.length) continue;
    const rings = kit.share(`board-rings:${finish}:${key}`, () =>
      fuse(
        plated.map((h) => [
          new LatheGeometry(
            [
              new Vector2(h.ring ?? h.r, BOARD_T + e * 0.4),
              new Vector2((h.ring ?? h.r) - e, BOARD_T + e),
              new Vector2(h.r + e, BOARD_T + e),
              new Vector2(h.r - e, BOARD_T - e),
              new Vector2(h.r - e, e),
              new Vector2(h.r + e, -e),
              new Vector2(h.ring ?? h.r, -e),
            ],
            rich ? 24 : 12,
          ),
          place(h.x, 0, h.z),
        ]),
        true,
      ),
    );
    group.add(solid(rings, finish === "gold" ? gold(kit) : tin(kit), false));
  }
  return group;
}

// ---------------------------------------------------------------------------------------------
// Solder

export type JointOptions = {
  /** Radius at the pad. Default 0.95 mm. */
  r?: number;
  /** Height up the pin. Default 0.9 mm. */
  h?: number;
  /** Radius at the tip, where the pin comes out. Default 0.4 mm. */
  tip?: number;
  /** Hang under the surface (the board's underside) instead of standing on it. */
  down?: boolean;
};

/**
 * A solder joint at every [x, z]: the little shiny cone that climbs a pin from its pad. One mesh
 * for all of them. They sit on y = 0 of the mesh, so put the mesh at the board's top (or, with
 * `down`, at its underside).
 */
export function solderJoints(kit: Kit, points: Outline, opts: JointOptions = {}): Mesh {
  const { r = mm(0.95), h = mm(0.9), tip = mm(0.4), down = false } = opts;
  const rich = kit.tier === "high";
  const key = `joints:${round2(r)}:${round2(h)}:${round2(tip)}:${down}:${rich}:${points
    .map(([x, z]) => `${round2(x)},${round2(z)}`)
    .join(";")}`;
  const geometry = kit.share(key, () => {
    const steps = rich ? 5 : 2;
    // A hollow curve: wide and flat at the pad, steep where it wets the pin.
    const profile = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return new Vector2(tip + (r - tip) * (1 - t) ** 2.4, h * t);
    });
    profile.push(new Vector2(0.01, h * 1.04));
    const cone = new LatheGeometry(profile, rich ? 12 : 6);
    if (down) cone.rotateX(Math.PI);
    return fuse(
      points.map(([x, z]) => [cone, place(x, 0, z)]),
      true,
    );
  });
  return solid(geometry, solder(kit), false);
}

// ---------------------------------------------------------------------------------------------
// Headers

/** Something with pins: place `object`, then ask for the sockets in your own space. */
export type Pinned = {
  object: Group;
  /** The sockets in `object`'s own space, in pin order. */
  pins: Socket[];
  /** The sockets where `object` is now, in its parent's space. Call after placing it. */
  sockets(): Socket[];
};

function pinned(object: Group, pins: Socket[]): Pinned {
  return {
    object,
    pins,
    sockets() {
      object.updateMatrix();
      return pins.map((pin) => ({
        at: pin.at.clone().applyMatrix4(object.matrix),
        dir: pin.dir.clone().transformDirection(object.matrix),
      }));
    },
  };
}

export type HeaderOptions = {
  /** A right-angle header: the pins lie flat and point to +z. */
  angled?: boolean;
  /** Two rows (a 2 × n block, like the Uno's ICSP header). Pins are listed row by row. */
  rows?: 1 | 2;
  /** Places with no pin (0 is the first). The plastic is still there. */
  skip?: readonly number[];
  /** Gold pins (default) or tin. */
  finish?: PadFinish;
  /** The strip's colour. Default black. */
  colour?: string;
  /** How far the pins go below the board's top. Default: through the board plus `TAIL`. */
  below?: number;
};

/** A square pin from y0 to y1 with pointed ends, standing on the y axis. */
function pinGeometry(y0: number, y1: number, half = mm(0.32)): BufferGeometry {
  const taper = mm(0.45);
  return loft(
    [
      { y: y0, pts: roundRect(half * 1.1, half * 1.1, 0, 0) },
      { y: y0 + taper, pts: roundRect(half * 2, half * 2, 0, 0) },
      { y: y1 - taper, pts: roundRect(half * 2, half * 2, 0, 0) },
      { y: y1, pts: roundRect(half * 1.1, half * 1.1, 0, 0) },
    ],
    { flat: true },
  );
}

/** The strip of a male header seen from the pins' side: squares with their corners cut off. */
function stripOutline(n: number, rows: number): [number, number][] {
  const c = mm(0.42);
  const h = PITCH / 2;
  const far = -h;
  const near = (rows - 1) * PITCH + h;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = i * PITCH;
    pts.push([x - h, far + c], [x - h + c, far], [x + h - c, far], [x + h, far + c]);
  }
  for (let i = n - 1; i >= 0; i--) {
    const x = i * PITCH;
    pts.push([x + h, near - c], [x + h - c, near], [x - h + c, near], [x - h, near - c]);
  }
  return pts;
}

/**
 * A male pin header with `n` places along +x: 0.64 mm square pins in a black strip.
 * Straight: the origin is pin 1 on the board's top; a wire's plug sits on the strip, pointing up.
 * Angled: the origin is on the board's top under pin 1's root (where the pin leaves the strip);
 * the pins point to +z, one half pitch above the board, and the strip lies behind them.
 */
export function pinHeader(kit: Kit, n: number, opts: HeaderOptions = {}): Pinned {
  const { angled = false, rows = 1, skip = [], finish = "gold" } = opts;
  const below = opts.below ?? BOARD_T + TAIL;
  const rich = kit.tier === "high";
  const group = new Group();
  const key = `${n}:${rows}:${angled}`;
  const strip = kit.share(`header-strip:${key}:${rich}`, () => {
    const made = extrudeUp(trace(new Shape(), stripOutline(n, rows)), PITCH, rich ? 0.5 : 0);
    // Lying down: the same strip tipped over, behind the pins' roots.
    return angled ? made.rotateX(Math.PI / 2).translate(0, (rows - 0.5) * PITCH, -PITCH) : made;
  });
  group.add(kit.mesh(strip, absMatte(kit, opts.colour ?? BLACK_PLASTIC)));

  // How far behind the roots an angled header's legs go down into the board.
  const back = PITCH + mm(1.5);
  const half = mm(0.32);
  const pins: Socket[] = [];
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < n; i++) {
      pins.push(
        angled
          ? { at: new Vector3(i * PITCH, (row + 0.5) * PITCH, 0), dir: new Vector3(0, 0, 1) }
          : { at: new Vector3(i * PITCH, PITCH, row * PITCH), dir: new Vector3(0, 1, 0) },
      );
    }
  }
  const metal = kit.share(`header-pins:${key}:${round2(below)}:${skip.join(",")}`, () => {
    const parts: [BufferGeometry, Matrix4][] = [];
    for (let row = 0; row < rows; row++) {
      // An angled header's upper row reaches further back and comes down behind the lower one.
      const upright = pinGeometry(-below, angled ? (row + 0.5) * PITCH + half : PITCH + PIN_ABOVE);
      const lying = pinGeometry(-back - row * PITCH - half, PIN_ABOVE);
      for (let i = 0; i < n; i++) {
        if (skip.includes(row * n + i)) continue;
        const x = i * PITCH;
        if (angled) {
          parts.push([lying, place(x, (row + 0.5) * PITCH, 0, 0, Math.PI / 2)]);
          parts.push([upright, place(x, 0, -back - row * PITCH)]);
        } else parts.push([upright, place(x, 0, row * PITCH)]);
      }
    }
    return fuse(parts, true);
  });
  group.add(kit.mesh(metal, finish === "gold" ? gold(kit) : tin(kit)));
  return pinned(group, pins);
}

/**
 * A female header with `n` holes along +x: the tall black strip of an Uno, with square holes
 * and a glint of contact inside. The origin is hole 1 on the board's top; a wire's plug goes in
 * from above, so each socket is at the top of its hole, pointing up.
 */
export function socketHeader(
  kit: Kit,
  n: number,
  opts: { colour?: string; below?: number } = {},
): Pinned {
  const rich = kit.tier === "high";
  const below = opts.below ?? BOARD_T + TAIL;
  const h = PITCH / 2 - mm(0.04);
  const hole = mm(0.52);
  const group = new Group();
  const strip = kit.share(`socket-strip:${n}:${rich}`, () => {
    const shape = trace(
      new Shape(),
      shifted(roundRect(n * PITCH - mm(0.08), h * 2, mm(0.25), 2), ((n - 1) * PITCH) / 2, 0),
    );
    for (let i = 0; i < n; i++) {
      shape.holes.push(
        trace(new Path(), shifted(roundRect(hole * 2, hole * 2, 0, 0), i * PITCH, 0)),
      );
    }
    return extrudeUp(shape, SOCKET_H, rich ? mm(0.2) : 0);
  });
  group.add(kit.mesh(strip, absMatte(kit, opts.colour ?? BLACK_PLASTIC)));

  // Inside every hole: two spring leaves that grip the pin, on a floor, and a tail to solder.
  const contacts = kit.share(`socket-contacts:${n}:${round2(below)}`, () => {
    const leaf = new BoxGeometry(hole * 1.7, SOCKET_H - mm(3.2), mm(0.16));
    const floor = new BoxGeometry(hole * 2.2, mm(0.3), hole * 2.2);
    const tail = new BoxGeometry(mm(0.5), below + mm(1), mm(0.3));
    const parts: [BufferGeometry, Matrix4][] = [];
    for (let i = 0; i < n; i++) {
      const x = i * PITCH;
      const mid = (SOCKET_H - mm(3.2)) / 2 + mm(1.6);
      parts.push([leaf, place(x, mid, -hole * 0.62, 0, 0.05)]);
      parts.push([leaf, place(x, mid, hole * 0.62, 0, -0.05)]);
      parts.push([floor, place(x, mm(1.5), 0)]);
      parts.push([tail, place(x, (mm(1) - below) / 2, 0)]);
    }
    return fuse(parts, true);
  });
  group.add(solid(contacts, tin(kit), false));
  const pins = Array.from({ length: n }, (_, i) => ({
    at: new Vector3(i * PITCH, SOCKET_H, 0),
    dir: new Vector3(0, 1, 0),
  }));
  return pinned(group, pins);
}

// ---------------------------------------------------------------------------------------------
// Chips

const CHIP_BLACK = "#1e1f21";
const CHIP_INK = "#b4b7ba";

/** The top of a chip: laser-marked lines of text and the pin-1 dot. */
function chipPrint(kit: Kit, lines: readonly string[], w: number, d: number): CanvasTexture {
  return label(
    kit,
    `chip:${lines.join("|")}:${round2(w)}:${round2(d)}`,
    w,
    d,
    (ctx) => {
      const longest = Math.max(1, ...lines.map((line) => line.length));
      const size = Math.min((d * 0.62) / Math.max(1, lines.length), (w * 0.8) / (longest * 0.62));
      ctx.fillStyle = CHIP_INK;
      ctx.globalAlpha = 0.82;
      lines.forEach((line, i) => {
        write(ctx, line, w / 2, d / 2 + (i - (lines.length - 1) / 2) * size * 1.18, size, {
          weight: 500,
        });
      });
      // The pin-1 dot: a shallow dimple at the corner by pin 1.
      const r = Math.min(d * 0.085, mm(0.5));
      const [cx, cy] = [r * 2.6, d - r * 2.6];
      ctx.globalAlpha = 1;
      const shade = ctx.createRadialGradient(cx, cy - r * 0.3, 0, cx, cy, r);
      shade.addColorStop(0, "#111213");
      shade.addColorStop(0.8, "#151617");
      shade.addColorStop(1, "#34363a");
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    },
    CHIP_BLACK,
  );
}

/** A rounded rectangle whose -x end has a half-round notch `deep` times `notch` deep. */
function notched(
  w: number,
  d: number,
  r: number,
  seg: number,
  inset: number,
  notch: number,
  deep: number,
  steps: number,
): [number, number][] {
  const pts = roundRect(w, d, r, seg, inset);
  const edge = -(w / 2 - inset);
  const cut: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    cut.push([edge + deep * notch * Math.sin(a), notch * Math.cos(a)]);
  }
  // The -x edge runs between the second and the third corner.
  pts.splice(2 * (seg + 1), 0, ...cut);
  return pts;
}

/**
 * A DIP chip with `n` legs (28 for the Uno's ATmega328P): a black body with drafted sides, the
 * half-round notch at the pin-1 end, a pin-1 dot, `lines` of marking, and tinned legs that go
 * through the board. The origin is the chip's middle on the board's top; the long side is along
 * x, the notch at -x, and pin 1 at the -x end of the +z side.
 */
export function dip(kit: Kit, n: number, lines: readonly string[] = []): Group {
  const rich = kit.tier === "high";
  const perSide = n / 2;
  const length = perSide * PITCH - mm(0.6);
  const width = mm(6.35);
  const [y0, yMid, y1] = [mm(0.5), mm(2.15), mm(3.8)];
  const draft = mm(0.22);
  const group = new Group();
  const body = kit.share(`dip-body:${n}:${rich}`, () => {
    const seg = rich ? 2 : 1;
    const steps = rich ? 8 : 4;
    const r = mm(0.2);
    const notch = mm(0.95);
    const yNotch = y1 - mm(0.5);
    const ring = (y: number, inset: number, deep: number): Ring => ({
      y,
      pts: notched(length, width, r, seg, inset, notch, deep, steps),
    });
    const lean = (y: number) => (draft * (y - yMid)) / (y1 - yMid);
    return loft([
      ring(y0, draft, 0),
      ring(yMid - mm(0.06), 0, 0),
      ring(yMid + mm(0.06), 0, 0),
      ring(yNotch, lean(yNotch), 0),
      ring(yNotch, lean(yNotch), 1),
      ring(y1 - mm(0.08), draft, 1),
      ring(y1, draft + mm(0.08), 1),
    ]);
  });
  const top = withPrint(kit, epoxy(kit), chipPrint(kit, lines, length, width));
  group.add(kit.mesh(body, [epoxy(kit), top]));

  const legs = kit.share(`dip-legs:${n}`, () => {
    const t = mm(0.25);
    const row = mm(3.81);
    const [z0, z1] = [width / 2 - mm(0.1), row + t / 2];
    const shoulder = new BoxGeometry(mm(1.4), t, z1 - z0);
    const wide = new BoxGeometry(mm(1.4), yMid - mm(0.4), t);
    const narrow = new BoxGeometry(mm(0.5), mm(0.4) + BOARD_T + TAIL * 0.8, t);
    const parts: [BufferGeometry, Matrix4][] = [];
    for (const side of [1, -1]) {
      for (let i = 0; i < perSide; i++) {
        const x = (i - (perSide - 1) / 2) * PITCH;
        const z = side * row;
        parts.push([shoulder, place(x, yMid, (side * (z0 + z1)) / 2)]);
        parts.push([wide, place(x, (yMid + mm(0.4)) / 2, z)]);
        parts.push([narrow, place(x, (mm(0.4) - BOARD_T - TAIL * 0.8) / 2, z)]);
      }
    }
    return fuse(parts, true);
  });
  group.add(solid(legs, tin(kit)));
  return group;
}

export type SmdChipOptions = {
  /** How many leads in all. */
  pins: number;
  /** Lead spacing. SOIC 1.27 mm, TSSOP 0.65 mm, TQFP 0.8 mm. */
  pitch: number;
  /** The body: length (x), width (z) and height. */
  body: readonly [number, number, number];
  /** Tip to tip across the leads. */
  span: number;
  /** Leads on all four sides (a QFP, square). Default: on the two long sides. */
  quad?: boolean;
  /** Lines of marking. */
  lines?: readonly string[];
};

/**
 * A surface-mount chip: a thin black body with gull-wing leads resting on the board. The origin
 * is its middle on the board's top; the long side is along x, pin 1 at the -x end of the +z side.
 */
export function smdChip(kit: Kit, opts: SmdChipOptions): Group {
  const { pins, pitch, body, span, quad = false, lines = [] } = opts;
  const [length, width, height] = body;
  const rich = kit.tier === "high";
  const key = `${pins}:${round2(pitch)}:${body.map(round2).join("x")}:${round2(span)}:${quad}`;
  const gap = mm(0.1);
  const yMid = gap + (height - gap) * 0.5;
  const group = new Group();
  const shell = kit.share(`smd-body:${key}:${rich}`, () => {
    const seg = rich ? 2 : 1;
    const r = mm(0.12);
    const draft = Math.min(mm(0.1), height * 0.12);
    const ring = (y: number, inset: number): Ring => ({
      y,
      pts: roundRect(length, width, r, seg, inset),
    });
    return loft([
      ring(gap, draft),
      ring(yMid, 0),
      ring(height - mm(0.05), draft),
      ring(height, draft + mm(0.05)),
    ]);
  });
  const top = withPrint(kit, epoxy(kit), chipPrint(kit, lines, length, width));
  group.add(kit.mesh(shell, [epoxy(kit), top]));

  const leads = kit.share(`smd-leads:${key}`, () => {
    const t = mm(0.18);
    const lw = pitch * 0.42;
    const reach = (span - width) / 2;
    const foot = reach * 0.42;
    const out = new BoxGeometry(lw, t, reach - foot + t);
    const drop = new BoxGeometry(lw, yMid, t);
    const flat = new BoxGeometry(lw, t, foot);
    const perSide = quad ? pins / 4 : pins / 2;
    const parts: [BufferGeometry, Matrix4][] = [];
    const sides = quad ? [0, 1, 2, 3] : [0, 2];
    for (const side of sides) {
      const turn = (side * Math.PI) / 2;
      // The half-width the leads of this side leave from.
      const half = side % 2 ? length / 2 : width / 2;
      const move = new Matrix4().makeRotationY(turn);
      for (let i = 0; i < perSide; i++) {
        const x = (i - (perSide - 1) / 2) * pitch;
        const knee = half + reach - foot;
        for (const [g, y, z] of [
          [out, yMid, half + (reach - foot) / 2],
          [drop, yMid / 2 + t / 2, knee],
          [flat, t / 2, knee + foot / 2],
        ] as const) {
          parts.push([g, move.clone().multiply(place(x, y, z))]);
        }
      }
    }
    return fuse(parts, true);
  });
  group.add(solid(leads, tin(kit), false));
  return group;
}

/** An SOIC chip with `n` leads at 1.27 mm (a CH340G or PCF8574 is an SOIC-16). As `smdChip`. */
export function soic(kit: Kit, n: number, lines: readonly string[] = []): Group {
  return smdChip(kit, {
    pins: n,
    pitch: mm(1.27),
    body: [(n / 2) * mm(1.27) + mm(0.4), mm(3.9), mm(1.5)],
    span: mm(6),
    lines,
  });
}

// ---------------------------------------------------------------------------------------------
// Chip resistors, capacitors and LEDs

export type ChipSize = "0402" | "0603" | "0805" | "1206";
/** [length, width, height, how long each metal end is], in millimetres. */
const CHIP_SIZES: Record<ChipSize, readonly [number, number, number, number]> = {
  "0402": [1.0, 0.5, 0.35, 0.22],
  "0603": [1.6, 0.8, 0.45, 0.3],
  "0805": [2.0, 1.25, 0.5, 0.4],
  "1206": [3.2, 1.6, 0.55, 0.5],
};

export type ChipPart = {
  kind: "resistor" | "capacitor";
  /** Default "0603". */
  size?: ChipSize;
  /** Its middle, in the board's own units. */
  x: number;
  z: number;
  /** Turn about y in radians. 0: the long side along x. */
  turn?: number;
  /** A resistor's number, like "103" for 10 kΩ. */
  text?: string;
};

const CELL: readonly [number, number] = [64, 40];

/**
 * Every chip resistor and capacitor of a board, in two draw calls: the bodies (one picture holds
 * every resistor's number) and the metal ends with their solder fillets. `key` names the board.
 * The origin is the board's top-left corner on the board's top (put it at y = the board's top).
 */
export function chipParts(kit: Kit, key: string, parts: readonly ChipPart[]): Group {
  const group = new Group();
  // One cell of the picture for each different look.
  const looks = [
    ...new Set(parts.map((p) => `${p.kind}:${p.kind === "resistor" ? (p.text ?? "") : ""}`)),
  ];
  const cols = Math.ceil(Math.sqrt(looks.length));
  const rowsN = Math.ceil(looks.length / cols);
  const [cw, ch] = CELL;
  const atlas = kit.texture(`chip-parts:${key}`, cols * cw, rowsN * ch, (ctx) => {
    looks.forEach((look, i) => {
      const [kind, text] = look.split(":");
      const [x, y] = [(i % cols) * cw, Math.floor(i / cols) * ch];
      const resistor = kind === "resistor";
      // The top of the cell is the part's top face; the strip under it colours its sides.
      ctx.fillStyle = resistor ? "#d9d6cc" : "#b08e63";
      ctx.fillRect(x, y, cw, ch);
      if (!resistor) return;
      ctx.fillStyle = "#151516";
      ctx.fillRect(x, y, cw, ch - 8);
      ctx.fillStyle = "#e6e6e2";
      if (text) write(ctx, text, x + cw / 2, y + (ch - 8) / 2, (ch - 8) * 0.62, { weight: 500 });
    });
  });

  const bodies = kit.share(`chip-bodies:${key}`, () => {
    const made: BufferGeometry[] = [];
    for (const part of parts) {
      const [l, w, h, end] = CHIP_SIZES[part.size ?? "0603"].map(mm) as [
        number,
        number,
        number,
        number,
      ];
      const inner = l - end * 1.2;
      const body = loft([
        { y: mm(0.02), pts: roundRect(inner, w * 0.96, 0) },
        { y: h * 0.96, pts: roundRect(inner, w * 0.96, 0) },
      ]);
      // Point the top at this look's cell and the sides at the strip below it.
      const look = looks.indexOf(
        `${part.kind}:${part.kind === "resistor" ? (part.text ?? "") : ""}`,
      );
      const [cx, cy] = [look % cols, Math.floor(look / cols)];
      const uv = body.getAttribute("uv");
      const top = body.groups[1];
      for (let i = 0; i < uv.count; i++) {
        const onTop = top !== undefined && i >= top.start;
        // In pixels of the cell, from its top-left corner.
        const px = onTop ? 2 + uv.getX(i) * (cw - 4) : cw / 2;
        const py = onTop ? 2 + (1 - uv.getY(i)) * (ch - 12) : ch - 4;
        uv.setXY(i, (cx * cw + px) / (cols * cw), 1 - (cy * ch + py) / (rowsN * ch));
      }
      made.push(bare(body, place(part.x, 0, part.z, part.turn ?? 0)));
      body.dispose();
    }
    return fuse(made, true);
  });
  group.add(
    solid(bodies, kit.std(`chip-parts:${atlas.uuid}`, { map: atlas, roughness: 0.55 }), false),
  );

  const ends = kit.share(`chip-ends:${key}`, () => {
    const made: [BufferGeometry, Matrix4][] = [];
    const scrap: BufferGeometry[] = [];
    for (const part of parts) {
      const [l, w, h, end] = CHIP_SIZES[part.size ?? "0603"].map(mm) as [
        number,
        number,
        number,
        number,
      ];
      const cap = loft([
        { y: 0, pts: roundRect(end, w, mm(0.04), 1, mm(0.03)) },
        { y: mm(0.04), pts: roundRect(end, w, mm(0.04), 1) },
        { y: h - mm(0.04), pts: roundRect(end, w, mm(0.04), 1) },
        { y: h, pts: roundRect(end, w, mm(0.04), 1, mm(0.03)) },
      ]);
      // The fillet: solder that climbs each end from the pad, widest at the board.
      const fillet = loft([
        { y: 0, pts: roundRect(end + mm(0.5), w + mm(0.3), mm(0.2), 1) },
        { y: h * 0.25, pts: roundRect(end + mm(0.3), w + mm(0.16), mm(0.2), 1) },
        { y: h * 0.75, pts: roundRect(end + mm(0.04), w + mm(0.02), mm(0.1), 1) },
      ]);
      scrap.push(cap, fillet);
      const at = place(part.x, 0, part.z, part.turn ?? 0);
      for (const side of [-1, 1]) {
        made.push([cap, at.clone().multiply(place((side * (l - end)) / 2, 0, 0))]);
        made.push([fillet, at.clone().multiply(place(side * (l / 2 - end / 2 + mm(0.2)), 0, 0))]);
      }
    }
    const merged = fuse(made);
    for (const g of scrap) g.dispose();
    return merged;
  });
  group.add(solid(ends, solder(kit), false));
  return group;
}

/**
 * A chip LED. The origin is its middle on the board's top, the long side along x. To light it,
 * pass your own `lens` (a clone of `ledEpoxy`, which you then own and dispose).
 */
export function smdLed(
  kit: Kit,
  colour: string,
  size: ChipSize = "0805",
  lens?: MeshStandardMaterial,
): Group {
  const [l, w, h, end] = CHIP_SIZES[size].map(mm) as [number, number, number, number];
  const group = new Group();
  const dome = kit.share(`smd-led:${size}`, () =>
    loft([
      { y: h * 0.3, pts: roundRect(l - end * 1.6, w * 0.9, mm(0.1), 2) },
      { y: h * 1.25, pts: roundRect(l - end * 1.6, w * 0.9, mm(0.1), 2) },
      { y: h * 1.5, pts: roundRect(l - end * 1.6, w * 0.9, mm(0.1), 2, mm(0.12)) },
    ]),
  );
  const base = kit.share(`smd-led-base:${size}`, () => {
    const plate = new BoxGeometry(l - end, h * 0.3, w);
    const cap = new BoxGeometry(end, h * 0.5, w * 1.02);
    return fuse(
      [
        [plate, place(0, h * 0.15, 0)],
        [cap, place(-(l - end) / 2, h * 0.25, 0)],
        [cap, place((l - end) / 2, h * 0.25, 0)],
      ],
      true,
    );
  });
  group.add(solid(base, solder(kit), false), solid(dome, lens ?? ledEpoxy(kit, colour), false));
  return group;
}

// ---------------------------------------------------------------------------------------------
// Cans

export type ElectrolyticOptions = {
  /** Diameter. Default 6.3 mm. */
  d?: number;
  /** Height above the board. Default 5.4 mm (surface mount) or 11 mm (radial). */
  h?: number;
  /** Surface mount (default): a bare can on a black base. False: radial, in a plastic sleeve. */
  smd?: boolean;
  /** Lines printed on top (surface mount), like ["47", "16V"]. */
  lines?: readonly string[];
  /** The sleeve's colour (radial). Default a dark blue. */
  sleeve?: string;
};

/**
 * An aluminium electrolytic capacitor. The origin is its middle on the board's top. Surface
 * mount: the black mark (the minus side) is at -x. Radial: the stripe faces +z.
 */
export function electrolytic(kit: Kit, opts: ElectrolyticOptions = {}): Group {
  const { d = mm(6.3), smd = true, lines = [], sleeve = "#1c2748" } = opts;
  const h = opts.h ?? (smd ? mm(5.4) : mm(11));
  const rich = kit.tier === "high";
  const r = d / 2;
  const round = Math.min(mm(0.45), r * 0.3);
  const base = smd ? mm(0.7) : 0;
  const group = new Group();
  const sides = rich ? 32 : 14;
  const key = `${round2(d)}:${round2(h)}:${smd}:${rich}`;
  const can = kit.share(`can:${key}`, () => {
    const groove = base + mm(1.1);
    const profile: [number, number][] = [
      [r * 0.94, base],
      [r, base + mm(0.25)],
      [r, groove - mm(0.3)],
      [r - mm(0.18), groove],
      [r, groove + mm(0.3)],
      [r, h - round],
    ];
    for (let i = 1; i <= 3; i++) {
      const a = (i / 3) * (Math.PI / 2);
      profile.push([r - round + round * Math.cos(a), h - round + round * Math.sin(a)]);
    }
    return new LatheGeometry(
      profile.map(([x, y]) => new Vector2(x, y)),
      sides,
    );
  });
  const lid = kit.share(`can-lid:${key}`, () =>
    new CircleGeometry(r - round, sides).rotateX(-Math.PI / 2).translate(0, h, 0),
  );

  if (smd) {
    const size = d + mm(0.3);
    // The base's two cut corners mark the plus side.
    const cut = mm(1.1);
    const foot = kit.share(`can-base:${round2(d)}`, () => {
      const s = size / 2;
      const outline: [number, number][] = [
        [-s, -s],
        [s - cut, -s],
        [s, -s + cut],
        [s, s - cut],
        [s - cut, s],
        [-s, s],
      ];
      return extrudeUp(trace(new Shape(), outline), base, 0.4);
    });
    group.add(kit.mesh(foot, absMatte(kit)));
    const tabs = kit.share(`can-tabs:${round2(d)}`, () => {
      const tab = new BoxGeometry(mm(1), mm(0.2), mm(0.8));
      return fuse(
        [
          [tab, place(-size / 2 - mm(0.3), mm(0.1), 0)],
          [tab, place(size / 2 + mm(0.3), mm(0.1), 0)],
        ],
        true,
      );
    });
    group.add(solid(tabs, tin(kit), false));
    group.add(kit.mesh(can, aluminium(kit)));
    const print = label(
      kit,
      `can-top:${lines.join("|")}:${round2(d)}`,
      d,
      d,
      (ctx, w) => {
        // The black bar over the minus side, then the value.
        ctx.fillStyle = "#19191a";
        ctx.beginPath();
        ctx.arc(w / 2, w / 2, w / 2, Math.PI * 0.72, Math.PI * 1.28);
        ctx.fill();
        const size = w * 0.2;
        lines.forEach((line, i) => {
          write(ctx, line, w * 0.6, w / 2 + (i - (lines.length - 1) / 2) * size * 1.15, size, {
            weight: 500,
          });
        });
      },
      "#d6d8d9",
    );
    group.add(solid(lid, withPrint(kit, aluminium(kit), print), false));
    return group;
  }

  // Radial: the can wears a plastic sleeve with a pale stripe of minus signs down one side.
  const stripe = label(
    kit,
    `can-sleeve:${sleeve}`,
    64,
    16,
    (ctx, w, hh) => {
      // The lathe's seam (u = 0 and u = 1) faces +z, so the stripe straddles it.
      ctx.fillStyle = "#c9cdd3";
      ctx.fillRect(0, 0, w * 0.07, hh);
      ctx.fillRect(w * 0.93, 0, w * 0.07, hh);
      ctx.fillStyle = sleeve;
      for (let y = 2; y < hh; y += 5) {
        ctx.fillRect(0, y, w * 0.035, 1.4);
        ctx.fillRect(w * 0.965, y, w * 0.035, 1.4);
      }
    },
    sleeve,
  );
  group.add(kit.mesh(can, withPrint(kit, pvc(kit, sleeve), stripe)));
  const vent = label(
    kit,
    `can-vent:${round2(d)}`,
    d,
    d,
    (ctx, w) => {
      // The sleeve wraps over the rim; the scored cross lets the can vent safely.
      ctx.strokeStyle = sleeve;
      ctx.lineWidth = w * 0.12;
      ctx.beginPath();
      ctx.arc(w / 2, w / 2, w * 0.47, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#8d9093";
      ctx.lineWidth = w * 0.025;
      ctx.beginPath();
      ctx.moveTo(w * 0.24, w * 0.5);
      ctx.lineTo(w * 0.76, w * 0.5);
      ctx.moveTo(w * 0.5, w * 0.24);
      ctx.lineTo(w * 0.5, w * 0.76);
      ctx.stroke();
    },
    "#d6d8d9",
  );
  group.add(solid(lid, withPrint(kit, aluminium(kit), vent), false));
  return group;
}

/**
 * An HC-49S crystal: the low steel can with rounded ends, on its flange, with the frequency
 * etched on top. The origin is its middle on the board's top, the long side along x.
 */
export function crystal(kit: Kit, text = "16.000"): Group {
  const rich = kit.tier === "high";
  const [l, w, h] = [mm(11.05), mm(4.65), mm(3.5)];
  const can = kit.share(`crystal:${rich}`, () => {
    const seg = rich ? 6 : 3;
    const ring = (y: number, inset: number): Ring => ({
      y,
      pts: roundRect(l, w, w / 2, seg, inset),
    });
    const lip = mm(0.3);
    const round = mm(0.5);
    const rings = [ring(0, -lip), ring(mm(0.4), -lip), ring(mm(0.4), 0), ring(h - round, 0)];
    for (let i = 1; i <= 3; i++) {
      const a = (i / 3) * (Math.PI / 2);
      rings.push(ring(h - round + round * Math.sin(a), round * (1 - Math.cos(a))));
    }
    return loft(rings);
  });
  const etched = label(
    kit,
    `crystal:${text}`,
    l - mm(1),
    w - mm(1),
    (ctx, cw, ch) => {
      ctx.fillStyle = "#5d6064";
      write(ctx, text, cw / 2, ch / 2, ch * 0.42, { weight: 500 });
    },
    "#c3c6ca",
  );
  const group = new Group();
  group.add(kit.mesh(can, [steel(kit), withPrint(kit, steel(kit), etched)]));
  return group;
}

// ---------------------------------------------------------------------------------------------
// Things you touch

export type TactButtonOptions = {
  /** The plunger's colour. Default black. */
  colour?: string;
  /** Top of the plunger above the board. Default 5 mm. */
  h?: number;
  /** Draw the four legs (through-hole). Default true. */
  legs?: boolean;
};

/**
 * A 6 mm tactile push button: black base, steel cover held by four melted posts, round plunger.
 * The origin is its middle on the board's top; the legs leave from the -x and +x sides. Move
 * `plunger` down by up to 0.25 mm (`plunger.position.y = -0.95`) to show it pressed.
 */
export function tactButton(
  kit: Kit,
  opts: TactButtonOptions = {},
): { object: Group; plunger: Mesh } {
  const { colour = BLACK_PLASTIC, h = mm(5), legs = true } = opts;
  const rich = kit.tier === "high";
  const side = mm(6);
  const bodyH = mm(3.4);
  const plate = mm(0.3);
  const group = new Group();
  const base = kit.share(`tact-base:${rich}`, () => {
    const post = new CylinderGeometry(mm(0.5), mm(0.5), mm(0.2), rich ? 12 : 6);
    const parts: (BufferGeometry | [BufferGeometry, Matrix4])[] = [
      loft([
        { y: 0, pts: roundRect(side, side, mm(0.4), rich ? 3 : 1, mm(0.1)) },
        { y: mm(0.2), pts: roundRect(side, side, mm(0.4), rich ? 3 : 1) },
        { y: bodyH, pts: roundRect(side, side, mm(0.4), rich ? 3 : 1) },
      ]),
    ];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.push([post, place(sx * mm(2.2), bodyH + plate + mm(0.08), sz * mm(2.2))]);
      }
    }
    return fuse(parts, true);
  });
  group.add(kit.mesh(base, absMatte(kit)));

  const cover = kit.share(`tact-cover:${rich}`, () => {
    const shape = trace(new Shape(), roundRect(side, side, mm(0.5), rich ? 3 : 1));
    shape.holes.push(trace(new Path(), circle(mm(1.95), rich ? 24 : 12)));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        shape.holes.push(
          trace(new Path(), shifted(circle(mm(0.42), rich ? 10 : 6), sx * mm(2.2), sz * mm(2.2))),
        );
      }
    }
    return extrudeUp(shape, plate, rich ? 0.25 : 0).translate(0, bodyH, 0);
  });
  group.add(kit.mesh(cover, steel(kit)));

  const cap = kit.share(`tact-plunger:${round2(h)}:${rich}`, () => {
    const n = rich ? 28 : 12;
    const r = mm(1.75);
    return loft([
      { y: bodyH - mm(0.3), pts: circle(r, n) },
      { y: h - mm(0.25), pts: circle(r, n) },
      { y: h - mm(0.07), pts: circle(r - mm(0.07), n) },
      { y: h, pts: circle(r - mm(0.25), n) },
    ]);
  });
  const plunger = kit.mesh(cap, absGlossy(kit, colour));
  group.add(plunger);

  if (legs) {
    const metal = kit.share("tact-legs", () => {
      const t = mm(0.3);
      const out = new BoxGeometry(mm(0.75), t, mm(0.7));
      const drop = new BoxGeometry(t, mm(1.1) + BOARD_T + TAIL * 0.8, mm(0.7));
      const parts: [BufferGeometry, Matrix4][] = [];
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const z = sz * mm(2.25);
          parts.push([out, place(sx * (side / 2 + mm(0.3)), mm(1.1), z)]);
          parts.push([
            drop,
            place(sx * (side / 2 + mm(0.55)), (mm(1.1) - BOARD_T - TAIL * 0.8) / 2, z),
          ]);
        }
      }
      return fuse(parts, true);
    });
    group.add(solid(metal, tin(kit)));
  }
  return { object: group, plunger };
}

/** A screw's head: a disc with a slot cut through it, lying flat with its top at y = 0. */
function slotted(r: number, thick: number, cross: boolean, n: number): BufferGeometry {
  const shape = trace(new Shape(), circle(r, n));
  const [a, b] = [r * 0.16, r * 0.8];
  // A slot, or a plus: one outline, so the two cuts of a cross do not overlap.
  const slot: [number, number][] = cross
    ? [
        [-a, -b],
        [a, -b],
        [a, -a],
        [b, -a],
        [b, a],
        [a, a],
        [a, b],
        [-a, b],
        [-a, a],
        [-b, a],
        [-b, -a],
        [-a, -a],
      ]
    : [
        [-b, -a],
        [b, -a],
        [b, a],
        [-b, a],
      ];
  shape.holes.push(trace(new Path(), slot));
  return extrudeUp(shape, thick, Math.min(0.25, thick / 3)).translate(0, -thick, 0);
}

export type TerminalOptions = {
  /** The plastic's colour. Default the usual blue. */
  colour?: string;
};

/**
 * A screw terminal block with `n` ways at 5.08 mm: wire goes in the square mouth at the front,
 * the screw on top clamps it. The origin is way 1's middle on the board's top; the row runs to
 * +x and the wires enter from +z. Each socket is at a mouth, pointing out of it.
 */
export function screwTerminal(kit: Kit, n: number, opts: TerminalOptions = {}): Pinned {
  const { colour = "#2b5fb3" } = opts;
  const rich = kit.tier === "high";
  const p = mm(5.08);
  const [depth, height] = [mm(7.6), mm(10)];
  const [sill, mouth] = [mm(1.3), mm(5.2)];
  const front = depth / 2;
  const group = new Group();
  const rect = (z0: number, z1: number): [number, number][] => [
    [-p / 2, z0],
    [(n - 0.5) * p, z0],
    [(n - 0.5) * p, z1],
    [-p / 2, z1],
  ];
  const housing = kit.share(`terminal:${n}:${rich}`, () => {
    const bevel = rich ? 0.4 : 0;
    // The floor, then a layer with a mouth cut in for each wire, then the block the screws sit in.
    const floor = extrudeUp(trace(new Shape(), rect(-front, front)), sill, bevel);
    const comb: [number, number][] = [[-p / 2, -front]];
    comb.push([(n - 0.5) * p, -front], [(n - 0.5) * p, front]);
    for (let i = n - 1; i >= 0; i--) {
      const x = i * p;
      comb.push(
        [x + mm(1.7), front],
        [x + mm(1.7), -mm(1)],
        [x - mm(1.7), -mm(1)],
        [x - mm(1.7), front],
      );
    }
    comb.push([-p / 2, front]);
    const middle = extrudeUp(trace(new Shape(), comb), mouth - sill, bevel).translate(0, sill, 0);
    const lid = trace(new Shape(), rect(-front, front - mm(1)));
    for (let i = 0; i < n; i++) {
      lid.holes.push(trace(new Path(), shifted(circle(mm(1.9), rich ? 20 : 10), i * p, -mm(0.5))));
    }
    const top = extrudeUp(lid, height - mouth, bevel).translate(0, mouth, 0);
    return fuse([floor, middle, top], true);
  });
  group.add(kit.mesh(housing, absMatte(kit, colour)));

  // In each mouth: the square steel cage the screw squeezes the wire in.
  const cages = kit.share(`terminal-cages:${n}`, () => {
    const t = mm(0.35);
    const [w, h, d] = [mm(3.1), mm(3.5), mm(4)];
    const wall = new BoxGeometry(t, h, d);
    const roof = new BoxGeometry(w, t, d);
    const parts: [BufferGeometry, Matrix4][] = [];
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [i * p, sill + h / 2, front - d / 2 - mm(0.5)];
      parts.push([wall, place(x - w / 2 + t / 2, y, z)], [wall, place(x + w / 2 - t / 2, y, z)]);
      parts.push([roof, place(x, sill + t / 2, z)], [roof, place(x, sill + h - t / 2, z)]);
    }
    return fuse(parts, true);
  });
  group.add(solid(cages, tin(kit), false));

  const screws = kit.share(`terminal-screws:${n}:${rich}`, () => {
    const head = slotted(mm(1.7), mm(0.8), false, rich ? 20 : 10);
    const parts: [BufferGeometry, Matrix4][] = [];
    // Each screw stopped at its own angle, as they do.
    for (let i = 0; i < n; i++) {
      parts.push([head, place(i * p, height - mm(0.9), -mm(0.5), 0.5 + i * 2.1)]);
    }
    return fuse(parts, true);
  });
  group.add(solid(screws, steel(kit), false));
  const wells = kit.share(`terminal-wells:${n}`, () => {
    const disc = new CylinderGeometry(mm(1.85), mm(1.85), mm(0.3), 12);
    const parts: [BufferGeometry, Matrix4][] = [];
    for (let i = 0; i < n; i++) parts.push([disc, place(i * p, height - mm(1.75), -mm(0.5))]);
    return fuse(parts, true);
  });
  group.add(solid(wells, kit.plain("#0c0c0d", 0.9), false));
  const pins = Array.from({ length: n }, (_, i) => ({
    at: new Vector3(i * p, sill + mm(1.75), front),
    dir: new Vector3(0, 0, 1),
  }));
  return pinned(group, pins);
}

export type TrimmerOptions = {
  /** The body's colour. Default the usual blue. */
  colour?: string;
  /** Which way the rotor's slot points, in radians. */
  turn?: number;
};

/**
 * A small square trimmer (the blue one on an LCD backpack): a 6.8 mm blue box with a pale rotor
 * and a cross slot for a screwdriver. The origin is its middle on the board's top. Turn `rotor`
 * about y to show it adjusted.
 */
export function trimmer(kit: Kit, opts: TrimmerOptions = {}): { object: Group; rotor: Mesh } {
  const { colour = "#2456a8", turn = 0.6 } = opts;
  const rich = kit.tier === "high";
  const [side, h] = [mm(6.8), mm(4.8)];
  const group = new Group();
  group.add(kit.mesh(block(kit, side, h, side, mm(0.6)), absGlossy(kit, colour)));
  const well = kit.share("trimmer-well", () =>
    new CylinderGeometry(mm(2.3), mm(2.3), mm(0.2), 16).translate(0, h + mm(0.02), 0),
  );
  group.add(solid(well, kit.plain("#0c0c0d", 0.9), false));
  const disc = kit.share(`trimmer-rotor:${rich}`, () =>
    slotted(mm(2.1), mm(0.6), true, rich ? 24 : 12).translate(0, h + mm(0.62), 0),
  );
  const rotor = solid(disc, nylon(kit, "#e9e4d2"), false);
  rotor.rotation.y = turn;
  group.add(rotor);
  return { object: group, rotor };
}
