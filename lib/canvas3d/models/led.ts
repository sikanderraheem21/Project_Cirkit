// A 5 mm through-hole LED (the T-1 3/4 package), red, yellow, green or blue, at its real size: a diffused epoxy
// body 8.6 mm tall with a 5 mm dome and a 5.8 mm flange that has a flat on the cathode side.
// Through the epoxy you see what makes an LED look like one: the cathode's wide anvil carrying
// the reflector cup with the die in it, the anode's thin post, and the bond wire between them.
//
// How it sits. It stands 5 mm off the desk on its two 0.5 mm square tinned legs, which are bent
// forward the way people bend them to push jumper plugs on: down from the flange (with the tie
// bar bumps that stop a real LED at the board), round a bend, a short foot flat on the desk, then
// rising a little to the middle of a plug lying on the desk. The cathode ends at its pin; the
// anode is the long leg and runs 2 mm further. Other honest signs of which leg is which: the flat
// on the flange and the big anvil are on the cathode side.
//
// Lit. The epoxy glows from inside (hotter towards the top of the dome, where the lens gathers
// the light), a hot spot sits above the cup and the die burns white. On a good device the hot
// spot is bright enough for the picture's glow pass (pipeline.ts: it starts at 3.6), and the
// epoxy stays under it: fitted to the screen at the scene's exposure of 1.4, anything much
// brighter than 2 washes out towards pink (NeutralToneMapping; a red body at 3.4 came out
// coral, at 1.6 red, in pictures on 2026-12-25). A cheap phone has no glow pass: there a soft
// halo and a pool of light on the desk are added on top. All of it follows the brightness
// from 0 to 1.
//
// The epoxy's colours are those of real parts; the light's colour is the interface's `ledOn`.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - LatheGeometry(points, segments) puts a vertex at x = r sin φ, z = r cos φ; a piece of the
//   outline that runs (dx, dy) faces (dy, -dx), so the outline runs out along the bottom and up
//   the outside; normals are averaged between neighbouring pieces, so a point given twice makes
//   a hard edge; `uv.y` is the point's number, not its height (src/geometries/LatheGeometry.js).
//   The UVs are set again here so the glow ramp follows the real height.
// - A transparent material with `side: DoubleSide` is drawn twice, back faces first and then
//   front faces, unless `forceSinglePass` (src/renderers/WebGLRenderer.js, renderObject): the far
//   wall of the epoxy shows behind the lead frame and the near wall in front of it.
// - Transparent things are drawn after opaque ones, sorted by `renderOrder` and then from far to
//   near (src/renderers/webgl/WebGLRenderLists.js). The hot spot is a sprite inside the epoxy; it
//   must be drawn before the epoxy, which writes depth, so it gets the lower `renderOrder`.
// - An emissive map multiplies the emissive colour, after `emissiveIntensity`
//   (src/renderers/shaders/ShaderChunk/emissivemap_fragment.glsl.js).
// - ExtrudeGeometry pulls a Shape along its own z by `depth`; a bevel adds `bevelThickness` at
//   each end, and `bevelOffset = -bevelSize` keeps the outline its size
//   (src/geometries/ExtrudeGeometry.js).
// - MeshPhysicalMaterial's `ior` sets how strongly a non-metal reflects, ((ior - 1) / (ior + 1))²,
//   and `clearcoat` adds a second, glossy layer on top (src/materials/MeshPhysicalMaterial.js,
//   src/renderers/shaders/ShaderChunk/lights_physical_fragment.glsl.js).
// - SpriteMaterial is transparent by default and a Sprite always faces the camera, 1 by 1 times
//   its `scale` (src/materials/SpriteMaterial.js, src/objects/Sprite.js).
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  type Matrix4,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
} from "three";
import { pinDirection } from "@/lib/canvas/layout";
import { type Kit, MM, PITCH } from "../kit";
import { ledEpoxy, tin } from "../materials";
import { fuse, place } from "./common";
import type { ModelBuilder, Socket } from "./types";

// ---- the real part, in millimetres (heights from the underside of the flange) ----

const BODY_H = 8.6;
const DOME_R = 2.5;
const FLANGE_R = 2.9;
const FLANGE_H = 1;
/** The flat on the cathode side is cut this far from the middle. */
const FLAT = 2.55;
/** The legs are stamped from 0.5 mm sheet: square. */
const LEG = 0.5;
/** The underside of the flange stands this far above the desk. */
const STAND = 5;
/** The inside radius of the legs' bend. */
const BEND = 1;
/** How much of each leg lies flat on the desk after the bend. */
const FOOT = 1.4;
/** The anode is the long leg. */
const LONGER = 2;
/** The die sits on the floor of the cup. */
const CUP_FLOOR = 4.72;
/** Where the glow is hottest: just above the cup, under the middle of the dome. */
const HOT_Y = 5.7;

/** How see-through the epoxy is: you can look into it when it is off, less when it glows. */
const OPACITY_OFF = 0.5;
const OPACITY_LIT = 0.66;

/** Where a wire's plug holds a leg: the middle of a plug lying on the desk. */
const SOCKET_Y = PITCH / 2;

type Tint = {
  /** The light's colour. */
  on: string;
  /** The pure colour the epoxy glows in: a real LED's light is more saturated than `on`. */
  body: string;
  /** The epoxy's own colour, not lit. */
  epoxy: string;
  /** How bright the epoxy glows at full brightness (emissive intensity). */
  glow: number;
  /** How bright the hot spot inside is at full brightness. */
  core: number;
  /**
   * The epoxy's glow on a cheap phone. There is no glow pass to feed there, and anything much
   * over 0.8 is washed out towards pink or white when the picture is fitted to the screen
   * (NeutralToneMapping at the scene's exposure of 1.4; seen in pictures on 2026-12-25).
   */
  plain: number;
};

/** A real green LED's light and its epoxy. */
const GREEN = { on: "#5fe07a", body: "#2fe35c", epoxy: "#167a33", glow: 2.2, core: 9, plain: 0.7 };
// Yellow and blue: picked by eye to sit beside the green one, not measured from a part.
const YELLOW = {
  on: "#ffd84a",
  body: "#ffc21a",
  epoxy: "#a37c10",
  glow: 1.9,
  core: 14,
  plain: 0.75,
};
const BLUE = { on: "#6aa8ff", body: "#2f7bff", epoxy: "#143c8f", glow: 2.2, core: 12, plain: 0.7 };
const TINTS: Record<string, Tint> = { green: GREEN, yellow: YELLOW, blue: BLUE };
/** A red LED's epoxy; its light is the interface's `ledOn`. */
const RED = { body: "#ff2a12", epoxy: "#a31219", glow: 1.6, core: 24, plain: 0.8 };

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

// ---------------------------------------------------------------------------------------------
// Shapes

/**
 * A bar or a wire that follows `path`. The path must lie in one plane and `side` is the unit
 * vector square to that plane. `half` is half its thickness; with `cut` the four long edges are
 * flattened by that much (eight sides), without it the bar is square. Not indexed, so it can go
 * into `fuse`.
 */
export function sweep(
  path: readonly Vector3[],
  side: Vector3,
  half: number,
  cut = 0,
): BufferGeometry {
  const a = half;
  const b = half - cut;
  // The section, anticlockwise seen from the end of the path looking back: [along side, up].
  const section: [number, number][] =
    cut > 0
      ? [
          [a, -b],
          [a, b],
          [b, a],
          [-b, a],
          [-a, b],
          [-a, -b],
          [-b, -a],
          [b, -a],
        ]
      : [
          [a, -a],
          [a, a],
          [-a, a],
          [-a, -a],
        ];
  const n = section.length;
  const at = (i: number) => path[i] ?? new Vector3();
  const corner = (k: number) => section[((k % n) + n) % n] ?? [0, 0];
  // At each point: the way the path runs (halfway between the pieces before and after), and
  // "up" for the section, square to it in the path's plane.
  const ups = path.map((p, i) => {
    const run = new Vector3();
    if (i > 0)
      run.add(
        p
          .clone()
          .sub(at(i - 1))
          .normalize(),
      );
    if (i + 1 < path.length)
      run.add(
        at(i + 1)
          .clone()
          .sub(p)
          .normalize(),
      );
    return run.normalize().cross(side).normalize();
  });
  const point = (i: number, k: number) => {
    const [s, u] = corner(k);
    return at(i)
      .clone()
      .addScaledVector(side, s)
      .addScaledVector(ups[i] ?? side, u);
  };
  const facing = (i: number, k: number) => {
    const [s0, u0] = corner(k);
    const [s1, u1] = corner(k + 1);
    return side
      .clone()
      .multiplyScalar(u1 - u0)
      .addScaledVector(ups[i] ?? side, s0 - s1)
      .normalize();
  };

  const pos: number[] = [];
  const nor: number[] = [];
  const put = (p: Vector3, normal: Vector3) => {
    pos.push(p.x, p.y, p.z);
    nor.push(normal.x, normal.y, normal.z);
  };
  for (let i = 0; i + 1 < path.length; i++) {
    for (let k = 0; k < n; k++) {
      const [p0, p1, p2, p3] = [point(i, k), point(i, k + 1), point(i + 1, k + 1), point(i + 1, k)];
      const [n0, n1] = [facing(i, k), facing(i + 1, k)];
      put(p0, n0);
      put(p1, n0);
      put(p2, n1);
      put(p0, n0);
      put(p2, n1);
      put(p3, n1);
    }
  }
  // The two cut ends.
  const last = path.length - 1;
  for (const [i, towards] of [
    [0, -1],
    [last, 1],
  ] as const) {
    const out = (ups[i] ?? side).clone().cross(side).multiplyScalar(-towards).normalize();
    for (let k = 0; k < n; k++) {
      put(at(i), out);
      put(point(i, towards > 0 ? k : k + 1), out);
      put(point(i, towards > 0 ? k + 1 : k), out);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  geometry.setAttribute(
    "uv",
    new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2),
  );
  return geometry;
}

/** The epoxy body: one smooth turned shape, with the flat cut into the flange at -x. */
function epoxyGeometry(kit: Kit): BufferGeometry {
  const high = kit.tier === "high";
  const edge = 0.12;
  const outline: [number, number][] = [
    [0, 0],
    [FLANGE_R - edge, 0],
    [FLANGE_R, edge],
    [FLANGE_R, FLANGE_H - edge],
    [FLANGE_R - edge, FLANGE_H],
    // Twice: a hard inside corner where the body rises from the flange.
    [DOME_R, FLANGE_H],
    [DOME_R, FLANGE_H],
    [DOME_R, BODY_H - DOME_R],
  ];
  const steps = high ? 14 : 6;
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    outline.push([Math.max(0, DOME_R * Math.cos(a)), BODY_H - DOME_R + DOME_R * Math.sin(a)]);
  }
  const geometry = new LatheGeometry(
    outline.map(([r, y]) => new Vector2(r, y)),
    high ? 48 : 20,
  );
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    uv.setY(i, y / BODY_H);
    if (y > FLANGE_H + 0.001 || position.getX(i) >= -FLAT) continue;
    position.setX(i, -FLAT);
    // The flat's wall faces straight out; the flange's top and underside keep facing up and down.
    const ny = normal.getY(i);
    if (Math.abs(ny) < 0.95) normal.setXYZ(i, -Math.sqrt(1 - ny * ny), ny, 0);
  }
  return geometry.scale(MM, MM, MM);
}

/** A flat piece of the lead frame, 0.5 mm thick, from its outline seen from the front. */
function plate(kit: Kit, outline: [number, number][]): BufferGeometry {
  const bevel = kit.tier === "high" ? 0.06 : 0;
  const shape = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
  return new ExtrudeGeometry(shape, {
    depth: LEG - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
  }).translate(0, 0, -LEG / 2 + bevel);
}

/**
 * The lead frame inside the epoxy, the cathode at -x: its anvil with the reflector cup, the
 * anode's post and the bond wire. `gap` is half the distance between the legs, in millimetres.
 */
function frameGeometry(kit: Kit, gap: number): BufferGeometry {
  const high = kit.tier === "high";
  const h = LEG / 2;
  const anvil = plate(kit, [
    [-gap - h, -0.05],
    [-gap + h, -0.05],
    [-gap + h, 2.5],
    [0.72, 3.3],
    [0.72, 4.45],
    [-1.95, 4.45],
    [-1.95, 3],
    [-gap - h, 2.5],
  ]);
  const post = plate(kit, [
    [gap - h, -0.05],
    [gap + h, -0.05],
    [gap + h, 2.5],
    [1.95, 3],
    [1.95, 4.7],
    [1.14, 4.7],
    [1.14, 3.1],
    [gap - h, 2.6],
  ]);
  // The cup is pressed into the top of the anvil: a cone with a flat floor for the die.
  const cup = new LatheGeometry(
    [
      [0.6, 4.4],
      [0.95, 5.25],
      [0.95, 5.25],
      [0.84, 5.25],
      [0.84, 5.25],
      [0.42, CUP_FLOOR],
      [0.42, CUP_FLOOR],
      [0, CUP_FLOOR],
    ].map(([r, y]) => new Vector2(r, y)),
    high ? 24 : 10,
  );
  const parts: BufferGeometry[] = [anvil, post, cup];
  if (high) {
    // The bond wire: a hair of gold from the top of the die over the cup's rim to the post.
    const [from, over, to] = [
      new Vector2(0.04, CUP_FLOOR + 0.14),
      new Vector2(0.5, 6.35),
      new Vector2(1.5, 4.7),
    ];
    const wire = Array.from({ length: 11 }, (_, i) => {
      const t = i / 10;
      const p = from
        .clone()
        .multiplyScalar((1 - t) ** 2)
        .addScaledVector(over, 2 * t * (1 - t))
        .addScaledVector(to, t * t);
      return new Vector3(p.x, p.y, 0);
    });
    parts.push(sweep(wire, new Vector3(0, 0, 1), 0.035));
  }
  return fuse(parts, true).scale(MM, MM, MM);
}

/**
 * The two legs below the flange, in the part's own space. Each goes down from the flange, round
 * the bend, along the desk and up a little to its socket; `far` is how far past its socket it
 * runs. The tie bar bumps sit just under the flange.
 */
function legsGeometry(
  kit: Kit,
  legs: readonly { x: number; z: number; far: number }[],
  from: number,
): BufferGeometry {
  const high = kit.tier === "high";
  const half = (LEG / 2) * MM;
  const r = (BEND + LEG / 2) * MM;
  const side = new Vector3(1, 0, 0);
  const parts: (BufferGeometry | readonly [BufferGeometry, Matrix4])[] = [];
  const bump = new BoxGeometry(1.15 * MM, 0.55 * MM, LEG * MM * 1.04);
  for (const leg of legs) {
    const path = [new Vector3(leg.x, STAND * MM + 0.2, from)];
    const turn = high ? 6 : 3;
    for (let i = 0; i <= turn; i++) {
      const a = (i / turn) * (Math.PI / 2);
      path.push(new Vector3(leg.x, half + r - r * Math.sin(a), from + r - r * Math.cos(a)));
    }
    // Off the desk in a gentle S, then straight into the plug.
    const lift = from + r + FOOT * MM;
    const level = Math.max(lift + 1, leg.z - 0.8 * MM);
    const rise = high ? 8 : 4;
    for (let i = 0; i <= rise; i++) {
      const t = i / rise;
      const s = t * t * (3 - 2 * t);
      path.push(new Vector3(leg.x, half + (SOCKET_Y - half) * s, lift + (level - lift) * t));
    }
    path.push(new Vector3(leg.x, SOCKET_Y, leg.z + leg.far));
    parts.push(sweep(path, side, half, high ? 0.05 * MM : 0));
    parts.push([bump, place(leg.x, (STAND - 1.25) * MM, from)]);
  }
  return fuse(parts, true);
}

/** How the glow falls off down the body: white at the top of the dome, dim at the flange. */
const glowRamp = (kit: Kit) =>
  kit.texture("led-glow-ramp", 4, 64, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgb(255,255,255)");
    g.addColorStop(0.3, "rgb(228,228,228)");
    g.addColorStop(0.6, "rgb(176,176,176)");
    g.addColorStop(0.88, "rgb(138,138,138)");
    g.addColorStop(1, "rgb(120,120,120)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });

/**
 * This LED's own epoxy (it lights up, so it cannot be shared): `ledEpoxy`, seen from both sides.
 * On a good device it is a physical material with the gloss of cast epoxy, so the softboxes show
 * as clean highlights on the dome.
 */
function epoxyMaterial(kit: Kit, tint: Tint): MeshStandardMaterial {
  const base = ledEpoxy(kit, tint.epoxy);
  if (kit.tier === "low") {
    const copy = base.clone();
    copy.side = DoubleSide;
    copy.emissive.set(tint.body);
    copy.opacity = OPACITY_OFF;
    return copy;
  }
  return new MeshPhysicalMaterial({
    color: base.color,
    roughness: base.roughness,
    transparent: true,
    opacity: OPACITY_OFF,
    side: DoubleSide,
    emissive: tint.body,
    emissiveIntensity: 0,
    emissiveMap: glowRamp(kit),
    // Epoxy resin bends light a little more than glass.
    ior: 1.56,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
}

// ---------------------------------------------------------------------------------------------

export const buildLed: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const high = kit.tier === "high";
  const group = new Group();
  const pins = Object.entries(layout.pins);
  const xs = pins.map(([, [x]]) => x);
  // The body stands where the drawing has it, in the middle between the two legs.
  const cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : layout.w / 2;
  const cz = layout.glow?.[1] ?? layout.h / 4;
  const gap = xs.length > 1 ? (Math.max(...xs) - Math.min(...xs)) / 2 : PITCH / 2;
  const cathode = layout.pins["C"];
  // The shapes are made with the cathode at -x: turn the head round if the drawing has it at +x.
  const turned = cathode !== undefined && cathode[0] > cx;

  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [px, pz]] of pins) {
    const out = pinDirection(spec.slug, pin);
    sockets[pin] = [{ at: new Vector3(px, SOCKET_Y, pz), dir: new Vector3(out.x, 0, out.y) }];
  }
  const legs = pins.map(([pin, [x, z]]) => ({ x, z, far: pin === "A" ? LONGER * MM : 0 }));
  const metal = tin(kit);
  group.add(
    kit.mesh(
      kit.share(`led-legs:${cz}:${legs.map((l) => `${l.x},${l.z},${l.far}`).join(";")}`, () =>
        legsGeometry(kit, legs, cz),
      ),
      // Matte tin plating, duller than the bright tin of `tin(kit)`: on these flat-sided legs
      // bright tin mirrors the lamp into glints that glow more than the LED's own light.
      kit.plain("#c9ccd1", 0.46, 0.9),
    ),
  );

  const tint: Tint = TINTS[String(spec.props.color)] ?? { ...RED, on: kit.theme.ledOn };
  const on = new Color(tint.on);
  // The hot middle of a lit LED washes out towards white, as it does in a photograph.
  const hot = on.clone().lerp(new Color("#ffffff"), 0.45);

  const head = new Group();
  head.position.set(cx, STAND * MM, cz);
  if (turned) head.rotation.y = Math.PI;
  group.add(head);

  // The lead frame is inside see-through epoxy: the body's shadow must not fall on it.
  const frame = kit.mesh(
    kit.share(`led-frame:${gap}`, () => frameGeometry(kit, gap / MM)),
    metal,
  );
  frame.castShadow = frame.receiveShadow = false;
  const dieOff = new Color("#4a4a44");
  const dieGlow = new MeshBasicMaterial({ color: dieOff });
  const die = kit.mesh(kit.box(0.3 * MM, 0.14 * MM, 0.3 * MM), dieGlow, 0, (CUP_FLOOR + 0.07) * MM);
  die.castShadow = die.receiveShadow = false;

  // The hot spot above the cup. Drawn before the epoxy, so the epoxy tints it.
  const core = new SpriteMaterial({
    map: kit.glow,
    color: "#000000",
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const spot = new Sprite(core);
  spot.position.set(0, HOT_Y * MM, 0);
  spot.scale.setScalar(6.4 * MM);
  spot.renderOrder = 1;
  spot.visible = false;

  const epoxy = epoxyMaterial(kit, tint);
  const body = kit.mesh(
    kit.share("led-epoxy", () => epoxyGeometry(kit)),
    epoxy,
  );
  body.receiveShadow = false;
  body.renderOrder = 2;
  head.add(frame, die, spot, body);

  // What the glow pass and the scene's real light do on a good device is faked on a cheap
  // phone: a soft halo round the dome. The pool of light on the desk stays on both, faint on
  // a good device, because only the two brightest LEDs get a real light.
  const pool = new MeshBasicMaterial({
    map: kit.glow,
    color: tint.on,
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  });
  const floor = kit.mesh(
    kit.share("led-pool", () => new PlaneGeometry(190, 190).rotateX(-Math.PI / 2)),
    pool,
    cx,
    0.4,
    cz,
  );
  floor.castShadow = floor.receiveShadow = false;
  floor.visible = false;
  group.add(floor);
  let halo: SpriteMaterial | null = null;
  let haze: Sprite | null = null;
  if (!high) {
    halo = new SpriteMaterial({
      map: kit.glow,
      color: tint.on,
      blending: AdditiveBlending,
      depthWrite: false,
      opacity: 0,
      toneMapped: false,
    });
    haze = new Sprite(halo);
    haze.position.set(cx, (STAND + HOT_Y) * MM, cz);
    haze.scale.setScalar(96);
    haze.renderOrder = 1;
    haze.visible = false;
    group.add(haze);
  }

  const height = (STAND + BODY_H) * MM;
  return {
    group,
    sockets,
    height,
    labelAt: new Vector3(cx, height + 9, cz),
    light: { at: new Vector3(cx, (STAND + BODY_H - DOME_R) * MM, cz), colour: on },
    setOutput(state) {
      const b = state.kind === "led" ? clamp01(state.brightness) : 0;
      const lit = b > 0;
      epoxy.emissiveIntensity = b * (high ? tint.glow : tint.plain);
      // A lit LED hides its inside in its own glare.
      epoxy.opacity = OPACITY_OFF + (OPACITY_LIT - OPACITY_OFF) * b;
      core.color.copy(hot).multiplyScalar(b * (high ? tint.core : 0.9));
      spot.visible = lit;
      dieGlow.color
        .copy(dieOff)
        .lerp(hot, Math.min(1, b * 4))
        .multiplyScalar(1 + b * 10);
      pool.opacity = b * (high ? 0.1 : 0.36);
      floor.visible = lit;
      if (halo && haze) {
        halo.opacity = b * 0.7;
        haze.visible = lit;
      }
    },
    dispose() {
      epoxy.dispose();
      core.dispose();
      dieGlow.dispose();
      pool.dispose();
      halo?.dispose();
    },
  };
};
