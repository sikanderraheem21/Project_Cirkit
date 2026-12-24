// The place the circuit sits in: the desk, the light and the background.
//
// three.js 0.187.0, checked in the installed source on 2026-12-24 and 2026-12-25:
// - PMREMGenerator.fromScene() returns a render target the caller must dispose; the generator's
//   own dispose() does not free it (src/extras/PMREMGenerator.js).
// - PCFSoftShadowMap is removed in this release (WebGLShadowMap.js warns), so the default
//   PCFShadowMap is used; `shadow.radius` softens its edge (shadowmap_pars_fragment.glsl.js).
// - ExtrudeGeometry gives its flat faces material group 0 and its walls group 1, and the flat
//   faces' UVs are the shape's own x and y (src/geometries/ExtrudeGeometry.js).
import {
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PMREMGenerator,
  PointLight,
  RepeatWrapping,
  type Scene,
  Shape,
  Vector3,
  type WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Disposable, Kit } from "./kit";

const DESK_T = 6;
/** How many lit LEDs can throw real light on what is around them (a fixed, small cost). */
const LAMPS = 2;
const LAMP_POWER = 5200;

/** The part of the desk the circuit covers, in canvas units. */
export type Footprint = { minX: number; minZ: number; maxX: number; maxZ: number };
export type Lit = { at: Vector3; colour: Color; brightness: number };

export class Stage {
  private sun = new DirectionalLight("#ffffff", 2.4);
  private sky = new HemisphereLight("#ffffff", "#3a403c", 0.45);
  private lamps: PointLight[] = [];
  private room: Disposable;
  private desk: Mesh | null = null;
  private deskKey = "";

  constructor(
    private kit: Kit,
    private scene: Scene,
    renderer: WebGLRenderer,
  ) {
    scene.background = new Color(kit.theme.bg);

    // Soft light from every side, as in a bright room, so metal and plastic look real.
    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const lit = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    this.room = lit;
    scene.environment = lit.texture;
    scene.environmentIntensity = 0.55;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.8;
    this.sun.shadow.radius = 2.5;
    for (let i = 0; i < LAMPS; i++) this.lamps.push(new PointLight("#ffffff", 0, 340, 2));
    scene.add(this.sky, this.sun, this.sun.target, ...this.lamps);
  }

  /**
   * Fit the desk and the light to the circuit. `centre` is the middle of the circuit and
   * `radius` reaches a little past its furthest corner.
   */
  frame(area: Footprint, centre: Vector3, radius: number) {
    // The mat grows in whole steps, so it stays still while a part is dragged across it.
    const step = 95;
    const x0 = Math.floor((area.minX - 110) / step) * step;
    const z0 = Math.floor((area.minZ - 110) / step) * step;
    const x1 = Math.ceil((area.maxX + 110) / step) * step;
    const z1 = Math.ceil((area.maxZ + 110) / step) * step;
    const key = `${x0}:${z0}:${x1}:${z1}`;
    if (key !== this.deskKey) {
      this.deskKey = key;
      if (this.desk) {
        this.scene.remove(this.desk);
        this.desk.geometry.dispose();
      }
      const { theme } = this.kit;
      // The same dot grid as the 2D canvas. The mat's UVs are in canvas units.
      const dots = this.kit.texture("desk-dots", 64, 64, (ctx, size) => {
        ctx.fillStyle = theme.desk;
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = theme.dot;
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, (1.3 / 19) * size, 0, Math.PI * 2);
        ctx.fill();
      });
      dots.wrapS = dots.wrapT = RepeatWrapping;
      dots.repeat.set(1 / 19, 1 / 19);
      this.desk = new Mesh(deskGeometry(x0, z0, x1, z1), [
        this.kit.share("desk-top", () => new MeshStandardMaterial({ map: dots, roughness: 0.95 })),
        this.kit.plain(theme.dot, 0.9),
      ]);
      this.desk.position.y = -DESK_T;
      this.desk.receiveShadow = true;
      this.scene.add(this.desk);
    }

    // The sun follows the circuit so its shadow map always covers it.
    this.sun.position.copy(centre).add(new Vector3(-0.5, 1.15, 0.4).multiplyScalar(radius * 2));
    this.sun.target.position.copy(centre);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -radius;
    cam.right = cam.top = radius;
    cam.near = radius * 0.5;
    cam.far = radius * 5;
    cam.updateProjectionMatrix();
  }

  /** The brightest lit LEDs light up what is around them. */
  setLamps(lit: Lit[]) {
    const brightest = [...lit].sort((a, b) => b.brightness - a.brightness);
    this.lamps.forEach((lamp, i) => {
      const from = brightest[i];
      lamp.intensity = from ? from.brightness * LAMP_POWER : 0;
      if (from) {
        lamp.position.copy(from.at);
        lamp.color.copy(from.colour);
      }
    });
  }

  /**
   * For a still picture built from many samples: put the light where sample `i` needs it (see
   * pipeline.ts). Sample 0 is the plain picture. Returns true if the shadows must be drawn again.
   */
  sample(i: number): boolean {
    void i;
    return false;
  }

  dispose() {
    this.desk?.geometry.dispose();
    this.room.dispose();
    this.sun.dispose();
    this.sky.dispose();
    for (const lamp of this.lamps) lamp.dispose();
  }
}

/** The desk mat: a thick sheet with rounded corners, its top at height 0 before it is lowered. */
function deskGeometry(x0: number, z0: number, x1: number, z1: number): ExtrudeGeometry {
  // Drawn in the shape's own x and y, then laid flat: the shape's y becomes -Z.
  const r = 30;
  const [left, right, bottom, top] = [x0, x1, -z1, -z0];
  const shape = new Shape();
  shape.moveTo(left + r, bottom);
  shape.lineTo(right - r, bottom);
  shape.absarc(right - r, bottom + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(right, top - r);
  shape.absarc(right - r, top - r, r, 0, Math.PI / 2, false);
  shape.lineTo(left + r, top);
  shape.absarc(left + r, top - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(left, bottom + r);
  shape.absarc(left + r, bottom + r, r, Math.PI, Math.PI * 1.5, false);
  return new ExtrudeGeometry(shape, {
    depth: DESK_T,
    bevelEnabled: false,
    curveSegments: 8,
  }).rotateX(-Math.PI / 2);
}
