// Robot sumo, seen from above: two robots on a round ring, each pushing the other out.
// Environment-free (no DOM, no Node APIs): it runs in the arena's Web Worker and in tests.
//
// The ring and the robots follow the mini class of the Unified Sumo Robot Rules (RoboGames,
// robogames.net/rules/all-sumo.php, read 2026-12-25): robots up to 10 cm × 10 cm and 500 g, a
// ring 77 cm across with a 2.5 cm white border, first to two points wins.
// shortcut: toy physics, tuned by eye to look right, not to match a real robot. Flat (no
// tipping, no scoops), both robots the same, 3 s countdown where the rules say 5. Good enough to
// show whose program is better; replace it if matches must predict real ones.
import { seeded } from "./random";

/** Metres. */
export const RING_R = 0.385;
export const BORDER = 0.025;
/** Half the side of a robot. */
export const HALF = 0.05;
export const COUNTDOWN_S = 3;
export const ROUND_LIMIT_S = 30;
const POINT_S = 2.4;
export const POINTS_TO_WIN = 2;

const MASS = 0.5;
const G = 9.81;
const INERTIA = (MASS * (4 * HALF * HALF + 4 * HALF * HALF)) / 12;
/** Wheel to wheel. */
const TRACK = 0.086;
const TOP_SPEED = 0.6;
/** How hard a wheel pulls towards the speed it was told, newtons per m/s of difference. */
const DRIVE_GAIN = 40;
/** A tyre slips above this pull: half the robot's weight on each wheel. */
const TRACTION = (0.62 * MASS * G) / 2;
/** A stalled motor at full power pushes a wheel this hard; less power, less push. */
const STALL = 2.1;
/** A motor that is switched off still drags a little. */
const DRAG = 0.35;
/** Tyres resist being shoved sideways, up to this. */
const SIDE_GRIP = 0.5 * MASS * G;
/** Robot against robot: a stiff spring where they overlap, with damping and some rubbing. */
const CONTACT_K = 4200;
const CONTACT_C = 22;
const CONTACT_MU = 0.25;

/** Where the two line sensors look down, in the robot's own space (x forward, y left). */
const LINE_AT = [
  [0.043, 0.036],
  [0.043, -0.036],
] as const;
/** The eyes: how far and how wide they see. */
export const EYES_RANGE = 0.7;
const EYES_HALF_ANGLE = 0.21;
const EYES_RAYS = 7;

/** Points round a robot's edge that can touch the other robot. */
const EDGE: [number, number][] = [];
for (const s of [-1, -0.5, 0, 0.5, 1]) {
  EDGE.push([HALF, s * HALF], [-HALF, s * HALF]);
  if (Math.abs(s) < 1) EDGE.push([s * HALF, HALF], [s * HALF, -HALF]);
}

export type Motors = { left: number; right: number };

export type Bot = {
  x: number;
  y: number;
  /** Heading in radians: 0 looks along +x, turning left is positive. */
  a: number;
  vx: number;
  vy: number;
  w: number;
  /** What the wheels are doing, -1 to 1, for the picture. */
  left: number;
  right: number;
  out: boolean;
  /** Seconds since it left the ring. */
  outFor: number;
};

export type SumoPhase = "countdown" | "fight" | "point" | "over";

const START: [number, number, number][][] = [
  // Back to back: each must turn round to find the other.
  [
    [-0.09, 0, Math.PI],
    [0.09, 0, 0],
  ],
  // Side by side, looking opposite ways.
  [
    [-0.08, 0, Math.PI / 2],
    [0.08, 0, -Math.PI / 2],
  ],
  // Face to face.
  [
    [-0.14, 0, 0],
    [0.14, 0, Math.PI],
  ],
];

/** `points`: how many win the match. `start`: which of the three starts the first round uses. */
export type SumoRules = { points?: number; start?: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export class SumoWorld {
  bots: [Bot, Bot];
  phase: SumoPhase = "countdown";
  /** Seconds into the current phase. */
  clock = 0;
  round = 1;
  score: [number, number] = [0, 0];
  /** Who took the last point (or the match, when it is over): 0, 1, or null for nobody. */
  winner: 0 | 1 | null = null;
  /** The hardest the robots are pressing on each other right now, newtons: for sparks. */
  impact = 0;
  /** Goes up by one each time a new round starts: the chips are restarted then. */
  starts = 0;
  private random: () => number;
  private readonly points: number;
  private readonly firstStart: number;

  /**
   * A match is first to two points, from three different starts. The lab's test round is shorter:
   * one point, from the start it names (`rules`).
   */
  constructor(seed = 1, rules: SumoRules = {}) {
    this.points = rules.points ?? POINTS_TO_WIN;
    this.firstStart = rules.start ?? 0;
    this.random = seeded(seed);
    this.bots = [this.place(0), this.place(1)];
  }

  private place(i: 0 | 1): Bot {
    const [x, y, a] = START[(this.firstStart + this.round - 1) % START.length]![i]!;
    // A little luck in where each robot is put down, as on a real ring.
    const jitter = () => (this.random() - 0.5) * 0.012;
    return {
      x: x + jitter(),
      y: y + jitter(),
      a: a + (this.random() - 0.5) * 0.12,
      vx: 0,
      vy: 0,
      w: 0,
      left: 0,
      right: 0,
      out: false,
      outFor: 0,
    };
  }

  /** Seconds left before the robots may move, rounded up: 3, 2, 1, then 0. */
  get countdown(): number {
    return this.phase === "countdown" ? Math.ceil(COUNTDOWN_S - this.clock) : 0;
  }

  step(dt: number, motors: [Motors, Motors]): void {
    this.clock += dt;
    this.impact = 0;
    if (this.phase === "over") return;
    if (this.phase === "countdown") {
      if (this.clock >= COUNTDOWN_S) this.enter("fight");
      return;
    }

    const live = this.phase === "fight";
    this.bots.forEach((bot, i) => {
      const m = motors[i]!;
      // Off the ring, or after the point: the referee has stopped the robots.
      const on = live && !bot.out;
      bot.left = on ? clamp(m.left, -1, 1) : 0;
      bot.right = on ? clamp(m.right, -1, 1) : 0;
    });
    const forces: [Force, Force] = [
      this.drive(this.bots[0], dt, !live),
      this.drive(this.bots[1], dt, !live),
    ];
    this.touch(forces);
    this.bots.forEach((bot, i) => {
      const f = forces[i]!;
      bot.vx += (f.x / MASS) * dt;
      bot.vy += (f.y / MASS) * dt;
      bot.w += (f.t / INERTIA) * dt;
      bot.x += bot.vx * dt;
      bot.y += bot.vy * dt;
      bot.a += bot.w * dt;
      if (bot.out) bot.outFor += dt;
      else if (Math.hypot(bot.x, bot.y) > RING_R) bot.out = true;
    });

    if (this.phase === "fight") {
      const [a, b] = this.bots;
      if (a.out || b.out) {
        // Both at once is nobody's point.
        this.award(a.out && b.out ? null : a.out ? 1 : 0);
      } else if (this.clock >= ROUND_LIMIT_S) {
        // Time is up: the robot nearer the middle held the ring.
        this.award(Math.hypot(a.x, a.y) <= Math.hypot(b.x, b.y) ? 0 : 1);
      }
    } else if (this.clock >= POINT_S) {
      if (Math.max(...this.score) >= this.points) {
        this.winner = this.score[0] > this.score[1] ? 0 : 1;
        this.enter("over");
      } else {
        this.round += 1;
        this.bots = [this.place(0), this.place(1)];
        this.starts += 1;
        this.enter("countdown");
      }
    }
  }

  private enter(phase: SumoPhase) {
    this.phase = phase;
    this.clock = 0;
  }

  private award(to: 0 | 1 | null) {
    this.winner = to;
    if (to !== null) this.score[to] += 1;
    this.enter("point");
  }

  /** The wheels and the tyres' grip on one robot. */
  private drive(bot: Bot, dt: number, braking: boolean): Force {
    const fx = Math.cos(bot.a);
    const fy = Math.sin(bot.a);
    const forward = bot.vx * fx + bot.vy * fy;
    const sideways = -bot.vx * fy + bot.vy * fx;
    const f: Force = { x: 0, y: 0, t: 0 };
    // Off the ring the wheels are in the air: it just slides to a stop.
    if (bot.out) {
      f.x = -bot.vx * 4 * MASS;
      f.y = -bot.vy * 4 * MASS;
      f.t = -bot.w * 6 * INERTIA;
      return f;
    }
    for (const side of [1, -1]) {
      const power = side === 1 ? bot.left : bot.right;
      const wheel = forward - side * bot.w * (TRACK / 2);
      // After the point the motors are braked, so the winner does not roll off the ring too.
      const limit = braking
        ? TRACTION
        : Math.min(TRACTION, Math.max(DRAG, STALL * Math.abs(power)));
      const pull = clamp(DRIVE_GAIN * (power * TOP_SPEED - wheel), -limit, limit);
      f.x += pull * fx;
      f.y += pull * fy;
      f.t -= side * pull * (TRACK / 2);
    }
    // Enough sideways grip to stop the slide in one step, if the tyres can hold that much.
    const hold = clamp((-sideways * MASS) / dt, -SIDE_GRIP, SIDE_GRIP);
    f.x += -hold * fy;
    f.y += hold * fx;
    return f;
  }

  /** Where the robots overlap they push each other apart. */
  private touch(forces: [Force, Force]) {
    for (const [i, j] of [
      [0, 1],
      [1, 0],
    ] as const) {
      const a = this.bots[i];
      const b = this.bots[j];
      const ca = Math.cos(a.a);
      const sa = Math.sin(a.a);
      const cb = Math.cos(b.a);
      const sb = Math.sin(b.a);
      for (const [ex, ey] of EDGE) {
        // The point on a's edge, in the world, then in b's own space.
        const rx = ex * ca - ey * sa;
        const ry = ex * sa + ey * ca;
        const px = a.x + rx;
        const py = a.y + ry;
        const dx = px - b.x;
        const dy = py - b.y;
        const lx = dx * cb + dy * sb;
        const ly = -dx * sb + dy * cb;
        const inX = HALF - Math.abs(lx);
        const inY = HALF - Math.abs(ly);
        if (inX <= 0 || inY <= 0) continue;
        // Out through the nearer face of b.
        let nx: number;
        let ny: number;
        let depth: number;
        if (inX < inY) {
          depth = inX;
          nx = Math.sign(lx) * cb;
          ny = Math.sign(lx) * sb;
        } else {
          depth = inY;
          nx = -Math.sign(ly) * sb;
          ny = Math.sign(ly) * cb;
        }
        // How fast the point on a moves against the same spot on b.
        const vx = a.vx - a.w * ry - (b.vx - b.w * dy);
        const vy = a.vy + a.w * rx - (b.vy + b.w * dx);
        const closing = vx * nx + vy * ny;
        const push = Math.max(0, CONTACT_K * depth - CONTACT_C * closing);
        if (push <= 0) continue;
        const sliding = -vx * ny + vy * nx;
        const rub = clamp(-sliding * 30, -CONTACT_MU * push, CONTACT_MU * push);
        const fx = push * nx - rub * ny;
        const fy = push * ny + rub * nx;
        forces[i].x += fx;
        forces[i].y += fy;
        forces[i].t += rx * fy - ry * fx;
        forces[j].x -= fx;
        forces[j].y -= fy;
        forces[j].t -= dx * fy - dy * fx;
        this.impact = Math.max(this.impact, push);
      }
    }
  }

  /**
   * What analogRead() gives for a line sensor (0 = left, 1 = right): low over the white border,
   * high over the black ring.
   */
  line(i: 0 | 1, side: 0 | 1): number {
    return Math.round((this.overWhite(i, side) ? 70 : 900) + (this.random() - 0.5) * 30);
  }

  /**
   * Whether a line sensor is over the white border. For the screen: unlike `line` it takes no
   * random number, so how often the page draws cannot change how a match goes.
   */
  overWhite(i: 0 | 1, side: 0 | 1): boolean {
    const bot = this.bots[i];
    const [lx, ly] = LINE_AT[side]!;
    const x = bot.x + lx * Math.cos(bot.a) - ly * Math.sin(bot.a);
    const y = bot.y + lx * Math.sin(bot.a) + ly * Math.cos(bot.a);
    const from = Math.hypot(x, y);
    return from > RING_R - BORDER && from <= RING_R;
  }

  /** How far the eyes of robot `i` see the other robot, in metres, or null for nothing. */
  eyes(i: 0 | 1): number | null {
    const me = this.bots[i];
    const other = this.bots[i === 0 ? 1 : 0];
    if (other.out && other.outFor > 0.4) return null;
    const ox = me.x + HALF * Math.cos(me.a);
    const oy = me.y + HALF * Math.sin(me.a);
    const cb = Math.cos(other.a);
    const sb = Math.sin(other.a);
    // The start of the ray in the other robot's own space.
    const sx = (ox - other.x) * cb + (oy - other.y) * sb;
    const sy = -(ox - other.x) * sb + (oy - other.y) * cb;
    let best: number | null = null;
    for (let r = 0; r < EYES_RAYS; r++) {
      const angle = me.a + (r / (EYES_RAYS - 1) - 0.5) * 2 * EYES_HALF_ANGLE - other.a;
      const hit = rayToBox(sx, sy, Math.cos(angle), Math.sin(angle));
      if (hit !== null && hit <= EYES_RANGE && (best === null || hit < best)) best = hit;
    }
    return best;
  }
}

type Force = { x: number; y: number; t: number };

/** Distance along a ray to a square of side 2 × HALF round the origin, or null for a miss. */
function rayToBox(sx: number, sy: number, dx: number, dy: number): number | null {
  let near = 0;
  let far = Infinity;
  for (const [s, d] of [
    [sx, dx],
    [sy, dy],
  ] as const) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(s) > HALF) return null;
      continue;
    }
    const t1 = (-HALF - s) / d;
    const t2 = (HALF - s) / d;
    near = Math.max(near, Math.min(t1, t2));
    far = Math.min(far, Math.max(t1, t2));
  }
  return near <= far ? near : null;
}
