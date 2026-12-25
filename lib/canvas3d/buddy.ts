// The lab buddy: a small hovering robot that stands for the AI helper in the 3D view. It builds:
// it carries each new part in its beam and lays each new wire (assembly.ts tells it where to
// be). It moves its mouth while the helper is talking, tilts its head while the student speaks,
// scans the circuit while it is tested, and is glad or sorry about the result. Built from plain
// shapes, like every part here: no downloaded model.
//
// It moves only when it has a reason to. At rest it holds one exact pose, so the scene can go
// still and the full picture can refine (scene.ts draws "only when something changes").
//
// three.js 0.187.0, installed source, read 2026-12-25:
// - SphereGeometry(radius, widthSegments, heightSegments, phiStart, phiLength, thetaStart,
//   thetaLength) makes a patch of a sphere. A vertex is at x = -r sin(theta) cos(phi),
//   y = r cos(theta), z = r sin(theta) sin(phi) (src/geometries/SphereGeometry.js), so
//   phi = PI/2 is the front (+z). The visor is such a patch.
// - CapsuleGeometry(radius, height, capSegments, radialSegments): `height` is the middle
//   section only (src/geometries/CapsuleGeometry.js).
// - TorusGeometry(radius, tube, radialSegments, tubularSegments, arc) lies in the XY plane and
//   `arc` = PI gives its upper half (src/geometries/TorusGeometry.js): a smiling eye.
// - CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded)
//   (src/geometries/CylinderGeometry.js): open-ended, it is the beam.
// - A sphere patch's texture runs once across it: u grows with phi (to the viewer's right at the
//   front) and v is 1 at the top (same file, read 2026-12-26), so a picture on the tummy patch is
//   upright and not mirrored.
import {
  AdditiveBlending,
  BufferAttribute,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { type Kit, MM } from "./kit";
import { absMatte } from "./materials";

/** What the helper is doing, as the page knows it. */
export type BuddyMood = {
  talking: boolean;
  listening: boolean;
  working: boolean;
  /** The circuit is being tested: the buddy scans it. */
  testing: boolean;
};
/** A short piece of acting: glad, sorry, or a wave hello. */
export type BuddyAct = "happy" | "sad" | "wave";
/** One picture of a job, from the builder (assembly.ts): be here, look there, hold this. */
export type BuddyDrive = {
  pos: Vector3;
  look: Vector3;
  /** 0 to 1: the arm reaching down to a wire. */
  point: number;
  /** 0 to 1: both arms out, holding the beam. */
  hold: number;
  /** 0 to 1: how bright the beam is, and its size. */
  beam: number;
  beamLength: number;
  beamWidth: number;
};

/** One "buddy millimetre" in canvas units. The buddy is about 68 wide and 140 tall. */
const U = MM;
/** How high its neck floats above the desk. */
const HOVER = 27 * U;
/** It stays with a new part this long after the last change, then goes home. */
const VISIT_MS = 2600;
const ACT_MS: Record<BuddyAct, number> = { happy: 1700, sad: 1900, wave: 1500 };
/** From its middle down to the jet. */
const JET_Y = 16.2 * U;
const AMBER = "#ffb347";
const SHELL = "#f4f3ee";
/** The mark for light surfaces, how many pixels it is drawn at, and how far round the tummy it goes. */
const LOGO = "/brand/mark/light.svg";
const LOGO_PX = 512;
const LOGO_SPAN = 1.5;
const JET = "#7fdcff";

const FRONT = new Vector3(0, 0, 1);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** The shortest way round from one angle to another. */
const turnTo = (from: number, to: number) => {
  const d = ((((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return d;
};

export class Buddy {
  readonly group = new Group();
  private lean = new Group();
  private head = new Group();
  private eyes: Mesh[] = [];
  private eyeTurn: Quaternion[] = [];
  private smiles: Mesh[] = [];
  private mouth: Mesh;
  private arms: Group[];
  private jet: Mesh;
  private beam: Mesh;
  private scanLine: Mesh;
  private beamPaint: MeshBasicMaterial;
  private pool: Mesh;
  private tip: MeshStandardMaterial;
  private face: MeshBasicMaterial;
  private lime: Color;
  private amber = new Color(AMBER);

  private home = new Vector3(0, HOVER, 0);
  private target = new Vector3(0, HOVER, 0);
  private pos = new Vector3(0, HOVER, 0);
  /** What it is looking at, or null to look at the student (the camera). */
  private look: Vector3 | null = null;
  private yaw = 0;
  private visitUntil = 0;
  private mood: BuddyMood = {
    talking: false,
    listening: false,
    working: false,
    testing: false,
  };
  private last = 0;
  /** 0 at rest, 1 when fully awake: scales the bob, so it comes to a true stop. */
  private awake = 0;
  private point = 0;
  private tilt = 0;
  private hold = 0;
  private placed = false;
  /** Where it hovers to show something, where it scans from, and a job's orders for one picture. */
  private spot = new Vector3();
  private scanFrom: Vector3 | null = null;
  private driven: BuddyDrive | null = null;
  private act: { kind: BuddyAct; start: number; at: Vector3 } | null = null;
  private turn = new Quaternion();

  /** `redraw` asks for a new picture: the logo arrives a moment after the buddy is built. */
  constructor(kit: Kit, redraw: () => void = () => {}) {
    this.lime = new Color(kit.theme.lime);
    const shell = kit.phys("buddy:shell", {
      color: SHELL,
      roughness: 0.3,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
    });
    const visor = kit.phys("buddy:visor", {
      color: "#0a0d0c",
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });
    const grey = absMatte(kit, "#7d8480");
    const dark = absMatte(kit);
    // Lights are drawn at their own colour, whatever the lamps do (as the LED's die is).
    this.face = kit.share(
      "buddy:face",
      () => new MeshBasicMaterial({ color: kit.theme.lime, toneMapped: false }),
    );
    this.tip = kit.std("buddy:tip", {
      color: "#20241f",
      emissive: kit.theme.lime,
      emissiveIntensity: 0.6,
      roughness: 0.4,
    });
    const high = kit.tier === "high";
    const ball = (r: number, key = "") =>
      kit.share(
        `buddy:ball:${r}${key}`,
        () => new SphereGeometry(r, high ? 40 : 20, high ? 28 : 14),
      );

    // Head: a slightly squashed ball, with a dark glass visor wrapped round the front.
    const skull = kit.mesh(ball(9 * U), shell);
    const glass = kit.mesh(
      kit.share(
        "buddy:visor-shape",
        () =>
          new SphereGeometry(
            9.14 * U,
            high ? 40 : 20,
            high ? 20 : 10,
            Math.PI / 2 - 1.02,
            2.04,
            Math.PI / 2 - 0.5,
            0.94,
          ),
      ),
      visor,
    );
    glass.castShadow = false;
    const onFace = (yaw: number, pitch: number, r = 9.3 * U) =>
      new Vector3(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch),
      ).multiplyScalar(r);
    const stick = (mesh: Mesh, at: Vector3) => {
      mesh.position.copy(at);
      mesh.quaternion.setFromUnitVectors(FRONT, at.clone().normalize());
      mesh.castShadow = mesh.receiveShadow = false;
      return mesh;
    };
    for (const side of [-1, 1]) {
      const eye = new Mesh(ball(1.45 * U), this.face);
      eye.scale.set(1, 1.35, 0.3);
      this.eyes.push(stick(eye, onFace(side * 0.4, 0.06)));
      this.eyeTurn.push(eye.quaternion.clone());
      // The same eye, glad: an arch. Shown in place of the round one.
      const smile = new Mesh(
        kit.share("buddy:smile", () => new TorusGeometry(1.5 * U, 0.42 * U, 8, 20, Math.PI)),
        this.face,
      );
      smile.scale.z = 0.4;
      smile.visible = false;
      this.smiles.push(stick(smile, onFace(side * 0.4, 0.02)));
    }
    this.mouth = stick(
      new Mesh(kit.box(3.6 * U, 0.6 * U, 0.4 * U, 0.2 * U), this.face),
      onFace(0, -0.27),
    );
    const squash = new Group();
    squash.scale.set(1, 0.9, 0.94);
    squash.add(skull, glass, ...this.eyes, ...this.smiles, this.mouth);
    const ears = [-1, 1].map((side) => {
      const ear = kit.mesh(kit.cyl(2.4 * U, 2.4 * U, 1.5 * U), grey, side * 8.9 * U, 0, 0);
      ear.rotation.z = Math.PI / 2;
      return ear;
    });
    const mast = kit.mesh(kit.cyl(0.32 * U, 0.32 * U, 4.6 * U, 8), grey, 0, 10.2 * U, 0);
    const bulb = kit.mesh(ball(1.05 * U), this.tip, 0, 12.8 * U, 0);
    this.head.add(squash, ...ears, mast, bulb);
    this.head.position.y = 6.5 * U;

    // Body: an egg, a dark collar, two little arms and the jet it hovers on.
    const torso = kit.mesh(ball(6.2 * U), shell, 0, -7.5 * U, 0);
    torso.scale.set(1, 1.12, 0.92);
    const collar = kit.mesh(kit.cyl(3.5 * U, 4 * U, 1.6 * U), dark, 0, -1.4 * U, 0);
    // The Cirkit mark on its tummy: the brand's own drawing (docs/brand.md: never redrawn,
    // stretched or recoloured), on a patch of the egg in the shell's colour, so it reads as
    // printed on the body. The patch is as wide as it is tall along the surface.
    const logo = kit.texture("buddy:logo", LOGO_PX, LOGO_PX, (ctx, w, h) => {
      ctx.fillStyle = SHELL;
      ctx.fillRect(0, 0, w, h);
    });
    const art = new Image();
    art.onload = () => {
      const ctx = (logo.image as HTMLCanvasElement).getContext("2d");
      ctx?.drawImage(art, 0, 0, LOGO_PX, LOGO_PX);
      logo.needsUpdate = true;
      redraw();
    };
    // The file has no size of its own, and some browsers will not paint such a picture on a
    // canvas: give it one.
    void fetch(LOGO)
      .then((reply) => (reply.ok ? reply.text() : Promise.reject(new Error(LOGO))))
      .then((svg) => {
        const sized = svg.replace("<svg ", `<svg width="${LOGO_PX}" height="${LOGO_PX}" `);
        art.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`;
      })
      // No logo is not a reason to lose the buddy: the tummy stays plain.
      .catch(() => undefined);
    const badge = kit.mesh(
      kit.share(
        "buddy:tummy-shape",
        () =>
          new SphereGeometry(
            6.24 * U,
            high ? 24 : 12,
            high ? 20 : 10,
            Math.PI / 2 - LOGO_SPAN / 2,
            LOGO_SPAN,
            Math.PI / 2 + 0.06 - LOGO_SPAN / 1.12 / 2,
            LOGO_SPAN / 1.12,
          ),
      ),
      kit.phys("buddy:tummy", {
        map: logo,
        roughness: 0.3,
        clearcoat: 0.6,
        clearcoatRoughness: 0.25,
      }),
      0,
      -7.5 * U,
      0,
    );
    badge.scale.copy(torso.scale);
    badge.castShadow = false;
    const arms = [-1, 1].map((side) => {
      const shoulder = new Group();
      shoulder.position.set(side * 6.5 * U, -4.6 * U, 0);
      shoulder.rotation.z = side * 0.28;
      const limb = kit.mesh(
        kit.share("buddy:limb", () => new CapsuleGeometry(1.2 * U, 3.6 * U, 6, high ? 16 : 8)),
        shell,
        0,
        -3 * U,
        0,
      );
      shoulder.add(limb, kit.mesh(ball(1.5 * U), dark, 0, -6.2 * U, 0));
      return shoulder;
    });
    // Its right arm (the student's left when it faces them) points; the other one waves.
    this.arms = arms;
    const nozzle = kit.mesh(kit.cyl(2.7 * U, 1.8 * U, 2.2 * U), dark, 0, -15 * U, 0);
    this.jet = new Mesh(
      kit.cyl(1.6 * U, 1.6 * U, 0.3 * U),
      kit.share("buddy:jet", () => new MeshBasicMaterial({ color: JET, toneMapped: false })),
    );
    this.jet.position.y = -16.2 * U;
    this.lean.add(this.head, torso, collar, badge, ...arms, nozzle, this.jet);

    // The jet's light on the desk: it shows where the buddy is above the bench.
    this.pool = new Mesh(
      kit.share("buddy:pool-shape", () => new PlaneGeometry(1, 1)),
      kit.share(
        "buddy:pool",
        () =>
          new MeshBasicMaterial({
            map: kit.glow,
            color: JET,
            blending: AdditiveBlending,
            transparent: true,
            depthWrite: false,
            toneMapped: false,
            opacity: 0.5,
          }),
      ),
    );
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.scale.setScalar(22 * U);

    // The beam it carries parts in, and scans with: a cone of light, bright at the jet.
    this.beamPaint = kit.share(
      "buddy:beam",
      () =>
        new MeshBasicMaterial({
          color: JET,
          vertexColors: true,
          blending: AdditiveBlending,
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
          toneMapped: false,
        }),
    );
    this.beam = new Mesh(
      kit.share("buddy:beam-shape", () => {
        const cone = new CylinderGeometry(0.14, 1, 1, high ? 32 : 16, 1, true).translate(
          0,
          -0.5,
          0,
        );
        const at = cone.getAttribute("position");
        const shade = new Float32Array(at.count * 3);
        for (let i = 0; i < at.count; i++)
          shade.fill(at.getY(i) > -0.5 ? 1 : 0.1, i * 3, i * 3 + 3);
        cone.setAttribute("color", new BufferAttribute(shade, 3));
        return cone;
      }),
      this.beamPaint,
    );
    this.beam.position.y = -JET_Y;
    // Turned about y first, then tipped: the scanning fan lies along the desk's long side.
    this.beam.rotation.order = "YXZ";
    this.beam.visible = false;
    // Where the scanning fan meets the desk: a bright line that sweeps over the circuit.
    this.scanLine = new Mesh(
      kit.share("buddy:pool-shape", () => new PlaneGeometry(1, 1)),
      kit.share(
        "buddy:scan-line",
        () =>
          new MeshBasicMaterial({
            map: kit.glow,
            color: JET,
            blending: AdditiveBlending,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            toneMapped: false,
          }),
      ),
    );
    this.scanLine.rotation.order = "YXZ";
    this.scanLine.rotation.x = -Math.PI / 2;
    this.scanLine.scale.set(330, 22, 1);
    this.scanLine.visible = false;
    this.group.add(this.lean, this.pool, this.beam, this.scanLine);
    this.group.visible = false;
  }

  /** True while it is on its way somewhere or acting: the scene then draws every frame. */
  get flying(): boolean {
    return this.placed && (this.act !== null || this.pos.distanceToSquared(this.target) > 4);
  }

  /** Where it is, without the bobbing. */
  get at(): Vector3 {
    return this.pos;
  }

  /** Where it waits: beside the circuit, out of the way of the parts. */
  setHome(x: number, z: number) {
    this.home.set(x, HOVER, z);
    if (!this.placed) {
      this.pos.copy(this.home);
      this.target.copy(this.home);
    }
    this.placed = true;
    this.group.visible = true;
  }

  /** Where it scans the circuit from while it is tested: above its middle. */
  setScan(at: Vector3) {
    this.scanFrom = at.clone();
  }

  /** Come in from the side, as the 3D view opens. */
  enter() {
    this.pos.copy(this.home).add(new Vector3(-320, 150, -60));
  }

  /** Go and look at a place on the bench: a part that just landed, a wire that was just laid. */
  visit(at: Vector3, now: number, ms = VISIT_MS) {
    this.look = at.clone();
    // Behind it, to one side and a little higher, so the buddy does not hide what it is showing.
    this.spot.set(at.x + 46, HOVER + 14 * U + Math.max(0, at.y - 40), at.z - 60);
    this.visitUntil = now + ms;
    // A job that has just ended hands over to this: its last orders no longer count.
    this.driven = null;
  }

  /** A job's orders for the next picture (assembly.ts). */
  drive(orders: BuddyDrive) {
    this.driven = orders;
  }

  /** Glad, sorry, or a wave hello. */
  react(kind: BuddyAct, now: number) {
    this.act = { kind, start: now, at: this.pos.clone() };
  }

  setMood(mood: BuddyMood) {
    this.mood = mood;
  }

  /**
   * Moves it on. `moving` is false for students who asked for less motion, and while the view
   * waits behind 2D: then it is simply put where it belongs. Answers true while it is in motion.
   */
  tick(now: number, moving: boolean, camera: Vector3): boolean {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const { talking, listening, working, testing } = this.mood;
    const driven = moving ? this.driven : null;
    this.driven = null;
    // With no motion (asked for, or the view is waiting behind 2D) it stays at home.
    if (this.look && (!moving || driven || now > this.visitUntil)) this.look = null;
    if (!moving) this.act = null;
    let act = this.act;
    let acted = act ? (now - act.start) / ACT_MS[act.kind] : 0;
    if (acted >= 1) act = this.act = null;
    if (acted < 0) acted = 0; // asked for a little ahead of time
    const scanning = moving && testing && !driven && !this.look && this.scanFrom !== null;

    if (driven) this.target.copy(driven.pos);
    // Glad or sorry, it stays where it heard the news (over the circuit it has just tested).
    else if (act && act.kind !== "wave") this.target.copy(act.at);
    else if (this.look) this.target.copy(this.spot);
    else if (scanning) this.target.copy(this.scanFrom!);
    else this.target.copy(this.home);

    const busy = talking || listening || working || this.look !== null;
    // Straight above what it is setting down, there is no "towards it": it faces the student.
    const aim = driven ? driven.look : this.look;
    const face = aim && Math.hypot(aim.x - this.pos.x, aim.z - this.pos.z) > 12 ? aim : camera;
    const wantYaw = Math.atan2(face.x - this.pos.x, face.z - this.pos.z);
    const wantPoint = driven ? driven.point : this.look ? 1 : 0;
    const wantHold = driven ? driven.hold : 0;
    const wantTilt = listening ? 1 : 0;
    const before = this.pos.clone();
    let inMotion = false;
    if (moving) {
      const k = 1 - Math.exp(-dt * 5.5);
      const quick = 1 - Math.exp(-dt * 13);
      if (driven) this.pos.copy(driven.pos);
      else this.pos.lerp(this.target, k);
      this.yaw += turnTo(this.yaw, wantYaw) * (driven ? quick : k);
      this.awake += ((busy || driven ? 1 : 0) - this.awake) * k;
      this.point += (wantPoint - this.point) * quick;
      this.hold += (wantHold - this.hold) * quick;
      this.tilt += (wantTilt - this.tilt) * k;
      inMotion =
        busy ||
        driven !== null ||
        act !== null ||
        this.pos.distanceToSquared(this.target) > 0.05 ||
        Math.abs(turnTo(this.yaw, wantYaw)) > 0.01 ||
        this.awake > 0.01 ||
        this.point > 0.01 ||
        this.hold > 0.01 ||
        this.tilt > 0.01;
    }
    if (!inMotion) {
      // The rest pose, exactly: nothing here may drift, or the picture would never settle.
      this.pos.copy(this.target);
      this.yaw = wantYaw;
      this.awake = 0;
      this.point = wantPoint;
      this.hold = wantHold;
      this.tilt = wantTilt;
    }

    // Acting. Glad: a hop and a full turn, arms up. Sorry: the head hangs and shakes.
    const glad = act?.kind === "happy" ? Math.sin(Math.PI * acted) : 0;
    const sorry = act?.kind === "sad" ? Math.sin(Math.PI * Math.min(1, acted * 1.2)) : 0;
    const waving = act?.kind === "wave" ? Math.sin(Math.PI * acted) ** 0.5 : 0;
    const spin = act?.kind === "happy" ? easeInOut(acted) * Math.PI * 2 : 0;

    const bob = moving && !driven ? Math.sin(now / 430) * 1.1 * U * this.awake : 0;
    this.group.position.set(this.pos.x, this.pos.y + bob + glad * 9 * U, this.pos.z);
    this.group.rotation.y = this.yaw + spin;
    // Lean into the flight, and nod along while talking.
    const speed = driven
      ? Math.min(1, before.distanceTo(this.pos) / Math.max(dt, 0.001) / 900)
      : Math.min(1, this.pos.distanceTo(this.target) / 220);
    const nod = moving && talking ? Math.sin(now / 150) * 0.05 : 0;
    this.lean.rotation.x = speed * 0.32;
    this.head.rotation.x = nod - this.point * 0.22 + sorry * 0.3 - glad * 0.15;
    this.head.rotation.y = sorry * Math.sin(acted * Math.PI * 7) * 0.32;
    this.head.rotation.z = this.tilt * 0.2;
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? -1 : 1;
      const up = glad * 2.2 + (i === 1 ? waving * (2.3 + Math.sin(now / 75) * 0.35) : 0);
      arm.rotation.z = side * (0.28 + this.hold * 0.6 + up);
      arm.rotation.x = i === 0 ? -1.25 * this.point : 0;
    });

    // Eyes: round, shut for a blink, arches when glad, slanted when sorry.
    const smiling = glad > 0 || waving > 0;
    const blink = moving && this.awake > 0.5 && now % 3400 < 130;
    this.eyes.forEach((eye, i) => {
      eye.visible = !smiling;
      eye.scale.y = blink ? 0.12 : sorry > 0 ? 1.35 - sorry * 0.6 : 1.35;
      const slant = (i === 0 ? -1 : 1) * sorry * 0.5;
      eye.quaternion.copy(this.eyeTurn[i]!).multiply(this.turn.setFromAxisAngle(FRONT, slant));
    });
    for (const smile of this.smiles) smile.visible = smiling;
    // A mouth that moves is a helper that is talking.
    const open = talking
      ? moving
        ? 1.1 + Math.abs(Math.sin(now / 95)) * (2.2 + Math.sin(now / 240))
        : 2
      : 1 + glad * 1.6;
    this.mouth.scale.set(talking ? 0.8 : 1 - sorry * 0.45, open, 1);

    // The antenna and badge: amber while it works or is sorry, bright lime while it listens.
    const pulse = moving ? 0.5 + 0.5 * Math.sin(now / 210) : 1;
    const amber = (working || sorry > 0) && !listening && glad === 0;
    this.tip.emissive.copy(amber ? this.amber : this.lime);
    this.tip.emissiveIntensity = listening
      ? 2.2 + pulse
      : glad > 0
        ? 1.5 + glad * 2
        : working
          ? 1.2 + pulse
          : talking
            ? 1.4
            : 0.6;

    // The beam: a cone round the part it carries, or a flat fan sweeping the circuit in a test.
    const reach = this.group.position.y - JET_Y - 1;
    this.beam.visible = (driven !== null && driven.beam > 0.01) || scanning;
    this.scanLine.visible = scanning;
    if (driven && this.beam.visible) {
      this.beam.rotation.set(0, 0, 0);
      this.beam.scale.set(driven.beamWidth, driven.beamLength, driven.beamWidth);
      this.beamPaint.opacity = driven.beam * (0.3 + 0.05 * Math.sin(now / 45));
    } else if (scanning) {
      const there = Math.max(0, 1 - this.pos.distanceTo(this.target) / 60);
      const sweep = Math.sin(now / 400) * 0.5;
      // The buddy looks at the student, but the fan keeps to the desk: undo the buddy's turn.
      const undo = -this.group.rotation.y;
      this.beam.rotation.set(sweep, undo, 0);
      this.beam.scale.set(170, reach / Math.cos(sweep), 5);
      this.beamPaint.opacity = 0.36 * there;
      // Tipped by `sweep` about x, straight down becomes (0, -cos, -sin): that far along z.
      const far = -reach * Math.tan(sweep);
      this.scanLine.rotation.y = undo;
      this.scanLine.position.set(
        far * Math.sin(undo),
        2.5 - this.group.position.y,
        far * Math.cos(undo),
      );
      (this.scanLine.material as MeshBasicMaterial).opacity = there;
    }

    // The glow on the desk stays on the desk, under the jet.
    this.pool.position.y = 1.2 - this.group.position.y;
    this.jet.scale.setScalar(1 + (moving ? 0.08 * Math.sin(now / 60) * this.awake : 0));
    return inMotion || scanning;
  }
}
