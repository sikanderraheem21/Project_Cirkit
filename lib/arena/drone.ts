// A small four-motor drone as one rigid body: four thrusts, gravity, a little drag, the wind,
// and legs that can land or crash. Environment-free, like lib/arena/sumo.ts.
//
// The drone's own axes: x forward, y left, z up. Motors in the order front-left, front-right,
// back-right, back-left. The same order everywhere (machines.ts, the 3D model).
// shortcut: toy physics tuned by eye. Thrust follows motor power in a straight line with a short
// lag, the frame never bends, the air is one number. It shows whether a flight program balances;
// it does not predict a real drone. Use a measured model before trusting any tuning numbers.
import { seeded } from "./random";

const G = 9.81;
const MASS = 0.25;
/** Each motor at full power, newtons: all four lift twice the drone's weight. */
const MAX_THRUST = 1.25;
/** How long a motor takes to follow a new power, seconds. */
const MOTOR_LAG = 0.04;
/** A motor's distance from the middle, forward and sideways (metres). */
export const ARM = 0.085;
const INERTIA = [1.2e-3, 1.2e-3, 2.2e-3] as const;
/** Twist from a spinning propeller, metres of arm per newton of thrust. */
const TWIST = 0.012;
// More than a real drone this size has: it stops soon after the stick is let go, so a first-time
// pilot can keep it over the mat.
const AIR_DRAG = 0.45;
const SPIN_DRAG = 0.0016;
/** The legs reach this far below the middle, and the motors' tops this far above. */
export const LEG = 0.035;
const TOP = 0.025;
const GROUND_K = 2600;
const GROUND_C = 16;
const GROUND_MU = 0.7;
/** Hitting the ground faster than this breaks something. */
const CRASH_SPEED = 2.6;
/** A net round the flying space: the drone is pushed back gently past this (metres). */
export const CAGE = 1.0;
export const CEILING = 1.2;
/** The height sensor sees the ground from this far, and only when it points roughly down. */
const SONAR_MAX = 2.5;
const SONAR_TILT = 0.6;

type V3 = [number, number, number];

const MOTOR_AT: readonly [number, number][] = [
  [ARM, ARM],
  [ARM, -ARM],
  [-ARM, -ARM],
  [-ARM, ARM],
];
/** Which way each propeller's twist turns the drone about z. */
const MOTOR_TWIST = [1, -1, 1, -1] as const;

/** Places that can touch the ground: the four feet, then the four motor tops. */
const TOUCH: readonly V3[] = [
  ...MOTOR_AT.map(([x, y]): V3 => [x, y, -LEG]),
  ...MOTOR_AT.map(([x, y]): V3 => [x, y, TOP]),
];

export class DroneWorld {
  /** Where the middle of the drone is (metres; z is height) and how fast it moves. */
  p: V3 = [0, 0, LEG];
  v: V3 = [0, 0, 0];
  /** Which way it is turned: a quaternion, w first. */
  q: [number, number, number, number] = [1, 0, 0, 0];
  /** How fast it turns about its own x, y and z (radians a second). */
  w: V3 = [0, 0, 0];
  /** What each motor is giving right now, 0 to 1. */
  thrust: [number, number, number, number] = [0, 0, 0, 0];
  /** The steady wind, metres a second along x and y. */
  wind: [number, number] = [0, 0];
  crashed = false;
  /** Seconds since it started. */
  clock = 0;
  /** What the motion sensor feels: acceleration in g and turning in degrees a second. */
  accel: V3 = [0, 0, 1];
  gyro: V3 = [0, 0, 0];
  private gust: V3 = [0, 0, 0];
  private gustLeft = 0;
  private random: () => number;

  constructor(seed = 1) {
    this.random = seeded(seed);
  }

  /** A sudden push of wind from the side for a moment. */
  blow(strength = 1.6) {
    const way = this.random() * Math.PI * 2;
    this.gust = [Math.cos(way) * strength, Math.sin(way) * strength, 0];
    this.gustLeft = 0.5;
    // It also catches one side first and tips the drone: the program has to level it again.
    this.w[0] += Math.sin(way) * 2.5;
    this.w[1] -= Math.cos(way) * 2.5;
  }

  /** How far the drone leans from level, in radians. */
  get tilt(): number {
    const [qw, qx, qy, qz] = this.q;
    void qw;
    void qz;
    return Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (qx * qx + qy * qy))));
  }

  /** What the height sensor under the drone measures, in metres, or null when it sees nothing. */
  get sonar(): number | null {
    const tilt = this.tilt;
    if (tilt > SONAR_TILT) return null;
    const d = (this.p[2] - LEG * 0.4) / Math.cos(tilt);
    return d > SONAR_MAX ? null : Math.max(0.02, d);
  }

  /** `power` is each motor's power, 0 to 1. */
  step(dt: number, power: readonly number[]): void {
    this.clock += dt;
    const { p, v, w, thrust } = this;
    const r = rotation(this.q);

    let lift = 0;
    const torque: V3 = [0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const want = this.crashed ? 0 : Math.max(0, Math.min(1, power[i] ?? 0));
      thrust[i] = thrust[i]! + (want - thrust[i]!) * Math.min(1, dt / MOTOR_LAG);
      const t = thrust[i]! * MAX_THRUST;
      const [mx, my] = MOTOR_AT[i]!;
      lift += t;
      torque[0] += my * t;
      torque[1] -= mx * t;
      torque[2] += MOTOR_TWIST[i]! * TWIST * t;
    }

    // Everything that pushes on the drone except gravity, in the world's axes.
    const air: V3 = [this.wind[0], this.wind[1], 0];
    if (this.gustLeft > 0) {
      this.gustLeft -= dt;
      air[0] += this.gust[0];
      air[1] += this.gust[1];
    }
    const push: V3 = [
      r[2]! * lift + AIR_DRAG * (air[0] - v[0]),
      r[5]! * lift + AIR_DRAG * (air[1] - v[1]),
      r[8]! * lift + AIR_DRAG * (air[2] - v[2]),
    ];
    // The net: a soft push back towards the middle.
    for (const axis of [0, 1] as const) {
      const over = Math.abs(p[axis]) - CAGE;
      if (over > 0) push[axis] -= Math.sign(p[axis]) * (over * 30 + 0.3) * MASS;
    }
    if (p[2] > CEILING) push[2] -= (p[2] - CEILING) * 30 * MASS;

    for (let i = 0; i < TOUCH.length; i++) {
      const b = TOUCH[i]!;
      const arm = apply(r, b);
      const z = p[2] + arm[2];
      if (z >= 0) continue;
      // How fast this spot moves: the drone's speed plus its turning.
      const spin = apply(r, cross(w, b));
      const speed: V3 = [v[0] + spin[0], v[1] + spin[1], v[2] + spin[2]];
      if (!this.crashed && (i >= 4 || -speed[2] > CRASH_SPEED)) this.crashed = true;
      const up = Math.max(0, GROUND_K * -z - GROUND_C * speed[2]);
      const slide = Math.hypot(speed[0], speed[1]);
      const rub = (GROUND_MU * up) / (slide + 0.05);
      const f: V3 = [-rub * speed[0], -rub * speed[1], up];
      push[0] += f[0];
      push[1] += f[1];
      push[2] += f[2];
      const turn = cross(b, unapply(r, f));
      torque[0] += turn[0];
      torque[1] += turn[1];
      torque[2] += turn[2];
    }

    // The motion sensor feels every push but gravity, in the drone's own axes.
    const felt = unapply(r, push);
    const shake = () => (this.random() - 0.5) * 2;
    this.accel = [
      felt[0] / MASS / G + shake() * 0.015,
      felt[1] / MASS / G + shake() * 0.015,
      felt[2] / MASS / G + shake() * 0.015,
    ];
    const DEG = 180 / Math.PI;
    this.gyro = [
      w[0] * DEG + shake() * 0.4,
      w[1] * DEG + shake() * 0.4,
      w[2] * DEG + shake() * 0.4,
    ];

    v[0] += (push[0] / MASS) * dt;
    v[1] += (push[1] / MASS) * dt;
    v[2] += (push[2] / MASS - G) * dt;
    p[0] += v[0] * dt;
    p[1] += v[1] * dt;
    p[2] += v[2] * dt;

    const [ix, iy, iz] = INERTIA;
    const wx = w[0];
    const wy = w[1];
    const wz = w[2];
    w[0] += ((torque[0] - (iz - iy) * wy * wz - SPIN_DRAG * wx) / ix) * dt;
    w[1] += ((torque[1] - (ix - iz) * wz * wx - SPIN_DRAG * wy) / iy) * dt;
    w[2] += ((torque[2] - (iy - ix) * wx * wy - SPIN_DRAG * wz) / iz) * dt;

    // Turn by w for dt: q' = q + ½ q ⊗ (0, w) dt, then back to length 1.
    const [qw, qx, qy, qz] = this.q;
    const h = dt / 2;
    const nw = qw + (-qx * w[0] - qy * w[1] - qz * w[2]) * h;
    const nx = qx + (qw * w[0] + qy * w[2] - qz * w[1]) * h;
    const ny = qy + (qw * w[1] + qz * w[0] - qx * w[2]) * h;
    const nz = qz + (qw * w[2] + qx * w[1] - qy * w[0]) * h;
    const n = Math.hypot(nw, nx, ny, nz) || 1;
    this.q = [nw / n, nx / n, ny / n, nz / n];
  }
}

/** The quaternion as a 3 × 3 matrix, row by row: turns the drone's axes into the world's. */
function rotation([w, x, y, z]: readonly number[]): number[] {
  const [qw, qx, qy, qz] = [w!, x!, y!, z!];
  return [
    1 - 2 * (qy * qy + qz * qz),
    2 * (qx * qy - qw * qz),
    2 * (qx * qz + qw * qy),
    2 * (qx * qy + qw * qz),
    1 - 2 * (qx * qx + qz * qz),
    2 * (qy * qz - qw * qx),
    2 * (qx * qz - qw * qy),
    2 * (qy * qz + qw * qx),
    1 - 2 * (qx * qx + qy * qy),
  ];
}

const apply = (r: number[], a: readonly number[]): V3 => [
  r[0]! * a[0]! + r[1]! * a[1]! + r[2]! * a[2]!,
  r[3]! * a[0]! + r[4]! * a[1]! + r[5]! * a[2]!,
  r[6]! * a[0]! + r[7]! * a[1]! + r[8]! * a[2]!,
];

/** The other way: from the world's axes into the drone's. */
const unapply = (r: number[], a: readonly number[]): V3 => [
  r[0]! * a[0]! + r[3]! * a[1]! + r[6]! * a[2]!,
  r[1]! * a[0]! + r[4]! * a[1]! + r[7]! * a[2]!,
  r[2]! * a[0]! + r[5]! * a[1]! + r[8]! * a[2]!,
];

const cross = (a: readonly number[], b: readonly number[]): V3 => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
];
