// Runs the arena: the students' real programs on simulated Unos, in step with the world their
// machines move in. One millisecond of each chip, then one millisecond of the world, and again.
// Environment-free: the worker gives it postMessage and a clock; tests drive it directly.
import { UnoSimulator } from "@/lib/sim/core";
import { attachUltrasonic } from "@/lib/sim/devices/hc-sr04";
import { Mpu6050 } from "@/lib/sim/devices/mpu6050";
import { DroneWorld } from "./drone";
import { STICKS_HOME, type Machine, type Sticks } from "./machines";
import type { ArenaFrame, DroneFrame, FromArena, SumoFrame, ToArena } from "./protocol";
import { SumoWorld, type SumoRules } from "./sumo";
import { DRONE_KIT, SUMO_KIT, type DroneWiring, type SumoWiring, type WheelWiring } from "./wiring";

/** About 60 pictures a second. */
export const FRAME_MS = 16;
const STEP_MS = 1;
const STEP_S = STEP_MS / 1000;
/** Never try to catch up more than this much simulated time in one frame (after a stall). */
const MAX_CATCH_UP_MS = 60;
/** Share of each frame we may spend simulating, so the worker can still read messages. */
const BUSY_SHARE = 0.92;

/** The Uno's own "L" light. */
const BOARD_LIGHT = "D13";

/** A sumo match: two chips and the ring. Each robot is driven through its own wiring. */
export class SumoMatch {
  readonly world: SumoWorld;
  sims: [UnoSimulator, UnoSimulator];
  private starts = 0;

  constructor(
    private readonly hex: [string, string],
    seed: number,
    /** The student's robot as wired in the lab; the rival is always the finished kit. */
    private readonly wiring: [SumoWiring, SumoWiring] = [SUMO_KIT, SUMO_KIT],
    rules: SumoRules = {},
  ) {
    this.world = new SumoWorld(seed, rules);
    this.sims = [this.boot(0), this.boot(1)];
  }

  private boot(i: 0 | 1): UnoSimulator {
    const sim = new UnoSimulator(this.hex[i]);
    const { eyesTrig, eyesEcho } = this.wiring[i];
    if (eyesTrig && eyesEcho) attachUltrasonic(sim, eyesTrig, eyesEcho, () => this.world.eyes(i));
    return sim;
  }

  step(): void {
    const { world, sims } = this;
    // A new round: both robots are switched off and on again, as on a real ring.
    if (world.starts !== this.starts) {
      this.starts = world.starts;
      this.sims = [this.boot(0), this.boot(1)];
    }
    const motors = sims.map((sim, n) => {
      const i = n as 0 | 1;
      const w = this.wiring[i];
      // Read both sensors even when one is not wired: the readings share the match's dice.
      const lines = [world.line(i, 0), world.line(i, 1)] as const;
      if (w.lineLeft) sim.setAnalog(w.lineLeft, lines[0]);
      if (w.lineRight) sim.setAnalog(w.lineRight, lines[1]);
      sim.runFor(STEP_MS);
      const high = (pin: string | null) => (pin && sim.pinLevel(pin) === "HIGH" ? 1 : 0);
      const wheel = (m: WheelWiring) =>
        m.speed ? (high(m.fwd) - high(m.back)) * sim.pwm(m.speed) : 0;
      return { left: wheel(w.left), right: wheel(w.right) };
    });
    world.step(STEP_S, [motors[0]!, motors[1]!]);
  }

  get done(): boolean {
    return this.world.phase === "over";
  }

  frame(): SumoFrame {
    const { world, sims } = this;
    const bot = (i: 0 | 1) => {
      const b = world.bots[i];
      return {
        x: b.x,
        y: b.y,
        a: b.a,
        left: b.left,
        right: b.right,
        out: b.out,
        outFor: b.outFor,
        sees: world.eyes(i),
        edge: [world.overWhite(i, 0), world.overWhite(i, 1)] as [boolean, boolean],
        light: sims[i].duty(BOARD_LIGHT),
      };
    };
    return {
      machine: "sumo",
      bots: [bot(0), bot(1)],
      phase: world.phase,
      countdown: world.countdown,
      round: world.round,
      score: [world.score[0], world.score[1]],
      winner: world.winner,
      clock: world.clock,
      impact: world.impact,
    };
  }
}

/** A test flight goes on this long after a crash, so the student sees how it ended. */
const CRASH_WATCH_S = 2;

/** A flight: one chip, its motion and height sensors, the remote control and the air. */
export class Flight {
  readonly world: DroneWorld;
  readonly sim: UnoSimulator;
  private readonly motion = new Mpu6050();
  private sticks: Sticks = STICKS_HOME;
  private airtime = 0;

  private elapsed = 0;
  private crashedFor = 0;

  /**
   * `wiring` is the drone as wired in the lab. `limitS` makes it a test flight: it ends after
   * that many seconds, or a moment after a crash.
   */
  constructor(
    hex: string,
    seed: number,
    private readonly wiring: DroneWiring = DRONE_KIT,
    private readonly limitS?: number,
  ) {
    this.world = new DroneWorld(seed);
    this.sim = new UnoSimulator(hex);
    if (wiring.motion) this.sim.attachI2c(this.motion);
    if (wiring.heightTrig && wiring.heightEcho)
      attachUltrasonic(this.sim, wiring.heightTrig, wiring.heightEcho, () => this.world.sonar);
    this.setSticks(this.sticks);
  }

  /** A stick that is not wired reads 0, as analogRead does on a pin nothing drives here. */
  setSticks(sticks: Sticks): void {
    this.sticks = sticks;
    const w = this.wiring;
    if (w.stickHeight) this.sim.setAnalog(w.stickHeight, sticks.height);
    if (w.stickRoll) this.sim.setAnalog(w.stickRoll, sticks.roll);
    if (w.stickPitch) this.sim.setAnalog(w.stickPitch, sticks.pitch);
    if (w.stickTurn) this.sim.setAnalog(w.stickTurn, sticks.turn);
  }

  step(): void {
    const { world, sim, motion } = this;
    motion.accel = world.accel;
    motion.gyro = world.gyro;
    sim.runFor(STEP_MS);
    world.step(
      STEP_S,
      this.wiring.motors.map((pin) => (pin ? sim.pwm(pin) : 0)),
    );
    if (world.crashed || world.p[2] < 0.06) this.airtime = 0;
    else this.airtime += STEP_S;
    this.elapsed += STEP_S;
    if (world.crashed) this.crashedFor += STEP_S;
  }

  get done(): boolean {
    return (
      this.limitS !== undefined && (this.elapsed >= this.limitS || this.crashedFor > CRASH_WATCH_S)
    );
  }

  frame(): DroneFrame {
    const { world } = this;
    return {
      machine: "drone",
      p: [world.p[0], world.p[1], world.p[2]],
      q: [world.q[0], world.q[1], world.q[2], world.q[3]],
      thrust: [world.thrust[0], world.thrust[1], world.thrust[2], world.thrust[3]],
      tilt: (world.tilt * 180) / Math.PI,
      crashed: world.crashed,
      wind: [world.wind[0], world.wind[1]],
      airtime: this.airtime,
      over: this.done,
    };
  }
}

export class ArenaRunner {
  private run: SumoMatch | Flight | null = null;
  private loaded: {
    machine: Machine;
    hex: string[];
    seed: number;
    wiring?: SumoWiring;
    rules?: SumoRules;
    drone?: DroneWiring;
    limitS?: number;
  } | null = null;
  private runId = 0;
  private running = false;
  private lastTick = 0;
  private speedPct = 0;
  private timeMs = 0;
  private serial: string[] = [];
  private sticks: Sticks = STICKS_HOME;
  private wind: [number, number] = [0, 0];

  constructor(
    private readonly post: (msg: FromArena) => void,
    private readonly now: () => number,
  ) {}

  handle(msg: ToArena): void {
    try {
      switch (msg.type) {
        case "load":
          this.loaded = {
            machine: msg.machine,
            hex: msg.hex,
            seed: msg.seed,
            wiring: msg.wiring,
            rules: msg.rules,
            drone: msg.drone,
            limitS: msg.limitS,
          };
          this.runId = msg.run;
          this.boot();
          break;
        case "start":
          if (!this.run) throw new Error("No program loaded.");
          this.running = true;
          this.lastTick = this.now();
          break;
        case "pause":
          this.running = false;
          this.speedPct = 0;
          break;
        case "sticks":
          this.sticks = msg.sticks;
          if (this.run instanceof Flight) this.run.setSticks(msg.sticks);
          return;
        case "wind":
          this.wind = [msg.x, msg.y];
          if (this.run instanceof Flight) this.run.world.wind = this.wind;
          return;
        case "gust":
          if (this.run instanceof Flight) this.run.world.blow();
          return;
      }
      this.postFrame();
    } catch (err) {
      this.running = false;
      this.post({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
  }

  /** Called every FRAME_MS by the worker's timer. */
  tick(): void {
    const run = this.run;
    if (!this.running || !run) return;
    const start = this.now();
    const realMs = Math.min(start - this.lastTick, MAX_CATCH_UP_MS);
    this.lastTick = start;
    const budget = FRAME_MS * BUSY_SHARE;
    let simulated = 0;
    try {
      while (simulated < realMs && this.now() - start < budget && !run.done) {
        run.step();
        simulated += STEP_MS;
      }
    } catch (err) {
      this.running = false;
      this.post({ type: "error", message: err instanceof Error ? err.message : String(err) });
      return;
    }
    this.timeMs += simulated;
    if (run.done) this.running = false;
    const pct = realMs > 0 ? (simulated / realMs) * 100 : 100;
    // Smooth it so the number on screen doesn't jitter.
    this.speedPct = this.speedPct === 0 ? pct : this.speedPct * 0.8 + pct * 0.2;
    this.postFrame();
  }

  private boot(): void {
    const loaded = this.loaded;
    if (!loaded) throw new Error("No program loaded.");
    const { machine, hex, seed, wiring, rules, drone, limitS } = loaded;
    this.serial = machine === "sumo" ? ["", ""] : [""];
    if (machine === "sumo") {
      if (!hex[0] || !hex[1]) throw new Error("A sumo match needs two programs.");
      const match = new SumoMatch([hex[0], hex[1]], seed, [wiring ?? SUMO_KIT, SUMO_KIT], rules);
      this.run = match;
    } else {
      if (!hex[0]) throw new Error("The drone needs a program.");
      const flight = new Flight(hex[0], seed, drone, limitS);
      flight.setSticks(this.sticks);
      flight.world.wind = this.wind;
      this.run = flight;
    }
    this.running = false;
    this.speedPct = 0;
    this.timeMs = 0;
  }

  private collectSerial(): string[] {
    const run = this.run;
    const sims = run instanceof SumoMatch ? run.sims : run ? [run.sim] : [];
    return sims.map((sim, i) => {
      const all = sim.serial;
      const seen = this.serial[i] ?? "";
      // A restarted chip starts printing from nothing again.
      const fresh = all.startsWith(seen) ? all.slice(seen.length) : all;
      this.serial[i] = all;
      return fresh;
    });
  }

  private postFrame(): void {
    const frame: ArenaFrame = {
      type: "frame",
      run: this.runId,
      running: this.running,
      timeMs: this.timeMs,
      speedPct: Math.round(this.speedPct),
      serial: this.collectSerial(),
      world: this.run ? this.run.frame() : null,
    };
    this.post(frame);
  }
}
