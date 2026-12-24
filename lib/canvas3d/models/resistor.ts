// A quarter-watt carbon film resistor lying on the desk between its two pins: the dog-bone body
// under glossy beige lacquer, four painted bands and two tinned leads.
//
// Real sizes (the common CF 1/4 W part): body 6.3 mm long and 2.4 mm across at its end caps,
// a little thinner in the middle, leads 0.55 mm thick. The layout's pins are 15.6 mm apart, so
// the leads are the trimmed kind, about 4.7 mm each side.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - LatheGeometry(points, segments) turns the points around the Y axis; `uv.x` runs around
//   (0 to 1) and `uv.y` is the point's place in the list, not its distance along the outline
//   (src/geometries/LatheGeometry.js). So the UVs are set again here from the real distance.
// - A CanvasTexture is flipped (`flipY`), so the canvas's bottom row is v = 0
//   (src/textures/Texture.js, CanvasTexture.js).
// - A roughness map is read from green, a metalness map from blue and a bump map from red, and
//   the first two multiply the material's own numbers (roughnessmap_fragment.glsl.js,
//   metalnessmap_fragment.glsl.js, bumpmap_pars_fragment.glsl.js): one picture carries all three.
// - `clearcoat` / `clearcoatRoughness` are MeshPhysicalMaterial's glossy top layer
//   (src/materials/MeshPhysicalMaterial.js): the lacquer.
import { Group, LatheGeometry, MeshPhysicalMaterial, MeshStandardMaterial, Vector2 } from "three";
import { Vector3 } from "three";
import { type Kit, MM, PITCH, UP } from "../kit";
import { tin } from "../materials";
import type { ModelBuilder } from "./types";

const BODY = "#d9b382";
const GOLD = "#c9a227";
/** Resistor colour code, digits 0 to 9. */
const BAND = [
  "#1a1a1a",
  "#7a4a21",
  "#d0312d",
  "#f08a1c",
  "#f2d21b",
  "#3aa655",
  "#2f6fd6",
  "#8e55c7",
  "#8a8f94",
  "#f4f4f4",
];

/** The four colour bands of a resistor: two digits, a multiplier, and gold for 5%. */
export function resistorBands(ohms: number): string[] {
  if (!Number.isFinite(ohms) || ohms < 1) return [BAND[0]!, BAND[0]!, BAND[0]!, GOLD];
  let exp = Math.floor(Math.log10(ohms)) - 1;
  let two = Math.round(ohms / 10 ** exp);
  if (two >= 100) {
    two = 10;
    exp += 1;
  }
  const multiplier = exp < 0 ? GOLD : BAND[Math.min(9, exp)]!;
  return [BAND[Math.floor(two / 10)]!, BAND[two % 10]!, multiplier, GOLD];
}

// All in millimetres, measured along the body from its middle.
const HALF = 3.15;
const CAP_R = 1.2;
const WAIST_R = 1.04;
const LEAD_R = 0.275;
/** The lacquer creeps a little way up each lead before it thins out to nothing. */
const CREEP = 0.38;
const REACH = HALF + CREEP;
/** Where each band's middle sits, from the first end of the body, and how wide it is. */
const BAND_AT = [1.05, 2.12, 3.19, 5.2];
const BAND_W = 0.56;

/**
 * The body rests on the desk on its two end caps. Its middle line is a hair higher than that
 * (0.07 mm), at the middle of a jumper plug lying on the desk, so a plug on a lead lies flat.
 */
const AXIS_Y = Math.max(CAP_R * MM, PITCH / 2);

/** The body's radius at `s` millimetres from its middle: fat caps, thin waist, round ends. */
function radiusAt(s: number): number {
  const t = Math.abs(s);
  if (t >= HALF) {
    // The lacquer on the lead: a hollow curve from the body's end down to the bare metal.
    const k = Math.min(1, (t - HALF) / CREEP);
    return LEAD_R + 0.02 + 0.16 * (1 - k) * (1 - k);
  }
  const shoulder = 0.85;
  if (t > HALF - shoulder) {
    const k = (t - (HALF - shoulder)) / shoulder;
    return LEAD_R + 0.18 + (CAP_R - LEAD_R - 0.18) * Math.sqrt(Math.max(0, 1 - k * k));
  }
  const k = Math.min(1, Math.max(0, (t - 0.8) / 0.8));
  return WAIST_R + (CAP_R - WAIST_R) * k * k * (3 - 2 * k);
}

function bodyGeometry(kit: Kit) {
  return kit.share(`resistor-body:${kit.tier}`, () => {
    const high = kit.tier === "high";
    // More points where the outline turns quickly: the two round ends.
    const steps = high ? 44 : 16;
    const points: Vector2[] = [];
    for (let i = 0; i <= steps; i++) {
      const k = (i / steps) * 2 - 1;
      const s = Math.sign(k) * Math.pow(Math.abs(k), 0.72) * REACH;
      points.push(new Vector2(radiusAt(s) * MM, s * MM));
    }
    const geometry = new LatheGeometry(points, high ? 36 : 12);
    // The picture runs evenly along the body: v is the distance along it, not the point's number.
    const uv = geometry.getAttribute("uv");
    const position = geometry.getAttribute("position");
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, (position.getY(i) / MM + REACH) / (REACH * 2));
    }
    return geometry;
  });
}

/** A small repeatable random number maker, so a value always gets the same bands. */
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

type Edge = (x: number) => number;

/**
 * The outline of each band on a picture `w` wide (once around the body) and `h` tall (along
 * it). Paint is rolled on, so no edge is quite straight and no two bands are quite the same
 * width; the waves are whole turns, so they meet where the picture wraps around.
 */
function bandEdges(w: number, h: number, seed: number): { from: Edge; to: Edge }[] {
  const next = random(seed);
  const px = h / (REACH * 2);
  const wavy = (middle: number): Edge => {
    const waves = [1, 2, 3, 5].map((turns) => ({
      turns,
      phase: next() * Math.PI * 2,
      size: (0.028 * px * (0.5 + next())) / Math.sqrt(turns),
    }));
    return (x) =>
      waves.reduce(
        (y, wave) => y + Math.sin((x / w) * Math.PI * 2 * wave.turns + wave.phase) * wave.size,
        middle,
      );
  };
  return BAND_AT.map((at) => {
    const middle = (CREEP + at + (next() - 0.5) * 0.1) * px;
    const half = (BAND_W / 2) * (0.92 + next() * 0.16) * px;
    return { from: wavy(middle - half), to: wavy(middle + half) };
  });
}

function fillBand(ctx: CanvasRenderingContext2D, w: number, band: { from: Edge; to: Edge }) {
  ctx.beginPath();
  for (let x = 0; x <= w; x += 2) ctx.lineTo(x, band.from(x));
  for (let x = w; x >= 0; x -= 2) ctx.lineTo(x, band.to(x));
  ctx.closePath();
  ctx.fill();
}

/** Draw with y = 0 at the first end of the body (the texture is flipped, so that is v = 0). */
function upright(ctx: CanvasRenderingContext2D, h: number) {
  ctx.translate(0, h);
  ctx.scale(1, -1);
}

const TEX_W = 64;
const TEX_H = 512;

function bodyMaterial(kit: Kit, ohms: number): MeshStandardMaterial {
  return kit.share(`resistor-paint:${ohms}:${kit.tier}`, () => {
    const colours = resistorBands(ohms);
    const seed = Math.round(ohms * 7) + 11;
    const map = kit.texture(`resistor-bands:${ohms}`, TEX_W, TEX_H, (ctx, w, h) => {
      upright(ctx, h);
      ctx.fillStyle = BODY;
      ctx.fillRect(0, 0, w, h);
      // The lacquer is dipped, so it is never one even colour: faint clouds, a few specks.
      const next = random(seed + 1);
      for (let i = 0; i < 90; i++) {
        const dark = next() > 0.5;
        ctx.fillStyle = dark ? "rgba(120,84,40,0.05)" : "rgba(255,236,200,0.06)";
        ctx.beginPath();
        ctx.ellipse(next() * w, next() * h, 4 + next() * 9, 8 + next() * 30, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      bandEdges(w, h, seed).forEach((band, i) => {
        ctx.fillStyle = colours[i] ?? BODY;
        ctx.globalAlpha = 0.95;
        fillBand(ctx, w, band);
      });
      ctx.globalAlpha = 1;
    });
    if (kit.tier === "low") return new MeshStandardMaterial({ map, roughness: 0.3 });

    // How each spot behaves. Red: height (paint stands a little proud). Green: roughness
    // (lacquer is glossy, paint a touch duller). Blue: metal (only the gold band's flakes).
    const surface = kit.texture(
      `resistor-surface:${ohms}`,
      TEX_W,
      TEX_H,
      (ctx, w, h) => {
        upright(ctx, h);
        ctx.fillStyle = "rgb(110,66,0)";
        ctx.fillRect(0, 0, w, h);
        const next = random(seed + 2);
        for (let i = 0; i < 70; i++) {
          const g = 56 + Math.round(next() * 26);
          ctx.fillStyle = `rgba(110,${g},0,0.5)`;
          ctx.beginPath();
          ctx.ellipse(next() * w, next() * h, 3 + next() * 8, 6 + next() * 24, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        bandEdges(w, h, seed).forEach((band, i) => {
          const metal = colours[i] === GOLD;
          ctx.fillStyle = metal ? "rgb(150,96,190)" : "rgb(150,88,0)";
          fillBand(ctx, w, band);
        });
      },
      false,
    );
    return new MeshPhysicalMaterial({
      map,
      // The surface picture holds the real numbers, so the material's own are 1.
      roughnessMap: surface,
      metalnessMap: surface,
      bumpMap: surface,
      bumpScale: 0.9,
      roughness: 1,
      metalness: 1,
      clearcoat: 0.7,
      clearcoatRoughness: 0.12,
    });
  });
}

export const buildResistor: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const [first, second] = Object.entries(spec.layout.pins);
  if (!first || !second) return { group, sockets: {}, height: 12 };
  const a = new Vector3(first[1][0], AXIS_Y, first[1][1]);
  const b = new Vector3(second[1][0], AXIS_Y, second[1][1]);
  const out = b.clone().sub(a).normalize();

  // One lead right through: the body hides its middle.
  const lead = kit.rod(a, b, LEAD_R * MM, tin(kit), 12);
  lead.receiveShadow = true;
  group.add(lead);

  const ohms = Number(spec.props.ohms ?? 220);
  const body = kit.mesh(bodyGeometry(kit), bodyMaterial(kit, Number.isFinite(ohms) ? ohms : 220));
  body.position.copy(a).add(b).multiplyScalar(0.5);
  // The lathe's axis is Y: lay it along the leads, first band towards the first pin.
  body.quaternion.setFromUnitVectors(UP, out);
  group.add(body);

  return {
    group,
    sockets: {
      [first[0]]: [{ at: a, dir: out.clone().negate() }],
      [second[0]]: [{ at: b, dir: out }],
    },
    height: AXIS_Y + CAP_R * MM,
  };
};
