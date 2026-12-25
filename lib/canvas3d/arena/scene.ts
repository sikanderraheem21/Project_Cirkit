// The arena in 3D: the lab's own desk, light and picture pipeline, with a sumo ring or a drone
// on it. The page hands it what the worker says the world looks like (lib/arena/protocol.ts) and
// it shows that, eased between frames so it stays smooth when the two clocks disagree.
// Browser only; loaded with next/dynamic so three.js stays out of first-load JS.
//
// The world is in metres (x and y on the floor, z up for the drone). Here x stays x, the world's
// y goes to -z and height goes to y, at 3780 units to the metre: the lab's own scale. Everything
// sits in one group shrunk by SCALE, so the ring is about as wide as a big circuit and the desk,
// the lamp and the lens the lab was tuned for all fit as they are.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - OrbitControls keeps `target` and the camera's position; moving both by the same amount
//   slides the view without turning it (examples/jsm/controls/OrbitControls.js).
// - Object3D.quaternion is applied before position; setting it leaves `rotation` in step
//   (src/core/Object3D.js).
import {
  Group,
  type Mesh,
  type MeshBasicMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Spherical,
  type Sprite,
  type SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CAGE, CEILING, LEG } from "@/lib/arena/drone";
import type { Machine } from "@/lib/arena/machines";
import type { DroneFrame, SumoFrame } from "@/lib/arena/protocol";
import { RING_R } from "@/lib/arena/sumo";
import { Kit, type LabTheme, MM } from "../kit";
import { pickTier, Pipeline } from "../pipeline";
import { Stage } from "../stage";
import { buildDrone, buildPad, type DroneModel } from "./drone-set";
import {
  buildHalo,
  buildRing,
  buildSpark,
  buildSumoBot,
  RING_TOP,
  type SumoBotModel,
} from "./sumo-set";

export type ArenaOptions = {
  reducedMotion: boolean;
  /** How rich the picture is. "auto" chooses by the device. */
  quality: "high" | "low" | "auto";
};

/** Units to the metre before the shrink, and the shrink itself. */
const M = 1000 * MM;
const SCALE = 0.36;
const FOV = 32;
/** How quickly a model follows a new frame: most of the way in this many seconds. */
const EASE_S = 0.035;
/** A jump this big (metres) is a restart, not a move: go there at once. */
const SNAP = 0.12;
const VIEW: Record<Machine, { target: number; radius: number; phi: number; theta: number }> = {
  sumo: { target: 0.0, radius: 1.12, phi: 0.92, theta: -0.45 },
  // From behind the drone, a little to one side: "forward" on the remote is away from the camera
  // and "right" is right, so the arrow keys match the picture.
  drone: { target: 0.16, radius: 1.05, phi: 1.2, theta: -1.3 },
};

type Set =
  | {
      machine: "sumo";
      bots: [SumoBotModel, SumoBotModel];
      halos: [Mesh, Mesh];
      spark: { sprite: Sprite; material: SpriteMaterial };
      /** Where each robot is drawn now: x, y, heading. */
      at: [number, number, number][];
    }
  | { machine: "drone"; drone: DroneModel; q: Quaternion; p: Vector3 };

export class ArenaScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 10, 12000);
  private controls: OrbitControls;
  private kit: Kit;
  private stage: Stage;
  private pipeline: Pipeline;
  private root = new Group();
  private set: Set | null = null;
  private world: SumoFrame | DroneFrame | null = null;
  private follow = true;
  private raf = 0;
  private last = 0;
  private wanted = true;
  private refining = false;
  private moving = false;
  private disposed = false;
  private trash: { dispose(): void }[] = [];

  constructor(
    private canvas: HTMLCanvasElement,
    private theme: LabTheme,
    private opts: ArenaOptions,
  ) {
    const tier = opts.quality === "auto" ? pickTier() : opts.quality;
    // Throws when the device has no WebGL: the component shows a message instead.
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: tier === "low",
      powerPreference: tier === "high" ? "high-performance" : "low-power",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.4;

    this.kit = new Kit(theme, tier, this.renderer.capabilities.getMaxAnisotropy());
    this.stage = new Stage(this.kit, this.scene, this.renderer);
    this.pipeline = new Pipeline(this.renderer, this.scene, this.camera, tier, this.stage);
    this.root.scale.setScalar(SCALE);
    this.scene.add(this.root);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
    this.controls.enablePan = false;
    this.controls.addEventListener("change", this.requestRender);
  }

  resize(w: number, h: number) {
    if (w < 1 || h < 1) return;
    this.renderer.setSize(w, h, false);
    this.pipeline.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  /** Lay out the ring and two robots, or the pad and the drone. */
  setMachine(machine: Machine) {
    this.clear();
    const { kit, theme, root } = this;
    const unit = M * SCALE;
    if (machine === "sumo") {
      const ring = buildRing(kit);
      const bots: [SumoBotModel, SumoBotModel] = [
        buildSumoBot(kit, theme.lime),
        buildSumoBot(kit, theme.ledOn),
      ];
      const halos: [Mesh, Mesh] = [buildHalo(kit, theme.lime), buildHalo(kit, theme.ledOn)];
      const spark = buildSpark(kit);
      for (const halo of halos) {
        halo.position.y = RING_TOP + 1;
        this.trash.push(halo.material as MeshBasicMaterial);
      }
      this.trash.push(spark.material);
      root.add(ring, bots[0].group, bots[1].group, halos[0], halos[1], spark.sprite);
      this.set = {
        machine,
        bots,
        halos,
        spark,
        at: [
          [-0.09, 0, Math.PI],
          [0.09, 0, 0],
        ],
      };
      const reach = (RING_R + 0.04) * unit;
      this.stage.frame(
        { minX: -reach, minZ: -reach, maxX: reach, maxZ: reach },
        new Vector3(),
        reach,
      );
    } else {
      const drone = buildDrone(kit, theme.lime);
      root.add(buildPad(kit, theme.lime), drone.group);
      this.set = { machine, drone, q: new Quaternion(), p: new Vector3(0, LEG, 0) };
      const reach = CAGE * unit;
      this.stage.frame(
        { minX: -reach, minZ: -reach, maxX: reach, maxZ: reach },
        new Vector3(),
        reach,
        (CEILING + 0.3) * unit,
      );
    }
    this.world = null;
    this.place(1);
    this.renderer.shadowMap.needsUpdate = true;
    this.resetView();
  }

  /** What the world looks like now, from the worker. Null shows the machines at rest. */
  setWorld(world: SumoFrame | DroneFrame | null) {
    this.world = world;
    this.requestRender();
  }

  /** Whether the camera keeps the drone in the middle of the picture. */
  setFollow(on: boolean) {
    this.follow = on;
    this.requestRender();
  }

  zoomBy(factor: number) {
    const { target } = this.controls;
    const s = new Spherical().setFromVector3(this.camera.position.clone().sub(target));
    s.radius = Math.min(
      this.controls.maxDistance,
      Math.max(this.controls.minDistance, s.radius * factor),
    );
    this.camera.position.setFromSpherical(s).add(target);
    this.controls.update();
  }

  resetView() {
    const set = this.set;
    if (!set) return;
    const view = VIEW[set.machine];
    const unit = M * SCALE;
    const target =
      set.machine === "drone" ? this.droneAim(set.p) : new Vector3(0, view.target * unit, 0);
    // A tall, narrow picture (a phone held upright) needs the camera further back.
    const narrow = Math.max(1, 1.15 / this.camera.aspect);
    this.controls.target.copy(target);
    this.camera.position
      .setFromSpherical(new Spherical(view.radius * unit * narrow, view.phi, view.theta))
      .add(target);
    this.controls.minDistance = view.radius * unit * 0.3;
    this.controls.maxDistance = view.radius * unit * 2.6;
    this.controls.update();
    this.requestRender();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.controls.dispose();
    this.clear();
    this.pipeline.dispose();
    this.stage.dispose();
    this.kit.dispose();
    this.renderer.dispose();
    // The same care as the lab's scene (scene.ts): give the context back only once the canvas
    // has left the page, and otherwise leave its upload settings as we found them.
    if (!this.canvas.isConnected) this.renderer.forceContextLoss();
    else {
      const gl = this.renderer.getContext();
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
  }

  /** Where the camera looks to keep the drone in the picture: at it, but never down at the mat. */
  private droneAim(p: Vector3): Vector3 {
    const unit = M * SCALE;
    return new Vector3(p.x * unit, Math.max(p.y, VIEW.drone.target) * unit, p.z * unit);
  }

  private clear() {
    const set = this.set;
    if (set?.machine === "sumo") for (const bot of set.bots) bot.dispose();
    if (set?.machine === "drone") set.drone.dispose();
    for (const thing of this.trash) thing.dispose();
    this.trash = [];
    this.root.clear();
    this.set = null;
  }

  private requestRender = () => {
    this.wanted = true;
    if (!this.raf && !this.disposed) this.raf = requestAnimationFrame(this.render);
  };

  /** Move the models towards the newest frame. `share` is how much of the way to go (0 to 1). */
  private place(share: number, seconds = 0): boolean {
    const set = this.set;
    if (!set) return false;
    let moved = false;
    if (set.machine === "sumo") {
      const frame = this.world?.machine === "sumo" ? this.world : null;
      set.bots.forEach((bot, i) => {
        const at = set.at[i]!;
        const from = frame?.bots[i];
        if (from) {
          const far = Math.hypot(from.x - at[0], from.y - at[1]) > SNAP;
          const k = far ? 1 : share;
          // Turn the short way round.
          const turn = ((from.a - at[2] + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          const before = at[0] + at[1] + at[2];
          at[0] += (from.x - at[0]) * k;
          at[1] += (from.y - at[1]) * k;
          at[2] += turn * k;
          if (Math.abs(at[0] + at[1] + at[2] - before) > 1e-5) moved = true;
          bot.roll(from.left, from.right, seconds);
          if (from.left !== 0 || from.right !== 0) moved = true;
          bot.setLight(from.light);
        }
        // Off the ring: it drops over the edge and tips, then lies flat on the mat.
        const gone = Math.min(1, (from?.out ? from.outFor : 0) / 0.4);
        const group = bot.group;
        group.position.set(at[0] * M, RING_TOP * (1 - gone), -at[1] * M);
        group.rotation.set(0, at[2], Math.sin(gone * Math.PI) * -0.5);
        if (gone > 0 && gone < 1) moved = true;
        const halo = set.halos[i]!;
        halo.position.set(group.position.x, halo.position.y, group.position.z);
        const lit =
          frame && frame.winner === i && frame.phase !== "fight" && frame.phase !== "countdown";
        const material = halo.material as MeshBasicMaterial;
        const glow = lit ? 0.75 : 0;
        if (Math.abs(material.opacity - glow) > 0.01) {
          material.opacity += (glow - material.opacity) * Math.min(1, share * 0.4 + 0.02);
          moved = true;
        }
      });
      // A flash between the robots, as bright as they are pressing.
      const [a, b] = set.at as [[number, number, number], [number, number, number]];
      const { sprite, material } = set.spark;
      sprite.position.set(((a[0] + b[0]) / 2) * M, RING_TOP + 12 * MM, (-(a[1] + b[1]) / 2) * M);
      const flash = frame && frame.phase === "fight" ? Math.min(1, frame.impact / 14) : 0;
      const next = Math.max(flash, material.opacity * 0.86);
      if (Math.abs(next - material.opacity) > 0.005) moved = true;
      material.opacity = next < 0.01 ? 0 : next;
    } else {
      const frame = this.world?.machine === "drone" ? this.world : null;
      const { drone, p, q } = set;
      if (frame) {
        const to = new Vector3(frame.p[0], frame.p[2], -frame.p[1]);
        const turn = new Quaternion(frame.q[1], frame.q[3], -frame.q[2], frame.q[0]);
        const k = to.distanceTo(p) > SNAP * 2 ? 1 : share;
        if (to.distanceToSquared(p) > 1e-10 || Math.abs(q.dot(turn)) < 0.999999) moved = true;
        p.lerp(to, k);
        q.slerp(turn, k);
        drone.spin(frame.thrust, seconds);
        if (frame.thrust.some((t) => t > 0.01)) moved = true;
      }
      drone.group.position.copy(p).multiplyScalar(M);
      drone.group.quaternion.copy(q);
    }
    return moved;
  }

  private render = (now: number) => {
    this.raf = 0;
    if (this.disposed) return;
    const seconds = Math.min(0.1, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    const still = this.opts.reducedMotion;
    const moved = this.place(still ? 1 : 1 - Math.exp(-seconds / EASE_S), seconds);

    // Keep the drone in the middle of the picture: slide the camera along with it.
    const set = this.set;
    let slid = false;
    if (set?.machine === "drone" && this.follow) {
      const gap = this.droneAim(set.p).sub(this.controls.target);
      if (gap.lengthSq() > 0.25) {
        // A frame with no time in it (the first after a rest) still has to get somewhere.
        const slide = gap.multiplyScalar(still ? 1 : Math.min(1, Math.max(seconds, 0.016) * 3));
        this.controls.target.add(slide);
        this.camera.position.add(slide);
        this.camera.updateMatrixWorld();
        slid = true;
      }
    }

    const changed = this.wanted || moved || slid;
    this.wanted = false;
    this.moving = moved;
    if (moved) this.renderer.shadowMap.needsUpdate = true;
    this.refining = this.pipeline.render(changed, this.controls.target, now);
    if (this.moving || this.refining || slid) this.raf = requestAnimationFrame(this.render);
    else this.last = 0;
  };
}
