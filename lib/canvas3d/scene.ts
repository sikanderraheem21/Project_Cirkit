// The lab as a 3D scene: the same circuit and the same simulator output as the 2D canvas, and
// the same ways to change it (drag a part, tap two pins for a wire).
// Canvas units become world units: canvas x → X, canvas y → Z, and Y is height above the desk.
// Browser only, and loaded only when a student opens the 3D view.
//
// three.js 0.187.0 (pinned). Checked against the installed source on 2026-12-24 and 2026-12-25,
// because the manual pages on threejs.org could not be reached:
// - OrbitControls sets `touch-action: none` on its element, emits "start" and "change", needs
//   update() after the camera is moved by hand, and ignores a press while `enabled` is false
//   (examples/jsm/controls/OrbitControls.js, onPointerDown). Our own pointerdown listener is
//   added first, so it can switch the controls off before they see a press on a part.
// - A colour texture needs `colorSpace = SRGBColorSpace`; the default is NoColorSpace
//   (src/textures/Texture.js). Hex colours given to Color are read as sRGB (src/math/Color.js).
// - PCFSoftShadowMap is removed in this release (WebGLShadowMap.js warns), so the default
//   PCFShadowMap is used; `shadow.radius` softens its edge (shadowmap_pars_fragment.glsl.js).
// - With `shadowMap.autoUpdate = false` the shadows are drawn again only in a frame where
//   `shadowMap.needsUpdate` is true (src/renderers/webgl/WebGLShadowMap.js).
// - PMREMGenerator.fromScene() returns a render target the caller must dispose; the generator's
//   own dispose() does not free it (src/extras/PMREMGenerator.js).
// - NeutralToneMapping keeps texture colours close to the drawing (src/constants.js).
// - ExtrudeGeometry gives its flat faces material group 0 and its walls group 1, and the flat
//   faces' UVs are the shape's own x and y (src/geometries/ExtrudeGeometry.js).
// - TubeGeometry's index runs segment by segment along the tube, so setDrawRange() can draw a
//   wire part of the way (src/geometries/TubeGeometry.js).
// - GPU memory is freed only by dispose() on each geometry, material and texture, then on the
//   renderer (src/renderers/WebGLRenderer.js).
import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  Color,
  CubicBezierCurve3,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  RingGeometry,
  Scene,
  Shape,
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
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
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
import { pinKey } from "@/lib/netlist/graph";
import type { Endpoint, Netlist, NetlistComponent, WireColor } from "@/lib/netlist/schema";
import type { OutputState } from "@/lib/workspace/circuit";
import type { Selection } from "@/lib/workspace/store";
import { currentFlow } from "./flow";
import { loadPartBitmap } from "./textures";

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
export type LabPartInfo = { simModel: string; image: string };
export type LabOptions = {
  reducedMotion: boolean;
  labelClass: string;
  activeLabelClass: string;
  pinTagClass: string;
  /** A tap on a part, a wire or the empty desk. */
  onPick(selection: Selection): void;
  /** A tap on a pin: the first starts a wire, the second finishes it. */
  onPin(end: Endpoint): void;
  /** A part dragged to a new place, in canvas units. */
  onMove(id: string, to: Point): void;
  /** The words shown beside a pin, e.g. "led1 · long leg". */
  pinLabel(end: Endpoint): string;
};

type Model = "led" | "resistor" | "buzzer" | "flat";
type Disposable = { dispose(): void };

// Heights in canvas units (the Uno drawing is about 3.8 units per millimetre).
const UNO_T = 6;
const FLAT_T = 4;
const DESK_T = 6;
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
 * The tall parts of the Uno, as [x, z, width, depth, height, side colour, metal] in the
 * drawing's own units. Each block's top shows the matching piece of the drawing. Measured from
 * public/parts/arduino-uno.svg (viewBox -4 0 72.58 53.34, in millimetres).
 */
const UNO_BLOCKS: [number, number, number, number, number, string, boolean][] = [
  [81.2, 4.8, 97.4, 9.6, HEADER_H, "#1f2123", false],
  [183, 4.8, 78.2, 9.6, HEADER_H, "#1f2123", false],
  [115.8, 187.2, 78.2, 9.6, HEADER_H, "#1f2123", false],
  [202.2, 187.2, 59, 9.6, HEADER_H, "#1f2123", false],
  [0, 35.4, 54.6, 44.8, 40, "#a9adb2", true], // USB socket
  [5.4, 154.6, 53.5, 39.4, 38, "#1d1f20", false], // power jack
  [120.3, 122.1, 141.6, 35.2, 10, "#1b1c1d", false], // the chip
  [29.5, 5.3, 23.5, 22.8, 12, "#a9adb2", true], // reset button
];

// Real-world colours of the parts themselves (not interface colours, so not design tokens).
const METAL = "#c9ccd1";
const PLUG = "#232528";
const RESISTOR_BODY = "#d9b382";
const BUZZER_BODY = "#1b1d1f";
const LED_GREEN = { on: "#5fe07a", off: "#1f4a2a" };
/** The moving dots that show current: the warm white of a spark. */
const BEAD = "#fff3bf";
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
const HOME = { theta: -0.5, phi: Math.PI / 2 - 0.8 };
/** Straight down, with the top of the 2D canvas at the top of the screen. */
const ABOVE = { theta: 0, phi: 0.02 };
const INTRO_MS = 900;
const FLY_MS = 550;
const DROP_MS = 480;
const DROP_FROM = 110;
const GROW_MS = 520;
/** Parts snap to the same grid as on the 2D canvas. */
const GRID = 5;
/** A press that moves less and ends sooner than this is a tap. */
const TAP_PX = 5;
const TAP_MS = 600;
/** How close (in screen pixels) a tap must be: fingers get more room than a mouse. */
const REACH = { pin: { touch: 18, mouse: 10 }, wire: { touch: 14, mouse: 7 } };
const WIRE_SEGMENTS = 40;
const WIRE_SIDES = 8;
/** How many lit LEDs can throw real light on what is around them (a fixed, small cost). */
const LAMPS = 2;
const LAMP_POWER = 5200;
/** Canvas units per millisecond. */
const BEAD_SPEED = 0.11;
/** The shortest time between two pictures when only a glow or a dot is moving (about 30 a second). */
const AMBIENT_MS = 30;
/** Marks the moving dots as out of date after the wires are laid again. */
const STALE = "stale";

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const snap = (n: number) => Math.round(n / GRID) * GRID;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const sameEnd = (a: Endpoint, b: Endpoint | null) => b !== null && a.c === b.c && a.pin === b.pin;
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

type Led = {
  body: MeshStandardMaterial;
  halo: SpriteMaterial;
  pool: MeshBasicMaterial;
  on: Color;
  off: Color;
  /** Where the light comes from, inside the part. */
  at: Vector3;
};
/** One part on the desk. Kept while the part exists, so moving it builds nothing new. */
type PartNode = {
  key: string;
  model: Model;
  layout: PartLayout;
  group: Group;
  label: HTMLElement;
  /** Where the label sits, inside the part. */
  labelAt: Vector3;
  trash: Disposable[];
  led?: Led;
  rings?: Mesh[];
};
/** A place a wire can start or end. */
type Spot = { end: Endpoint; at: Vector3 };
type WireShape = { curve: CubicBezierCurve3; samples: Vector3[] };
type Flow = { curve: CubicBezierCurve3; dir: 1 | -1; length: number; beads: Sprite[] };
type View = { target: Vector3; s: Spherical };
type Grip = { id: string; point: Vector3 };
type Pick =
  | { kind: "pin"; spot: Spot; part: Grip | null }
  | { kind: "wire"; index: number }
  | { kind: "part"; id: string; point: Vector3 }
  | { kind: "desk" };
type Press = {
  pick: Pick;
  pointerId: number;
  x: number;
  y: number;
  t: number;
  moved: boolean;
  /** The part a drag would move, where it was, and where it has been put so far. */
  grip: Grip | null;
  origin: Point;
  last: Point;
};

export class LabScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 10, 8000);
  private controls: OrbitControls;
  private raycaster = new Raycaster();
  private sun = new DirectionalLight("#ffffff", 2.4);
  private lamps: PointLight[] = [];
  private room: Disposable;

  private partGroup = new Group();
  private wireGroup = new Group();
  private flowGroup = new Group();
  private highlight = new Group();
  private preview: Mesh;
  private desk: Mesh | null = null;
  private deskKey = "";
  private dots: InstancedMesh | null = null;
  private glow: CanvasTexture;
  private tag: HTMLElement;

  /** Shapes, materials and textures made once and used by many parts. */
  private shared = new Map<string, Disposable>();
  private bitmaps = new Map<string, CanvasTexture>();
  private wireTrash: Disposable[] = [];
  private highlightTrash: Disposable[] = [];

  private netlist: Netlist | null = null;
  private parts: ReadonlyMap<string, LabPartInfo> = new Map();
  private nodes = new Map<string, PartNode>();
  private spots: Spot[] = [];
  private shapes = new Map<number, WireShape>();
  private flows: Flow[] = [];
  private flowKey = "";
  /** New parts on their way down, and new wires being drawn: when each one started. */
  private dropping = new Map<string, number>();
  private growing = new Map<string, number>();
  private grows: { key: string; geometry: BufferGeometry }[] = [];
  private wireKeys = new Set<string>();

  private centre = new Vector3();
  private corners: Vector3[] = [];
  private homeRadius = 1000;
  private outputs: Record<string, OutputState> = {};
  private selection: Selection = null;
  private pending: Endpoint | null = null;
  private hover: Spot | null = null;
  private pointer: { x: number; y: number } | null = null;
  private press: Press | null = null;
  private size = { w: 1, h: 1 };
  private built = false;
  private buildToken = 0;
  /** True until the student moves the camera: the view then keeps fitting the circuit. */
  private auto = true;
  private flight: { from: View; to: View; start: number; ms: number } | null = null;
  private raf = 0;
  private disposed = false;
  /** Something asked for a picture, as opposed to a glow or a dot moving on by itself. */
  private wanted = false;
  private lastDraw = 0;
  private shadowsStale = true;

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
    // Shadows change only when a part or a wire does, not when the camera or a glow moves.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = NeutralToneMapping;
    this.scene.background = new Color(theme.bg);

    // Soft light from every side, as in a bright room, so metal and plastic look real.
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    const lit = pmrem.fromScene(room, 0.04);
    room.dispose();
    pmrem.dispose();
    this.room = lit;
    this.scene.environment = lit.texture;
    this.scene.environmentIntensity = 0.55;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.8;
    this.sun.shadow.radius = 2.5;
    for (let i = 0; i < LAMPS; i++) this.lamps.push(new PointLight("#ffffff", 0, 340, 2));

    this.glow = radialTexture();
    this.preview = new Mesh(
      this.share("cyl:8", () => new CylinderGeometry(1, 1, 1, 8)),
      this.share(
        "preview",
        () =>
          new MeshBasicMaterial({
            color: theme.lime,
            transparent: true,
            opacity: 0.85,
            toneMapped: false,
          }),
      ),
    );
    this.preview.visible = false;
    this.scene.add(
      new HemisphereLight("#ffffff", "#3a403c", 0.45),
      this.sun,
      this.sun.target,
      ...this.lamps,
      this.partGroup,
      this.wireGroup,
      this.flowGroup,
      this.highlight,
      this.preview,
    );

    this.tag = document.createElement("span");
    this.tag.className = opts.pinTagClass;
    this.tag.style.visibility = "hidden";
    labelLayer.append(this.tag);

    // Before the controls, so a press on a part can switch them off for that drag.
    canvas.addEventListener("pointerdown", this.onPointerDown, { capture: true });
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerCancel);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("dblclick", this.onDoubleClick);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.12; // never look from under the desk
    this.controls.zoomToCursor = true;
    this.controls.addEventListener("change", this.requestRender);
    this.controls.addEventListener("start", this.onControlStart);
  }

  // ---- what the component calls ----

  resize(w: number, h: number) {
    if (w < 1 || h < 1) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Not in the middle of a wire or a drag: the pins must stay where the student is aiming.
    if (this.built && this.auto && !this.flight && !this.pending && !this.press) this.refit(0);
    this.requestRender();
  }

  /** Show this circuit. Part drawings load first, so the scene appears complete. */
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
    this.netlist = netlist;
    this.parts = parts;
    this.sync(netlist);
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

  /** The pin a wire is being drawn from, or null. */
  setPending(end: Endpoint | null) {
    this.pending = end;
    this.paintPins();
    this.requestRender();
  }

  /** Closer (factor below 1) or further away (above 1). */
  zoomBy(factor: number) {
    this.stopFlight();
    this.auto = false;
    const view = this.view();
    view.s.radius = clamp(
      view.s.radius * factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    this.setView(view);
    this.controls.update();
    this.requestRender();
  }

  /** Turn the view by keyboard: `around` the circuit and `over` it, in radians. */
  turn(around: number, over: number) {
    this.stopFlight();
    const view = this.view();
    view.s.theta += around;
    view.s.phi = clamp(view.s.phi + over, 0.02, this.controls.maxPolarAngle);
    this.setView(view);
    this.controls.update();
    this.requestRender();
  }

  /** Back to the starting view, with the whole circuit in the picture. */
  resetView() {
    this.auto = true;
    this.fly(this.framed(HOME.theta, HOME.phi), FLY_MS);
  }

  /** Straight down, like the 2D canvas: the easiest view for putting parts in place. */
  viewFromAbove() {
    this.auto = true;
    this.fly(this.framed(ABOVE.theta, ABOVE.phi), FLY_MS);
  }

  /** Go close to one part. */
  focusOn(id: string) {
    const box = this.boxOf(id);
    if (!box) return;
    this.auto = false;
    const { s } = this.view();
    s.radius = Math.min(s.radius, this.homeRadius * 0.45);
    s.phi = clamp(s.phi, 0.6, 1.15);
    this.fly({ target: box.getCenter(new Vector3()), s }, FLY_MS);
  }

  /**
   * One step on the desk for an arrow key, as the student sees it: "up" moves a part away from
   * them, whichever way the view is turned. Returns a step along canvas x or y.
   */
  screenStep(key: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight"): Point {
    const away = this.camera
      .getWorldDirection(new Vector3())
      .add(UP.clone().applyQuaternion(this.camera.quaternion))
      .setY(0);
    const up: Point =
      Math.abs(away.x) > Math.abs(away.z)
        ? { x: Math.sign(away.x), y: 0 }
        : { x: 0, y: Math.sign(away.z) || -1 };
    const right: Point = { x: -up.y, y: up.x };
    if (key === "ArrowUp") return up;
    if (key === "ArrowDown") return { x: -up.x, y: -up.y };
    if (key === "ArrowRight") return right;
    return { x: -right.x, y: -right.y };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    const c = this.canvas;
    c.removeEventListener("pointerdown", this.onPointerDown, { capture: true });
    c.removeEventListener("pointermove", this.onPointerMove);
    c.removeEventListener("pointerup", this.onPointerUp);
    c.removeEventListener("pointercancel", this.onPointerCancel);
    c.removeEventListener("pointerleave", this.onPointerLeave);
    c.removeEventListener("dblclick", this.onDoubleClick);
    c.style.cursor = "";
    this.controls.dispose();
    for (const [id, node] of this.nodes) this.removeNode(id, node);
    const all = [
      ...this.wireTrash,
      ...this.highlightTrash,
      ...this.shared.values(),
      ...this.bitmaps.values(),
      ...this.lamps,
    ];
    for (const thing of all) thing.dispose();
    this.desk?.geometry.dispose();
    this.dots?.dispose();
    this.glow.dispose();
    this.room.dispose();
    this.tag.remove();
    this.renderer.dispose();
    // A browser keeps only so many WebGL contexts for a page: after 24 switches between 2D and 3D,
    // Chrome warned 6 times "Too many active WebGL contexts. Oldest context will be lost" (measured
    // 2026-12-25). So give ours back (WEBGL_lose_context, WebGLRenderer.js), but only once the
    // canvas has left the page. React runs effects twice in development and shows a hidden page
    // again with the same canvas, and a canvas whose context was lost cannot get a new one.
    if (!c.isConnected) this.renderer.forceContextLoss();
  }

  // ---- shared pieces ----

  /** Make something once and hand the same one out afterwards. Freed when the scene closes. */
  private share<T extends Disposable>(key: string, make: () => T): T {
    const have = this.shared.get(key);
    if (have) return have as T;
    const made = make();
    this.shared.set(key, made);
    return made;
  }

  private plain(colour: string, roughness = 0.6, metalness = 0): MeshStandardMaterial {
    return this.share(
      `plain:${colour}:${roughness}:${metalness}`,
      () => new MeshStandardMaterial({ color: colour, roughness, metalness }),
    );
  }

  private get metal() {
    return this.plain(METAL, 0.28, 0.9);
  }

  /** A straight piece from a to b: a round rod, or a square one for plugs. */
  private rod(a: Vector3, b: Vector3, r: number, material: Material, sides = 12): Mesh {
    const geometry =
      sides === 4
        ? this.share("box", () => new BoxGeometry(2, 1, 2))
        : this.share(`cyl:${sides}`, () => new CylinderGeometry(1, 1, 1, sides));
    const mesh = new Mesh(geometry, material);
    mesh.scale.set(r, a.distanceTo(b), r);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    mesh.castShadow = true;
    return mesh;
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

  // ---- building ----

  /**
   * Bring the scene in line with the circuit. Parts that are still there keep their models and
   * only move, so dragging one is cheap; wires and pins are laid out again each time.
   */
  private sync(netlist: Netlist) {
    const first = !this.built;
    if (first) this.buildBoard();
    const animate = !first && !this.opts.reducedMotion;
    const now = performance.now();
    let fresh = 0;

    const here = new Set<string>();
    for (const c of netlist.components) {
      const layout = layoutFor(c.part);
      if (!layout) continue;
      here.add(c.id);
      const key = `${c.part}|${JSON.stringify(c.props)}`;
      let node = this.nodes.get(c.id);
      const isNew = !node;
      if (node && node.key !== key) {
        this.removeNode(c.id, node);
        node = undefined;
      }
      if (!node) {
        node = this.makeNode(c, key, layout);
        this.nodes.set(c.id, node);
        this.partGroup.add(node.group);
        // A new part drops onto the desk, so a change made by the AI is easy to see.
        if (animate && isNew) this.dropping.set(c.id, now + fresh++ * 90);
      }
      const o = originOf(c);
      node.group.position.set(o.x, this.dropping.has(c.id) ? DROP_FROM : 0, o.y);
    }
    for (const [id, node] of this.nodes) if (!here.has(id)) this.removeNode(id, node);

    this.layGround(netlist);
    this.layPins(netlist);
    this.layWires(netlist, animate, now, fresh);

    this.flowKey = STALE;
    this.shadowsStale = true;
    this.hover = null;
    this.applyOutputs();
    this.applySelection();
    this.paintPins();

    const home = this.framed(HOME.theta, HOME.phi);
    this.homeRadius = home.s.radius;
    this.controls.minDistance = home.s.radius * 0.2;
    this.controls.maxDistance = home.s.radius * 2.5;
    if (first) {
      this.built = true;
      // The opening move: start looking straight down, as in 2D, then tilt into 3D.
      this.setView(this.framed(ABOVE.theta, ABOVE.phi));
      this.controls.update();
      this.fly(home, INTRO_MS);
    } else if (this.auto && !this.flight) {
      this.refit(350);
    }
  }

  /** The Uno never moves, so it is built once. */
  private buildBoard() {
    const uno = layoutFor(BOARD_PART)!;
    const texture = this.bitmaps.get(BOARD_PART);
    const board = this.slab(BOARD_PART, uno.w, uno.h, UNO_T);
    board.position.set(BOARD_POS.x, 0, BOARD_POS.y);
    for (const [x, z, w, d, h, colour, metal] of UNO_BLOCKS) {
      const side = metal ? this.plain(colour, 0.3, 0.85) : this.plain(colour, 0.55);
      let top: Material = side;
      if (texture) {
        // The block's top shows the piece of the drawing it stands on.
        const piece = this.share(`piece:${x}:${z}`, () => {
          const t = texture.clone();
          t.repeat.set(w / uno.w, d / uno.h);
          t.offset.set(x / uno.w, 1 - (z + d) / uno.h);
          t.needsUpdate = true;
          return t;
        });
        top = this.share(
          `top:${x}:${z}`,
          () => new MeshStandardMaterial({ map: piece, roughness: 0.7 }),
        );
      }
      // BoxGeometry face order: +x, -x, +y (top), -y, +z, -z.
      const block = new Mesh(
        this.share(`box:${w}:${h}:${d}`, () => new BoxGeometry(w, h, d)),
        [side, side, top, side, side, side],
      );
      block.position.set(x + w / 2, UNO_T + h / 2, z + d / 2);
      block.castShadow = block.receiveShadow = true;
      board.add(block);
    }
    this.scene.add(board);
  }

  private makeNode(c: NetlistComponent, key: string, layout: PartLayout): PartNode {
    const model = modelOf(this.parts.get(c.part)?.simModel);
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
    const node: PartNode = {
      key,
      model,
      layout,
      group: new Group(),
      label,
      labelAt: new Vector3(ax, TOP[model] + 9, az),
      trash: [],
    };
    if (model === "led") this.led(node, String(c.props.color ?? "red"));
    else if (model === "resistor") this.resistor(node, Number(c.props.ohms ?? 220));
    else if (model === "buzzer") this.buzzer(node);
    else node.group.add(this.slab(c.part, layout.w, layout.h, FLAT_T));
    return node;
  }

  private removeNode(id: string, node: PartNode) {
    this.partGroup.remove(node.group);
    node.label.remove();
    for (const thing of node.trash) thing.dispose();
    this.nodes.delete(id);
    this.dropping.delete(id);
  }

  /** A flat part: its drawing on top, with darker copies below to give it an edge. */
  private slab(slug: string, w: number, d: number, thickness: number): Group {
    const group = new Group();
    const texture = this.bitmaps.get(slug);
    const geometry = this.share(`sheet:${w}:${d}`, () =>
      new PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    );
    const top = this.share(
      `slab-top:${slug}`,
      () =>
        new MeshStandardMaterial(
          texture ? { map: texture, alphaTest: 0.5, roughness: 0.6 } : { color: "#56605a" },
        ),
    );
    const edge = this.share(
      `slab-edge:${slug}`,
      () =>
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

  /** An LED standing where its drawing is, with its legs bent along the desk to the pins. */
  private led(node: PartNode, colour: string) {
    const { layout, group } = node;
    const [cx, cz] = layout.glow ?? [layout.w / 2, layout.h / 2, 10];
    for (const [px, pz] of Object.values(layout.pins)) {
      group.add(this.rod(new Vector3(px, 2, pz), new Vector3(px, 2, cz), 0.9, this.metal, 8));
      group.add(this.rod(new Vector3(px, 2, cz), new Vector3(px, 19, cz), 0.9, this.metal, 8));
    }
    const tint = colour === "green" ? LED_GREEN : { on: this.theme.ledOn, off: this.theme.ledOff };
    const body = new MeshStandardMaterial({
      color: tint.off,
      emissive: tint.on,
      emissiveIntensity: 0,
      roughness: 0.12,
      transparent: true,
      opacity: 0.9,
    });
    const piece = (geometry: BufferGeometry, y: number) => {
      const mesh = new Mesh(geometry, body);
      mesh.position.set(cx, y, cz);
      mesh.castShadow = true;
      group.add(mesh);
    };
    piece(
      this.share("led-rim", () => new CylinderGeometry(11.5, 11.5, 2.5, 32)),
      19.5,
    );
    piece(
      this.share("led-body", () => new CylinderGeometry(9.5, 9.5, 12, 32)),
      26.5,
    );
    piece(
      this.share("led-dome", () => new SphereGeometry(9.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)),
      32.5,
    );

    // The glow: a soft halo around the dome and a pool of light on the desk.
    const halo = new SpriteMaterial({
      map: this.glow,
      color: tint.on,
      blending: AdditiveBlending,
      depthWrite: false,
      opacity: 0,
      toneMapped: false,
    });
    const sprite = new Sprite(halo);
    sprite.position.set(cx, 31, cz);
    sprite.scale.setScalar(96);
    const pool = new MeshBasicMaterial({
      map: this.glow,
      color: tint.on,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0,
      toneMapped: false,
    });
    const floor = new Mesh(
      this.share("pool", () => new PlaneGeometry(190, 190).rotateX(-Math.PI / 2)),
      pool,
    );
    floor.position.set(cx, 0.4, cz);
    group.add(sprite, floor);

    node.trash.push(body, halo, pool);
    node.led = {
      body,
      halo,
      pool,
      on: new Color(tint.on),
      off: new Color(tint.off),
      at: new Vector3(cx, 36, cz),
    };
  }

  /** A resistor lying between its two pins, with its real colour bands. */
  private resistor(node: PartNode, ohms: number) {
    const [first, second] = Object.values(node.layout.pins);
    if (!first || !second) return;
    const y = ATTACH.resistor.y;
    const a = new Vector3(first[0], y, first[1]);
    const b = new Vector3(second[0], y, second[1]);
    const along = (t: number) => a.clone().lerp(b, t);
    node.group.add(this.rod(a, b, 1, this.metal, 8));

    const body = this.plain(RESISTOR_BODY, 0.45);
    node.group.add(this.rod(along(0.27), along(0.73), 5.5, body, 20));
    const cap = this.share("resistor-cap", () => new SphereGeometry(5.5, 20, 12));
    for (const t of [0.27, 0.73]) {
      const end = new Mesh(cap, body);
      end.position.copy(along(t));
      end.castShadow = true;
      node.group.add(end);
    }
    const half = 1.6 / a.distanceTo(b);
    resistorBands(ohms).forEach((colour, i) => {
      const t = [0.35, 0.43, 0.51, 0.65][i]!;
      const band = this.plain(colour, 0.45, colour === GOLD ? 0.6 : 0);
      node.group.add(this.rod(along(t - half), along(t + half), 5.75, band, 20));
    });
  }

  /** A round buzzer where its drawing is, with its two legs reaching the pins. */
  private buzzer(node: PartNode) {
    const { layout, group } = node;
    const r = layout.w / 2 - 2;
    const cx = layout.w / 2;
    const cz = layout.w / 2;
    for (const [px, pz] of Object.values(layout.pins)) {
      group.add(
        this.rod(new Vector3(px, 3, cz + r - 6), new Vector3(px, 3, pz), 0.9, this.metal, 8),
      );
    }
    const at = (y: number) => new Vector3(cx, y, cz);
    group.add(this.rod(at(0), at(24), r, this.plain(BUZZER_BODY, 0.4), 40));
    group.add(this.rod(at(24), at(24.8), r - 6, this.plain("#2b2e31", 0.35), 40));
    group.add(this.rod(at(24.6), at(25.1), 4, this.plain("#050505", 1), 40));

    // Rings that spread out while it sounds.
    const geometry = this.share("ring", () => new RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2));
    node.rings = [0, 1, 2].map((i) => {
      const ring = new Mesh(geometry, this.ringMaterial(i));
      ring.position.set(cx, 26, cz);
      ring.visible = false;
      group.add(ring);
      return ring;
    });
  }

  private ringMaterial(i: number): MeshBasicMaterial {
    return this.share(
      `ring:${i}`,
      () =>
        new MeshBasicMaterial({
          color: this.theme.lime,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
    );
  }

  /** The desk mat, the area the camera frames, and the sun that follows it. */
  private layGround(netlist: Netlist) {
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
    this.centre.set((minX + maxX) / 2, 12, (minZ + maxZ) / 2);
    this.corners = [minX, maxX].flatMap((x) =>
      [minZ, maxZ].flatMap((z) => [new Vector3(x, 0, z), new Vector3(x, 48, z)]),
    );
    const radius = Math.hypot(maxX - minX, maxZ - minZ) / 2 + 140;

    // The mat grows in whole steps, so it stays still while a part is dragged across it.
    const step = 95;
    const x0 = Math.floor((minX - 110) / step) * step;
    const z0 = Math.floor((minZ - 110) / step) * step;
    const x1 = Math.ceil((maxX + 110) / step) * step;
    const z1 = Math.ceil((maxZ + 110) / step) * step;
    const key = `${x0}:${z0}:${x1}:${z1}`;
    if (key !== this.deskKey) {
      this.deskKey = key;
      if (this.desk) {
        this.scene.remove(this.desk);
        this.desk.geometry.dispose();
      }
      this.desk = new Mesh(deskGeometry(x0, z0, x1, z1), [
        this.share("desk-top", () => {
          // The same dot grid as the 2D canvas. The mat's UVs are in canvas units.
          const dots = this.share("desk-dots", () => dotTexture(this.theme.desk, this.theme.dot));
          dots.repeat.set(1 / 19, 1 / 19);
          dots.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
          return new MeshStandardMaterial({ map: dots, roughness: 0.95 });
        }),
        this.plain(this.theme.dot, 0.9),
      ]);
      this.desk.position.y = -DESK_T;
      this.desk.receiveShadow = true;
      this.scene.add(this.desk);
    }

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
  }

  /** Every place a wire can go, with a dot on each: the same pins as the 2D canvas. */
  private layPins(netlist: Netlist) {
    this.spots = [];
    const add = (id: string, part: string, origin: Point, y: number) => {
      const layout = layoutFor(part);
      if (!layout) return;
      for (const [pin, main] of Object.entries(layout.pins)) {
        // The Uno's GND can be reached in three places.
        for (const [x, z] of [main, ...(layout.alts?.[pin] ?? [])]) {
          this.spots.push({
            end: { c: id, pin },
            at: new Vector3(origin.x + x, y + 0.8, origin.y + z),
          });
        }
      }
    };
    add(BOARD_ID, BOARD_PART, BOARD_POS, ATTACH.board.y);
    for (const c of netlist.components) {
      const node = this.nodes.get(c.id);
      if (node) add(c.id, c.part, originOf(c), ATTACH[node.model].y);
    }
    if (this.dots?.count !== this.spots.length) {
      if (this.dots) {
        this.scene.remove(this.dots);
        this.dots.dispose();
      }
      this.dots = new InstancedMesh(
        this.share("dot", () => new SphereGeometry(1, 14, 8)),
        this.share("dot-paint", () => new MeshBasicMaterial({ toneMapped: false })),
        this.spots.length,
      );
      // The dots move with the parts, so three.js must not cull them by their first positions.
      this.dots.frustumCulled = false;
      this.scene.add(this.dots);
    }
  }

  private layWires(netlist: Netlist, animate: boolean, now: number, fresh: number) {
    this.wireGroup.clear();
    for (const thing of this.wireTrash) thing.dispose();
    this.wireTrash = [];
    this.shapes.clear();
    this.grows = [];
    const keys = new Set<string>();
    const plug = this.plain(PLUG, 0.5);

    netlist.wires.forEach((w, index) => {
      const roughA = pinPoint(netlist, w.from);
      const roughB = pinPoint(netlist, w.to);
      if (!roughA || !roughB) return;
      // Each end goes to the nearest place its pin can be reached (the Uno has three GNDs).
      const a = this.wireEnd(netlist, w.from, pinPoint(netlist, w.from, roughB)!, plug);
      const b = this.wireEnd(netlist, w.to, pinPoint(netlist, w.to, roughA)!, plug);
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
      const geometry = new TubeGeometry(curve, WIRE_SEGMENTS, 1.8, WIRE_SIDES, false);
      this.wireTrash.push(geometry);
      const tube = new Mesh(geometry, this.plain(this.theme.wire[w.color], 0.32));
      tube.castShadow = true;
      this.wireGroup.add(tube);
      this.shapes.set(index, { curve, samples: curve.getPoints(28) });

      // A new wire draws itself from its first pin to its second.
      const key = `${pinKey(w.from)}>${pinKey(w.to)}`;
      keys.add(key);
      if (animate && !this.wireKeys.has(key)) this.growing.set(key, now + fresh++ * 90);
      if (this.growing.has(key)) this.grows.push({ key, geometry });
    });
    for (const key of this.growing.keys()) if (!keys.has(key)) this.growing.delete(key);
    this.wireKeys = keys;
  }

  /** Where a wire starts at a pin, with the plug it ends in. */
  private wireEnd(
    netlist: Netlist,
    end: Endpoint,
    at: Point,
    plug: Material,
  ): { start: Vector3; dir: Vector3; out: boolean } | null {
    const component = netlist.components.find((c) => c.id === end.c);
    const onBoard = end.c === BOARD_ID;
    if (!onBoard && !component) return null;
    const part = onBoard ? BOARD_PART : component!.part;
    const origin = onBoard ? BOARD_POS : originOf(component!);
    const flat = pinDirection(part, end.pin, [at.x - origin.x, at.y - origin.y]);
    const dir = new Vector3(flat.x, 0, flat.y);
    const attach = ATTACH[onBoard ? "board" : modelOf(this.parts.get(part)?.simModel)];
    const pin = new Vector3(at.x, attach.y, at.y);
    // A jumper wire's plug: a square sleeve with a metal tip going into the pin.
    const start = pin.clone().addScaledVector(attach.out ? dir : UP, 13);
    const sleeve = pin.clone().addScaledVector(attach.out ? dir : UP, 2);
    this.wireGroup.add(this.rod(sleeve, start, 2.5, plug, 4));
    this.wireGroup.add(
      this.rod(pin.clone().addScaledVector(attach.out ? dir : UP, -2), sleeve, 0.8, this.metal, 8),
    );
    return { start, dir, out: attach.out };
  }

  // ---- live state ----

  private applyOutputs() {
    const lit: { at: Vector3; colour: Color; brightness: number }[] = [];
    const active: string[] = [];
    for (const [id, node] of this.nodes) {
      const out = this.outputs[id];
      if (node.led) {
        const b = out?.kind === "led" ? clamp(out.brightness, 0, 1) : 0;
        node.led.body.color.copy(node.led.off).lerp(node.led.on, b * 0.85);
        node.led.body.emissiveIntensity = b * 1.15;
        node.led.halo.opacity = b * 0.8;
        node.led.pool.opacity = b * 0.42;
        if (b > 0.02) {
          active.push(id);
          const at = node.led.at.clone().add(node.group.position).setY(node.led.at.y);
          lit.push({ at, colour: node.led.on, brightness: b });
        }
      }
      if (node.rings) {
        const hz = out?.kind === "buzzer" ? out.hz : 0;
        if (hz > 0) active.push(id);
        for (const ring of node.rings) ring.visible = hz > 0;
        node.label.textContent = hz > 0 ? `${id} · ${hz} Hz` : id;
        node.label.className = hz > 0 ? this.opts.activeLabelClass : this.opts.labelClass;
      }
    }
    // The brightest LEDs light up what is around them.
    lit.sort((a, b) => b.brightness - a.brightness);
    this.lamps.forEach((lamp, i) => {
      const from = lit[i];
      lamp.intensity = from ? from.brightness * LAMP_POWER : 0;
      if (from) {
        lamp.position.copy(from.at);
        lamp.color.copy(from.colour);
      }
    });
    this.layFlow(active);
  }

  /** Dots that travel along the wires feeding anything that is on, towards ground. */
  private layFlow(active: string[]) {
    const key = active.sort().join(",");
    if (key === this.flowKey) return;
    this.flowKey = key;
    this.flowGroup.clear();
    this.flows = [];
    if (!this.netlist || active.length === 0) return;
    const material = this.share(
      "bead",
      () =>
        new SpriteMaterial({
          map: this.glow,
          color: BEAD,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
    );
    const flow = currentFlow(
      this.netlist,
      (part) => modelOf(this.parts.get(part)?.simModel) === "resistor",
      new Set(active),
    );
    for (const [index, dir] of flow) {
      const curve = this.shapes.get(index)?.curve;
      if (!curve) continue;
      const length = curve.getLength();
      const beads = Array.from({ length: clamp(Math.round(length / 55), 2, 7) }, () => {
        const bead = new Sprite(material);
        bead.scale.setScalar(11);
        this.flowGroup.add(bead);
        return bead;
      });
      this.flows.push({ curve, dir, length, beads });
    }
  }

  private get ringing(): boolean {
    for (const node of this.nodes.values()) if (node.rings?.[0]?.visible) return true;
    return false;
  }

  /** The space a part takes up, a little bigger than the part so a finger can hit it. */
  private boxOf(id: string): Box3 | null {
    const node = this.nodes.get(id);
    if (!node) return null;
    const { x, z } = node.group.position;
    return new Box3(
      new Vector3(x - 4, 0, z - 4),
      new Vector3(x + node.layout.w + 4, TOP[node.model] + 3, z + node.layout.h + 4),
    );
  }

  private applySelection() {
    this.highlight.clear();
    for (const thing of this.highlightTrash) thing.dispose();
    this.highlightTrash = [];
    const s = this.selection;
    if (s?.kind === "component") {
      const box = this.boxOf(s.id);
      if (!box) return;
      const size = box.getSize(new Vector3());
      const middle = box.getCenter(new Vector3());
      const edges = new LineSegments(
        this.share("edges", () => new EdgesGeometry(new BoxGeometry(1, 1, 1))),
        this.share(
          "edge-paint",
          () => new LineBasicMaterial({ color: this.theme.lime, toneMapped: false }),
        ),
      );
      edges.scale.copy(size);
      edges.position.copy(middle);
      const pad = new Mesh(
        this.share("pad", () => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
        this.share(
          "pad-paint",
          () =>
            new MeshBasicMaterial({
              color: this.theme.lime,
              transparent: true,
              opacity: 0.16,
              depthWrite: false,
              toneMapped: false,
            }),
        ),
      );
      pad.scale.set(size.x, 1, size.z);
      pad.position.set(middle.x, 0.5, middle.z);
      this.highlight.add(edges, pad);
    } else if (s?.kind === "wire") {
      const curve = this.shapes.get(s.index)?.curve;
      if (!curve) return;
      const geometry = new TubeGeometry(curve, WIRE_SEGMENTS, 3.8, WIRE_SIDES, false);
      this.highlightTrash.push(geometry);
      this.highlight.add(
        new Mesh(
          geometry,
          this.share(
            "halo-paint",
            () =>
              new MeshBasicMaterial({
                color: this.theme.lime,
                transparent: true,
                opacity: 0.4,
                depthWrite: false,
                toneMapped: false,
              }),
          ),
        ),
      );
    }
  }

  private get pendingSpot(): Spot | null {
    return this.spots.find((spot) => sameEnd(spot.end, this.pending)) ?? null;
  }

  /** Size and colour of every pin dot, the name tag, and the line of the wire being drawn. */
  private paintPins() {
    const dots = this.dots;
    if (!dots) return;
    const from = this.pendingSpot;
    const lime = new Color(this.theme.lime);
    const plain = new Color(this.theme.pin);
    const matrix = new Matrix4();
    const still = new Quaternion();
    const scale = new Vector3();
    this.spots.forEach((spot, i) => {
      const lit = spot === this.hover || sameEnd(spot.end, this.pending);
      // Pins grow while a wire is being drawn, so the next one is easy to hit.
      const r = lit ? 4 : this.pending ? 3 : 2.1;
      dots.setMatrixAt(i, matrix.compose(spot.at, still, scale.set(r, r * 0.55, r)));
      dots.setColorAt(i, lit ? lime : plain);
    });
    dots.instanceMatrix.needsUpdate = true;
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true;

    const named = this.hover ?? from;
    this.tag.textContent = named ? this.opts.pinLabel(named.end) : "";
    this.layPreview();
  }

  private layPreview() {
    const from = this.pendingSpot;
    let to: Vector3 | null = null;
    if (from && this.hover && !sameEnd(this.hover.end, this.pending)) to = this.hover.at;
    else if (from && this.pointer) to = this.onPlane(this.pointer.x, this.pointer.y, from.at.y);
    if (!from || !to || to.distanceTo(from.at) < 4 || to.distanceTo(from.at) > 3000) {
      this.preview.visible = false;
      return;
    }
    this.preview.visible = true;
    this.preview.scale.set(1.1, to.distanceTo(from.at), 1.1);
    this.preview.position.copy(from.at).add(to).multiplyScalar(0.5);
    this.preview.quaternion.setFromUnitVectors(UP, to.clone().sub(from.at).normalize());
  }

  // ---- camera ----

  private view(): View {
    const target = this.controls.target.clone();
    return { target, s: new Spherical().setFromVector3(this.camera.position.clone().sub(target)) };
  }

  private setView(view: View) {
    this.controls.target.copy(view.target);
    this.camera.position.setFromSpherical(view.s).add(view.target);
    this.camera.lookAt(view.target);
    this.camera.updateMatrixWorld();
  }

  /** The view from this direction that holds the whole circuit. */
  private framed(theta: number, phi: number): View {
    const s = new Spherical(1200, phi, theta);
    const keep = { position: this.camera.position.clone(), turn: this.camera.quaternion.clone() };
    // Move back or forward until the furthest corner sits just inside the picture.
    for (let i = 0; i < 5; i++) {
      this.camera.position.setFromSpherical(s).add(this.centre);
      this.camera.lookAt(this.centre);
      this.camera.updateMatrixWorld();
      let reach = 0.05;
      for (const corner of this.corners) {
        const p = corner.clone().project(this.camera);
        reach = Math.max(reach, Math.abs(p.x), Math.abs(p.y));
      }
      s.radius *= reach / 0.9;
    }
    this.camera.position.copy(keep.position);
    this.camera.quaternion.copy(keep.turn);
    this.camera.updateMatrixWorld();
    return { target: this.centre.clone(), s };
  }

  /** Frame the whole circuit again from the direction the camera already looks. */
  private refit(ms: number) {
    const { s } = this.view();
    this.fly(this.framed(s.theta, s.phi), ms);
  }

  /** Move the camera smoothly (at once for students who asked for less motion). */
  private fly(to: View, ms: number) {
    const from = this.view();
    const near =
      from.target.distanceTo(to.target) < 0.5 &&
      Math.abs(from.s.radius - to.s.radius) < 0.5 &&
      Math.abs(from.s.phi - to.s.phi) + Math.abs(from.s.theta - to.s.theta) < 0.002;
    if (this.opts.reducedMotion || ms <= 0 || near) {
      this.flight = null;
      this.setView(to);
      this.controls.update();
    } else {
      this.flight = { from, to, start: performance.now(), ms };
    }
    this.requestRender();
  }

  /** Stop where the camera is: the student has taken over. */
  private stopFlight() {
    if (!this.flight) return;
    this.flight = null;
    this.controls.update();
  }

  private onControlStart = () => {
    this.auto = false;
    this.stopFlight();
  };

  // ---- drawing ----

  private requestRender = () => {
    this.wanted = true;
    if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.render);
  };

  private render = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    const moving = !this.opts.reducedMotion;
    // Rings and current dots are decoration: 30 pictures a second is plenty, and it halves the
    // work on a slow phone while the simulator is running.
    const busy = this.wanted || this.flight || this.dropping.size > 0 || this.growing.size > 0;
    if (!busy && now - this.lastDraw < AMBIENT_MS) {
      this.raf = requestAnimationFrame(this.render);
      return;
    }
    this.wanted = false;
    this.lastDraw = now;
    let again = false;

    const flight = this.flight;
    if (flight) {
      const t = clamp((now - flight.start) / flight.ms, 0, 1);
      const e = easeOut(t);
      const { from, to } = flight;
      // Turn the short way round.
      const around = ((to.s.theta - from.s.theta + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.setView({
        target: from.target.clone().lerp(to.target, e),
        s: new Spherical(
          from.s.radius + (to.s.radius - from.s.radius) * e,
          from.s.phi + (to.s.phi - from.s.phi) * e,
          from.s.theta + around * e,
        ),
      });
      if (t >= 1) {
        this.flight = null;
        this.controls.update();
      } else again = true;
    }

    for (const [id, start] of this.dropping) {
      const node = this.nodes.get(id);
      const t = clamp((now - start) / DROP_MS, 0, 1);
      if (node) node.group.position.y = DROP_FROM * (1 - easeOut(t));
      this.shadowsStale = true;
      if (!node || t >= 1) this.dropping.delete(id);
      else again = true;
    }
    for (const { key, geometry } of this.grows) {
      const start = this.growing.get(key);
      if (start === undefined) continue;
      const t = clamp((now - start) / GROW_MS, 0, 1);
      const rings = t >= 1 ? WIRE_SEGMENTS : Math.ceil(easeOut(t) * WIRE_SEGMENTS);
      geometry.setDrawRange(0, rings * WIRE_SIDES * 6);
      this.shadowsStale = true;
      if (t >= 1) this.growing.delete(key);
      else again = true;
    }

    if (this.ringing) {
      for (let i = 0; i < 3; i++) {
        const phase = moving ? (now / 900 + i / 3) % 1 : (i + 1) / 4;
        this.ringMaterial(i).opacity = 0.9 * (1 - phase);
        for (const node of this.nodes.values()) node.rings?.[i]?.scale.setScalar(12 + phase * 34);
      }
      again ||= moving;
    }

    for (const { curve, dir, length, beads } of this.flows) {
      beads.forEach((bead, i) => {
        const along = ((moving ? (now * BEAD_SPEED) / length : 0) + i / beads.length) % 1;
        curve.getPointAt(dir > 0 ? along : 1 - along, bead.position);
        // Just in front of the wire, so the wire does not hide its own dot.
        bead.position.addScaledVector(
          this.camera.position.clone().sub(bead.position).normalize(),
          3,
        );
      });
      again ||= moving;
    }

    if (this.shadowsStale) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsStale = false;
    }
    this.renderer.render(this.scene, this.camera);
    this.placeLabels();
    if (again && !this.raf) this.raf = requestAnimationFrame(this.render);
  };

  private placeLabels() {
    const at = new Vector3();
    const put = (el: HTMLElement, world: Vector3, show = true) => {
      at.copy(world).project(this.camera);
      el.style.visibility = show && at.z <= 1 ? "visible" : "hidden";
      const x = ((at.x + 1) / 2) * this.size.w;
      const y = ((1 - at.y) / 2) * this.size.h;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    };
    const world = new Vector3();
    for (const node of this.nodes.values()) {
      put(node.label, world.copy(node.labelAt).add(node.group.position));
    }
    const named = this.hover ?? this.pendingSpot;
    if (named) put(this.tag, world.copy(named.at).setY(named.at.y + 7));
    else this.tag.style.visibility = "hidden";
  }

  // ---- pointer ----

  private aim(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    this.raycaster.setFromCamera(
      new Vector2((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1),
      this.camera,
    );
    return { x, y, w: rect.width, h: rect.height };
  }

  /** Where the pointer's line of sight meets the flat plane at this height. */
  private onPlane(clientX: number, clientY: number, height: number): Vector3 | null {
    this.aim(clientX, clientY);
    return this.raycaster.ray.intersectPlane(new Plane(UP, -height), new Vector3());
  }

  /**
   * What is under the pointer. Pins and wires are judged by distance on the screen, so they are
   * as easy to hit from far away as from close up; pins win, as on the 2D canvas.
   */
  private pick(clientX: number, clientY: number, touch: boolean): Pick {
    const { x, y, w, h } = this.aim(clientX, clientY);
    const who = touch ? "touch" : "mouse";
    const ray = this.raycaster.ray;
    const p = new Vector3();
    const onScreen = (world: Vector3): Point | null => {
      p.copy(world).project(this.camera);
      return p.z > 1 ? null : { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h };
    };

    let part: (Grip & { depth: number }) | null = null;
    for (const id of this.nodes.keys()) {
      const point = ray.intersectBox(this.boxOf(id)!, new Vector3());
      const depth = point?.distanceTo(ray.origin) ?? Infinity;
      if (point && (!part || depth < part.depth)) part = { id, point, depth };
    }

    let pin: Spot | null = null;
    let pinGap = REACH.pin[who];
    for (const spot of this.spots) {
      const s = onScreen(spot.at);
      const gap = s ? Math.hypot(s.x - x, s.y - y) : Infinity;
      if (gap < pinGap) {
        pinGap = gap;
        pin = spot;
      }
    }
    // A pin on a small part can cover most of it, so the part comes along: a tap is for the
    // pin, a drag moves the part.
    if (pin) return { kind: "pin", spot: pin, part };

    let wire: { index: number; depth: number } | null = null;
    let wireGap = REACH.wire[who];
    for (const [index, { samples }] of this.shapes) {
      let before: Point | null = null;
      for (const sample of samples) {
        const s = onScreen(sample);
        if (s && before) {
          // Distance from the pointer to this short piece of the wire.
          const dx = s.x - before.x;
          const dy = s.y - before.y;
          const t = clamp(
            ((x - before.x) * dx + (y - before.y) * dy) / (dx * dx + dy * dy || 1),
            0,
            1,
          );
          const gap = Math.hypot(before.x + dx * t - x, before.y + dy * t - y);
          if (gap < wireGap) {
            wireGap = gap;
            wire = { index, depth: sample.distanceTo(ray.origin) };
          }
        }
        before = s;
      }
    }
    // Whichever is nearer the eye: a wire arching over a part, or a part in front of a wire.
    if (wire && (!part || wire.depth < part.depth)) return { kind: "wire", index: wire.index };
    if (part) return { kind: "part", id: part.id, point: part.point };
    return { kind: "desk" };
  }

  private endPress() {
    if (this.press?.grip) this.controls.enabled = true;
    this.press = null;
    this.canvas.style.cursor = "";
  }

  private onPointerDown = (e: PointerEvent) => {
    this.stopFlight();
    // shortcut: a second finger ends a part drag instead of starting a pinch, so a pinch that
    // begins on a part turns the view until both fingers lift. Upgrade if students trip on it.
    if (!e.isPrimary || e.button !== 0) {
      this.endPress();
      return;
    }
    const pick = this.pick(e.clientX, e.clientY, e.pointerType !== "mouse");
    const grip = pick.kind === "part" ? pick : pick.kind === "pin" ? pick.part : null;
    const component = grip && this.netlist?.components.find((c) => c.id === grip.id);
    const origin = component ? originOf(component) : { x: 0, y: 0 };
    this.press = {
      pick,
      pointerId: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      t: performance.now(),
      moved: false,
      grip: component ? grip : null,
      origin,
      last: origin,
    };
    if (this.press.grip) {
      // The drag belongs to the part, not to the camera.
      this.controls.enabled = false;
      this.canvas.setPointerCapture(e.pointerId);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    this.pointer = { x: e.clientX, y: e.clientY };
    const press = this.press;
    if (press?.grip && press.pointerId === e.pointerId) {
      const { id, point } = press.grip;
      if (!press.moved) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < TAP_PX) return;
        press.moved = true;
        this.auto = false;
        this.canvas.style.cursor = "grabbing";
        this.opts.onPick({ kind: "component", id });
      }
      // Slide along the desk, at the height the part was taken hold of.
      const at = this.onPlane(e.clientX, e.clientY, point.y);
      if (!at || at.distanceTo(point) > 3000) return;
      const to = {
        x: snap(press.origin.x + at.x - point.x),
        y: snap(press.origin.y + at.z - point.z),
      };
      if (to.x === press.last.x && to.y === press.last.y) return;
      press.last = to;
      this.opts.onMove(id, to);
      return;
    }
    if (e.pointerType !== "mouse" || e.buttons !== 0) return;
    // A mouse shows what it is over before the click.
    const under = this.pick(e.clientX, e.clientY, false);
    const hover = under.kind === "pin" ? under.spot : null;
    this.canvas.style.cursor =
      under.kind === "pin"
        ? "crosshair"
        : under.kind === "part"
          ? "move"
          : under.kind === "wire"
            ? "pointer"
            : "";
    if (hover !== this.hover) {
      this.hover = hover;
      this.paintPins();
      this.requestRender();
    } else if (this.pending) {
      this.layPreview();
      this.requestRender();
    }
  };

  /** A tap (not a drag) picks what is under the finger; a drag has already done its work. */
  private onPointerUp = (e: PointerEvent) => {
    const press = this.press;
    if (!press || press.pointerId !== e.pointerId) return;
    this.endPress();
    // A finger leaves nothing to point with once it lifts.
    if (e.pointerType !== "mouse") this.pointer = null;
    const far = Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP_PX;
    if (press.moved || far || performance.now() - press.t > TAP_MS) return;
    const { pick } = press;
    if (pick.kind === "pin") this.opts.onPin(pick.spot.end);
    else if (pick.kind === "wire") this.opts.onPick({ kind: "wire", index: pick.index });
    else if (pick.kind === "part") this.opts.onPick({ kind: "component", id: pick.id });
    else this.opts.onPick(null);
  };

  private onPointerCancel = () => this.endPress();

  private onPointerLeave = () => {
    this.pointer = null;
    if (!this.hover && !this.pending) return;
    this.hover = null;
    this.paintPins();
    this.requestRender();
  };

  /** Double tap: go close to a part, or back to the whole circuit from the empty desk. */
  private onDoubleClick = (e: MouseEvent) => {
    const pick = this.pick(e.clientX, e.clientY, false);
    if (pick.kind === "part") this.focusOn(pick.id);
    else if (pick.kind === "desk") this.resetView();
  };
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
