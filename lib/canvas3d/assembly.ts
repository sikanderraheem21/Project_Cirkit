// The buddy does the building. A new part is not dropped from the sky: the buddy carries it
// over in its beam and sets it down. A new wire does not draw itself: the buddy plugs in one
// end, flies along the path and plugs in the other. Changes wait their turn in a queue, and the
// buddy hurries when the queue grows, so it never falls far behind the AI or the student. The
// student's building speed (the pace meter) slows all of it down.
//
// The scene owns the parts and the wires. It hands each one over here while it waits or is
// being built (`setPart`, `setWire`), and this file only ever moves, shows and hides them.
import { type BufferGeometry, type Curve, type Object3D, Vector3 } from "three";
import type { Buddy } from "./buddy";
import type { Fx } from "./fx";
import { MM } from "./kit";
import { growWire } from "./wires";

/** A part on its way: its model, where its corner goes on the desk, and its size. */
export type PartHandle = { group: Object3D; at: Vector3; w: number; h: number; d: number };
/** A wire on its way: its path, its tube and the plug at each end. */
export type WireHandle = {
  curve: Curve<Vector3>;
  geometry: BufferGeometry;
  plugs: [Object3D, Object3D];
};

type Job = {
  kind: "part" | "wire";
  id: string;
  /** Its own time in ms; runs faster when more jobs are waiting. */
  clock: number;
  /** Where the buddy was when it took the job: null until then. */
  from: Vector3 | null;
  flyMs: number;
  layMs: number;
  /** Part: 1 once it stands on the desk. Wire: 1 once the first plug is in. */
  step: number;
  /** How much of a wire is laid, 0 to 1. */
  laid: number;
};

/** From the buddy's middle down to its jet, and from the jet to what hangs in the beam. */
const JET = 16.2 * MM;
const GAP = 13;
/** A carried part clears the Uno's headers by this much. */
const CLEAR = 62;
const POP_MS = 210;
const LOWER_MS = 290;
const LET_GO_MS = 180;
const LINGER_MS = 1300;
const MOST_HASTE = 3.2;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Overshoots a little before it settles: a part popping into the beam. */
const pop = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const flat = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

export class Assembly {
  private jobs: Job[] = [];
  private parts = new Map<string, PartHandle>();
  private wires = new Map<string, WireHandle>();
  private last = 0;
  private pos = new Vector3();
  private look = new Vector3();
  /** The student's building speed: 1 is the buddy's full speed, less is slower. */
  pace = 1;

  constructor(
    private buddy: Buddy,
    private fx: Fx,
  ) {}

  get busy(): boolean {
    return this.jobs.length > 0;
  }

  /** How many jobs are waiting or being done. */
  get left(): number {
    return this.jobs.length;
  }

  has(kind: Job["kind"], id: string): boolean {
    return this.jobs.some((j) => j.kind === kind && j.id === id);
  }

  add(kind: Job["kind"], id: string) {
    if (this.has(kind, id)) return;
    this.jobs.push({ kind, id, clock: 0, from: null, flyMs: 0, layMs: 0, step: 0, laid: 0 });
  }

  /** The scene's newest model and place for a part that has a job. Hidden until its turn. */
  setPart(id: string, handle: PartHandle) {
    this.parts.set(id, handle);
    const job = this.jobs.find((j) => j.kind === "part" && j.id === id);
    if (job && !job.from) handle.group.visible = false;
  }

  /** The scene's newest tube and plugs for a wire that has a job (it lays wires again often). */
  setWire(key: string, handle: WireHandle) {
    this.wires.set(key, handle);
    const job = this.jobs.find((j) => j.kind === "wire" && j.id === key);
    if (job) this.showWire(job, handle);
  }

  private showWire(job: Job, wire: WireHandle) {
    wire.plugs[0].visible = job.step >= 1;
    wire.plugs[1].visible = job.laid >= 1;
    growWire(wire.geometry, job.laid);
  }

  /** A part or a wire went away before the buddy got to it. */
  drop(kind: Job["kind"], id: string) {
    const at = this.jobs.findIndex((j) => j.kind === kind && j.id === id);
    if (at < 0) return;
    this.jobs.splice(at, 1);
    (kind === "part" ? this.parts : this.wires).delete(id);
    if (at === 0) this.fx.tip(null);
  }

  /** Forget the wire jobs whose wire is no longer in the circuit. */
  keepWires(keys: Set<string>) {
    for (const job of [...this.jobs]) {
      if (job.kind === "wire" && !keys.has(job.id)) this.drop("wire", job.id);
    }
  }

  /** Everything in its place at once: the view went behind 2D, or motion was switched off. */
  finish() {
    for (const job of this.jobs) {
      if (job.kind === "part") {
        const part = this.parts.get(job.id);
        if (part) this.stand(part);
      } else {
        const wire = this.wires.get(job.id);
        job.step = job.laid = 1;
        if (wire) this.showWire(job, wire);
      }
    }
    this.jobs = [];
    this.parts.clear();
    this.wires.clear();
    this.fx.tip(null);
  }

  private stand(part: PartHandle) {
    part.group.visible = true;
    part.group.scale.setScalar(1);
    part.group.position.copy(part.at);
  }

  /**
   * Moves the job at the front on, and the buddy with it. Answers true while there is work, so
   * the scene keeps drawing. With `moving` false everything is simply finished.
   */
  tick(now: number, moving: boolean): boolean {
    if (this.jobs.length === 0) return false;
    if (!moving) {
      this.finish();
      return true;
    }
    const dt = clamp(now - this.last, 0, 50);
    this.last = now;
    const job = this.jobs[0]!;
    job.clock += dt * this.pace * Math.min(MOST_HASTE, 1 + 0.5 * (this.jobs.length - 1));
    const spot = job.kind === "part" ? this.carry(job, now) : this.lay(job, now);
    if (spot) {
      this.jobs.shift();
      (job.kind === "part" ? this.parts : this.wires).delete(job.id);
      // After the last one it stays a moment and shows what it made, then goes home.
      if (this.jobs.length === 0) {
        this.fx.tip(null);
        this.buddy.visit(spot, now, LINGER_MS);
      }
    }
    return true;
  }

  /** One picture of carrying a part. Answers where it stands once the job is done. */
  private carry(job: Job, now: number): Vector3 | null {
    const part = this.parts.get(job.id);
    if (!part) return this.buddy.at.clone();
    const { w, h, d, at, group } = part;
    const centre = new Vector3(at.x + w / 2, 0, at.z + d / 2);
    const carryY = CLEAR + h + GAP + JET;
    const setY = h + GAP + JET;
    if (!job.from) {
      job.from = this.buddy.at.clone();
      job.flyMs = clamp(flat(job.from, centre) * 1.25, 340, 700);
    }
    const { from, flyMs, clock } = job;
    const pos = this.pos;
    let size = 1;
    let beam = 1;
    let hold = 1;
    if (clock < flyMs) {
      // Up and over, with the part popping into the beam on the way.
      const e = easeInOut(clock / flyMs);
      const rise = easeOut(Math.min(1, clock / (flyMs * 0.4)));
      pos.set(
        from.x + (centre.x - from.x) * e,
        from.y + (carryY - from.y) * rise + Math.sin(Math.PI * e) * 12,
        from.z + (centre.z - from.z) * e,
      );
      size = pop(Math.min(1, clock / POP_MS));
      beam = Math.min(1, clock / 120);
    } else if (clock < flyMs + LOWER_MS) {
      const e = easeInOut((clock - flyMs) / LOWER_MS);
      pos.set(centre.x, carryY + (setY - carryY) * e, centre.z);
    } else {
      // It stands. Let go, and lift away from it.
      if (job.step === 0) {
        job.step = 1;
        this.stand(part);
        this.fx.ring(centre, now, clamp(Math.max(w, d) * 0.7, 30, 85));
      }
      const e = Math.min(1, (clock - flyMs - LOWER_MS) / LET_GO_MS);
      pos.set(centre.x, setY + 30 * easeOut(e), centre.z);
      beam = hold = 1 - e;
      if (e >= 1) return centre.setY(h);
    }
    if (job.step === 0) {
      // The part hangs by the middle of its top, and never dips into the desk.
      const top = pos.y - JET - GAP;
      group.visible = true;
      group.scale.setScalar(size);
      group.position.set(
        pos.x - (w / 2) * size,
        Math.max(0, top - h * size),
        pos.z - (d / 2) * size,
      );
    }
    this.buddy.drive({
      pos,
      look: centre,
      point: 0,
      hold,
      beam,
      beamLength: Math.max(4, Math.min(pos.y - JET - 1, GAP + h * size + 3)),
      beamWidth: clamp(Math.max(w, d) * 0.5 + 6, 14, 56),
    });
    return null;
  }

  /** One picture of laying a wire. Answers where it ends once the job is done. */
  private lay(job: Job, now: number): Vector3 | null {
    const wire = this.wires.get(job.id);
    if (!wire) return this.buddy.at.clone();
    const { curve } = wire;
    // The buddy works from behind the wire and a little to one side, so the student sees it.
    const over = (p: Vector3) => this.pos.set(p.x + 12, p.y + JET + 30, p.z - 22);
    const start = curve.getPointAt(0);
    if (!job.from) {
      job.from = this.buddy.at.clone();
      job.flyMs = clamp(job.from.distanceTo(over(start)) * 1.1, 170, 470);
      job.layMs = clamp(curve.getLength() * 1.5, 300, 720);
    }
    const { from, flyMs, layMs, clock } = job;
    const tip = this.look.copy(start);
    let done = false;
    if (clock < flyMs) {
      const e = easeInOut(clock / flyMs);
      over(start).lerpVectors(from, this.pos.clone(), e);
      this.pos.y += Math.sin(Math.PI * e) * 8;
    } else {
      if (job.step === 0) {
        job.step = 1;
        this.fx.spark(start, now);
      }
      const e = clamp((clock - flyMs) / layMs, 0, 1);
      job.laid = e >= 1 ? 1 : easeInOut(e);
      curve.getPointAt(job.laid, tip);
      over(tip);
      done = e >= 1;
      if (done) this.fx.spark(tip, now);
      else this.fx.tip(tip, now);
    }
    this.showWire(job, wire);
    this.buddy.drive({
      pos: this.pos,
      look: tip,
      point: 1,
      hold: 0,
      beam: 0,
      beamLength: 0,
      beamWidth: 0,
    });
    return done ? tip.clone() : null;
  }
}
