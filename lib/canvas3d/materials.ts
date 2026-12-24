// The stuff parts are made of. One place, so tin looks like tin on every part.
//
// Every export is `(kit, ...) => MeshStandardMaterial`, made once per kit and shared (through
// `kit.share`, so asking again costs one map lookup): never change or dispose what you get back. A part that must change a material while it runs (an LED
// that lights up) makes its own copy with `.clone()` and frees it in its own `dispose()`.
//
// | Export                               | What it is                                               |
// | ------------------------------------ | -------------------------------------------------------- |
// | `tin(kit)`                           | tin-plated steel: component legs, plain header pins      |
// | `gold(kit)`                          | gold flash: good header pins, contacts, ENIG pads        |
// | `steel(kit, brushed?, tile?)`        | nickel-plated or stainless shells: USB socket, cans      |
// | `aluminium(kit, brushed?, tile?)`    | capacitor cans, heat sinks                               |
// | `copper(kit)` / `brass(kit)`         | bare copper; brass screws and inserts                    |
// | `solder(kit)`                        | a bright solder joint                                    |
// | `absMatte(kit, colour?, tile?)`      | moulded plastic with a fine grain (black by default)     |
// | `absGlossy(kit, colour?)`            | polished moulded plastic (black by default)              |
// | `nylon(kit, colour?, tile?)`         | off-white nylon: connector housings, standoffs           |
// | `pvc(kit, colour)`                   | wire insulation, heat-shrink, capacitor sleeves          |
// | `rubber(kit, colour?)`               | dull black rubber                                        |
// | `epoxy(kit, tile?)`                  | the black moulding compound of chip bodies               |
// | `ceramic(kit, colour?)`              | chip capacitors, resistor bodies, trimmer bases          |
// | `solderMask(kit, colour, art?)`      | the lacquer over a board, any colour, with a clear coat  |
// | `fr4(kit)`                           | the layered fibreglass edge of a board                   |
// | `silkscreen(kit, colour?)`           | matte printed ink, for raised marks                      |
// | `ledEpoxy(kit, colour, clear?)`      | tinted see-through LED epoxy (not lit)                   |
// | `withPrint(kit, base, map)`          | any of the above with a picture printed on it            |
//
// `tile` is how many times the grain repeats across UV 0 to 1. The default (1) suits a face about
// 10 mm across with UVs from 0 to 1 (what `kit.box` gives each face). For a 40 mm face pass 4. For
// a shape whose UVs are in canvas units (an extrusion), pass about 1 / 38.
//
// On `kit.tier === "low"` there are no grain, brush or surface maps and no clear coat.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - A roughness map is read from its green channel and a metalness map from its blue channel,
//   and each multiplies the material's own number
//   (src/renderers/shaders/ShaderChunk/roughnessmap_fragment.glsl.js, metalnessmap_fragment.glsl.js).
// - A bump map is read from its red channel, and its strength is the height change across one
//   screen pixel (bumpmap_pars_fragment.glsl.js normalises the surface derivatives), so it fades
//   when you zoom in. A tangent-space normal map does not: without tangents on the geometry the
//   frame comes from the UVs (normal_fragment_begin.glsl.js, getTangentFrame), and its x and y are
//   multiplied by `normalScale` (normal_fragment_maps.glsl.js). So grain is a normal map.
// - `clearcoat` and `clearcoatRoughness` are MeshPhysicalMaterial's second, glossy layer; the
//   coat keeps the smooth normal when there is no clearcoatNormalMap
//   (src/materials/MeshPhysicalMaterial.js, normal_fragment_begin.glsl.js).
// - Texture.clone() copies the settings and shares the picture (`source`), so a copy with another
//   `repeat` costs no memory; it must be marked `needsUpdate` to be uploaded
//   (src/textures/Texture.js copy(), src/renderers/webgl/WebGLTextures.js).
import {
  type CanvasTexture,
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  RepeatWrapping,
  type Texture,
  Vector2,
} from "three";
import type { Kit } from "./kit";

/** The usual black of moulded housings: never pure black, which would hide its own shape. */
export const BLACK_PLASTIC = "#1b1c1f";

/** Solder mask colours as they look on real boards. */
export const MASK = {
  /** The teal of an Arduino Uno. */
  teal: "#0d7f86",
  /** The blue of most sensor modules. */
  blue: "#163f8c",
  green: "#1a6b3c",
  red: "#a3211d",
  black: "#17191b",
  purple: "#4b2a7a",
} as const;

// ---------------------------------------------------------------------------------------------
// Procedural maps. All small, all tiling, all the same on every device (a fixed random seed).

/** A small repeatable random number maker (mulberry32), so the grain never changes. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smooth noise that tiles, as heights from 0 to 1. Each layer is [cell width, cell height,
 * weight] in pixels: a long, thin cell gives brushed lines.
 */
function heights(size: number, seed: number, layers: [number, number, number][]): Float32Array {
  const out = new Float32Array(size * size);
  const next = random(seed);
  let total = 0;
  for (const [cw, ch, weight] of layers) {
    total += weight;
    const nx = Math.max(1, Math.round(size / cw));
    const ny = Math.max(1, Math.round(size / ch));
    const lattice = new Float32Array(nx * ny);
    for (let i = 0; i < lattice.length; i++) lattice[i] = next();
    const at = (ix: number, iy: number) => lattice[(iy % ny) * nx + (ix % nx)] ?? 0;
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * ny;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * nx;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const top = at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx;
        const bottom = at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx;
        out[y * size + x] = (out[y * size + x] ?? 0) + (top * (1 - sy) + bottom * sy) * weight;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) / total;
  return out;
}

type Field = { size: number; seed: number; layers: [number, number, number][]; steep: number };

/** Moulded plastic: fine pits, the same in every direction. */
const GRAIN: Field = {
  size: 128,
  seed: 7,
  layers: [
    [1, 1, 0.5],
    [2, 2, 0.3],
    [5, 5, 0.2],
  ],
  steep: 2.2,
};
/** Brushed metal: long scratches along the texture's x. */
const BRUSH: Field = {
  size: 128,
  seed: 19,
  layers: [
    [64, 1, 0.6],
    [32, 2, 0.25],
    [128, 4, 0.15],
  ],
  steep: 3,
};

/** The field as a tangent-space normal map. */
function normalMap(kit: Kit, name: string, field: Field): CanvasTexture {
  return kit.texture(
    `mat-normal:${name}`,
    field.size,
    field.size,
    (ctx, w) => {
      const h = heights(w, field.seed, field.layers);
      const image = ctx.createImageData(w, w);
      const px = (x: number, y: number) => h[((y + w) % w) * w + ((x + w) % w)] ?? 0;
      for (let y = 0; y < w; y++) {
        for (let x = 0; x < w; x++) {
          const dx = (px(x + 1, y) - px(x - 1, y)) * field.steep;
          const dy = (px(x, y + 1) - px(x, y - 1)) * field.steep;
          const len = Math.hypot(dx, dy, 1);
          const i = (y * w + x) * 4;
          image.data[i] = Math.round((-dx / len) * 127.5 + 127.5);
          image.data[i + 1] = Math.round((dy / len) * 127.5 + 127.5);
          image.data[i + 2] = Math.round((1 / len) * 127.5 + 127.5);
          image.data[i + 3] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
    },
    false,
  );
}

/** The field as a roughness map: grey from `low` (the smoothest spots) to 1. */
function roughMap(kit: Kit, name: string, field: Field, low: number): CanvasTexture {
  return kit.texture(
    `mat-rough:${name}:${low}`,
    field.size,
    field.size,
    (ctx, w) => {
      // A different seed from the normal map, so pits and shiny spots do not line up.
      const h = heights(w, field.seed + 100, field.layers);
      const image = ctx.createImageData(w, w);
      for (let i = 0; i < w * w; i++) {
        const v = Math.round((low + (1 - low) * (h[i] ?? 0)) * 255);
        image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = v;
        image.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
    },
    false,
  );
}

/** A copy of a map that repeats `tile` times across UV 0 to 1. It shares the picture. */
function tiled<T extends Texture>(kit: Kit, base: T, tile: number): T {
  return kit.share(`mat-tiled:${base.uuid}:${tile}`, () => {
    const copy = base.clone();
    copy.wrapS = copy.wrapT = RepeatWrapping;
    copy.repeat.set(tile, tile);
    copy.needsUpdate = true;
    return copy;
  });
}

/** The extra maps of a grained or brushed surface. Nothing on a cheap phone. */
function surface(
  kit: Kit,
  name: "grain" | "brush",
  tile: number,
  depth: number,
  low: number,
): MeshStandardMaterialParameters {
  if (kit.tier === "low") return {};
  const field = name === "grain" ? GRAIN : BRUSH;
  return {
    normalMap: tiled(kit, normalMap(kit, name, field), tile),
    normalScale: new Vector2(depth, depth),
    roughnessMap: tiled(kit, roughMap(kit, name, field, low), tile),
  };
}

/** A shared standard material whose settings are only worked out the first time. */
const std = (kit: Kit, key: string, make: () => MeshStandardMaterialParameters) =>
  kit.share(`mat:${key}`, () => new MeshStandardMaterial(make()));

// ---------------------------------------------------------------------------------------------
// Metals

/** Tin-plated steel: component legs and header pins. */
export const tin = (kit: Kit): MeshStandardMaterial => kit.plain("#c9ccd1", 0.28, 0.9);

/** Gold flash: the pins of good headers, socket contacts, gold-plated pads. */
export const gold = (kit: Kit): MeshStandardMaterial =>
  std(kit, "gold", () => ({ color: "#e8b651", roughness: 0.22, metalness: 1 }));

/**
 * Nickel-plated or stainless steel: a USB socket's shell, a crystal can, a button's cover.
 * `brushed` adds fine lines along the texture's x.
 */
export const steel = (kit: Kit, brushed = false, tile = 1): MeshStandardMaterial =>
  std(kit, `steel:${brushed}:${tile}`, () => ({
    color: "#c3c6ca",
    roughness: brushed ? 0.46 : 0.3,
    metalness: 1,
    ...(brushed ? surface(kit, "brush", tile, 0.35, 0.6) : {}),
  }));

/** Aluminium: a capacitor's can, a heat sink. Whiter and duller than steel. */
export const aluminium = (kit: Kit, brushed = false, tile = 1): MeshStandardMaterial =>
  std(kit, `aluminium:${brushed}:${tile}`, () => ({
    color: "#d9dbdc",
    roughness: brushed ? 0.55 : 0.4,
    metalness: 1,
    ...(brushed ? surface(kit, "brush", tile, 0.3, 0.65) : {}),
  }));

/** Bare copper: a coil's wire, an unplated pad. */
export const copper = (kit: Kit): MeshStandardMaterial =>
  std(kit, "copper", () => ({ color: "#cf7d49", roughness: 0.34, metalness: 1 }));

/** Brass: terminal screws, a trimmer's screw, threaded inserts. */
export const brass = (kit: Kit): MeshStandardMaterial =>
  std(kit, "brass", () => ({ color: "#c9a455", roughness: 0.32, metalness: 1 }));

/** Solder: a bright, wet-looking joint. */
export const solder = (kit: Kit): MeshStandardMaterial =>
  std(kit, "solder", () => ({ color: "#d2d4d6", roughness: 0.2, metalness: 1 }));

// ---------------------------------------------------------------------------------------------
// Plastics, rubber, ceramic

/** Moulded plastic with a fine matte grain (ABS, PBT): header strips, housings, cases. */
export const absMatte = (
  kit: Kit,
  colour: string = BLACK_PLASTIC,
  tile = 1,
): MeshStandardMaterial =>
  std(kit, `abs-matte:${colour}:${tile}`, () => ({
    color: colour,
    roughness: 0.78,
    ...surface(kit, "grain", tile, 0.3, 0.72),
  }));

/** Polished moulded plastic: a relay's case, a button's cap, a glossy connector. */
export const absGlossy = (kit: Kit, colour: string = BLACK_PLASTIC): MeshStandardMaterial =>
  std(kit, `abs-glossy:${colour}`, () => ({ color: colour, roughness: 0.2 }));

/** Nylon: the off-white of JST housings and standoffs, a little waxy. */
export const nylon = (kit: Kit, colour = "#ecebe4", tile = 1): MeshStandardMaterial =>
  std(kit, `nylon:${colour}:${tile}`, () => ({
    color: colour,
    roughness: 0.52,
    ...surface(kit, "grain", tile, 0.12, 0.8),
  }));

/** PVC: wire insulation, heat-shrink, a capacitor's sleeve. Smooth with a soft shine. */
export const pvc = (kit: Kit, colour: string): MeshStandardMaterial =>
  std(kit, `pvc:${colour}`, () => ({ color: colour, roughness: 0.4 }));

/** Rubber: dull, no shine at all. */
export const rubber = (kit: Kit, colour = "#161719"): MeshStandardMaterial =>
  std(kit, `rubber:${colour}`, () => ({ color: colour, roughness: 0.96 }));

/** The black moulding compound of chip bodies: satin, with a very fine grain. */
export const epoxy = (kit: Kit, tile = 1): MeshStandardMaterial =>
  std(kit, `epoxy:${tile}`, () => ({
    color: "#1e1f21",
    roughness: 0.66,
    ...surface(kit, "grain", tile, 0.18, 0.78),
  }));

/** Fired ceramic: chip capacitors (pass tan, "#b59468"), resistor bodies, trimmer bases. */
export const ceramic = (kit: Kit, colour = "#e7e2d6"): MeshStandardMaterial =>
  std(kit, `ceramic:${colour}`, () => ({ color: colour, roughness: 0.7 }));

// ---------------------------------------------------------------------------------------------
// Circuit boards

/**
 * What is printed on a board, from `boardArt` in models/common.ts: `map` is the colour picture
 * and `surface` says how each spot behaves (red: height, green: roughness, blue: metal), so
 * pads shine like metal and tracks stand a little proud. `surface` is null on a cheap phone.
 */
export type BoardSurface = { map: Texture; surface?: Texture | null };

/**
 * Solder mask: the coloured lacquer over a board, under a thin clear coat. With `art` the
 * picture gives the colour and `colour` only names the material.
 */
export const solderMask = (kit: Kit, colour: string, art?: BoardSurface): MeshStandardMaterial =>
  kit.share(`mat:mask:${colour}:${art?.map.uuid ?? ""}:${art?.surface?.uuid ?? ""}`, () => {
    const rich = kit.tier === "high";
    const params: MeshPhysicalMaterialParameters = { color: colour, roughness: 0.42 };
    if (art) {
      params.color = "#ffffff";
      params.map = art.map;
      if (art.surface && rich) {
        // The surface picture holds the real numbers, so the material's own are 1.
        params.roughnessMap = params.metalnessMap = params.bumpMap = art.surface;
        params.roughness = params.metalness = 1;
        params.bumpScale = 1.6;
      }
    }
    if (!rich) return new MeshStandardMaterial(params);
    return new MeshPhysicalMaterial({ ...params, clearcoat: 0.55, clearcoatRoughness: 0.22 });
  });

/**
 * The edge of a board: glass fibre in resin, in thin layers. Made for walls whose UVs are in
 * canvas units, as `board` in models/common.ts makes them.
 */
export const fr4 = (kit: Kit): MeshStandardMaterial =>
  std(kit, "fr4", () => {
    if (kit.tier === "low") return { color: "#9c9160", roughness: 0.85 };
    const layers = kit.texture("mat-fr4", 32, 32, (ctx, w, h) => {
      ctx.fillStyle = "#a79a66";
      ctx.fillRect(0, 0, w, h);
      const next = random(3);
      // Eight layers of glass cloth, each a slightly different shade, with a weave across.
      for (let y = 0; y < h; y += 4) {
        ctx.fillStyle = next() > 0.5 ? "rgba(70,62,30,0.45)" : "rgba(214,204,150,0.4)";
        ctx.fillRect(0, y, w, 1);
        for (let x = 0; x < w; x += 2) {
          ctx.fillStyle = `rgba(60,54,26,${(next() * 0.25).toFixed(2)})`;
          ctx.fillRect(x, y + 1, 2, 3);
        }
      }
    });
    layers.wrapS = layers.wrapT = RepeatWrapping;
    // One picture across the 1.6 mm thickness (about 6 units) and every 6 units along the edge.
    layers.repeat.set(1 / 6.05, 1 / 6.05);
    return { map: layers, roughness: 0.82 };
  });

/** Silkscreen ink: matte white print. For marks that are their own mesh; flat print is art. */
export const silkscreen = (kit: Kit, colour = "#f1f1ec"): MeshStandardMaterial =>
  std(kit, `silk:${colour}`, () => ({ color: colour, roughness: 0.88 }));

// ---------------------------------------------------------------------------------------------
// See-through

/**
 * The tinted epoxy of an LED, not lit. `clear` is the water-clear kind; otherwise it is the
 * milky, diffused kind. See-through without `transmission`, which would cost a second picture.
 * To light it, clone it and raise the copy's `emissiveIntensity`.
 */
export const ledEpoxy = (kit: Kit, colour: string, clear = false): MeshStandardMaterial =>
  std(kit, `led:${colour}:${clear}`, () => ({
    color: colour,
    emissive: colour,
    emissiveIntensity: 0,
    roughness: clear ? 0.06 : 0.16,
    transparent: true,
    opacity: clear ? 0.5 : 0.86,
  }));

// ---------------------------------------------------------------------------------------------

/**
 * A material with a picture printed on it: a chip's marking, a label. `map` gives the whole
 * colour of the surface, so draw the background too. The base's shine and grain are kept.
 */
export const withPrint = (
  kit: Kit,
  base: MeshStandardMaterial,
  map: Texture,
): MeshStandardMaterial =>
  kit.share(`mat-print:${base.uuid}:${map.uuid}`, () => {
    const copy = base.clone();
    copy.map = map;
    copy.color.set("#ffffff");
    return copy;
  });
