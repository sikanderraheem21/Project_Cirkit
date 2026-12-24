// The lab as a 3D scene: the same circuit and the same simulator output as the 2D canvas.
// Canvas units become world units: canvas x → X, canvas y → Z, and Y is height above the desk.
// Browser only, and loaded only when a student opens the 3D view.
//
// three.js 0.187.0 (pinned). Checked against the installed source on 2026-12-24, because the
// manual pages on threejs.org could not be reached that day:
// - OrbitControls sets `touch-action: none` on its element, emits "start" and "change", and
//   needs update() after the camera is moved by hand (examples/jsm/controls/OrbitControls.js).
// - A colour texture needs `colorSpace = SRGBColorSpace`; the default is NoColorSpace
//   (src/textures/Texture.js). Hex colours given to Color are read as sRGB (src/math/Color.js).
// - PCFSoftShadowMap is removed in this release (WebGLShadowMap.js warns), so the default
//   PCFShadowMap is used.
// - GPU memory is freed only by dispose() on each geometry, material and texture, then on the
//   renderer (src/renderers/WebGLRenderer.js).
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  CubicBezierCurve3,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Group,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SphereGeometry,
  Spherical,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  BOARD_ID,
  BOARD_PART,
  BOARD_POS,
  layoutFor,
  originOf,
  pinDirection,
  pinPoint,
  type PartLayout,
  type Point,
} from "@/lib/canvas/layout";
import type { Endpoint, Netlist, WireColor } from "@/lib/netlist/schema";
import type { OutputState } from "@/lib/workspace/circuit";
import type { Selection } from "@/lib/workspace/store";
import { loadPartBitmap } from "./textures";

/** Colours read from the design tokens by the component, so none are repeated here. */
export type LabTheme = {
  bg: string;
  desk: string;
  dot: string;
  lime: string;
  ledOn: string;
  ledOff: string;
  wire: Record<WireColor, string>;
};
export type LabPartInfo = { simModel: string; image: string };
export type LabOptions = {
  reducedMotion: boolean;
  labelClass: string;
  activeLabelClass: string;
  onPick(selection: Selection): void;
};

type Model = "led" | "resistor" | "buzzer" | "flat";
type Disposable = { dispose(): void };

// Heights in canvas units (the Uno drawing is about 3.8 units per millimetre).
const UNO_T = 6;
const FLAT_T = 4;
const HEADER_H = 26;
const TOP: Record<Model, number> = { led: 42, resistor: 12, buzzer: 25, flat: FLAT_T };
/** Where a wire meets a pin: straight up out of a board, or sideways off a part's leg. */
const ATTACH: Record<Model | "board", { y: number; out: boolean }> = {
  board: { y: UNO_T + HEADER_H, out: false },
  flat: { y: FLAT_T, out: false },
  led: { y: 2, out: true },
  resistor: { y: 6, out: true },
  buzzer: { y: 3, out: true },
};

/**
 * The tall parts of the Uno, as [x, z, width, depth, height, side colour] in the drawing's own
 * units. Each block's top shows the matching piece of the drawing. Measured from
 * public/parts/arduino-uno.svg (viewBox -4 0 72.58 53.34, in millimetres).
 */
const UNO_BLOCKS: [number, number, number, number, number, string][] = [
  [81.2, 4.8, 97.4, 9.6, HEADER_H, "#1f2123"],
  [183, 4.8, 78.2, 9.6, HEADER_H, "#1f2123"],
  [115.8, 187.2, 78.2, 9.6, HEADER_H, "#1f2123"],
  [202.2, 187.2, 59, 9.6, HEADER_H, "#1f2123"],
  [0, 35.4, 54.6, 44.8, 40, "#8f9296"], // USB socket
  [5.4, 154.6, 53.5, 39.4, 38, "#1d1f20"], // power jack
  [120.3, 122.1, 141.6, 35.2, 10, "#1b1c1d"], // the chip
  [29.5, 5.3, 23.5, 22.8, 12, "#8a8c8e"], // reset button
];

// Real-world colours of the parts themselves (not interface colours, so not design tokens).
const METAL = "#c9ccd1";
const PLUG = "#232528";
const RESISTOR_BODY = "#d9b382";
const BUZZER_BODY = "#1b1d1f";
const LED_GREEN = { on: "#5fe07a", off: "#1f4a2a" };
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
const GOLD = "#c9a227";

const UP = new Vector3(0, 1, 0);
const FOV = 32;
/** The starting view: from the front, a little to the left, looking down. */
const HOME_AZ = -0.5;
const HOME_EL = 0.8;
const INTRO_MS = 900;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const modelOf = (simModel: string | undefined): Model =>
  simModel === "led" || simModel === "resistor" || simModel === "buzzer" ? simModel : "flat";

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

type Led = { body: MeshStandardMaterial; halo: SpriteMaterial; pool: MeshBasicMaterial } & {
  on: Color;
  off: Color;
};
type Buzzer = { rings: { ring: Mesh; material: MeshBasicMaterial }[]; label: HTMLElement };
type Label = { at: Vector3; el: HTMLElement };

export class LabScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 10, 8000);
  private controls: OrbitControls;
  private sun = new DirectionalLight("#ffffff", 3.2);
  private circuit = new Group();
  private highlight = new Group();
  /** Bigger, unseen shapes around parts and wires, so a finger can hit them. Never drawn. */
  private touch = new Group();
  private touchMaterial = new MeshBasicMaterial();
  private glow: CanvasTexture;

  /** Everything the current circuit allocated on the GPU. */
  private trash: Disposable[] = [];
  private highlightTrash: Disposable[] = [];
  private bitmaps = new Map<string, CanvasTexture>();
  private leds = new Map<string, Led>();
  private buzzers = new Map<string, Buzzer>();
  private labels: Label[] = [];
  private wires = new Map<number, CubicBezierCurve3>();
  private boxes = new Map<string, { min: Vector3; max: Vector3 }>();

  private centre = new Vector3();
  private corners: Vector3[] = [];
  private outputs: Record<string, OutputState> = {};
  private selection: Selection = null;
  private size = { w: 1, h: 1 };
  private built = false;
  private buildToken = 0;
  /** True until the student moves the camera: the view then keeps fitting the circuit. */
  private auto = true;
  private introStart: number | null = null;
  private homeDistance = 1000;
  private raf = 0;
  private disposed = false;
  private down: { x: number; y: number; t: number } | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private labelLayer: HTMLElement,
    private theme: LabTheme,
    private opts: LabOptions,
  ) {
    // Throws when the device has no WebGL: the component shows a message instead.
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene.background = new Color(theme.bg);

    this.scene.add(new HemisphereLight("#ffffff", "#3a403c", 0.95));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.8;
    this.scene.add(this.sun, this.sun.target, this.circuit, this.highlight);

    this.glow = radialTexture();

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.12; // never look from under the desk
    this.controls.zoomToCursor = true;
    this.controls.addEventListener("change", this.requestRender);
    this.controls.addEventListener("start", this.onControlStart);
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointerup", this.onPointerUp);
  }

  // ---- what the component calls ----

  resize(w: number, h: number) {
    if (w < 1 || h < 1) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.built && this.auto) this.fit(false);
    this.requestRender();
  }

  /** Draw this circuit. Part drawings load first, so the scene appears complete. */
  async setCircuit(netlist: Netlist, parts: ReadonlyMap<string, LabPartInfo>) {
    const token = ++this.buildToken;
    const slugs = new Set([BOARD_PART, ...netlist.components.map((c) => c.part)]);
    await Promise.all(
      [...slugs].map((slug) => {
        const layout = layoutFor(slug);
        const flat = slug === BOARD_PART || modelOf(parts.get(slug)?.simModel) === "flat";
        const image =
          parts.get(slug)?.image ?? (slug === BOARD_PART ? "/parts/arduino-uno.svg" : "");
        return layout && flat && image ? this.loadTexture(slug, image, layout) : null;
      }),
    );
    if (this.disposed || token !== this.buildToken) return;

    this.clearCircuit();
    this.build(netlist, parts);
    this.applyOutputs();
    this.applySelection();
    if (!this.built) {
      this.built = true;
      this.fit(true);
      if (!this.opts.reducedMotion) {
        this.introStart = performance.now();
        this.controls.enabled = false;
      }
    } else if (this.auto) {
      this.fit(false);
    }
    this.requestRender();
  }

  setOutputs(outputs: Record<string, OutputState>) {
    const key = (o: Record<string, OutputState>) =>
      Object.entries(o)
        .map(([id, s]) =>
          s.kind === "led"
            ? `${id}:${s.brightness.toFixed(2)}`
            : `${id}:${s.kind === "buzzer" ? s.hz : 0}`,
        )
        .join("|");
    if (key(outputs) === key(this.outputs)) return;
    this.outputs = outputs;
    this.applyOutputs();
    this.requestRender();
  }

  setSelection(selection: Selection) {
    this.selection = selection;
    this.applySelection();
    this.requestRender();
  }

  /** Closer (factor below 1) or further away (above 1). */
  zoomBy(factor: number) {
    this.stopIntro();
    this.auto = false;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const length = clamp(
      offset.length() * factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    this.camera.position.copy(this.controls.target).add(offset.setLength(length));
    this.controls.update();
    this.requestRender();
  }

  /** Turn the view by keyboard: `around` the circuit and `over` it, in radians. */
  turn(around: number, over: number) {
    this.stopIntro();
    const offset = this.camera.position.clone().sub(this.controls.target);
    const s = new Spherical().setFromVector3(offset);
    s.theta += around;
    s.phi = clamp(s.phi + over, 0.05, this.controls.maxPolarAngle);
    this.camera.position.copy(this.controls.target).add(offset.setFromSpherical(s));
    this.controls.update();
    this.requestRender();
  }

  resetView() {
    this.stopIntro();
    this.auto = true;
    this.fit(true);
    this.requestRender();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.controls.dispose();
    this.clearCircuit();
    for (const t of this.bitmaps.values()) t.dispose();
    this.glow.dispose();
    this.touchMaterial.dispose();
    this.renderer.dispose();
  }

  // ---- building ----

  private keep<T extends Disposable>(thing: T): T {
    this.trash.push(thing);
    return thing;
  }

  private async loadTexture(slug: string, image: string, layout: PartLayout) {
    if (this.bitmaps.has(slug)) return;
    try {
      const texture = new CanvasTexture(await loadPartBitmap(image, layout.w, layout.h));
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      if (this.disposed) texture.dispose();
      else this.bitmaps.set(slug, texture);
    } catch {
      // No drawing: the part is shown as a plain block.
    }
  }

  private clearCircuit() {
    this.circuit.clear();
    this.highlight.clear();
    this.touch.clear();
    for (const t of [...this.trash, ...this.highlightTrash]) t.dispose();
    this.trash = [];
    this.highlightTrash = [];
    this.leds.clear();
    this.buzzers.clear();
    this.wires.clear();
    this.boxes.clear();
    this.labels = [];
    this.labelLayer.replaceChildren();
  }

  private build(netlist: Netlist, parts: ReadonlyMap<string, LabPartInfo>) {
    const metal = this.keep(
      new MeshStandardMaterial({ color: METAL, metalness: 0.7, roughness: 0.35 }),
    );
    const plug = this.keep(new MeshStandardMaterial({ color: PLUG, roughness: 0.55 }));

    // The area everything sits in.
    const uno = layoutFor(BOARD_PART)!;
    let minX = BOARD_POS.x;
    let minZ = BOARD_POS.y;
    let maxX = BOARD_POS.x + uno.w;
    let maxZ = BOARD_POS.y + uno.h;
    for (const c of netlist.components) {
      const l = layoutFor(c.part);
      if (!l) continue;
      const o = originOf(c);
      minX = Math.min(minX, o.x);
      minZ = Math.min(minZ, o.y);
      maxX = Math.max(maxX, o.x + l.w);
      maxZ = Math.max(maxZ, o.y + l.h);
    }
    const tall = 70;
    this.centre.set((minX + maxX) / 2, 12, (minZ + maxZ) / 2);
    this.corners = [minX, maxX].flatMap((x) =>
      [minZ, maxZ].flatMap((z) => [new Vector3(x, 0, z), new Vector3(x, tall, z)]),
    );
    const radius = Math.hypot(maxX - minX, maxZ - minZ) / 2 + 120;

    // The desk: a mat with the same dot grid as the 2D canvas.
    const margin = 110;
    const deskW = maxX - minX + margin * 2;
    const deskD = maxZ - minZ + margin * 2;
    const dots = this.keep(dotTexture(this.theme.desk, this.theme.dot));
    dots.repeat.set(deskW / 19, deskD / 19);
    dots.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const desk = new Mesh(
      this.keep(new PlaneGeometry(deskW, deskD).rotateX(-Math.PI / 2)),
      this.keep(new MeshStandardMaterial({ map: dots, roughness: 1 })),
    );
    desk.position.set(this.centre.x, 0, this.centre.z);
    desk.receiveShadow = true;
    this.circuit.add(desk);

    // The sun follows the circuit so its shadow map always covers it.
    this.sun.position
      .copy(this.centre)
      .add(new Vector3(-0.5, 1.15, 0.4).multiplyScalar(radius * 2));
    this.sun.target.position.copy(this.centre);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -radius;
    cam.right = cam.top = radius;
    cam.near = radius * 0.5;
    cam.far = radius * 5;
    cam.updateProjectionMatrix();

    // The Uno.
    const board = this.slab(this.bitmaps.get(BOARD_PART), uno.w, uno.h, UNO_T);
    board.position.set(BOARD_POS.x, 0, BOARD_POS.y);
    for (const [x, z, w, d, h, side] of UNO_BLOCKS) {
      board.add(this.block(this.bitmaps.get(BOARD_PART), uno, x, z, w, d, h, side));
    }
    this.circuit.add(board);

    // The parts.
    for (const c of netlist.components) {
      const layout = layoutFor(c.part);
      if (!layout) continue;
      const model = modelOf(parts.get(c.part)?.simModel);
      const o = originOf(c);
      const top = TOP[model];
      const label = document.createElement("span");
      label.className = this.opts.labelClass;
      label.textContent = c.id;
      this.labelLayer.append(label);
      // LEDs and buzzers stand where their drawing shows them, not in the middle of their box.
      const [ax, az] =
        model === "led" && layout.glow
          ? layout.glow
          : model === "buzzer"
            ? [layout.w / 2, layout.w / 2]
            : [layout.w / 2, layout.h / 2];
      this.labels.push({ at: new Vector3(o.x + ax, top + 9, o.y + az), el: label });

      const group =
        model === "led"
          ? this.led(c.id, layout, String(c.props.color ?? "red"), metal)
          : model === "resistor"
            ? this.resistor(layout, Number(c.props.ohms ?? 220), metal)
            : model === "buzzer"
              ? this.buzzer(c.id, label, layout, metal)
              : this.slab(this.bitmaps.get(c.part), layout.w, layout.h, FLAT_T);
      group.position.set(o.x, 0, o.y);
      this.circuit.add(group);

      const min = new Vector3(o.x - 4, 0, o.y - 4);
      const max = new Vector3(o.x + layout.w + 4, top + 3, o.y + layout.h + 4);
      this.boxes.set(c.id, { min, max });
      const size = max.clone().sub(min);
      const box = new Mesh(this.keep(new BoxGeometry(size.x, size.y, size.z)), this.touchMaterial);
      box.position.copy(min).add(max).multiplyScalar(0.5);
      box.userData.pick = { kind: "component", id: c.id } satisfies Selection;
      this.touch.add(box);
    }

    // The wires.
    const wireMaterial = new Map<WireColor, MeshStandardMaterial>();
    netlist.wires.forEach((w, index) => {
      const roughA = pinPoint(netlist, w.from);
      const roughB = pinPoint(netlist, w.to);
      if (!roughA || !roughB) return;
      // Each end goes to the nearest place its pin can be reached (the Uno has three GNDs).
      const a = this.wireEnd(netlist, parts, w.from, pinPoint(netlist, w.from, roughB)!, plug);
      const b = this.wireEnd(netlist, parts, w.to, pinPoint(netlist, w.to, roughA)!, plug);
      if (!a || !b) return;

      const span = Math.hypot(b.start.x - a.start.x, b.start.z - a.start.z);
      // Wires side by side get slightly different heights, so they do not hide each other.
      const lift = clamp(span * 0.45, 40, 130) + (index % 4) * 8;
      const reach = clamp(span * 0.25, 12, 60);
      const control = (end: typeof a) =>
        end.start
          .clone()
          .addScaledVector(end.dir, reach * (end.out ? 1.6 : 0.6))
          .addScaledVector(UP, lift);
      const curve = new CubicBezierCurve3(a.start, control(a), control(b), b.start);
      let material = wireMaterial.get(w.color);
      if (!material) {
        material = this.keep(
          new MeshStandardMaterial({ color: this.theme.wire[w.color], roughness: 0.5 }),
        );
        wireMaterial.set(w.color, material);
      }
      const tube = new Mesh(this.keep(new TubeGeometry(curve, 40, 1.7, 8, false)), material);
      tube.castShadow = true;
      this.circuit.add(tube);
      this.wires.set(index, curve);
      const fat = new Mesh(this.keep(new TubeGeometry(curve, 20, 6, 6, false)), this.touchMaterial);
      fat.userData.pick = { kind: "wire", index } satisfies Selection;
      this.touch.add(fat);
    });
    this.touch.updateMatrixWorld(true);
  }

  /** A flat part: its drawing on top, with darker copies below to give it an edge. */
  private slab(texture: CanvasTexture | undefined, w: number, d: number, thickness: number): Group {
    const group = new Group();
    const geometry = this.keep(new PlaneGeometry(w, d).rotateX(-Math.PI / 2));
    const top = this.keep(
      new MeshStandardMaterial(
        texture ? { map: texture, alphaTest: 0.5, roughness: 0.75 } : { color: "#56605a" },
      ),
    );
    const edge = this.keep(
      new MeshStandardMaterial(
        texture
          ? { map: texture, alphaTest: 0.5, color: "#5b5e57", roughness: 0.9 }
          : { color: "#2c312e" },
      ),
    );
    const layers = Math.max(2, Math.round(thickness / 0.75));
    for (let i = 1; i <= layers; i++) {
      const sheet = new Mesh(geometry, i === layers ? top : edge);
      sheet.position.set(w / 2, (thickness * i) / layers, d / 2);
      sheet.castShadow = sheet.receiveShadow = i === layers;
      group.add(sheet);
    }
    return group;
  }

  /** A raised block on the Uno. Its top shows the piece of the drawing it stands on. */
  private block(
    texture: CanvasTexture | undefined,
    layout: PartLayout,
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    sideColor: string,
  ): Mesh {
    const side = this.keep(new MeshStandardMaterial({ color: sideColor, roughness: 0.6 }));
    let top: Material = side;
    if (texture) {
      const piece = this.keep(texture.clone());
      piece.repeat.set(w / layout.w, d / layout.h);
      piece.offset.set(x / layout.w, 1 - (z + d) / layout.h);
      piece.needsUpdate = true;
      top = this.keep(new MeshStandardMaterial({ map: piece, roughness: 0.7 }));
    }
    // BoxGeometry face order: +x, -x, +y (top), -y, +z, -z.
    const mesh = new Mesh(this.keep(new BoxGeometry(w, h, d)), [side, side, top, side, side, side]);
    mesh.position.set(x + w / 2, UNO_T + h / 2, z + d / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  private rod(a: Vector3, b: Vector3, r: number, material: Material, sides = 12): Mesh {
    const mesh = new Mesh(this.keep(new CylinderGeometry(r, r, a.distanceTo(b), sides)), material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    mesh.castShadow = true;
    return mesh;
  }

  /** An LED standing where its drawing is, with its legs bent along the desk to the pins. */
  private led(id: string, layout: PartLayout, colour: string, metal: Material): Group {
    const group = new Group();
    const pins = Object.values(layout.pins);
    const at = layout.glow ?? [layout.w / 2, layout.h / 2, 10];
    const [cx, cz] = at;
    for (const [px, pz] of pins) {
      group.add(this.rod(new Vector3(px, 2, pz), new Vector3(px, 2, cz), 0.9, metal, 8));
      group.add(this.rod(new Vector3(px, 2, cz), new Vector3(px, 19, cz), 0.9, metal, 8));
    }
    const tint = colour === "green" ? LED_GREEN : { on: this.theme.ledOn, off: this.theme.ledOff };
    const body = this.keep(
      new MeshStandardMaterial({
        color: tint.off,
        emissive: tint.on,
        emissiveIntensity: 0,
        roughness: 0.25,
        transparent: true,
        opacity: 0.93,
      }),
    );
    const part = (geometry: CylinderGeometry | SphereGeometry, y: number) => {
      const mesh = new Mesh(this.keep(geometry), body);
      mesh.position.set(cx, y, cz);
      mesh.castShadow = true;
      group.add(mesh);
    };
    part(new CylinderGeometry(11.5, 11.5, 2.5, 28), 19.5);
    part(new CylinderGeometry(9.5, 9.5, 12, 28), 26.5);
    part(new SphereGeometry(9.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), 32.5);

    // The glow: a soft halo around the dome and a pool of light on the desk.
    const halo = this.keep(
      new SpriteMaterial({
        map: this.glow,
        color: tint.on,
        blending: AdditiveBlending,
        depthWrite: false,
        opacity: 0,
      }),
    );
    const sprite = new Sprite(halo);
    sprite.position.set(cx, 31, cz);
    sprite.scale.setScalar(96);
    const pool = this.keep(
      new MeshBasicMaterial({
        map: this.glow,
        color: tint.on,
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0,
      }),
    );
    const floor = new Mesh(this.keep(new PlaneGeometry(190, 190).rotateX(-Math.PI / 2)), pool);
    floor.position.set(cx, 0.4, cz);
    group.add(sprite, floor);

    this.leds.set(id, { body, halo, pool, on: new Color(tint.on), off: new Color(tint.off) });
    return group;
  }

  /** A resistor lying between its two pins, with its real colour bands. */
  private resistor(layout: PartLayout, ohms: number, metal: Material): Group {
    const group = new Group();
    const [first, second] = Object.values(layout.pins);
    if (!first || !second) return group;
    const y = ATTACH.resistor.y;
    const a = new Vector3(first[0], y, first[1]);
    const b = new Vector3(second[0], y, second[1]);
    const along = (t: number) => a.clone().lerp(b, t);
    group.add(this.rod(a, b, 1, metal, 8));

    const body = this.keep(new MeshStandardMaterial({ color: RESISTOR_BODY, roughness: 0.6 }));
    group.add(this.rod(along(0.27), along(0.73), 5.5, body, 20));
    const cap = this.keep(new SphereGeometry(5.5, 20, 12));
    for (const t of [0.27, 0.73]) {
      const end = new Mesh(cap, body);
      end.position.copy(along(t));
      end.castShadow = true;
      group.add(end);
    }
    const length = a.distanceTo(b);
    resistorBands(ohms).forEach((colour, i) => {
      const t = [0.35, 0.43, 0.51, 0.65][i]!;
      const band = this.keep(new MeshStandardMaterial({ color: colour, roughness: 0.6 }));
      const half = 1.6 / length;
      group.add(this.rod(along(t - half), along(t + half), 5.75, band, 20));
    });
    return group;
  }

  /** A round buzzer where its drawing is, with its two legs reaching the pins. */
  private buzzer(id: string, label: HTMLElement, layout: PartLayout, metal: Material): Group {
    const group = new Group();
    const r = layout.w / 2 - 2;
    const cx = layout.w / 2;
    const cz = layout.w / 2;
    for (const [px, pz] of Object.values(layout.pins)) {
      group.add(this.rod(new Vector3(px, 3, cz + r - 6), new Vector3(px, 3, pz), 0.9, metal, 8));
    }
    const body = this.keep(new MeshStandardMaterial({ color: BUZZER_BODY, roughness: 0.55 }));
    const lid = this.keep(new MeshStandardMaterial({ color: "#2b2e31", roughness: 0.5 }));
    const hole = this.keep(new MeshStandardMaterial({ color: "#050505", roughness: 1 }));
    const disc = (radius: number, height: number, y: number, material: Material) => {
      const mesh = new Mesh(this.keep(new CylinderGeometry(radius, radius, height, 40)), material);
      mesh.position.set(cx, y, cz);
      mesh.castShadow = true;
      group.add(mesh);
    };
    disc(r, 24, 12, body);
    disc(r - 6, 0.8, 24.4, lid);
    disc(4, 1, 24.6, hole);

    // Rings that spread out while it sounds.
    const ringGeometry = this.keep(new RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2));
    const rings = [0, 1, 2].map(() => {
      const material = this.keep(
        new MeshBasicMaterial({ color: this.theme.lime, transparent: true, depthWrite: false }),
      );
      const ring = new Mesh(ringGeometry, material);
      ring.position.set(cx, 26, cz);
      ring.visible = false;
      group.add(ring);
      return { ring, material };
    });
    this.buzzers.set(id, { rings, label });
    return group;
  }

  /** Where a wire starts at a pin, with the little plug it ends in. */
  private wireEnd(
    netlist: Netlist,
    parts: ReadonlyMap<string, LabPartInfo>,
    end: Endpoint,
    at: Point,
    plugMaterial: Material,
  ): { start: Vector3; dir: Vector3; out: boolean } | null {
    const component = netlist.components.find((c) => c.id === end.c);
    const onBoard = end.c === BOARD_ID;
    if (!onBoard && !component) return null;
    const part = onBoard ? BOARD_PART : component!.part;
    const origin = onBoard ? BOARD_POS : originOf(component!);
    const flat = pinDirection(part, end.pin, [at.x - origin.x, at.y - origin.y]);
    const dir = new Vector3(flat.x, 0, flat.y);
    const attach = ATTACH[onBoard ? "board" : modelOf(parts.get(part)?.simModel)];
    const pin = new Vector3(at.x, attach.y, at.y);
    const start = attach.out
      ? pin.clone().addScaledVector(dir, 10)
      : pin.clone().addScaledVector(UP, 11);
    const from = attach.out ? pin : pin.clone().addScaledVector(UP, -2);
    this.circuit.add(this.rod(from, start, 2.7, plugMaterial, 10));
    return { start, dir, out: attach.out };
  }

  // ---- live state ----

  private applyOutputs() {
    for (const [id, led] of this.leds) {
      const out = this.outputs[id];
      const b = out?.kind === "led" ? clamp(out.brightness, 0, 1) : 0;
      led.body.color.copy(led.off).lerp(led.on, b * 0.85);
      led.body.emissiveIntensity = b * 1.6;
      led.halo.opacity = b * 0.8;
      led.pool.opacity = b * 0.5;
    }
    for (const [id, buzzer] of this.buzzers) {
      const out = this.outputs[id];
      const hz = out?.kind === "buzzer" ? out.hz : 0;
      for (const { ring } of buzzer.rings) ring.visible = hz > 0;
      buzzer.label.textContent = hz > 0 ? `${id} · ${hz} Hz` : id;
      buzzer.label.className = hz > 0 ? this.opts.activeLabelClass : this.opts.labelClass;
    }
  }

  private get ringing(): boolean {
    for (const b of this.buzzers.values()) if (b.rings[0]?.ring.visible) return true;
    return false;
  }

  private applySelection() {
    this.highlight.clear();
    for (const t of this.highlightTrash) t.dispose();
    this.highlightTrash = [];
    const hold = <T extends Disposable>(thing: T): T => {
      this.highlightTrash.push(thing);
      return thing;
    };
    const s = this.selection;
    if (s?.kind === "component") {
      const box = this.boxes.get(s.id);
      if (!box) return;
      const size = box.max.clone().sub(box.min);
      const middle = box.min.clone().add(box.max).multiplyScalar(0.5);
      const edges = new LineSegments(
        hold(new EdgesGeometry(hold(new BoxGeometry(size.x, size.y, size.z)))),
        hold(new LineBasicMaterial({ color: this.theme.lime })),
      );
      edges.position.copy(middle);
      const pad = new Mesh(
        hold(new PlaneGeometry(size.x, size.z).rotateX(-Math.PI / 2)),
        hold(
          new MeshBasicMaterial({
            color: this.theme.lime,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
          }),
        ),
      );
      pad.position.set(middle.x, 0.5, middle.z);
      this.highlight.add(edges, pad);
    } else if (s?.kind === "wire") {
      const curve = this.wires.get(s.index);
      if (!curve) return;
      const halo = new Mesh(
        hold(new TubeGeometry(curve, 40, 3.6, 8, false)),
        hold(
          new MeshBasicMaterial({
            color: this.theme.lime,
            transparent: true,
            opacity: 0.4,
            depthWrite: false,
          }),
        ),
      );
      this.highlight.add(halo);
    }
  }

  // ---- camera ----

  private place(az: number, el: number, distance: number) {
    this.camera.position
      .set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
      .multiplyScalar(distance)
      .add(this.centre);
    this.camera.lookAt(this.centre);
    this.camera.updateMatrixWorld();
  }

  /** Frame the whole circuit: from the starting direction, or from where the camera is now. */
  private fit(home: boolean) {
    let az = HOME_AZ;
    let el = HOME_EL;
    if (!home) {
      const s = new Spherical().setFromVector3(
        this.camera.position.clone().sub(this.controls.target),
      );
      az = s.theta;
      el = Math.PI / 2 - s.phi;
    }
    this.controls.target.copy(this.centre);
    let distance = 1200;
    // Move back or forward until the furthest corner sits just inside the picture.
    for (let i = 0; i < 5; i++) {
      this.place(az, el, distance);
      let reach = 0.05;
      for (const corner of this.corners) {
        const p = corner.clone().project(this.camera);
        reach = Math.max(reach, Math.abs(p.x), Math.abs(p.y));
      }
      distance *= reach / 0.9;
    }
    this.place(az, el, distance);
    this.homeDistance = distance;
    this.controls.minDistance = distance * 0.2;
    this.controls.maxDistance = distance * 2.5;
    this.controls.update();
  }

  private stopIntro() {
    if (this.introStart === null) return;
    this.introStart = null;
    this.controls.enabled = true;
    this.place(HOME_AZ, HOME_EL, this.homeDistance);
    this.controls.update();
  }

  private onControlStart = () => {
    this.auto = false;
  };

  // ---- drawing ----

  private requestRender = () => {
    if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.render);
  };

  private render = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    let again = false;

    // The opening move: start looking straight down, as in 2D, then tilt into 3D.
    if (this.introStart !== null) {
      const t = clamp((now - this.introStart) / INTRO_MS, 0, 1);
      const ease = 1 - (1 - t) ** 3;
      const el = 1.52 + (HOME_EL - 1.52) * ease;
      this.place(HOME_AZ * ease, el, this.homeDistance);
      if (t >= 1) this.stopIntro();
      else again = true;
    }

    if (this.ringing) {
      const moving = !this.opts.reducedMotion;
      for (const buzzer of this.buzzers.values()) {
        buzzer.rings.forEach(({ ring, material }, i) => {
          const phase = moving ? (now / 900 + i / 3) % 1 : (i + 1) / 4;
          ring.scale.setScalar(12 + phase * 34);
          material.opacity = 0.9 * (1 - phase);
        });
      }
      again = moving;
    }

    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
    if (again) this.requestRender();
  };

  private placeLabels() {
    for (const { at, el } of this.labels) {
      const p = at.clone().project(this.camera);
      const hidden = p.z > 1;
      el.style.visibility = hidden ? "hidden" : "visible";
      const x = ((p.x + 1) / 2) * this.size.w;
      const y = ((1 - p.y) / 2) * this.size.h;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  // ---- picking ----

  private onPointerDown = (e: PointerEvent) => {
    this.stopIntro();
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  /** A tap (not a drag) selects the part or wire under the finger. */
  private onPointerUp = (e: PointerEvent) => {
    const d = this.down;
    this.down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || performance.now() - d.t > 500)
      return;
    const rect = this.canvas.getBoundingClientRect();
    const point = new Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new Raycaster();
    ray.setFromCamera(point, this.camera);
    // The nearest tap shape under the finger wins; empty desk clears the selection.
    const hit = ray.intersectObjects(this.touch.children, false)[0];
    this.opts.onPick(hit ? (hit.object.userData.pick as Selection) : null);
  };
}

/** White in the middle fading to nothing: tinted and added on top for glows. */
function radialTexture(): CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** One cell of the desk's dot grid (19 canvas units, as in the 2D canvas). */
function dotTexture(desk: string, dot: string): CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = desk;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, (1.3 / 19) * size, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}
