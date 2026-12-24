// The capacitive soil moisture sensor v1.2: a long black board that ends in a point. Two thirds
// of it is the probe (a copper plate and a guard track under the black mask, with the name printed
// along it); the rest, above the white "do not push past here" line, holds a 555 timer chip, a
// small regulator, a handful of chip parts and a white three-pin socket.
//
// How it sits: every part on it is surface-mounted, so the underside is bare and the board lies
// flat on the desk. The drawing is smaller than the real board (98 mm), so the board fits the
// drawing and the socket keeps its real size, as the drawing has it.
//
// The pins are 1.6 mm apart in the layout, closer than a jumper plug is wide, so three plugs on
// this part overlap each other where they meet the socket. Only the layout can change that.
//
// The lab's slider for this part is "Soil wetness", from Wet (250, t = 0) to Dry (750, t = 1).
// `setValue` shows it as a probe just pulled out of the soil: a wet band with beads of water that
// reaches from the tip up to the line when the soil is wettest, and is gone when it is dry.
//
// This file also holds what the water level sensor shares with it: `sot23`, `chipPads`,
// `printParts` and `wetFilm`.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - A texture's UVs are scaled by `repeat`, then `offset` is added (Texture.updateMatrix,
//   Matrix3.setUvTransform), each texture of a material has its own transform
//   (WebGLMaterials.js: mapTransform, normalMapTransform), and it is read again for every picture
//   while `matrixAutoUpdate` is true. So sliding the wet band is two numbers, no new picture.
// - Outside 0 to 1 a texture repeats its edge pixel (`wrapS` is ClampToEdgeWrapping by default,
//   src/textures/Texture.js): the wet picture's first column is dry and its last is plain film.
// - Texture.clone() shares the picture (`source`), and textures with the same source and the
//   same settings share one upload: `offset` and `repeat` are not part of the key
//   (WebGLTextures.js getTextureCacheKey), so a copy for every sensor costs no memory.
// - With `blending: CustomBlending` the colour written is src × blendSrc + dst × blendDst
//   (WebGLState.js setBlending), and the shader multiplies its colour by alpha only when
//   `premultipliedAlpha` is set (premultiplied_alpha_fragment.glsl.js). OneFactor and
//   OneMinusSrcAlphaFactor therefore add the water's whole reflection and let alpha only darken
//   what is under it, which is what a clear film does.
// - MeshPhysicalMaterial's `ior` sets how much a surface mirrors head-on, ((ior - 1) / (ior + 1))²,
//   and `specularIntensity` scales that and the mirror-like shine at a glancing angle
//   (lights_physical_fragment.glsl.js). A material with no `envMap` of its own takes the scene's
//   surroundings at the scene's strength (WebGLRenderer.js: `scene.environmentIntensity`).
// - `alphaTest` throws away pixels whose alpha (the map's alpha times `opacity`) is below it
//   (alphatest_fragment.glsl.js): the dry part of the band draws nothing at all.
// - A tangent-space normal map on a geometry without tangents takes its frame from the UVs
//   (normalmap_pars_fragment.glsl.js getTangentFrame): red leans along u, green along v.
// - Matrix4.makeRotationZ: x' = x cos θ - y sin θ, y' = x sin θ + y cos θ. A quarter turn about z
//   lays a shape built along +y down along -x (used through `place` in common.ts).
import {
  BoxGeometry,
  type BufferGeometry,
  type CanvasTexture,
  CustomBlending,
  Group,
  type Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Vector3,
} from "three";
import { type Kit, MM } from "../kit";
import { epoxy, MASK, nylon, tin, withPrint } from "../materials";
import {
  board,
  boardArt,
  type BoardPainter,
  BOARD_T,
  type ChipPart,
  chipParts,
  decal,
  fuse,
  label,
  loft,
  type Outline,
  place,
  roundRect,
  soic,
  write,
} from "./common";
import type { ModelBuilder, Socket } from "./types";

// ---------------------------------------------------------------------------------------------
// Small parts shared with the water level sensor

/**
 * A SOT-23: the black three-legged speck that is a transistor or a small regulator. The origin
 * is its middle on the board's top, the long side along x; two legs leave at +z and one at -z.
 */
export function sot23(kit: Kit, text: string): Group {
  const rich = kit.tier === "high";
  const [l, w, h] = [2.9 * MM, 1.3 * MM, 1.0 * MM];
  const mid = h * 0.45;
  const body = kit.share(`sot23-body:${rich}`, () => {
    const ring = (y: number, inset: number) => ({
      y,
      pts: roundRect(l, w, 0.12 * MM, rich ? 2 : 1, inset),
    });
    return loft([ring(0.08 * MM, 0.3), ring(mid, 0), ring(h - 0.2, 0.3), ring(h, 0.5)]);
  });
  const print = label(
    kit,
    `sot23:${text}`,
    l,
    w,
    (ctx) => {
      ctx.fillStyle = "#b4b7ba";
      write(ctx, text, l / 2, w / 2, w * 0.6, { weight: 500 });
    },
    "#1e1f21",
  );
  const legs = kit.share("sot23-legs", () => {
    const t = 0.15 * MM;
    const wide = 0.4 * MM;
    // Tip to tip across the legs is 2.4 mm.
    const reach = (2.4 * MM - w) / 2;
    const foot = reach * 0.5;
    const knee = w / 2 + reach - foot;
    const out = new BoxGeometry(wide, t, reach - foot + t);
    const drop = new BoxGeometry(wide, mid, t);
    const flat = new BoxGeometry(wide, t, foot);
    const parts: [BufferGeometry, Matrix4][] = [];
    for (const [x, side] of [
      [-0.95 * MM, 1],
      [0.95 * MM, 1],
      [0, -1],
    ] as const) {
      parts.push([out, place(x, mid, side * (w / 2 + (reach - foot) / 2))]);
      parts.push([drop, place(x, mid / 2 + t / 2, side * knee)]);
      parts.push([flat, place(x, t / 2, side * (knee + foot / 2))]);
    }
    return fuse(parts, true);
  });
  const group = new Group();
  const metal = kit.mesh(legs, tin(kit));
  metal.castShadow = false;
  group.add(kit.mesh(body, [epoxy(kit), withPrint(kit, epoxy(kit), print)]), metal);
  return group;
}

/** Where a SOT-23 at (x, z) needs its three pads. */
export function sot23Pads(p: BoardPainter, x: number, z: number) {
  for (const [dx, side] of [
    [-0.95 * MM, 1],
    [0.95 * MM, 1],
    [0, -1],
  ] as const) {
    p.pad(x + dx, z + side * 1.05 * MM, 0.62 * MM, 0.9 * MM);
  }
}

/** A chip part's length, width and the length of each metal end (as `chipParts` makes them). */
const CHIP: Record<"0603" | "0805", readonly [number, number, number]> = {
  "0603": [1.6 * MM, 0.8 * MM, 0.3 * MM],
  "0805": [2.0 * MM, 1.25 * MM, 0.4 * MM],
};
const chipSize = (part: ChipPart) => CHIP[part.size === "0805" ? "0805" : "0603"];

/** The two tinned pads under each chip part. A part lies along x, or along z when turned. */
export function chipPads(p: BoardPainter, parts: readonly ChipPart[]) {
  for (const part of parts) {
    const [l, w, end] = chipSize(part);
    const off = l / 2 - end / 2 + 0.2 * MM;
    const [a, b] = [end + 0.6 * MM, w + 0.4 * MM];
    for (const side of [-1, 1]) {
      if (part.turn) p.pad(part.x, part.z + side * off, b, a);
      else p.pad(part.x + side * off, part.z, a, b);
    }
  }
}

/** The grey a chip is printed in on a cheap phone. */
export const FLAT_CHIP = "#34363a";

/** A cheap phone gets the small parts as print on the board: a grey or tan patch for each. */
export function printParts(p: BoardPainter, parts: readonly ChipPart[]) {
  p.draw((ctx) => {
    for (const part of parts) {
      const [l, w] = chipSize(part);
      const [a, b] = part.turn ? [w, l * 0.62] : [l * 0.62, w];
      ctx.fillStyle = part.kind === "resistor" ? FLAT_CHIP : "#b08e63";
      ctx.fillRect(part.x - a / 2, part.z - b / 2, a, b);
    }
  });
}

// ---------------------------------------------------------------------------------------------
// Water on a board

/** The wet picture: twice as long as the band it is shown on, the waterline in its middle. */
const FILM_W = 1024;
const FILM_H = 256;
/** Past the dry end by this much of the picture, so a dry sensor shows no stray drop. */
const FILM_MARGIN = 0.04;

type Field = { height: Float32Array; alpha: Float32Array; glint: Float32Array };

/**
 * Water lying on a band `len` by `depth` units, for every pixel of the wet picture: how thick
 * it is (in units), how much it darkens what is under it, and where a bead gathers the light.
 * `ragged` is a probe pulled out of wet soil: a broken film, a torn edge, beads everywhere.
 * Otherwise it is a board dipped in clear water: an even film, a level waterline, a few splashes.
 */
function wetField(len: number, depth: number, ragged: boolean): Field {
  const [w, h] = [FILM_W, FILM_H];
  const ux = (2 * len) / w;
  const uz = depth / h;
  // The same water on every device and every visit.
  let seed = ragged ? 0x51f15e : 0x2c1b3d;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const height = new Float32Array(w * h);
  const alpha = new Float32Array(w * h);
  const glint = new Float32Array(w * h);

  // The waterline: a few slow waves across the band.
  const waves = Array.from({ length: 4 }, (_, k) => ({
    amp: (ragged ? 3.4 : 0.5) / (k + 1),
    freq: (0.1 + rand() * 0.1) * (k + 1),
    phase: rand() * 6.28,
  }));
  const soft = ragged ? 2.4 : 0.8;
  const thick = ragged ? 0.2 : 0.28;
  const dark = ragged ? 0.34 : 0.36;
  // Thick and thin places, as two crossed ripples (kept apart by row and column, so it is fast).
  const ripple = (n: number, step: number, freq: number) => {
    const phase = rand() * 6.28;
    return Float32Array.from({ length: n }, (_, i) => Math.sin(i * step * freq + phase));
  };
  const [colA, rowA] = [ripple(w, ux, 0.085), ripple(h, uz, 0.21)];
  const [colB, rowB] = [ripple(w, ux, 0.23), ripple(h, uz, 0.47)];
  for (let py = 0; py < h; py++) {
    const z = py * uz;
    let edge = 0;
    for (const wave of waves) edge += wave.amp * Math.sin(z * wave.freq + wave.phase);
    for (let px = 0; px < w; px++) {
      const x = (px - w / 2) * ux - edge;
      if (x < -soft) continue;
      const s = Math.min(1, (x + soft) / (2 * soft));
      const wet = s * s * (3 - 2 * s);
      const lump =
        (colA[px] ?? 0) * (rowA[py] ?? 0) * 0.6 + (colB[px] ?? 0) * (rowB[py] ?? 0) * 0.4;
      // Soil leaves gaps in the film; standing water only swells a little.
      const patch = ragged ? Math.min(1, Math.max(0, 0.5 + 1.1 * lump)) : 1 - 0.15 * lump;
      const i = py * w + px;
      height[i] = thick * wet * patch;
      alpha[i] = dark * wet * (ragged ? 0.25 + 0.75 * patch : 1);
    }
  }

  // Beads. On a soil probe they are all over the wet part; on a dipped board the wet part is
  // under one film, and the only beads are splashes just past the waterline.
  const beads = ragged ? 190 : 26;
  for (let b = 0; b < beads; b++) {
    const past = !ragged || rand() < 0.08;
    const cx = past ? -(1.5 + rand() * (ragged ? 11 : 13)) : rand() * len * 0.96;
    const r = 0.55 + (ragged ? 2.5 : 1.7) * rand() ** 2.4;
    const cz = r + 0.5 + rand() * (depth - 2 * r - 1);
    const x0 = Math.max(0, Math.floor((cx - r) / ux + w / 2));
    const x1 = Math.min(w - 1, Math.ceil((cx + r) / ux + w / 2));
    const y0 = Math.max(0, Math.floor((cz - r) / uz));
    const y1 = Math.min(h - 1, Math.ceil((cz + r) / uz));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dx = ((px - w / 2) * ux - cx) / r;
        const dz = (py * uz - cz) / r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= 1) continue;
        const i = py * w + px;
        // A cap of water with a steep rim, about half as high as it is wide.
        height[i] = (height[i] ?? 0) + 0.45 * r * (1 - d2) ** 0.6;
        alpha[i] = Math.max(alpha[i] ?? 0, 0.14 + 0.34 * d2 * d2);
        // A bead is a lens: it throws the lamp's light onto the far side of its own footprint.
        // The lamp is to the upper left front, so that is towards +x and -z.
        const far = Math.max(0, 0.707 * dx - 0.707 * dz);
        glint[i] = Math.max(glint[i] ?? 0, 0.55 * far * far * d2 * (1 - d2 ** 4));
      }
    }
  }
  return { height, alpha, glint };
}

export type WetFilm = {
  mesh: Mesh;
  /** How much of the band is wet, from 0 (dry) to 1 (all of it). */
  set(wet: number): void;
  /** Frees what this one sensor owns. */
  dispose(): void;
};

/**
 * Water on the part of a board that gets wet: `area` is that part's outline, [x, z] in the
 * part's own units, and the water comes from its +x end. Lay `mesh` a hair above the board.
 * Good devices only: it needs two extra pictures. `key` names them (the part's slug).
 */
export function wetFilm(kit: Kit, key: string, area: Outline, ragged: boolean): WetFilm {
  const xs = area.map(([x]) => x);
  const zs = area.map(([, z]) => z);
  const len = Math.max(...xs) - Math.min(...xs);
  const depth = Math.max(...zs) - Math.min(...zs);
  // One flat face with UVs 0 to 1 across the band: u along x, v = 1 at the far side.
  const geometry = kit.share(`wet-area:${key}`, () =>
    loft([{ y: 0, pts: area }], { bottom: false }),
  );
  let made: Field | undefined;
  const field = () => (made ??= wetField(len, depth, ragged));
  const [w, h] = [FILM_W, FILM_H];
  const colour = kit.texture(`wet:${key}`, w, h, (ctx) => {
    const { alpha, glint } = field();
    const image = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const g = Math.round((glint[i] ?? 0) * 255);
      image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = g;
      image.data[i * 4 + 3] = Math.round(Math.min(1, alpha[i] ?? 0) * 255);
    }
    ctx.putImageData(image, 0, 0);
  });
  const normal = kit.texture(
    `wet-normal:${key}`,
    w,
    h,
    (ctx) => {
      const { height } = field();
      const ux = (2 * len) / w;
      const uz = depth / h;
      const at = (x: number, y: number) =>
        height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))] ?? 0;
      const image = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const dx = (at(x + 1, y) - at(x - 1, y)) / (2 * ux);
          const dy = (at(x, y + 1) - at(x, y - 1)) / (2 * uz);
          const n = Math.hypot(dx, dy, 1);
          const i = (y * w + x) * 4;
          // The canvas's y runs down and v runs up, so green takes the slope as it is.
          image.data[i] = Math.round((-dx / n) * 127.5 + 127.5);
          image.data[i + 1] = Math.round((dy / n) * 127.5 + 127.5);
          image.data[i + 2] = Math.round((1 / n) * 127.5 + 127.5);
          image.data[i + 3] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
    },
    false,
  );

  // This sensor's own window onto the shared pictures: half of them at a time.
  const own = (shared: CanvasTexture) => {
    const copy = shared.clone();
    copy.repeat.set(0.5, 1);
    copy.needsUpdate = true;
    return copy;
  };
  const map = own(colour);
  const normalMap = own(normal);
  const material = new MeshPhysicalMaterial({
    map,
    normalMap,
    // Not a mirror: the desk lamp is a point of light, and seen from low down its reflection in
    // a smoother film is hundreds of times brighter than white and floods the picture.
    roughness: 0.24,
    metalness: 0,
    // Water bends light less than plastic, so it mirrors less. Less still here, because the
    // mask's own clear coat already shines through the film: more would look like a milky sheet.
    ior: 1.33,
    specularIntensity: 0.45,
    transparent: true,
    alphaTest: 0.03,
    depthWrite: false,
    // Clear water: all of its own reflection, and alpha only darkens what lies under it.
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.visible = false;
  return {
    mesh,
    set(wet) {
      const t = Math.min(1, Math.max(0, wet));
      mesh.visible = t > 0.005;
      // The waterline is at the picture's middle: slide it from past the +x end to the -x end.
      map.offset.x = normalMap.offset.x = t * 0.5 - (1 - t) * FILM_MARGIN;
    },
    dispose() {
      material.dispose();
      map.dispose();
      normalMap.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The soil moisture sensor. Places are the drawing's own (canvas units).

/** The board in the drawing: from x = 6 to the tip at 228.8, from z = 6 to 58. */
const EDGE = { x0: 6, z0: 6, z1: 58, shoulder: 180, tip: 228 };
const MID_Z = 32;
/** The white line the probe may be pushed in up to. */
const LINE_X = 92;

/** The socket: 7.4 mm wide, 4.2 mm deep, 4.2 mm tall, its mouth at the board's end. */
const JST = { x0: 2, x1: 18, z0: 18, z1: 46, h: 4.2 * MM, wall: 2 };
/** How far above the board the socket's pins are. */
const PIN_UP = 1.9 * MM;

const CHIP_AT: readonly [number, number] = [54, MID_Z];
const REG_AT: readonly [number, number] = [78, 15];
const PARTS: readonly ChipPart[] = [
  { kind: "capacitor", x: 46, z: 13 },
  { kind: "resistor", x: 59, z: 13, text: "103" },
  { kind: "capacitor", x: 71, z: 27 },
  { kind: "resistor", x: 82.5, z: 27, text: "105" },
  // The diode: a black chip with no number.
  { kind: "resistor", x: 71, z: 34.5 },
  { kind: "capacitor", x: 82.5, z: 34.5 },
  { kind: "resistor", x: 71, z: 42, text: "103" },
  { kind: "capacitor", x: 82.5, z: 42 },
  { kind: "capacitor", size: "0805", x: 77, z: 50.5 },
  { kind: "resistor", x: 42, z: 51, text: "104" },
  { kind: "capacitor", x: 55, z: 51 },
];

/** The board's outline: two round corners at the socket end, a rounded point at the other. */
function outline(): [number, number][] {
  const { x0, z0, z1, shoulder, tip } = EDGE;
  const pts: [number, number][] = [];
  const arc = (cx: number, cz: number, r: number, from: number, to: number, steps: number) => {
    for (let i = 0; i <= steps; i++) {
      const a = from + ((to - from) * i) / steps;
      pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
  };
  arc(x0 + 4, z0 + 4, 4, Math.PI, Math.PI * 1.5, 4);
  pts.push([shoulder, z0]);
  // The point is not sharp: a 3-unit round between z = 30 and 34, as in the drawing.
  const half = Math.asin(2 / 3);
  arc(tip - 3 * Math.cos(half), MID_Z, 3, -half, half, 6);
  pts.push([shoulder, z1]);
  arc(x0 + 4, z1 - 4, 4, Math.PI / 2, Math.PI, 4);
  return pts;
}

/** The part of the board that goes into the soil, a little inside its edge. */
const PROBE: Outline = [
  [LINE_X + 1, 7],
  [179.7, 7],
  [226.4, 30.4],
  [228.1, MID_Z],
  [226.4, 33.6],
  [179.7, 57],
  [LINE_X + 1, 57],
];

function paint(p: BoardPainter, pins: readonly [string, [number, number]][], flat: boolean) {
  // The probe: a guard track just inside the edge, and the sensing plate in the middle. The
  // plate's point is a row of shrinking dots, which is the only way to paint a slant here.
  p.track(
    [
      [97, 9.5],
      [179.3, 9.5],
      [223.4, 31.6],
      [223.4, 32.4],
      [179.3, 54.5],
      [97, 54.5],
      [97, 9.5],
    ],
    1.4,
  );
  p.copper(101, 15, 76, 34, 1);
  for (let x = 177; x < 214; x += 1.2) {
    p.track(
      [
        [x, MID_Z],
        [x + 0.01, MID_Z],
      ],
      2 * (17 - 0.447 * (x - 177)),
    );
  }
  // Under black mask, copper is only a shade lighter than bare board: tone the probe down.
  p.draw((ctx) => {
    ctx.fillStyle = "rgba(23,25,27,0.62)";
    ctx.fillRect(LINE_X + 2, 0, 140, 64);
  });

  // Tracks between the parts.
  const tracks: [number, number][][] = [
    [
      [22.4, 26],
      [24.5, 21.6],
      [41, 21.6],
      [46.8, 22.4],
    ],
    [
      [22.4, 38],
      [24.5, 42.4],
      [41, 42.4],
      [46.8, 41.6],
    ],
    [
      [61.2, 22.4],
      [66, 22.4],
      [68.3, 27],
    ],
    [
      [61.2, 41.6],
      [66, 41.6],
      [68.3, 42],
    ],
    [
      [73.6, 27],
      [79.9, 27],
    ],
    [
      [73.6, 42],
      [79.9, 42],
    ],
    // From the timer's capacitor out to the sensing plate, under the white line.
    [
      [85.2, 34.5],
      [101, 34.5],
    ],
    [
      [80.2, 50.5],
      [90, 54.5],
      [97, 54.5],
    ],
    [
      [78, 11],
      [78, 9.2],
      [63, 9.2],
      [61.6, 13],
    ],
    [
      [44.6, 51],
      [52.4, 51],
    ],
  ];
  for (const track of tracks) p.track(track, 0.9);
  p.via(39.6, MID_Z);
  p.via(66, 15);
  p.via(88, 47);
  p.via(35.5, 51);

  // Pads: the socket's three legs and two anchors, the chip's eight legs, the small parts.
  for (const [, [, z]] of pins) p.pad(JST.x1 + 2.2, z, 4.4, 2.6);
  p.pad(10, JST.z0 - 1.7, 7, 4);
  p.pad(10, JST.z1 + 1.7, 7, 4);
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      p.pad(CHIP_AT[0] + (i - 1.5) * 1.27 * MM, CHIP_AT[1] + side * 2.55 * MM, 0.6 * MM, 1.55 * MM);
    }
  }
  sot23Pads(p, REG_AT[0], REG_AT[1]);
  chipPads(p, PARTS);

  // The print.
  p.line(LINE_X, 8.5, LINE_X, 55.5, 1.3);
  p.text("Capacitive Soil Moisture Sensor v1.2", 104, MID_Z, 5.2, { align: "left", weight: 700 });
  for (const [pin, [, z]] of pins) p.text(pin, 24.6, z, 4.2, { align: "left" });
  p.dot(CHIP_AT[0] - 12.6, CHIP_AT[1] + 9.6, 0.7);

  if (flat) {
    printParts(p, PARTS);
    p.draw((ctx) => {
      // Lighter than a real chip, or it would not show on a black board without its shadow.
      ctx.fillStyle = FLAT_CHIP;
      ctx.fillRect(CHIP_AT[0] - 10.4, CHIP_AT[1] - 7.4, 20.8, 14.8);
      ctx.fillRect(REG_AT[0] - 5.5, REG_AT[1] - 2.5, 11, 5);
      write(ctx, "NE555", CHIP_AT[0], CHIP_AT[1], 4.6, { colour: "#b4b7ba", weight: 500 });
    });
  }
}

/** The socket's white housing: a box open towards -x, standing on the board's top. */
function housingGeometry(kit: Kit): BufferGeometry {
  const { x0, x1, z0, z1, h, wall } = JST;
  const seg = kit.tier === "high" ? 3 : 1;
  const [deep, wide] = [x1 - x0, z1 - z0];
  // Built as a cup with its mouth up (up the outside, over the lip, down the inside to the
  // floor), then laid on its side with the mouth towards -x.
  const ring = (y: number, inset: number) => ({ y, pts: roundRect(h, wide, 1.3, seg, inset) });
  const cup = loft([
    ring(0, 0.5),
    ring(0.5, 0),
    ring(deep - 0.4, 0),
    ring(deep, 0.4),
    ring(deep, wall - 0.3),
    ring(deep - 0.3, wall),
    ring(4, wall),
  ]);
  return cup.applyMatrix4(place(x1, BOARD_T + h / 2, (z0 + z1) / 2, 0, 0, Math.PI / 2));
}

/** The socket's metal: three pins inside, their legs out of the back, an anchor at each side. */
function contactGeometry(zs: readonly number[]): BufferGeometry {
  const { x1, z0, z1 } = JST;
  const a = 0.5 * MM;
  const square = (size: number) => roundRect(size, size, 0, 0);
  // A pin from the back of the cavity to just inside the mouth, with a pointed end.
  const pin = loft(
    [
      { y: 0, pts: square(a) },
      { y: 9.6, pts: square(a) },
      { y: 10.6, pts: square(a * 0.5) },
    ],
    { flat: true },
  );
  const leg = new BoxGeometry(4.2, 0.7, 2);
  const tabFoot = new BoxGeometry(6, 0.7, 2.6);
  const tabSide = new BoxGeometry(6, 7, 0.6);
  const parts: [BufferGeometry, Matrix4][] = [];
  for (const z of zs) {
    parts.push([pin, place(x1 - 3.8, BOARD_T + PIN_UP, z, 0, 0, Math.PI / 2)]);
    parts.push([leg, place(x1 + 1.9, BOARD_T + 0.35, z)]);
  }
  for (const [z, out] of [
    [z0, -1],
    [z1, 1],
  ] as const) {
    parts.push([tabFoot, place(10, BOARD_T + 0.35, z + out * 1.4)]);
    parts.push([tabSide, place(10, BOARD_T + 3.5, z + out * 0.25)]);
  }
  return fuse(parts, true);
}

export const buildSoilSensor: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const rich = kit.tier === "high";
  const pins = Object.entries(layout.pins);
  const pinKey = pins.map(([, [x, z]]) => `${x},${z}`).join(";");
  const group = new Group();
  // Flat on the desk, a hair up so the two surfaces never fight for the same pixels.
  const body = new Group();
  body.position.y = 0.08;
  group.add(body);
  const top = BOARD_T;

  body.add(
    board(kit, {
      w: layout.w,
      d: layout.h,
      outline: outline(),
      colour: MASK.black,
      art: boardArt(kit, spec.slug, layout.w, layout.h, MASK.black, (p) => paint(p, pins, !rich)),
      holes: [{ x: 26, z: 12, r: 1.5, ring: 3, finish: "gold" }],
    }),
  );

  body.add(
    kit.mesh(
      kit.share(`soil-socket:${rich}`, () => housingGeometry(kit)),
      nylon(kit),
    ),
    kit.mesh(
      kit.share(`soil-contacts:${pinKey}`, () => contactGeometry(pins.map(([, [, z]]) => z))),
      tin(kit),
    ),
  );

  if (rich) {
    // Two slots in the socket's roof, where the cable's plug latches.
    const roof = decal(
      kit,
      label(kit, "soil-socket-roof", JST.x1 - JST.x0, JST.z1 - JST.z0, (ctx, w, d) => {
        for (const z of [d / 2 - 7, d / 2 + 7]) {
          ctx.fillStyle = "#4a4843";
          ctx.fillRect(w - 10, z - 2.1, 5, 4.2);
          // The far wall of each slot is in shadow.
          ctx.fillStyle = "#23221f";
          ctx.fillRect(w - 10, z - 2.1, 5, 1.3);
        }
      }),
      JST.x1 - JST.x0,
      JST.z1 - JST.z0,
    );
    roof.position.set((JST.x0 + JST.x1) / 2, top + JST.h + 0.05, (JST.z0 + JST.z1) / 2);
    body.add(roof);

    const chip = soic(kit, 8, ["NE555", "TI 68K"]);
    chip.position.set(CHIP_AT[0], top, CHIP_AT[1]);
    const regulator = sot23(kit, "662K");
    regulator.position.set(REG_AT[0], top, REG_AT[1]);
    const small = chipParts(kit, spec.slug, PARTS);
    small.position.y = top;
    body.add(chip, regulator, small);
  }

  const film = rich ? wetFilm(kit, spec.slug, PROBE, true) : null;
  if (film) {
    film.mesh.position.y = top + 0.2;
    body.add(film.mesh);
  }

  // A plug meets the socket's mouth, on the pin, pointing away from the board.
  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [x, z]] of pins) {
    sockets[pin] = [
      { at: new Vector3(x, body.position.y + top + PIN_UP, z), dir: new Vector3(-1, 0, 0) },
    ];
  }

  return {
    group,
    sockets,
    height: body.position.y + top + JST.h,
    // The slider's low end is "Wet".
    setValue: film ? (t) => film.set(1 - t) : undefined,
    dispose: film ? () => film.dispose() : undefined,
  };
};
