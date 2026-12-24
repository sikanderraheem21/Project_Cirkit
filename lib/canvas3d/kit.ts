// What every model in the 3D lab builds with: shapes, materials and textures that are made once
// and shared, so twenty LEDs cost the graphics card the same as one. Browser only.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - RoundedBoxGeometry(width, height, depth, segments = 2, radius = 0.1)
//   (examples/jsm/geometries/RoundedBoxGeometry.js).
// - MeshPhysicalMaterial extends MeshStandardMaterial (src/materials/MeshPhysicalMaterial.js), so
//   a physical material can go wherever a standard one is expected.
// - A colour texture needs `colorSpace = SRGBColorSpace`; data textures (roughness, bump, normal)
//   keep the default NoColorSpace (src/textures/Texture.js).
import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  type Material,
  Mesh,
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  MeshStandardMaterial,
  type MeshStandardMaterialParameters,
  SRGBColorSpace,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { WireColor } from "@/lib/netlist/schema";

export type Disposable = { dispose(): void };

/**
 * How much the device can draw. "high" is a laptop or a good phone: the full picture. "low" is
 * a cheap phone: fewer triangles, no extra passes. Models read it to choose how round to make
 * things; they must look right in both.
 */
export type Tier = "high" | "low";

/** Canvas units per millimetre: the part drawings are 96 to the inch. Real sizes times this. */
export const MM = 3.78;
/** The gap between two pins of a header: a tenth of an inch. */
export const PITCH = 2.54 * MM;

export const UP = new Vector3(0, 1, 0);

/** Colours read from the design tokens by the component, so none are repeated here. */
export type LabTheme = {
  bg: string;
  desk: string;
  dot: string;
  lime: string;
  pin: string;
  ledOn: string;
  ledOff: string;
  wire: Record<WireColor, string>;
};

export class Kit {
  private shared = new Map<string, Disposable>();
  /** Each part's 2D drawing as a texture, by part slug. Loaded before a model is built. */
  readonly drawings = new Map<string, CanvasTexture>();

  constructor(
    readonly theme: LabTheme,
    readonly tier: Tier,
    /** The sharpest texture filtering the device offers, for textures seen at a slant. */
    readonly anisotropy: number,
  ) {}

  /** Make something once and hand the same one out afterwards. Freed when the scene closes. */
  share<T extends Disposable>(key: string, make: () => T): T {
    const have = this.shared.get(key);
    if (have) return have as T;
    const made = make();
    this.shared.set(key, made);
    return made;
  }

  /** A shared standard material. The key must say everything that makes it different. */
  std(key: string, params: MeshStandardMaterialParameters): MeshStandardMaterial {
    return this.share(`std:${key}`, () => new MeshStandardMaterial(params));
  }

  /**
   * A shared physical material (clear coat, sheen, sharper highlights). Do not use
   * `transmission`: it makes three.js draw the whole scene a second time.
   */
  phys(key: string, params: MeshPhysicalMaterialParameters): MeshStandardMaterial {
    return this.share(`phys:${key}`, () => new MeshPhysicalMaterial(params));
  }

  /** A plain colour with no texture. */
  plain(colour: string, roughness = 0.6, metalness = 0): MeshStandardMaterial {
    return this.std(`${colour}:${roughness}:${metalness}`, { color: colour, roughness, metalness });
  }

  /**
   * A shared texture drawn with the 2D canvas API. `colour` textures are sRGB; pass false for
   * data (roughness, bump, normal maps).
   */
  texture(
    key: string,
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    colour = true,
  ): CanvasTexture {
    return this.share(`tex:${key}`, () => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) draw(ctx, w, h);
      const texture = new CanvasTexture(canvas);
      if (colour) texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = this.anisotropy;
      return texture;
    });
  }

  /** A shared box, with rounded edges when `radius` is above 0 (real things have no sharp edges). */
  box(w: number, h: number, d: number, radius = 0): BufferGeometry {
    const r = Math.min(radius, w / 2, h / 2, d / 2);
    return this.share(`box:${w}:${h}:${d}:${r}`, () =>
      r > 0
        ? new RoundedBoxGeometry(w, h, d, this.tier === "high" ? 3 : 1, r)
        : new BoxGeometry(w, h, d),
    );
  }

  /** A shared cylinder standing on the Y axis, centred on the origin. */
  cyl(rTop: number, rBottom: number, h: number, sides = 24): BufferGeometry {
    const n = this.tier === "high" ? sides : Math.max(6, Math.round(sides / 2));
    return this.share(
      `cyl:${rTop}:${rBottom}:${h}:${n}`,
      () => new CylinderGeometry(rTop, rBottom, h, n),
    );
  }

  /** A mesh that casts and takes shadows, put at a place. */
  mesh(geometry: BufferGeometry, material: Material | Material[], x = 0, y = 0, z = 0): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** A straight piece from a to b: a round rod, or a square one when `sides` is 4. */
  rod(a: Vector3, b: Vector3, r: number, material: Material, sides = 12): Mesh {
    const geometry =
      sides === 4
        ? this.share("unit-box", () => new BoxGeometry(2, 1, 2))
        : this.share(`unit-cyl:${sides}`, () => new CylinderGeometry(1, 1, 1, sides));
    const mesh = new Mesh(geometry, material);
    mesh.scale.set(r, a.distanceTo(b), r);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    mesh.castShadow = true;
    return mesh;
  }

  /**
   * White in the middle fading to black: tinted and added on top for glows (additive blending
   * only). The fade is in the colour, not in the alpha, on purpose: colour is stored the way the
   * eye sees it, so the glow fades the same whether it is added before the picture is encoded for
   * the screen (the full picture) or after (the plain one). An alpha fade is added in linear light
   * in the full picture and shows as a flat disc with a hard rim.
   */
  get glow(): CanvasTexture {
    return this.texture("glow", 128, 128, (ctx, w) => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, w);
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, "rgb(255,255,255)");
      g.addColorStop(0.25, "rgb(140,140,140)");
      g.addColorStop(0.6, "rgb(40,40,40)");
      g.addColorStop(1, "rgb(0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
  }

  dispose() {
    for (const thing of this.shared.values()) thing.dispose();
    for (const drawing of this.drawings.values()) drawing.dispose();
    this.shared.clear();
    this.drawings.clear();
  }
}
