// Jumper wires: the plug on each pin, the path the wire takes between two plugs, and its shape.
// The scene decides which pins a wire joins; everything about how a wire looks is here.
//
// A real Dupont jumper, which this copies: a black moulded sleeve 2.54 mm square and 14 mm long
// with chamfered ends and a small window that shows the metal crimp, then about 1.3 mm of PVC
// wire. The wire leaves the plug straight, bends over under its own weight, lies on the desk and
// climbs into the other plug. Where a part is in the way it hangs over it.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - CatmullRomCurve3(points, closed, "centripetal").getPoint(t) spreads t evenly over the points
//   (span = floor((n - 1) * t)), whatever the distance between them, and a centripetal curve does
//   not loop or overshoot between unevenly spaced points (src/extras/curves/CatmullRomCurve3.js).
//   So the points are put close together where the wire bends, and the scene's getPoints(28) for
//   tapping follows the bends too.
// - Curve.getPointAt(u) and getLength() work for any curve with getPoint(): they measure it in
//   200 straight pieces the first time and keep the answer (src/extras/core/Curve.js). The moving
//   dots of current use them.
// - TubeGeometry puts its rings evenly along the path (src/geometries/TubeGeometry.js), which
//   wastes most of them on the straight run on the desk. The tube here is built by hand with the
//   same layout (ring after ring, two triangles per side) and rings only where the wire turns.
//   BufferGeometry.setDrawRange(start, count) counts indices (src/core/BufferGeometry.js), so
//   drawing the first k rings is count = k * sides * 6.
// - `new Color("#rrggbb")` turns sRGB into the linear working space (src/math/Color.js, setHex),
//   which is what a `color` vertex attribute must hold when `vertexColors` is on
//   (src/materials/Material.js, ShaderChunk/color_vertex.glsl.js).
// - A roughness map multiplies `roughness` by its green channel and a metalness map multiplies
//   `metalness` by its blue channel (ShaderChunk/roughnessmap_fragment.glsl.js,
//   metalnessmap_fragment.glsl.js), so one two-pixel picture tells the plug's plastic from its
//   metal crimp in a single draw call.
// - Matrix4.makeBasis(x, y, z) puts the three axes in its columns and
//   Quaternion.setFromRotationMatrix reads a pure rotation from it (src/math/Matrix4.js,
//   src/math/Quaternion.js).
import {
  type Box3,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  type Curve,
  type Material,
  Matrix4,
  Mesh,
  NearestFilter,
  type Object3D,
  Vector3,
} from "three";
import { type Kit, MM, UP } from "./kit";
import { BLACK_PLASTIC, pvc } from "./materials";
import type { Socket } from "./models/types";

// ---- sizes, in canvas units (millimetres times MM) ----

/** The sleeve is 2.54 mm nominal; a hair under, so two on neighbouring pins do not fight. */
const SLEEVE_W = 2.48 * MM;
const SLEEVE_L = 14 * MM;
/** The sloped rim at each end of the sleeve: how far in, and how far along. */
const RIM_IN = 0.3 * MM;
const RIM_ALONG = 0.4 * MM;
/** The long edges are a little flattened too. */
const EDGE = 0.14 * MM;
/** The sleeve stops just short of the plastic the pin stands in. */
const SEAT = 0.15 * MM;
/** The crimp window: half its width, where it starts and ends along the sleeve, its depth. */
const WINDOW_HALF = 0.5 * MM;
const WINDOW_FROM = 2.1 * MM;
const WINDOW_TO = 4.9 * MM;
const WINDOW_DEEP = 0.4 * MM;
/** Half the width of the terminal's locking tongue, seen in the window. */
const TONGUE_HALF = 0.3 * MM;
/** The strain relief: the short collar the wire comes out of. */
const RELIEF_L = 1.7 * MM;
const RELIEF_R = 0.98 * MM;
/** The metal pin of the plug is 0.64 mm square. */
const PIN_HALF = 0.32 * MM;
/** From the sleeve's mouth to where the wire comes out. */
const PLUG_L = SLEEVE_L + RELIEF_L;

/** 1.3 mm of insulation. */
const WIRE_R = 0.65 * MM;
/** The height of a wire's middle when it lies on the desk. */
const REST = WIRE_R + 0.3;
/** A wire is stiff where it leaves the plug: this much of it stays straight. */
const STIFF = 3 * MM;
/** How tightly a wire bends over under its own weight after a plug that stands up. */
const TOP_R = 7 * MM;
/** The wider bend where it comes down onto the desk and runs out flat. */
const LAND_R = 12 * MM;
/** The steepest a wire hangs between those two bends: about 57 degrees. */
const FALL = 1;
/** A wire keeps this far from the side of a part it climbs over. */
const PAD = 3;
/** A part that only just reaches under a wire lifts it a little: full height this far under. */
const RAMP = 14;
/** A wire stays level this far past the edge of a part before it starts to come down. */
const HOLD = 4;

const FRONT = new Vector3(0, 0, 1);
const RIGHT = new Vector3(1, 0, 0);

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
/** A number from 0 to 1 that is always the same for the same wire: no two wires lie alike. */
const chance = (index: number, salt: number) => {
  const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Where a wire leaves its plug, and which way it is heading there. */
export type WireStart = { tip: Vector3; dir: Vector3 };

/**
 * Plugs made for a cheap phone. routeWire and wireGeometry are not handed the kit, so the tier
 * travels with the plug's tip and then with the path.
 */
const lowTips = new WeakSet<Vector3>();

// ---- the plug ----

/** Collects flat and round faces into one geometry, each corner with its own colour. */
class Faces {
  private position: number[] = [];
  private normal: number[] = [];
  private colour: number[] = [];
  private uv: number[] = [];

  private corner(p: Vector3, n: Vector3, paint: Color, metal: boolean) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.colour.push(paint.r, paint.g, paint.b);
    // The left pixel of the plug's map is plastic, the right one metal.
    this.uv.push(metal ? 0.75 : 0.25, 0.5);
  }

  /** A flat face through these corners, given in order round its edge, facing `out`. */
  flat(corners: Vector3[], out: Vector3, paint: Color, metal = false) {
    const [a, b, c] = corners;
    if (!a || !b || !c) return;
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const ring = n.dot(out) < 0 ? [...corners].reverse() : corners;
    if (n.dot(out) < 0) n.negate();
    const first = ring[0];
    if (!first) return;
    for (let i = 1; i + 1 < ring.length; i++) {
      const p = ring[i];
      const q = ring[i + 1];
      if (!p || !q) continue;
      this.corner(first, n, paint, metal);
      this.corner(p, n, paint, metal);
      this.corner(q, n, paint, metal);
    }
  }

  /** A round wall about the y axis from one ring to the next, smooth to the eye. */
  round(y0: number, r0: number, y1: number, r1: number, sides: number, paint: Color) {
    const at = (i: number, y: number, r: number) => {
      const a = (i / sides) * Math.PI * 2;
      return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    };
    const slope = (r0 - r1) / (y1 - y0 || 1);
    const facing = (i: number) => {
      const a = (i / sides) * Math.PI * 2;
      return new Vector3(Math.cos(a), slope, Math.sin(a)).normalize();
    };
    for (let i = 0; i < sides; i++) {
      const [n0, n1] = [facing(i), facing(i + 1)];
      const [a, b, c, d] = [at(i, y0, r0), at(i + 1, y0, r0), at(i + 1, y1, r1), at(i, y1, r1)];
      // Counter-clockwise seen from outside.
      this.corner(a, n0, paint, false);
      this.corner(d, n0, paint, false);
      this.corner(c, n1, paint, false);
      this.corner(a, n0, paint, false);
      this.corner(c, n1, paint, false);
      this.corner(b, n1, paint, false);
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    const set = (name: string, values: number[], size: number) =>
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), size));
    set("position", this.position, 3);
    set("normal", this.normal, 3);
    set("color", this.colour, 3);
    set("uv", this.uv, 2);
    return geometry;
  }
}

/**
 * One Dupont plug, standing on the y axis with its mouth at y = 0 and its crimp window facing
 * +z: the pin, the sleeve and the strain relief in one geometry, so a plug is one draw call.
 */
function plugGeometry(kit: Kit): BufferGeometry {
  const low = kit.tier === "low";
  return kit.share(`dupont:${kit.tier}`, () => {
    const faces = new Faces();
    const plastic = new Color(BLACK_PLASTIC);
    const shade = new Color("#08080a");
    const metal = new Color("#c9ccd1");
    // The terminal's body, deeper in the window than its tongue and in the sleeve's shade.
    const dull = new Color("#74777d");
    const half = SLEEVE_W / 2;

    // The sleeve's outline at a height: a square with its four corners flattened.
    const outline = (y: number, h: number): Vector3[] => {
      const e = h - EDGE;
      return [
        [h, -e],
        [h, e],
        [e, h],
        [-e, h],
        [-h, e],
        [-h, -e],
        [-e, -h],
        [e, -h],
      ].map(([x, z]) => new Vector3(x, y, z));
    };
    const rings = [
      outline(0, half - RIM_IN),
      outline(RIM_ALONG, half),
      outline(SLEEVE_L - RIM_ALONG, half),
      outline(SLEEVE_L, half - RIM_IN),
    ];
    const away = (a: Vector3, b: Vector3) => new Vector3(a.x + b.x, 0, a.z + b.z);
    for (let band = 0; band < 3; band++) {
      const lower = rings[band];
      const upper = rings[band + 1];
      if (!lower || !upper) continue;
      for (let i = 0; i < 8; i++) {
        // The long +z face is made below, around its window.
        if (band === 1 && i === 2) continue;
        const [a, b] = [lower[i], lower[(i + 1) % 8]];
        const [c, d] = [upper[(i + 1) % 8], upper[i]];
        if (a && b && c && d) faces.flat([a, b, c, d], away(a, b), plastic);
      }
    }
    const [mouth, , , back] = rings;
    if (mouth) faces.flat(mouth, new Vector3(0, -1, 0), plastic);
    if (back) faces.flat(back, UP, plastic);

    // The +z face: a frame round the window, the window's walls, and the crimp at its bottom.
    const e = half - EDGE;
    const w = WINDOW_HALF;
    const [y0, y1, y2, y3] = [RIM_ALONG, WINDOW_FROM, WINDOW_TO, SLEEVE_L - RIM_ALONG];
    const p = (x: number, y: number, z = half) => new Vector3(x, y, z);
    const panel = (xa: number, ya: number, xb: number, yb: number) =>
      faces.flat([p(xa, ya), p(xb, ya), p(xb, yb), p(xa, yb)], FRONT, plastic);
    panel(-e, y0, e, y1);
    panel(-e, y2, e, y3);
    panel(-e, y1, -w, y2);
    panel(w, y1, e, y2);
    const floor = half - WINDOW_DEEP;
    const wall = (xa: number, ya: number, xb: number, yb: number, out: Vector3) =>
      faces.flat([p(xa, ya), p(xb, yb), p(xb, yb, floor), p(xa, ya, floor)], out, shade);
    wall(-w, y1, w, y1, UP);
    wall(-w, y2, w, y2, new Vector3(0, -1, 0));
    wall(-w, y1, -w, y2, RIGHT);
    wall(w, y1, w, y2, new Vector3(-1, 0, 0));
    faces.flat(
      [p(-w, y1, floor), p(w, y1, floor), p(w, y2, floor), p(-w, y2, floor)],
      FRONT,
      dull,
      true,
    );
    // The terminal's locking tongue: a strip of the metal bent up towards the wire end, which
    // catches the window's edge and keeps the terminal in the sleeve.
    const t = TONGUE_HALF;
    const [ya, yb, top] = [y1 + 0.35 * MM, y2 - 0.45 * MM, half - 0.1 * MM];
    faces.flat(
      [p(-t, ya, floor), p(t, ya, floor), p(t, yb, top), p(-t, yb, top)],
      FRONT,
      metal,
      true,
    );
    faces.flat([p(-t, yb, floor), p(t, yb, floor), p(t, yb, top), p(-t, yb, top)], UP, metal, true);
    for (const x of [-t, t]) {
      const out = new Vector3(Math.sign(x), 0, 0);
      faces.flat([p(x, ya, floor), p(x, yb, floor), p(x, yb, top)], out, metal, true);
    }

    // The strain relief, narrowing towards the wire, and its flat end.
    const sides = low ? 6 : 12;
    const end = SLEEVE_L + RELIEF_L;
    const neck = WIRE_R + 0.2 * MM;
    faces.round(SLEEVE_L, RELIEF_R, end, neck, sides, plastic);
    faces.flat(
      Array.from({ length: sides }, (_, i) => {
        const a = (i / sides) * Math.PI * 2;
        return new Vector3(Math.cos(a) * neck, end, Math.sin(a) * neck);
      }),
      UP,
      shade,
    );

    // The plug's own pin, seen in the gap under the sleeve.
    const q = PIN_HALF;
    const [from, to] = [-SEAT - 0.6 * MM, RIM_ALONG];
    for (const sign of [1, -1]) {
      const [x, z] = [q * sign, q * sign];
      faces.flat(
        [p(x, from, -q), p(x, from, q), p(x, to, q), p(x, to, -q)],
        new Vector3(sign, 0, 0),
        metal,
        true,
      );
      faces.flat(
        [p(-q, from, z), p(q, from, z), p(q, to, z), p(-q, to, z)],
        new Vector3(0, 0, sign),
        metal,
        true,
      );
    }
    return faces.build();
  });
}

/** Black moulded plastic, with the crimp and the pin in bright metal (see the map above). */
function plugMaterial(kit: Kit): Material {
  if (kit.tier === "low") return kit.std("dupont", { vertexColors: true, roughness: 0.5 });
  const map = kit.texture(
    "dupont-map",
    2,
    1,
    (ctx) => {
      // Green is roughness, blue is metalness: plastic on the left, tin on the right.
      ctx.fillStyle = "rgb(0,118,0)";
      ctx.fillRect(0, 0, 1, 1);
      ctx.fillStyle = "rgb(0,76,235)";
      ctx.fillRect(1, 0, 1, 1);
    },
    false,
  );
  // Two pixels, read whole: no blending between plastic and metal.
  map.magFilter = map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  return kit.std("dupont", {
    vertexColors: true,
    roughness: 1,
    metalness: 1,
    roughnessMap: map,
    metalnessMap: map,
  });
}

/** The unit vector `v` with its part along `along` taken out, or null when nothing is left. */
function across(v: Vector3, along: Vector3): Vector3 | null {
  const out = v.clone().addScaledVector(along, -v.dot(along));
  return out.lengthSq() < 1e-6 ? null : out.normalize();
}

/**
 * The way the `nth` plug on one pin points. A real pin takes one plug, so the others lean away
 * from the first like a hand of cards, to keep every wire's end in sight.
 */
function leaning(dir: Vector3, nth: number): Vector3 {
  if (nth <= 0) return dir.clone();
  const lying = Math.abs(dir.y) < 0.5;
  // A plug lying near the desk can only lean up; one standing up leans to the front and back
  // in turn (a header's neighbours are to its left and right).
  const towards = across(lying ? UP : FRONT, dir) ?? across(RIGHT, dir);
  if (!towards) return dir.clone();
  const step = lying ? nth : Math.ceil(nth / 2);
  const sign = lying || nth % 2 === 1 ? 1 : -1;
  const angle = sign * Math.min(step * (lying ? 0.38 : 0.28), lying ? 1.15 : 0.98);
  return dir
    .clone()
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(towards, Math.sin(angle))
    .normalize();
}

/**
 * The plug of a jumper wire, pushed onto a socket (in world space). `nth` counts the plugs
 * already on the same socket: 0 for the first.
 */
export function plugOn(kit: Kit, socket: Socket, nth: number): WireStart & { object: Object3D } {
  const dir = leaning(socket.dir, nth);
  // A lying plug has a flat side on the desk and its window on top; a standing one is square
  // to the header and shows its window to the student.
  const lying = Math.abs(socket.dir.y) < 0.5;
  const z = across(lying ? UP : FRONT, dir) ?? across(RIGHT, dir) ?? FRONT.clone();
  const x = dir.clone().cross(z);

  const mouth = socket.at.clone().addScaledVector(dir, SEAT);
  // A leg near the desk: the sleeve is thicker than the leg is high, so it rests on the desk
  // and the leg bends up into it, as a real one does.
  const half = SLEEVE_W / 2;
  const lowest = mouth.y + Math.min(0, dir.y * PLUG_L) - half * (Math.abs(x.y) + Math.abs(z.y));
  if (lowest < 0.1) mouth.y += 0.1 - lowest;

  const object = new Mesh(plugGeometry(kit), plugMaterial(kit));
  object.position.copy(mouth);
  object.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, dir, z));
  object.castShadow = object.receiveShadow = true;

  const tip = mouth.clone().addScaledVector(dir, PLUG_L);
  if (kit.tier === "low") lowTips.add(tip);
  return { object, tip, dir };
}

// ---- the path ----

/** A wire's path: a smooth curve through points that are close together where it bends. */
class WirePath extends CatmullRomCurve3 {
  constructor(
    points: Vector3[],
    readonly low: boolean,
  ) {
    super(points, false, "centripetal");
  }
}

/** The larger of two heights above the desk, with the corner where they cross rounded off. */
function over(a: number, b: number): number {
  const hi = Math.max(a, b);
  const w = Math.min(10, 2 * Math.min(a, b));
  const d = Math.abs(a - b);
  return w < 1e-6 || d >= w ? hi : hi + ((w - d) * (w - d)) / (4 * w);
}

/** How one end of a wire comes down, seen from the side. */
type Descent = { angle: number; straight: number; run: number };

/**
 * One end of a wire seen from the side. It leaves its plug at height `h`, tilted up by `tilt`
 * (0 is flat, a quarter turn is straight up), bends over the top, falls in a straight line no
 * steeper than `steepest`, and bends the other way to run out flat at height `level`: two arcs
 * of a circle with a straight piece between, which is how a stiff wire hangs. `k` shrinks both
 * bends when there is no room for them.
 */
function descent(h: number, tilt: number, level: number, k: number, steepest: number): Descent {
  const r = (TOP_R + LAND_R) * k;
  const drop = Math.max(0, h + TOP_R * k * (1 - Math.cos(tilt)) - level);
  const turning = r * (1 - Math.cos(steepest));
  // Not far to come down: the two bends meet before the wire is as steep as it could be.
  const angle = drop >= turning ? steepest : Math.acos(clamp(1 - drop / r, -1, 1));
  const straight = drop >= turning ? (drop - turning) / Math.sin(steepest) : 0;
  const run = TOP_R * k * Math.sin(tilt) + r * Math.sin(angle) + straight * Math.cos(angle);
  return { angle, straight, run };
}

/**
 * The points of that shape as [distance along the path, height] pairs added to `out`, the
 * plug's end left out. `squeeze` pulls them together when the path is shorter than the shape.
 */
function settle(
  h: number,
  tilt: number,
  k: number,
  { angle, straight }: Descent,
  squeeze: number,
  low: boolean,
  out: [number, number][],
) {
  const [r1, r2] = [TOP_R * k, LAND_R * k];
  const step = low ? 0.34 : 0.2;
  // Over the top: from the plug's tilt to falling at `angle`.
  const over = Math.max(1, Math.ceil((tilt + angle) / step));
  for (let i = 1; i <= over; i++) {
    const t = tilt - ((tilt + angle) * i) / over;
    out.push([
      squeeze * r1 * (Math.sin(tilt) - Math.sin(t)),
      h + r1 * (Math.cos(t) - Math.cos(tilt)),
    ]);
  }
  const x1 = r1 * (Math.sin(tilt) + Math.sin(angle));
  const y1 = h + r1 * (Math.cos(angle) - Math.cos(tilt));
  // The straight fall, with a point every few units so a part under it is not missed.
  const pieces = straight > 0.5 ? Math.floor(straight / 9) + 1 : 0;
  for (let i = 1; i <= pieces; i++) {
    const d = (straight * i) / pieces;
    out.push([squeeze * (x1 + d * Math.cos(angle)), y1 - d * Math.sin(angle)]);
  }
  const x2 = x1 + straight * Math.cos(angle);
  const y2 = y1 - straight * Math.sin(angle);
  // Landing: back to flat.
  const land = angle > 1e-3 ? Math.max(1, Math.ceil(angle / step)) : 0;
  for (let i = 1; i <= land; i++) {
    const t = angle * (1 - i / land);
    out.push([
      squeeze * (x2 + r2 * (Math.sin(angle) - Math.sin(t))),
      y2 - r2 * (Math.cos(t) - Math.cos(angle)),
    ]);
  }
}

/**
 * The path of a wire from one plug to the other. `obstacles` are the boxes of the parts on the
 * desk (world space, the desk's top is y = 0). `index` is the wire's place in the circuit, to
 * keep wires that run side by side apart.
 *
 * It is worked out in two steps. Seen from above, the wire runs from plug to plug with a bow to
 * one side (its slack). Seen from the side, it comes out of each plug, settles to the desk and
 * is lifted over whatever the first step crosses. Every step changes smoothly when a plug or a
 * part moves, so a wire never jumps while a part is dragged.
 */
export function routeWire(
  a: WireStart,
  b: WireStart,
  obstacles: readonly Box3[],
  index: number,
): Curve<Vector3> {
  const low = lowTips.has(a.tip) || lowTips.has(b.tip);
  const a1 = a.tip.clone().addScaledVector(a.dir, STIFF);
  const b1 = b.tip.clone().addScaledVector(b.dir, STIFF);
  a1.y = Math.max(a1.y, REST);
  b1.y = Math.max(b1.y, REST);

  // ---- from above ----
  let cx = b1.x - a1.x;
  let cz = b1.z - a1.z;
  const span = Math.hypot(cx, cz);
  if (span < 1e-3) [cx, cz] = [1, 0];
  else [cx, cz] = [cx / span, cz / span];
  // A plug that points sideways sends its wire that way first. One that points away from the
  // other end needs room to turn round.
  const reach = clamp(span * 0.4, 12, 80);
  const awayA = Math.max(0, -(a.dir.x * cx + a.dir.z * cz));
  const awayB = Math.max(0, b.dir.x * cx + b.dir.z * cz);
  const ka = reach + 45 * awayA;
  const kb = reach + 45 * awayB;
  const [ax, az, bx, bz] = [a1.x, a1.z, b1.x, b1.z];
  const [pax, paz] = [ax + a.dir.x * ka, az + a.dir.z * ka];
  const [pbx, pbz] = [bx + b.dir.x * kb, bz + b.dir.z * kb];
  // The slack: a bow to one side, a little off-centre, different for every wire.
  const side = chance(index, 1) < 0.5 ? -1 : 1;
  // Two plugs standing close together have no room for a wire to bend over between them, so it
  // loops out to one side as well.
  const stand = TOP_R * (Math.max(0, a.dir.y) + Math.max(0, b.dir.y));
  const bow =
    side *
    (Math.min(span * (0.04 + 0.05 * chance(index, 2)), 40) +
      0.45 * stand * smooth(1 - span / Math.max(stand, 1e-3)));
  const skew = (chance(index, 3) - 0.5) * 0.9;

  const PLAN = 48;
  const xs = new Float64Array(PLAN + 1);
  const zs = new Float64Array(PLAN + 1);
  const along = new Float64Array(PLAN + 1);
  for (let i = 0; i <= PLAN; i++) {
    const t = i / PLAN;
    const u = 1 - t;
    const [w0, w1, w2, w3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    const wave = Math.sin(Math.PI * t);
    const off = bow * wave * wave * (1 + skew * Math.cos(Math.PI * t));
    xs[i] = w0 * ax + w1 * pax + w2 * pbx + w3 * bx - cz * off;
    zs[i] = w0 * az + w1 * paz + w2 * pbz + w3 * bz + cx * off;
    if (i > 0) {
      const step = Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!);
      along[i] = along[i - 1]! + step;
    }
  }
  const length = Math.max(along[PLAN]!, 1e-3);
  /** The place on the desk at a distance along the path. Ask in rising order. */
  let cursor = 0;
  const place = (s: number, y: number): Vector3 => {
    while (cursor < PLAN - 1 && along[cursor + 1]! < s) cursor++;
    const [s0, s1] = [along[cursor]!, along[cursor + 1]!];
    const f = s1 > s0 ? clamp((s - s0) / (s1 - s0), 0, 1) : 0;
    return new Vector3(
      xs[cursor]! + (xs[cursor + 1]! - xs[cursor]!) * f,
      y,
      zs[cursor]! + (zs[cursor + 1]! - zs[cursor]!) * f,
    );
  };

  // ---- from the side ----
  const [ha, hb] = [a1.y, b1.y];
  const tilt = (dir: Vector3) => clamp(Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), 0, Math.PI / 2);
  const [tiltA, tiltB] = [tilt(a.dir), tilt(b.dir)];
  // No two wires hang at quite the same angle.
  const steepA = FALL * (0.85 + 0.3 * chance(index, 4));
  const steepB = FALL * (0.85 + 0.3 * chance(index, 5));
  const room = 0.94 * length;
  const need = (level: number, k: number) =>
    descent(ha, tiltA, level, k, steepA).run + descent(hb, tiltB, level, k, steepB).run;
  /** The highest the middle can be: the top of the lower end's bend. */
  const crest = (k: number) =>
    Math.min(ha + TOP_R * k * (1 - Math.cos(tiltA)), hb + TOP_R * k * (1 - Math.cos(tiltB)));
  // The height of the wire's middle. On the desk when the wire is long enough to come down at
  // both ends. When it is not, it hangs between its plugs, as low as its length lets it. Shorter
  // still, it arches from one plug to the other with tighter bends. Found by halving, which
  // gives the same answer every time and one that moves smoothly with the plugs.
  let level = REST;
  let k = 1;
  if (need(REST, 1) > room) {
    if (need(crest(1), 1) <= room) {
      let [lo, hi] = [REST, crest(1)];
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (need(mid, 1) > room) lo = mid;
        else hi = mid;
      }
      level = hi;
    } else {
      let [lo, hi] = [0.02, 1];
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (need(crest(mid), mid) > room) hi = mid;
        else lo = mid;
      }
      k = lo;
      level = crest(k);
    }
  }
  const downA = descent(ha, tiltA, level, k, steepA);
  const downB = descent(hb, tiltB, level, k, steepB);
  const fit = downA.run + downB.run > length ? length / (downA.run + downB.run) : 1;
  const [sa, sb] = [downA.run * fit, length - downB.run * fit];

  const profile: [number, number][] = [[0, ha]];
  settle(ha, tiltA, k, downA, fit, low, profile);
  const middle = Math.floor((sb - sa) / 9);
  for (let i = 1; i <= middle; i++) profile.push([sa + ((sb - sa) * i) / (middle + 1), level]);
  const ending: [number, number][] = [];
  settle(hb, tiltB, k, downB, fit, low, ending);
  for (let i = ending.length - 1; i >= 0; i--) {
    const [s, y] = ending[i]!;
    profile.push([length - s, y]);
  }
  profile.push([length, hb]);

  // ---- over the parts ----
  // The height of what lies under the path, every few units along it.
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i <= PLAN; i++) {
    x0 = Math.min(x0, xs[i]!);
    x1 = Math.max(x1, xs[i]!);
    z0 = Math.min(z0, zs[i]!);
    z1 = Math.max(z1, zs[i]!);
  }
  const near = obstacles.filter(
    (box) =>
      box.max.y > 0 &&
      box.max.x + PAD > x0 &&
      box.min.x - PAD < x1 &&
      box.max.z + PAD > z0 &&
      box.min.z - PAD < z1,
  );
  /** [distance along the path, height of the part there, how far the wire takes to come off it] */
  const hills: [number, number, number][] = [];
  if (near.length > 0) {
    const count = clamp(Math.ceil(length / 6), 8, 200);
    cursor = 0;
    const spots = Array.from({ length: count + 1 }, (_, i) => place((length * i) / count, 0));
    spots.forEach((at, i) => {
      // The way across the path here: left of the way it runs.
      const from = spots[Math.max(i - 1, 0)]!;
      const to = spots[Math.min(i + 1, count)]!;
      const run = Math.hypot(to.x - from.x, to.z - from.z) || 1;
      const [nx, nz] = [-(to.z - from.z) / run, (to.x - from.x) / run];
      let top = 0;
      for (const box of near) {
        const [bx0, bx1] = [box.min.x - PAD, box.max.x + PAD];
        const [bz0, bz1] = [box.min.z - PAD, box.max.z + PAD];
        if (at.x <= bx0 || at.x >= bx1 || at.z <= bz0 || at.z >= bz1) continue;
        // How far the wire would have to move sideways to be clear of this part. A part that
        // only just reaches under the wire lifts it a little, not all at once.
        const clear = (dx: number, dz: number) =>
          Math.min(
            Math.abs(dx) > 1e-9 ? (dx > 0 ? bx1 - at.x : at.x - bx0) / Math.abs(dx) : Infinity,
            Math.abs(dz) > 1e-9 ? (dz > 0 ? bz1 - at.z : at.z - bz0) / Math.abs(dz) : Infinity,
          );
        const under = Math.min(clear(nx, nz), clear(-nx, -nz));
        top = Math.max(top, box.max.y * smooth(under / RAMP));
      }
      if (top > 0.05) hills.push([(length * i) / count, top, 14 + top]);
    });
  }

  const points: Vector3[] = [a.tip.clone().addScaledVector(a.dir, -0.6 * MM)];
  cursor = 0;
  const last = profile.length - 1;
  profile.forEach(([s, y], i) => {
    let height = y;
    if (hills.length > 0 && i > 0 && i < last) {
      // A wire hangs off the edge of a part in a soft S, never straight down.
      let lift = 0;
      for (const [at, top, fall] of hills) {
        const gap = Math.abs(s - at) - HOLD;
        if (gap < fall) lift = Math.max(lift, top * (1 - smooth(gap / fall)));
      }
      // Close to a plug the wire is where the plug puts it, even inside the part's own box.
      const free = Math.min(ha + 1.5 * s, hb + 1.5 * (length - s)) - REST;
      height = REST + over(y - REST, Math.min(lift, Math.max(free, 0)));
    }
    // Two points in one place would put a kink in the curve: keep the first.
    const point = place(s, height);
    if (i === 0 || point.distanceTo(points[points.length - 1]!) > 0.4) points.push(point);
  });
  points.push(b.tip.clone().addScaledVector(b.dir, -0.6 * MM));
  return new WirePath(points, low);
}

// ---- the wire's shape ----

/** What growWire needs to know about a wire made by wireGeometry. */
const made = new WeakMap<BufferGeometry, { sides: number; lengths: Float32Array }>();

/** The wire's shape along its path. `fat` is for the halo around a selected wire. */
export function wireGeometry(curve: Curve<Vector3>, fat = 1): BufferGeometry {
  const path = curve instanceof WirePath ? curve : null;
  const low = path?.low ?? false;
  const sides = low ? 8 : 10;
  const radius = WIRE_R * fat;
  // Places to look at: every point the path was drawn through and the middle of every gap.
  const looks = (path ? path.points.length - 1 : 32) * 2;
  const spots = curve.getPoints(looks);

  // A ring where the wire has turned enough to show, or run far enough without one. A cheap
  // phone gets fewer rings, but enough that a bend still looks bent from close up: a student
  // can go as close as 4 cm there too, and a wire is a few hundred triangles either way.
  const turnMax = low ? 0.19 : 0.13;
  const runMax = low ? 36 : 26;
  const keep: number[] = [0];
  const before = new Vector3();
  const after = new Vector3();
  let turned = 0;
  let run = 0;
  for (let i = 1; i < looks; i++) {
    before.subVectors(spots[i]!, spots[i - 1]!);
    after.subVectors(spots[i + 1]!, spots[i]!);
    run += before.length();
    if (before.lengthSq() > 1e-8 && after.lengthSq() > 1e-8) turned += before.angleTo(after);
    if (turned >= turnMax || run >= runMax) {
      keep.push(i);
      turned = 0;
      run = 0;
    }
  }
  keep.push(looks);

  const rings = keep.length;
  const position = new Float32Array(rings * sides * 3);
  const normal = new Float32Array(rings * sides * 3);
  const lengths = new Float32Array(rings);
  const tangent = new Vector3();
  const n = new Vector3();
  const bi = new Vector3();
  keep.forEach((at, ring) => {
    const here = spots[at]!;
    const from = spots[Math.max(at - 1, 0)]!;
    const to = spots[Math.min(at + 1, looks)]!;
    after.subVectors(to, from);
    if (after.lengthSq() > 1e-8) tangent.copy(after).normalize();
    else if (ring === 0) tangent.copy(UP);
    // Carry the ring's first corner along the wire without twisting it.
    if (ring === 0) n.copy(Math.abs(tangent.y) < 0.9 ? UP : RIGHT);
    n.addScaledVector(tangent, -n.dot(tangent));
    if (n.lengthSq() < 1e-8) n.copy(Math.abs(tangent.y) < 0.9 ? UP : RIGHT).cross(tangent);
    n.normalize();
    bi.crossVectors(tangent, n);
    for (let j = 0; j < sides; j++) {
      const angle = (j / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const o = (ring * sides + j) * 3;
      const [nx, ny, nz] = [c * n.x + s * bi.x, c * n.y + s * bi.y, c * n.z + s * bi.z];
      normal[o] = nx;
      normal[o + 1] = ny;
      normal[o + 2] = nz;
      position[o] = here.x + radius * nx;
      position[o + 1] = here.y + radius * ny;
      position[o + 2] = here.z + radius * nz;
    }
    if (ring > 0) lengths[ring] = lengths[ring - 1]! + here.distanceTo(spots[keep[ring - 1]!]!);
  });

  // Ring after ring, so the first part of the index is the first part of the wire.
  const index = new Uint16Array((rings - 1) * sides * 6);
  let k = 0;
  for (let ring = 0; ring + 1 < rings; ring++) {
    for (let j = 0; j < sides; j++) {
      const a = ring * sides + j;
      const d = ring * sides + ((j + 1) % sides);
      const [b, c] = [a + sides, d + sides];
      index.set([a, d, b, b, d, c], k);
      k += 6;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  made.set(geometry, { sides, lengths });
  return geometry;
}

export function wireMaterial(kit: Kit, colour: string): Material {
  return pvc(kit, colour);
}

/** Show only the first part of a wire made by wireGeometry: 0 is nothing, 1 is all of it. */
export function growWire(geometry: BufferGeometry, t: number) {
  const info = made.get(geometry);
  if (!info || t >= 1) {
    geometry.setDrawRange(0, Infinity);
    return;
  }
  // By length, so the wire grows at one speed through its bends and its straight run.
  const { sides, lengths } = info;
  const last = lengths.length - 1;
  const target = clamp(t, 0, 1) * (lengths[last] ?? 0);
  let rings = 0;
  while (rings < last && lengths[rings]! < target) rings++;
  geometry.setDrawRange(0, rings * sides * 6);
}
