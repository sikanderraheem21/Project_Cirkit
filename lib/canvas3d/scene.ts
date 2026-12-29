// The lab as a 3D scene: the same circuit and the same simulator output as the 2D canvas, and
// the same ways to change it (drag a part, tap two pins for a wire).
// Canvas units become world units: canvas x → X, canvas y → Z, and Y is height above the desk.
// Browser only, and loaded only when a student opens the 3D view.
//
// This file is the director: the camera, the pointer, and keeping the scene in line with the
// circuit. What things look like lives beside it: a model per part (models/), the wires
// (wires.ts), the desk and the light (stage.ts) and how a picture is drawn (pipeline.ts).
//
// three.js 0.187.0 (pinned). Checked against the installed source on 2026-12-24 and 2026-12-25,
// because the manual pages on threejs.org could not be reached:
// - OrbitControls sets `touch-action: none` on its element, emits "start" and "change", needs
//   update() after the camera is moved by hand, and ignores a press while `enabled` is false
//   (examples/jsm/controls/OrbitControls.js, onPointerDown). Our own pointerdown listener is
//   added first, so it can switch the controls off before they see a press on a part.
// - With `shadowMap.autoUpdate = false` the shadows are drawn again only in a frame where
//   `shadowMap.needsUpdate` is true (src/renderers/webgl/WebGLShadowMap.js).
// - NeutralToneMapping keeps texture colours close to the drawing (src/constants.js).
// - GPU memory is freed only by dispose() on each geometry, material and texture, then on the
//   renderer (src/renderers/WebGLRenderer.js).
import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  Color,
  type Curve,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  Spherical,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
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
  type PartLayout,
  type Point,
} from "@/lib/canvas/layout";
import { readingText } from "@/lib/bench/outputs";
import { pinKey } from "@/lib/netlist/graph";
import type { Endpoint, Netlist, NetlistComponent } from "@/lib/netlist/schema";
import type { OutputState } from "@/lib/workspace/circuit";
import type { Selection } from "@/lib/workspace/store";
import { Assembly } from "./assembly";
import { Buddy, type BuddyMood } from "./buddy";
import { currentFlow } from "./flow";
import { Fx } from "./fx";
import { type Disposable, Kit, type LabTheme, type Tier, UP } from "./kit";
import { buildModel } from "./models";
import type { PartModel, Socket } from "./models/types";
import { type Overlay, pickTier, Pipeline } from "./pipeline";
import { type Lit, Stage } from "./stage";
import { loadPartBitmap } from "./textures";
import { growWire, plugOn, routeWire, wireGeometry, wireMaterial } from "./wires";

export type { LabTheme } from "./kit";
export type LabPartInfo = {
  simModel: string;
  image: string;
  /** The range of the part's "Fake the real world" slider, if it has one. */
  slider?: { min: number; max: number };
};
export type LabOptions = {
  reducedMotion: boolean;
  /** How rich the picture is. "auto" chooses by the device. */
  quality: Tier | "auto";
  labelClass: string;
  activeLabelClass: string;
  pinTagClass: string;
  /** The buddy's speech bubble: where it sits, and the card inside it (the part that is seen). */
  bubbleClass: string;
  bubbleCardClass: string;
  /** The buddy has arrived and its hello is in the bubble: time to say it aloud. */
  onHello(): void;
  /** A tap on the buddy. */
  onBuddy(): void;
  /** A tap on a part, a wire or the empty desk. */
  onPick(selection: Selection): void;
  /** A tap (not a drag) on a part: a switch on the first-circuit bench is worked by it. */
  onTap?(id: string): void;
  /** The first-circuit bench (lib/bench): there is no Uno on the desk. */
  boardless?: boolean;
  /** A tap on a pin: the first starts a wire, the second finishes it. */
  onPin(end: Endpoint): void;
  /** A part dragged to a new place, in canvas units. */
  onMove(id: string, to: Point): void;
  /** The words shown beside a pin, e.g. "led1 · long leg". */
  pinLabel(end: Endpoint): string;
};

/** The moving dots that show current: the warm white of a spark. */
const BEAD = "#fff3bf";
const IDLE: OutputState = { kind: "idle" };

const FOV = 32;
/** The starting view: from the front, a little to the left, looking down. */
const HOME = { theta: -0.5, phi: Math.PI / 2 - 0.8 };
/** Straight down, with the top of the 2D canvas at the top of the screen. */
const ABOVE = { theta: 0, phi: 0.02 };
/** The camera may always come this close (canvas units, about 4 cm), however big the circuit. */
const CLOSEST = 150;
const INTRO_MS = 900;
const FLY_MS = 550;
const DROP_MS = 480;
const DROP_FROM = 110;
const GROW_MS = 520;
/** The buddy puts in this many new things one by one; more at once all land together. */
const BUDDY_MOST = 6;
/** The colour of the puff where something was taken away: the buddy's amber. */
const GONE = "#ffb347";
/** Parts snap to the same grid as on the 2D canvas. */
const GRID = 5;
/** A press that moves less and ends sooner than this is a tap. */
const TAP_PX = 5;
const TAP_MS = 600;
/** How close (in screen pixels) a tap must be: fingers get more room than a mouse. */
const REACH = { pin: { touch: 18, mouse: 10 }, wire: { touch: 14, mouse: 7 } };
/** A glowing pin can be hit from this much further away: a tap near it is meant for it. */
const GLOW_REACH = 1.8;
/** Canvas units per millisecond. */
const BEAD_SPEED = 0.11;
/** The shortest time between two pictures when only a glow or a dot is moving (about 30 a second). */
const AMBIENT_MS = 30;
/**
 * How long the Uno's TX light shows for one burst of printing (ms). The real one is lit while
 * bytes go to the computer and a few milliseconds more (docs/lab-3d.md, "What Arduino's
 * documentation says"). shortcut: three pictures on a 60 Hz screen, so one short line is not
 * missed; make it follow the bytes if the simulator ever reports when each one left.
 */
const TX_MS = 50;
/** Marks the moving dots as out of date after the wires are laid again. */
const STALE = "stale";

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const snap = (n: number) => Math.round(n / GRID) * GRID;
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const sameEnd = (a: Endpoint, b: Endpoint | null) => b !== null && a.c === b.c && a.pin === b.pin;

/** One part on the desk. Kept while the part exists, so moving it builds nothing new. */
type PartNode = {
  key: string;
  part: string;
  layout: PartLayout;
  model: PartModel;
  label: HTMLElement;
  /** Where the label sits, inside the part. */
  labelAt: Vector3;
};
/** A place a wire can start or end: where its dot is, and the socket a plug goes on. */
type Spot = { end: Endpoint; at: Vector3; socket: Socket };
type WireShape = { curve: Curve<Vector3>; samples: Vector3[] };
type Flow = { curve: Curve<Vector3>; dir: 1 | -1; length: number; beads: Sprite[] };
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
  /** The press is on the buddy: a tap talks to it, and the camera stays where it is. */
  buddy: boolean;
};

export class LabScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 10, 8000);
  private controls: OrbitControls;
  private raycaster = new Raycaster();
  private kit: Kit;
  private stage: Stage;
  private pipeline: Pipeline;

  private partGroup = new Group();
  private wireGroup = new Group();
  private flowGroup = new Group();
  private highlight = new Group();
  private preview: Mesh;
  private dots: InstancedMesh | null = null;
  private tag: HTMLElement;
  private wireTrash: Disposable[] = [];
  private highlightTrash: Disposable[] = [];

  private netlist: Netlist | null = null;
  private parts: ReadonlyMap<string, LabPartInfo> = new Map();
  private board: PartModel | null = null;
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
  /** Where each wire starts and ends, so a wire that is taken away can leave a puff there. */
  private wireEnds = new Map<string, [Vector3, Vector3]>();

  private centre = new Vector3();
  private corners: Vector3[] = [];
  private homeRadius = 1000;
  private outputs: Record<string, OutputState> = {};
  private boardLight = 0;
  /** The Uno's TX light is lit until this time, and whether the picture being made shows it. */
  private txUntil = 0;
  private tx = false;
  /**
   * The Uno's own lights ("L" and TX) come and go by themselves, so they are laid over the still
   * picture and not made part of it (pipeline.ts). The board is left dark between drawings.
   */
  private boardLights: Overlay = {
    key: 0,
    at: new Vector3(),
    light: (on) => {
      this.board?.setOutput?.({ kind: "led", brightness: on ? this.boardLight : 0 });
      this.board?.blink?.(on && this.tx);
    },
  };
  private values: Record<string, number> = {};
  private selection: Selection = null;
  private pending: Endpoint | null = null;
  /** The pins that glow, by "led1.A": where the wire being drawn can go, or can start. */
  private glow: ReadonlyMap<string, "best" | "good"> = new Map();
  private glowMoves = false;
  private hover: Spot | null = null;
  private pointer: { x: number; y: number } | null = null;
  private press: Press | null = null;
  private size = { w: 1, h: 1 };
  /** How much of each edge is under the lab's floating panels, in CSS pixels. */
  private inset = { l: 0, r: 0, t: 0, b: 0 };
  private built = false;
  private buildToken = 0;
  /** True until the student moves the camera: the view then keeps fitting the circuit. */
  private auto = true;
  private flight: { from: View; to: View; start: number; ms: number } | null = null;
  private raf = 0;
  private disposed = false;
  /** Built ahead of time behind the 2D view: kept up to date, but nothing moves by itself. */
  private hidden = false;
  /** Something asked for a picture, as opposed to a glow or a dot moving on by itself. */
  private wanted = false;
  private lastDraw = 0;
  /** The last picture was of a still scene and one more would make it better (pipeline.ts). */
  private refining = false;
  private shadowsStale = true;
  /** The AI helper's little robot (buddy.ts), and the newest change for it to fly to. */
  private buddy: Buddy;
  private buddyVisit: Vector3 | null = null;
  /** The buddy's building jobs (assembly.ts) and the sparks and rings that go with them. */
  private fx: Fx;
  private assembly: Assembly;
  /** What the buddy is saying, in a bubble over its head, and when the bubble goes. */
  private bubble: HTMLSpanElement;
  private bubbleCard: HTMLSpanElement;
  private bubbleText: HTMLSpanElement;
  private bubbleOn = false;
  private bubbleTimer = 0;
  private greeting = "";
  private talking = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private labelLayer: HTMLElement,
    private theme: LabTheme,
    private opts: LabOptions,
  ) {
    const tier = opts.quality === "auto" ? pickTier() : opts.quality;
    // Throws when the device has no WebGL: the component shows a message instead.
    this.renderer = new WebGLRenderer({
      canvas,
      // The full picture smooths its own edges (pipeline.ts); the plain one asks the browser to.
      antialias: tier === "low",
      powerPreference: tier === "high" ? "high-performance" : "low-power",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    // Shadows change only when a part or a wire does, not when the camera or a glow moves.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = NeutralToneMapping;
    // Exposed like a product photograph: white plastic in the key lamp comes out near white.
    this.renderer.toneMappingExposure = 1.4;

    this.kit = new Kit(theme, tier, this.renderer.capabilities.getMaxAnisotropy());
    this.stage = new Stage(this.kit, this.scene, this.renderer);
    this.pipeline = new Pipeline(this.renderer, this.scene, this.camera, tier, this.stage);

    this.preview = new Mesh(
      this.kit.share("unit-cyl:8", () => new CylinderGeometry(1, 1, 1, 8)),
      this.kit.share(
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
    this.buddy = new Buddy(this.kit, () => this.poke());
    this.fx = new Fx(this.kit);
    this.assembly = new Assembly(this.buddy, this.fx);
    this.scene.add(
      this.partGroup,
      this.wireGroup,
      this.flowGroup,
      this.highlight,
      this.preview,
      this.buddy.group,
      this.fx.group,
    );

    this.bubble = document.createElement("span");
    this.bubble.className = opts.bubbleClass;
    this.bubble.style.visibility = "hidden";
    // Three spans. The outer one is only a place (this code moves it every frame). The card is
    // what is seen: it leans back a little and turns to the middle of the picture, so it looks
    // like a thing in the room. The words choose their own direction (Urdu runs right to left),
    // so they sit in a span of their own and the card's tail stays where it is put.
    this.bubbleCard = document.createElement("span");
    this.bubbleCard.className = opts.bubbleCardClass;
    this.bubbleText = document.createElement("span");
    this.bubbleText.dir = "auto";
    this.bubbleCard.append(this.bubbleText);
    this.bubble.append(this.bubbleCard);
    labelLayer.append(this.bubble);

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
    this.pipeline.setSize(w, h);
    this.shiftPicture();
    // Not in the middle of a wire or a drag: the pins must stay where the student is aiming.
    if (this.built && this.auto && !this.flight && !this.pending && !this.press) this.refit(0);
    this.requestRender();
  }

  /** The student's building speed, as a share of the buddy's full speed (1). */
  setPace(motion: number) {
    this.assembly.pace = motion;
  }

  /**
   * The lab's panels float over the edges of the view. Tell the scene how much they cover, and
   * the circuit is framed in the part that is left.
   */
  setInsets(l: number, r: number, t: number, b: number) {
    const now = this.inset;
    if (now.l === l && now.r === r && now.t === t && now.b === b) return;
    this.inset = { l, r, t, b };
    this.shiftPicture();
    if (this.built && this.auto && !this.pending && !this.press) this.refit(350);
    this.requestRender();
  }

  /**
   * Moves the picture so that the middle of the scene sits in the middle of the free part.
   * three.js 0.187.0 source, read 2026-12-26: `PerspectiveCamera.setViewOffset(fullWidth,
   * fullHeight, x, y, width, height)` renders the part of a larger picture that starts at
   * (x, y); with the full size equal to the canvas, that moves everything left by x and up by y.
   */
  private shiftPicture() {
    const { l, r, t, b } = this.inset;
    this.pipeline.setShift((r - l) / 2, (b - t) / 2);
  }

  /** Show this circuit. Part drawings load first, so the scene appears complete. */
  async setCircuit(netlist: Netlist, parts: ReadonlyMap<string, LabPartInfo>) {
    const token = ++this.buildToken;
    const slugs = new Set([
      ...(this.opts.boardless ? [] : [BOARD_PART]),
      ...netlist.components.map((c) => c.part),
    ]);
    await Promise.all(
      [...slugs].map((slug) => {
        const layout = layoutFor(slug);
        const image =
          parts.get(slug)?.image ?? (slug === BOARD_PART ? "/parts/arduino-uno.svg" : "");
        return layout && image ? this.loadDrawing(slug, image, layout) : null;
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
            : s.kind === "magnet"
              ? `${id}:m${s.pull.toFixed(2)}`
              : s.kind === "reading"
                ? // A meter's needle follows its number, not only the kind of thing it shows.
                  `${id}:r${s.value.toFixed(3)}`
                : `${id}:${s.kind === "buzzer" ? s.hz : s.kind === "fan" ? s.speed.toFixed(2) : s.kind}`,
        )
        .join("|");
    if (key(outputs) === key(this.outputs)) return;
    this.outputs = outputs;
    this.applyOutputs();
    this.requestRender();
  }

  /** The Uno's own "L" light: the share of the time pin 13 is high, from 0 to 1. */
  setBoardLight(share: number) {
    const next = clamp(share, 0, 1);
    if (Math.abs(next - this.boardLight) < 0.01) return;
    this.boardLight = next;
    this.poke();
  }

  /**
   * False while the view waits behind 2D, built ahead so that opening it is quick. It still
   * takes every change and draws one picture for it (which also gets its shaders ready), but
   * runs no animation and does not refine the picture.
   */
  setShown(shown: boolean) {
    if (this.hidden === !shown) return;
    this.hidden = !shown;
    if (shown) {
      // Built ahead behind 2D, it has not been seen yet: let it fly in now.
      if (this.built) this.arrive();
      this.requestRender();
    } else {
      // Behind 2D nothing moves: whatever the buddy was building is simply there.
      this.assembly.finish();
      this.fx.clear();
      this.requestRender();
    }
  }

  /** What the AI helper is doing: talking, listening, building, testing. The buddy shows it. */
  setBuddyMood(mood: BuddyMood) {
    this.buddy.setMood(mood);
    this.talking = mood.talking;
    this.requestRender();
  }

  /** The words the buddy says when the student first sees it. */
  setGreeting(text: string) {
    this.greeting = text;
  }

  /** The buddy flies in, waves and says hello (once). */
  private arrive() {
    const now = performance.now();
    if (!this.opts.reducedMotion) {
      this.buddy.enter();
      if (this.greeting) this.buddy.react("wave", now + 450);
    }
    if (this.greeting) {
      // Long enough to read when nothing is said aloud: longer for a project's explanation.
      this.say(this.greeting, Math.min(14000, 3000 + this.greeting.length * 55));
      this.opts.onHello();
    }
    this.greeting = "";
  }

  /** Show a line over the buddy's head for a while (longer while it is being read aloud). */
  say(text: string, ms: number) {
    window.clearTimeout(this.bubbleTimer);
    this.bubbleText.textContent = text;
    this.bubbleOn = text !== "";
    if (!this.bubbleOn) this.bubble.style.visibility = "hidden";
    else {
      // A new line pops out of the buddy again: start the card's animation from the beginning.
      this.bubbleCard.style.animation = "none";
      void this.bubbleCard.offsetWidth;
      this.bubbleCard.style.animation = "";
    }
    const wait = () => {
      this.bubbleTimer = window.setTimeout(() => {
        if (this.talking && !this.disposed) return wait();
        this.bubbleOn = false;
        this.bubble.style.visibility = "hidden";
      }, ms);
    };
    if (this.bubbleOn) wait();
    this.poke();
  }

  /** Take a line down again, if it is still the one showing. */
  unsay(text: string) {
    if (this.bubbleOn && this.bubbleText.textContent === text) this.say("", 0);
  }

  /** The tests passed or failed, or the student tapped the buddy: it shows how it feels. */
  buddyReact(kind: "happy" | "sad" | "wave") {
    if (this.opts.reducedMotion || this.hidden || !this.built) return;
    const now = performance.now();
    this.buddy.react(kind, now);
    if (kind === "happy") {
      this.fx.confetti(this.buddy.at.clone().add(new Vector3(0, 70, 0)), now);
      this.fx.ring(this.buddy.at, now, 70);
    }
    this.requestRender();
  }

  /** Ask for a picture of the same scene: something laid over it changed. */
  private poke() {
    if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.render);
  }

  /**
   * The program printed something: the Uno's TX light blinks. Not for students who asked for
   * less motion: a light that flickers by itself is the kind of thing they turned off.
   */
  blinkBoard() {
    if (this.opts.reducedMotion || !this.board?.blink) return;
    this.txUntil = performance.now() + TX_MS;
    this.poke();
  }

  /** Where each "Fake the real world" slider is, by component id. */
  setValues(values: Record<string, number>) {
    this.values = values;
    this.applyValues();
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

  /**
   * The pins that glow: the ones that can take the wire being drawn ("best" is the usual
   * place), or the ones a new wire can start from. They breathe while `moves` is true.
   */
  setGlow(pins: ReadonlyMap<string, "best" | "good">, moves: boolean) {
    this.glow = pins;
    this.glowMoves = moves;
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
    // Close enough that the part fills most of the picture: a ball around it, seen through the
    // camera's half angle, with a little room to spare. Never further out than before.
    const fits = (box.getSize(new Vector3()).length() / 2 / Math.sin((FOV * Math.PI) / 360)) * 1.1;
    const close = clamp(fits, this.controls.minDistance, this.homeRadius * 0.45);
    s.radius = Math.min(s.radius, close);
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
    window.clearTimeout(this.bubbleTimer);
    this.bubble.remove();
    this.fx.clear();
    for (const [id, node] of this.nodes) this.removeNode(id, node);
    this.board?.dispose?.();
    for (const thing of [...this.wireTrash, ...this.highlightTrash]) thing.dispose();
    this.dots?.dispose();
    this.tag.remove();
    this.pipeline.dispose();
    this.stage.dispose();
    this.kit.dispose();
    this.renderer.dispose();
    // A browser keeps only so many WebGL contexts for a page: after 24 switches between 2D and 3D,
    // Chrome warned 6 times "Too many active WebGL contexts. Oldest context will be lost" (measured
    // 2026-12-25). So give ours back (WEBGL_lose_context, WebGLRenderer.js), but only once the
    // canvas has left the page. React runs effects twice in development and shows a hidden page
    // again with the same canvas, and a canvas whose context was lost cannot get a new one.
    if (!c.isConnected) this.renderer.forceContextLoss();
    // When the canvas stays, the next scene gets the same context with our upload settings still
    // on it, and three.js then fails to make its own empty 3D texture ("texImage3D: FLIP_Y or
    // PREMULTIPLY_ALPHA isn't allowed", seen 2026-12-25; WebGLState.js makes them in its
    // constructor). So hand the context back as we found it.
    else {
      const gl = this.renderer.getContext();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
  }

  private async loadDrawing(slug: string, image: string, layout: PartLayout) {
    if (this.kit.drawings.has(slug)) return;
    try {
      const texture = new CanvasTexture(await loadPartBitmap(image, layout.w, layout.h));
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = this.kit.anisotropy;
      if (this.disposed) texture.dispose();
      else this.kit.drawings.set(slug, texture);
    } catch {
      // No drawing: a model that needs it shows a plain colour instead.
    }
  }

  // ---- building ----

  /**
   * Bring the scene in line with the circuit. Parts that are still there keep their models and
   * only move, so dragging one is cheap; wires and pins are laid out again each time.
   */
  private sync(netlist: Netlist) {
    const first = !this.built;
    if (first && !this.opts.boardless) {
      // The Uno never moves, so it is built once.
      this.board = buildModel(this.kit, {
        slug: BOARD_PART,
        layout: layoutFor(BOARD_PART)!,
        props: {},
      });
      this.board.group.position.set(BOARD_POS.x, 0, BOARD_POS.y);
      this.scene.add(this.board.group);
    }
    const animate = !first && !this.opts.reducedMotion && !this.hidden;
    const now = performance.now();
    let fresh = 0;
    // A few new things are put in by the buddy, one after the other. Many at once (a project
    // started again, a big undo) land together, as they did before it could build.
    const news =
      netlist.components.filter((c) => layoutFor(c.part) && !this.nodes.has(c.id)).length +
      netlist.wires.filter((w) => !this.wireKeys.has(`${pinKey(w.from)}>${pinKey(w.to)}`)).length;
    const byBuddy = animate && news <= BUDDY_MOST;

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
        this.partGroup.add(node.model.group);
        // The buddy carries a new part in, so a change made by the AI is easy to see.
        if (byBuddy && isNew) this.assembly.add("part", c.id);
        else if (animate && isNew) {
          this.dropping.set(c.id, now + fresh++ * 90);
          const o = originOf(c);
          this.buddyVisit = new Vector3(o.x + layout.w / 2, node.model.height, o.y + layout.h / 2);
        }
      }
      const o = originOf(c);
      node.model.group.position.set(o.x, this.dropping.has(c.id) ? DROP_FROM : 0, o.y);
      if (this.assembly.has("part", c.id)) {
        this.assembly.setPart(c.id, {
          group: node.model.group,
          at: new Vector3(o.x, 0, o.y),
          w: layout.w,
          h: node.model.height,
          d: layout.h,
        });
      }
    }
    for (const [id, node] of this.nodes) {
      if (here.has(id)) continue;
      // A part taken away leaves a puff, and the buddy comes to look.
      if (animate && node.model.group.visible) {
        const at = new Vector3(node.layout.w / 2, 0, node.layout.h / 2).add(
          node.model.group.position,
        );
        this.fx.ring(at, now, clamp(Math.max(node.layout.w, node.layout.h) * 0.7, 30, 85), GONE);
        this.fx.spark(at.clone().setY(node.model.height / 2), now, 44, GONE);
        this.buddyVisit = at.setY(node.model.height);
      }
      this.removeNode(id, node);
    }

    this.layGround(netlist);
    this.layPins(netlist);
    this.layWires(netlist, animate, byBuddy, now, fresh);
    if (this.buddyVisit && !this.assembly.busy) this.buddy.visit(this.buddyVisit, now);
    this.buddyVisit = null;
    // The first time, when the view is on the screen, the buddy flies in from the side.
    if (first && !this.hidden) this.arrive();

    this.flowKey = STALE;
    this.shadowsStale = true;
    this.hover = null;
    this.applyOutputs();
    this.applyValues();
    this.applySelection();
    this.paintPins();

    const home = this.framed(HOME.theta, HOME.phi);
    this.homeRadius = home.s.radius;
    // A big circuit still lets the camera go as close as a hand's width, to read a small part.
    this.controls.minDistance = Math.min(home.s.radius * 0.2, CLOSEST);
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

  private makeNode(c: NetlistComponent, key: string, layout: PartLayout): PartNode {
    const model = buildModel(this.kit, { slug: c.part, layout, props: c.props });
    const label = document.createElement("span");
    label.className = this.opts.labelClass;
    label.textContent = c.id;
    this.labelLayer.append(label);
    const labelAt =
      model.labelAt?.clone() ?? new Vector3(layout.w / 2, model.height + 9, layout.h / 2);
    return { key, part: c.part, layout, model, label, labelAt };
  }

  private removeNode(id: string, node: PartNode) {
    this.partGroup.remove(node.model.group);
    node.label.remove();
    node.model.dispose?.();
    this.nodes.delete(id);
    this.dropping.delete(id);
    this.assembly.drop("part", id);
  }

  /** The area the camera frames, and the desk and the light that follow it. */
  private layGround(netlist: Netlist) {
    const uno = layoutFor(BOARD_PART)!;
    // With no Uno the area is the parts' own; an empty desk gets room for a first circuit.
    const none = this.opts.boardless === true;
    let minX = none ? Infinity : BOARD_POS.x;
    let minZ = none ? Infinity : BOARD_POS.y;
    let maxX = none ? -Infinity : BOARD_POS.x + uno.w;
    let maxZ = none ? -Infinity : BOARD_POS.y + uno.h;
    let tall = this.board?.height ?? 0;
    for (const c of netlist.components) {
      const l = layoutFor(c.part);
      if (!l) continue;
      const o = originOf(c);
      minX = Math.min(minX, o.x);
      minZ = Math.min(minZ, o.y);
      maxX = Math.max(maxX, o.x + l.w);
      maxZ = Math.max(maxZ, o.y + l.h);
      tall = Math.max(tall, this.nodes.get(c.id)?.model.height ?? 0);
    }
    if (!Number.isFinite(minX)) [minX, minZ, maxX, maxZ] = [0, 0, 480, 320];
    this.centre.set((minX + maxX) / 2, 12, (minZ + maxZ) / 2);
    this.corners = [minX, maxX].flatMap((x) =>
      [minZ, maxZ].flatMap((z) => [new Vector3(x, 0, z), new Vector3(x, tall + 6, z)]),
    );
    // The buddy waits to the left of the circuit, towards the back, and the view fits it too.
    const home = { x: minX - 85, z: minZ + (maxZ - minZ) * 0.3 };
    this.buddy.setHome(home.x, home.z);
    // In a test it scans from above the middle of the circuit, a little towards the back.
    this.buddy.setScan(new Vector3((minX + maxX) / 2, tall + 118, minZ + (maxZ - minZ) * 0.4));
    this.corners.push(new Vector3(home.x - 40, 0, home.z), new Vector3(home.x - 40, 190, home.z));
    const radius = Math.hypot(maxX - minX, maxZ - minZ) / 2 + 140;
    this.stage.frame({ minX, minZ, maxX, maxZ }, this.centre, radius);
  }

  /** Every place a wire can go, with a dot on each: the same pins as the 2D canvas. */
  private layPins(netlist: Netlist) {
    this.spots = [];
    const add = (id: string, origin: Point, model: PartModel) => {
      const base = new Vector3(origin.x, 0, origin.y);
      for (const [pin, sockets] of Object.entries(model.sockets)) {
        // The Uno's GND can be reached in three places.
        for (const socket of sockets) {
          const at = socket.at.clone().add(base);
          this.spots.push({
            end: { c: id, pin },
            at: at.clone().addScaledVector(socket.dir, 0.8),
            socket: { at, dir: socket.dir },
          });
        }
      }
    };
    if (this.board) add(BOARD_ID, BOARD_POS, this.board);
    for (const c of netlist.components) {
      const node = this.nodes.get(c.id);
      if (node) add(c.id, originOf(c), node.model);
    }
    if (this.dots?.count !== this.spots.length) {
      if (this.dots) {
        this.scene.remove(this.dots);
        this.dots.dispose();
      }
      this.dots = new InstancedMesh(
        this.kit.share("dot", () => new SphereGeometry(1, 14, 8)),
        this.kit.share("dot-paint", () => new MeshBasicMaterial({ toneMapped: false })),
        // Never an empty buffer: a bench with no Uno and no parts yet has no pins at all.
        Math.max(1, this.spots.length),
      );
      this.dots.count = this.spots.length;
      // The dots move with the parts, so three.js must not cull them by their first positions.
      this.dots.frustumCulled = false;
      this.scene.add(this.dots);
    }
  }

  /** The place a wire's end plugs in: for a pin found in several places, the one nearest `to`. */
  private spotFor(end: Endpoint, to: Endpoint): Spot | null {
    const target = this.spots.find((spot) => sameEnd(spot.end, to));
    let best: Spot | null = null;
    let gap = Infinity;
    for (const spot of this.spots) {
      if (!sameEnd(spot.end, end)) continue;
      const d = target ? spot.socket.at.distanceToSquared(target.socket.at) : 0;
      if (d < gap) {
        gap = d;
        best = spot;
      }
    }
    return best;
  }

  /** The boxes wires must find their way around: the board and every part, in world space. */
  private obstacles(): Box3[] {
    const boxes: Box3[] = [];
    if (this.board) {
      const uno = layoutFor(BOARD_PART)!;
      boxes.push(
        new Box3(
          new Vector3(BOARD_POS.x, 0, BOARD_POS.y),
          new Vector3(BOARD_POS.x + uno.w, this.board.height, BOARD_POS.y + uno.h),
        ),
      );
    }
    for (const [id, node] of this.nodes) {
      if (this.dropping.has(id)) continue;
      const { x, z } = node.model.group.position;
      boxes.push(
        new Box3(
          new Vector3(x, 0, z),
          new Vector3(x + node.layout.w, node.model.height, z + node.layout.h),
        ),
      );
    }
    return boxes;
  }

  private layWires(
    netlist: Netlist,
    animate: boolean,
    byBuddy: boolean,
    now: number,
    fresh: number,
  ) {
    this.wireGroup.clear();
    for (const thing of this.wireTrash) thing.dispose();
    this.wireTrash = [];
    this.shapes.clear();
    this.grows = [];
    const keys = new Set<string>();
    const ends = new Map<string, [Vector3, Vector3]>();
    const obstacles = this.obstacles();
    const plugged = new Map<Spot, number>();
    const plug = (spot: Spot) => {
      const nth = plugged.get(spot) ?? 0;
      plugged.set(spot, nth + 1);
      const start = plugOn(this.kit, spot.socket, nth);
      this.wireGroup.add(start.object);
      // The dot moves to where the wire comes out, so a pin in use can still be seen and tapped.
      if (nth === 0) spot.at.copy(start.tip).addScaledVector(start.dir, 0.8);
      return start;
    };

    netlist.wires.forEach((w, index) => {
      // Each end goes to the nearest place its pin can be reached (the Uno has three GNDs).
      const from = this.spotFor(w.from, w.to);
      const to = this.spotFor(w.to, w.from);
      if (!from || !to) return;
      const plugs = [plug(from), plug(to)] as const;
      const curve = routeWire(plugs[0], plugs[1], obstacles, index);
      const geometry = wireGeometry(curve);
      this.wireTrash.push(geometry);
      const tube = new Mesh(geometry, wireMaterial(this.kit, this.theme.wire[w.color]));
      tube.castShadow = tube.receiveShadow = true;
      this.wireGroup.add(tube);
      this.shapes.set(index, { curve, samples: curve.getPoints(28) });

      // The buddy lays a new wire from its first pin to its second.
      const key = `${pinKey(w.from)}>${pinKey(w.to)}`;
      keys.add(key);
      ends.set(key, [curve.getPoint(0), curve.getPoint(1)]);
      if (byBuddy && !this.wireKeys.has(key)) this.assembly.add("wire", key);
      else if (animate && !this.wireKeys.has(key)) {
        this.growing.set(key, now + fresh++ * 90);
        this.buddyVisit = curve.getPoint(1);
      }
      if (this.growing.has(key)) this.grows.push({ key, geometry });
      if (this.assembly.has("wire", key)) {
        this.assembly.setWire(key, { curve, geometry, plugs: [plugs[0].object, plugs[1].object] });
      }
    });
    for (const key of this.growing.keys()) if (!keys.has(key)) this.growing.delete(key);
    // A wire taken away leaves a puff at each end (unless the buddy had not laid it yet).
    for (const [key, at] of this.wireEnds) {
      if (keys.has(key) || !animate || this.assembly.has("wire", key)) continue;
      for (const end of at) this.fx.spark(end, now, 30, GONE);
      this.buddyVisit = at[0].clone();
    }
    this.wireEnds = ends;
    this.assembly.keepWires(keys);
    this.wireKeys = keys;
  }

  // ---- live state ----

  private applyOutputs() {
    const lit: Lit[] = [];
    const active: string[] = [];
    for (const [id, node] of this.nodes) {
      const out = this.outputs[id] ?? IDLE;
      node.model.setOutput?.(out);
      const hz = out.kind === "buzzer" ? out.hz : 0;
      if (out.kind === "led" && out.brightness > 0.02) {
        active.push(id);
        const light = node.model.light;
        if (light) {
          const at = light.at.clone().add(node.model.group.position).setY(light.at.y);
          lit.push({ at, colour: light.colour, brightness: clamp(out.brightness, 0, 1) });
        }
      }
      if (hz > 0) active.push(id);
      // A meter's number sits on its label, since the 3D dial has only a needle.
      const shown = out.kind === "reading" ? readingText(out) : hz > 0 ? `${hz} Hz` : null;
      node.label.textContent = shown ? `${id} · ${shown}` : id;
      node.label.className = hz > 0 ? this.opts.activeLabelClass : this.opts.labelClass;
    }
    this.stage.setLamps(lit);
    this.layFlow(active);
  }

  private applyValues() {
    for (const [id, node] of this.nodes) {
      const slider = this.parts.get(node.part)?.slider;
      const value = this.values[id];
      if (!slider || value === undefined || !node.model.setValue) continue;
      node.model.setValue(clamp((value - slider.min) / (slider.max - slider.min || 1), 0, 1));
    }
  }

  /** Dots that travel along the wires feeding anything that is on, towards ground. */
  private layFlow(active: string[]) {
    const key = active.sort().join(",");
    if (key === this.flowKey) return;
    this.flowKey = key;
    this.flowGroup.clear();
    this.flows = [];
    if (!this.netlist || active.length === 0) return;
    const material = this.kit.share(
      "bead",
      () =>
        new SpriteMaterial({
          map: this.kit.glow,
          color: BEAD,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
    );
    const flow = currentFlow(
      this.netlist,
      (part) => this.parts.get(part)?.simModel === "resistor",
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

  /** The space a part takes up, a little bigger than the part so a finger can hit it. */
  private boxOf(id: string): Box3 | null {
    const node = this.nodes.get(id);
    if (!node) return null;
    const { x, z } = node.model.group.position;
    return new Box3(
      new Vector3(x - 4, 0, z - 4),
      new Vector3(x + node.layout.w + 4, node.model.height + 3, z + node.layout.h + 4),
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
        this.kit.share("edges", () => new EdgesGeometry(new BoxGeometry(1, 1, 1))),
        this.kit.share(
          "edge-paint",
          () => new LineBasicMaterial({ color: this.theme.lime, toneMapped: false }),
        ),
      );
      edges.scale.copy(size);
      edges.position.copy(middle);
      const pad = new Mesh(
        this.kit.share("pad", () => new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
        this.kit.share(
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
      const wire = this.netlist?.wires[s.index];
      if (!curve || !wire) return;
      // A wire the buddy is still laying gets its halo when it is finished (see render).
      if (this.assembly.has("wire", `${pinKey(wire.from)}>${pinKey(wire.to)}`)) return;
      const geometry = wireGeometry(curve, 2.1);
      this.highlightTrash.push(geometry);
      this.highlight.add(
        new Mesh(
          geometry,
          this.kit.share(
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

  /** The usual place for the wire being drawn, when one glows: its name is shown. */
  private get bestSpot(): Spot | null {
    if (this.glow.size === 0) return null;
    return this.spots.find((spot) => this.glow.get(pinKey(spot.end)) === "best") ?? null;
  }

  /** Size and colour of every pin dot, the name tag, and the line of the wire being drawn. */
  private paintPins(now = 0) {
    const dots = this.dots;
    if (!dots) return;
    const guided = this.glow.size > 0;
    const beat =
      guided && this.glowMoves && !this.opts.reducedMotion ? 1 + 0.2 * Math.sin(now / 240) : 1;
    const from = this.pendingSpot;
    const lime = new Color(this.theme.lime);
    const plain = new Color(this.theme.pin);
    const matrix = new Matrix4();
    const still = new Quaternion();
    const scale = new Vector3();
    this.spots.forEach((spot, i) => {
      const lit = spot === this.hover || sameEnd(spot.end, this.pending);
      const shine = this.glow.get(pinKey(spot.end));
      // At rest a pin is a small glint, so the parts look like the real things. The pins that fit
      // the wire being drawn glow, the usual one biggest. With nothing to guide the wire, every
      // pin grows, so the next one is easy to hit (taps go to the nearest pin, not the dot).
      const r = lit
        ? 4
        : shine === "best"
          ? 4.6 * beat
          : shine
            ? 3.4 * beat
            : this.pending && !guided
              ? 3
              : 1.4;
      dots.setMatrixAt(i, matrix.compose(spot.at, still, scale.set(r, r * 0.55, r)));
      dots.setColorAt(i, lit || shine ? lime : plain);
    });
    dots.instanceMatrix.needsUpdate = true;
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true;

    const named = this.hover ?? this.bestSpot ?? from;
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
    // The free part of the picture, in the camera's own units (-1 to 1 across the canvas).
    const { w, h } = this.size;
    const { l, r, t, b } = this.inset;
    const midX = (l - r) / w;
    const midY = (b - t) / h;
    const halfX = Math.max(0.2, 1 - (l + r) / w);
    const halfY = Math.max(0.2, 1 - (t + b) / h);
    // Move back or forward until the furthest corner sits just inside it.
    for (let i = 0; i < 5; i++) {
      this.camera.position.setFromSpherical(s).add(this.centre);
      this.camera.lookAt(this.centre);
      this.camera.updateMatrixWorld();
      let reach = 0.05;
      for (const corner of this.corners) {
        const p = corner.clone().project(this.camera);
        reach = Math.max(reach, Math.abs(p.x - midX) / halfX, Math.abs(p.y - midY) / halfY);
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
    if (this.disposed || (this.hidden && !this.wanted)) return;
    const moving = !this.opts.reducedMotion;
    // Rings and current dots are decoration: 30 pictures a second is plenty, and it halves the
    // work on a slow phone while the simulator is running.
    const busy =
      this.wanted ||
      this.flight ||
      this.dropping.size > 0 ||
      this.growing.size > 0 ||
      this.assembly.busy ||
      this.fx.busy ||
      this.buddy.flying;
    // The board's own lights going on or off need a picture, but change nothing the still is
    // made of.
    const lights = this.boardLights;
    this.tx = now < this.txUntil;
    const key = Math.round(this.boardLight * 100) * 2 + (this.tx ? 1 : 0);
    if (!busy && !this.refining && key === lights.key && now - this.lastDraw < AMBIENT_MS) {
      this.raf = requestAnimationFrame(this.render);
      return;
    }
    // Asked for by a change, or only by the pipeline wanting to make a still picture better?
    let changed = Boolean(busy);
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
      if (node) node.model.group.position.y = DROP_FROM * (1 - easeOut(t));
      this.shadowsStale = true;
      if (!node || t >= 1) this.dropping.delete(id);
      else again = true;
    }
    for (const { key, geometry } of this.grows) {
      const start = this.growing.get(key);
      if (start === undefined) continue;
      const t = clamp((now - start) / GROW_MS, 0, 1);
      growWire(geometry, t >= 1 ? 1 : easeOut(t));
      this.shadowsStale = true;
      if (t >= 1) this.growing.delete(key);
      else again = true;
    }

    // Parts that move by themselves: a buzzer's rings, say.
    for (const node of this.nodes.values()) if (node.model.tick?.(now, moving)) again = true;
    // The buddy's jobs first: they tell it where to be in this picture.
    const live = moving && !this.hidden;
    const jobs = this.assembly.left;
    const building = this.assembly.tick(now, live);
    if (this.assembly.left < jobs) this.applySelection();
    if (this.buddy.tick(now, live, this.camera.position) || building) {
      again = true;
      this.shadowsStale = true;
    }
    if (this.fx.tick(now)) again = true;
    // Glowing pins breathe while a wire is being drawn.
    if (live && this.glowMoves && this.glow.size > 0) {
      this.paintPins(now);
      again = true;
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

    changed ||= again;
    if (this.shadowsStale) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowsStale = false;
    }
    lights.key = key;
    const board = this.board;
    if (board?.lightsAt) lights.at.copy(board.lightsAt).add(board.group.position);
    this.refining = this.pipeline.render(
      changed,
      this.controls.target,
      now,
      key > 0 ? lights : null,
    );
    this.placeLabels();
    if (!this.hidden && (again || this.refining || this.tx) && !this.raf)
      this.raf = requestAnimationFrame(this.render);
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
      // A part still waiting for the buddy to bring it has no name on the desk yet.
      put(
        node.label,
        world.copy(node.labelAt).add(node.model.group.position),
        node.model.group.visible,
      );
    }
    if (this.bubbleOn) {
      // Over the buddy's antenna, and kept inside the picture.
      at.copy(this.buddy.group.position).setY(this.buddy.group.position.y + 88);
      at.project(this.camera);
      const bw = this.bubble.offsetWidth / 2 + 6;
      const bh = this.bubble.offsetHeight + 6;
      const over = ((at.x + 1) / 2) * this.size.w;
      // Inside the part of the picture the lab's floating panels leave free, so none hides it.
      const { l, r, t } = this.inset;
      const x = clamp(over, l + bw, Math.max(l + bw, this.size.w - r - bw));
      const y = clamp(((1 - at.y) / 2) * this.size.h, t + bh, Math.max(t + bh, this.size.h));
      // Pushed in from an edge, its tail still points at the buddy.
      const tail = clamp(50 + ((over - x) / (this.bubble.offsetWidth || 1)) * 100, 12, 88);
      this.bubble.style.setProperty("--tail", `${tail.toFixed(1)}%`);
      // The card turns to face the middle of the picture: more, the further out the buddy is.
      const turn = clamp((((l + this.size.w - r) / 2 - x) / (this.size.w || 1)) * 36, -14, 14);
      this.bubble.style.setProperty("--turn", `${turn.toFixed(1)}deg`);
      this.bubble.style.visibility = "visible";
      this.bubble.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    const named = this.hover ?? this.bestSpot ?? this.pendingSpot;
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
      const reach = this.glow.has(pinKey(spot.end)) ? GLOW_REACH : 1;
      const gap = s ? Math.hypot(s.x - x, s.y - y) / reach : Infinity;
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
    if (this.press?.grip || this.press?.buddy) this.controls.enabled = true;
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
      // On the buddy's head or body (the ray is still aimed where `pick` left it).
      buddy:
        pick.kind !== "pin" &&
        this.raycaster.ray.distanceSqToPoint(this.buddy.group.position) < 46 ** 2,
    };
    if (this.press.grip || this.press.buddy) {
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
    const onBuddy =
      under.kind !== "pin" &&
      this.raycaster.ray.distanceSqToPoint(this.buddy.group.position) < 46 ** 2;
    this.canvas.style.cursor = onBuddy
      ? "pointer"
      : under.kind === "pin"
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
    // A tap on the buddy: it waves, and the page may start listening.
    if (press.buddy) {
      this.buddyReact("wave");
      this.opts.onBuddy();
      return;
    }
    if (pick.kind === "pin") this.opts.onPin(pick.spot.end);
    else if (pick.kind === "wire") this.opts.onPick({ kind: "wire", index: pick.index });
    else if (pick.kind === "part") {
      this.opts.onPick({ kind: "component", id: pick.id });
      this.opts.onTap?.(pick.id);
    } else this.opts.onPick(null);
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
