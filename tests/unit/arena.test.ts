import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import droneRun from "@/fixtures/demo/agent-run/drone.en.json";
import sumoRun from "@/fixtures/demo/agent-run/sumo-robot.en.json";
import type { LabChange, PlanTest } from "@/lib/agents/run-schema";
import { applyChange } from "@/lib/agents/tools";
import { FLIGHT_TEST_S, judgeRing, RING_TEST } from "@/lib/arena/builds";
import { droneVerdict, sumoVerdict } from "@/lib/arena/coach";
import { DroneWorld, LEG } from "@/lib/arena/drone";
import { DRONE_STEPS, SUMO_STEPS } from "@/lib/arena/programs";
import { ArenaRunner, Flight, SumoMatch } from "@/lib/arena/runner";
import type { FromArena } from "@/lib/arena/protocol";
import { RING_R, SumoWorld } from "@/lib/arena/sumo";
import {
  benchMachine,
  DRONE_KIT,
  droneWiring,
  hasSumoRobot,
  SUMO_KIT,
  sumoWiring,
} from "@/lib/arena/wiring";
import type { Netlist } from "@/lib/netlist/schema";
import { Mpu6050 } from "@/lib/sim/devices/mpu6050";

const hex = (slug: string) => readFileSync(join(process.cwd(), `fixtures/hex/${slug}.hex`), "utf8");
const STOP = { left: 0, right: 0 };
const FULL = { left: 1, right: 1 };

/** Read `count` bytes starting at a register, as a program does over I2C. */
function readFrom(chip: Mpu6050, register: number, count: number): number[] {
  chip.begin(true);
  chip.write(register);
  chip.begin(false);
  return Array.from({ length: count }, () => chip.read());
}
const pair = (bytes: number[], i: number) => (((bytes[i]! << 8) | bytes[i + 1]!) << 16) >> 16;

describe("MPU-6050 motion sensor", () => {
  it("says who it is and starts asleep", () => {
    const chip = new Mpu6050();
    expect(readFrom(chip, 0x75, 1)).toEqual([0x68]);
    expect(readFrom(chip, 0x6b, 1)).toEqual([0x40]);
    // Asleep, it measures nothing: a program that forgets to wake it reads zeros.
    expect(readFrom(chip, 0x3b, 14).every((b) => b === 0)).toBe(true);
  });

  it("gives gravity and turning in the chip's own units once woken", () => {
    const chip = new Mpu6050();
    chip.begin(true);
    chip.write(0x6b);
    chip.write(0);
    chip.accel = [0, 0.5, 1];
    chip.gyro = [10, -20, 0];
    const bytes = readFrom(chip, 0x3b, 14);
    expect(pair(bytes, 2)).toBe(8192); // 0.5 g at 16384 counts per g
    expect(pair(bytes, 4)).toBe(16384);
    expect(pair(bytes, 8)).toBe(1310); // 10 °/s at 131 counts per °/s
    expect(pair(bytes, 10)).toBe(-2620);
  });
});

describe("sumo ring", () => {
  const fight = (world: SumoWorld) => {
    while (world.phase === "countdown") world.step(0.001, [STOP, STOP]);
  };

  it("holds the robots still until the countdown ends", () => {
    const world = new SumoWorld(1);
    const before = world.bots[0].x;
    for (let i = 0; i < 1000; i++) world.step(0.001, [FULL, FULL]);
    expect(world.phase).toBe("countdown");
    expect(world.bots[0].x).toBe(before);
  });

  it("gives the point to the other robot when one drives off the ring", () => {
    const world = new SumoWorld(1);
    fight(world);
    for (let i = 0; i < 4000 && world.phase === "fight"; i++) world.step(0.001, [FULL, STOP]);
    expect(world.phase).toBe("point");
    expect(world.bots[0].out).toBe(true);
    expect(world.score).toEqual([0, 1]);
    expect(world.winner).toBe(1);
  });

  it("reads white on the line sensors only near the edge", () => {
    const world = new SumoWorld(1);
    expect(world.line(0, 0)).toBeGreaterThan(600);
    const bot = world.bots[0];
    // Nose on the white border, pointing straight out.
    bot.x = -(RING_R - 0.05);
    bot.y = 0;
    bot.a = Math.PI;
    expect(world.line(0, 0)).toBeLessThan(300);
    expect(world.line(0, 1)).toBeLessThan(300);
  });

  it("lets a robot see the other one only when facing it", () => {
    const world = new SumoWorld(1);
    // Round one starts back to back.
    expect(world.eyes(0)).toBeNull();
    world.bots[0].a = 0;
    const seen = world.eyes(0);
    expect(seen).not.toBeNull();
    expect(seen!).toBeGreaterThan(0.03);
    expect(seen!).toBeLessThan(0.2);
  });
});

describe("drone", () => {
  const fly = (world: DroneWorld, power: number, seconds: number) => {
    for (let i = 0; i < seconds * 1000; i++) world.step(0.001, [power, power, power, power]);
  };

  it("stays on the ground with the motors off and climbs at full power", () => {
    const resting = new DroneWorld(1);
    fly(resting, 0, 1);
    expect(resting.p[2]).toBeCloseTo(LEG, 2);
    expect(resting.crashed).toBe(false);

    const climbing = new DroneWorld(1);
    fly(climbing, 1, 0.5);
    expect(climbing.p[2]).toBeGreaterThan(0.3);
  });

  it("feels one g at rest, so a program can find which way is down", () => {
    const world = new DroneWorld(1);
    fly(world, 0, 0.5);
    expect(world.accel[2]).toBeGreaterThan(0.9);
    expect(world.accel[2]).toBeLessThan(1.1);
    expect(world.sonar).not.toBeNull();
  });

  it("crashes when it lands on its back", () => {
    const world = new DroneWorld(1);
    world.p = [0, 0, 0.3];
    world.q = [0, 1, 0, 0]; // upside down
    fly(world, 0, 1);
    expect(world.crashed).toBe(true);
  });
});

describe("the helper's verdicts", () => {
  const [v1, v2, v3] = SUMO_STEPS as [string, string, string];

  it("offers the edge sensors first, then the eyes", () => {
    expect(sumoVerdict(v1, [0, 2])).toMatchObject({ kind: "sumoLost", lesson: "v2" });
    expect(sumoVerdict(v2, [0, 2])).toMatchObject({ kind: "sumoLost", lesson: "v3" });
    expect(sumoVerdict(v3, [1, 2])).toMatchObject({ kind: "sumoLost", lesson: null });
    expect(sumoVerdict(v3, [2, 0])).toMatchObject({ kind: "sumoWon", final: true });
  });

  it("does not count a sensor that is only named in a comment", () => {
    const talksAboutIt = `${v1}\n// later: analogRead(A0) and pulseIn(8, HIGH)\n`;
    expect(sumoVerdict(talksAboutIt, [0, 2])).toMatchObject({ lesson: "v2" });
  });

  it("offers the calmer drone after a crash, and reports the time", () => {
    expect(droneVerdict(DRONE_STEPS[0]!, DRONE_STEPS, true, 3540)).toEqual({
      kind: "droneCrashed",
      seconds: 3.5,
      lesson: "v2",
    });
    expect(droneVerdict(DRONE_STEPS[1]!, DRONE_STEPS, true, 9000)).toMatchObject({ lesson: null });
    expect(droneVerdict(DRONE_STEPS[1]!, DRONE_STEPS, false, 7000)).toEqual({
      kind: "droneSteady",
      final: true,
    });
  });
});

// From here the real compiled programs run on simulated Unos: slower, so each test is short.
describe("programs on the chip", () => {
  it("the first-try sumo robot drives straight off the ring", () => {
    const match = new SumoMatch([hex("arena-sumo-v1"), hex("arena-sumo-bulldozer")], 1);
    for (let ms = 0; ms < 6000 && match.world.score[1] === 0; ms++) match.step();
    expect(match.world.score).toEqual([0, 1]);
    expect(match.sims[0].serial).toContain("Sumo robot ready!");
  }, 60_000);

  it("the tuned drone takes off and holds its height", () => {
    const flight = new Flight(hex("arena-drone-v2"), 1);
    for (let ms = 0; ms < 4000; ms++) flight.step();
    expect(flight.world.crashed).toBe(false);
    expect(flight.world.p[2]).toBeGreaterThan(0.35);
    expect(flight.world.p[2]).toBeLessThan(0.65);
    expect(flight.world.tilt).toBeLessThan(0.1);
  }, 60_000);

  it("the first-try drone swings until it flips", () => {
    const flight = new Flight(hex("arena-drone-v1"), 1);
    for (let ms = 0; ms < 7000 && !flight.world.crashed; ms++) flight.step();
    expect(flight.world.crashed).toBe(true);
  }, 60_000);

  it("the runner labels every frame with its run, and stops when told", () => {
    let clock = 0;
    const frames: FromArena[] = [];
    const runner = new ArenaRunner(
      (msg) => frames.push(msg),
      () => clock,
    );
    runner.handle({
      type: "load",
      machine: "drone",
      hex: [hex("arena-drone-v2")],
      seed: 1,
      run: 7,
    });
    runner.handle({ type: "start" });
    clock += 5;
    runner.tick();
    runner.handle({ type: "pause" });
    expect(frames.every((f) => f.type === "frame" && f.run === 7)).toBe(true);
    const last = frames.at(-1);
    expect(last?.type === "frame" && !last.running).toBe(true);
    // A new run without a program is an error the page can show, not a crash.
    runner.handle({ type: "load", machine: "sumo", hex: [hex("arena-sumo-v1")], seed: 1, run: 8 });
    expect(frames.at(-1)).toMatchObject({ type: "error" });
  }, 60_000);
});

describe("the robot's wiring, read from the lab's circuit", () => {
  const empty: Netlist = { board: "arduino-uno", components: [], wires: [] };
  const apply = (netlist: Netlist, events: unknown[]) =>
    (events as { type: string; change?: LabChange }[]).reduce(
      (n, e) => (e.type === "lab" && e.change ? applyChange(n, e.change) : n),
      netlist,
    );
  const built = apply(apply(empty, sumoRun.stages.parts), sumoRun.stages.design);
  const fixed = apply(built, sumoRun.stages.fix);
  const tests = sumoRun.stages.plan.flatMap((e) =>
    "plan" in e && e.plan ? (e.plan.tests as PlanTest[]) : [],
  );
  const DEAD = { speed: null, fwd: null, back: null };

  it("finds nothing to drive on an empty bench", () => {
    expect(hasSumoRobot(empty)).toBe(false);
    expect(sumoWiring(empty)).toEqual({
      left: DEAD,
      right: DEAD,
      eyesTrig: null,
      eyesEcho: null,
      lineLeft: null,
      lineRight: null,
    });
  });

  it("reads the finished robot as the kit the programs are written for", () => {
    expect(hasSumoRobot(fixed)).toBe(true);
    expect(sumoWiring(fixed)).toEqual(SUMO_KIT);
  });

  it("turns a wheel backwards when its motor's two wires are swapped", () => {
    expect(sumoWiring(built).left).toEqual({ speed: "D5", fwd: "D3", back: "D2" });
    expect(sumoWiring(built).right).toEqual(SUMO_KIT.right);
  });

  it("gives the wheels no power without the battery, or without a shared ground", () => {
    const without = (c: string, pin: string) => ({
      ...fixed,
      wires: fixed.wires.filter(
        (w) => !((w.from.c === c && w.from.pin === pin) || (w.to.c === c && w.to.pin === pin)),
      ),
    });
    expect(sumoWiring(without("battery", "+")).left).toEqual(DEAD);
    const noGround = {
      ...fixed,
      wires: fixed.wires.filter(
        (w) => !(w.from.c === "uno" && w.to.c === "driver" && w.to.pin === "GND"),
      ),
    };
    expect(sumoWiring(noGround).right).toEqual(DEAD);
    // The sensors do not need the battery.
    expect(sumoWiring(without("battery", "+")).eyesTrig).toBe("D9");
  });

  it("does not hear a sensor that has no power", () => {
    const unpowered = {
      ...fixed,
      wires: fixed.wires.filter((w) => !(w.to.c === "leftline" && w.to.pin === "VCC")),
    };
    expect(sumoWiring(unpowered).lineLeft).toBeNull();
    expect(sumoWiring(unpowered).lineRight).toBe("A1");
  });

  it("loses the test round with the swapped wires and wins it once they are fixed", () => {
    const round = (netlist: Netlist) => {
      const match = new SumoMatch(
        [hex("arena-sumo-v3"), hex("arena-sumo-bulldozer")],
        1,
        [sumoWiring(netlist), SUMO_KIT],
        RING_TEST,
      );
      for (let ms = 0; ms < 40_000 && !match.done; ms++) match.step();
      return judgeRing(match.frame(), tests).map((r) => r.passed);
    };
    expect(tests.map((t) => t.scenario.name)).toEqual(["ring-stays", "ring-wins"]);
    expect(round(built)).toEqual([false, false]);
    expect(round(fixed)).toEqual([true, true]);
  }, 120_000);
});

describe("the drone's wiring, read from the lab's circuit", () => {
  const empty: Netlist = { board: "arduino-uno", components: [], wires: [] };
  const apply = (netlist: Netlist, events: unknown[]) =>
    (events as { type: string; change?: LabChange }[]).reduce(
      (n, e) => (e.type === "lab" && e.change ? applyChange(n, e.change) : n),
      netlist,
    );
  const built = apply(apply(empty, droneRun.stages.parts), droneRun.stages.design);
  const fixed = apply(built, droneRun.stages.fix);
  const tests = droneRun.stages.plan.flatMap((e) =>
    "plan" in e && e.plan ? (e.plan.tests as PlanTest[]) : [],
  );
  const without = (netlist: Netlist, c: string, pin: string): Netlist => ({
    ...netlist,
    wires: netlist.wires.filter(
      (w) => !((w.from.c === c && w.from.pin === pin) || (w.to.c === c && w.to.pin === pin)),
    ),
  });

  it("finds nothing to fly on an empty bench", () => {
    expect(benchMachine(empty)).toBeNull();
    expect(droneWiring(empty)).toEqual({
      motors: [null, null, null, null],
      heightTrig: null,
      heightEcho: null,
      motion: false,
      stickHeight: null,
      stickRoll: null,
      stickPitch: null,
      stickTurn: null,
    });
  });

  it("reads the finished drone as the kit the programs are written for", () => {
    expect(benchMachine(fixed)).toBe("drone");
    expect(droneWiring(fixed)).toEqual(DRONE_KIT);
  });

  it("follows a motor's signal wire to the pin it is really on", () => {
    expect(droneWiring(built).motors).toEqual(["D3", "D9", "D10", "D12"]);
  });

  it("gives the motors no power without the battery, and loses a sensor without its wires", () => {
    expect(droneWiring(without(fixed, "battery", "+")).motors).toEqual([null, null, null, null]);
    // One wire off a motor: that propeller stops, the others do not.
    expect(droneWiring(without(fixed, "frontright", "-")).motors).toEqual([
      "D3",
      null,
      "D10",
      "D11",
    ]);
    expect(droneWiring(without(fixed, "motion", "SDA")).motion).toBe(false);
    expect(droneWiring(without(fixed, "height", "VCC")).heightTrig).toBeNull();
    expect(droneWiring(without(fixed, "leftstick", "VRY")).stickHeight).toBeNull();
  });

  it("tips over in the test flight with the wire on pin 12 and hovers once it is on pin 11", () => {
    const fly = (netlist: Netlist) => {
      const flight = new Flight(hex("arena-drone-v2"), 1, droneWiring(netlist), FLIGHT_TEST_S);
      for (let ms = 0; ms < 20_000 && !flight.done; ms++) flight.step();
      return {
        frame: flight.frame(),
        passed: judgeRing(flight.frame(), tests).map((r) => r.passed),
      };
    };
    expect(tests.map((t) => t.scenario.name)).toEqual(["fly-up", "fly-level"]);
    const before = fly(built);
    expect(before.frame.crashed).toBe(true);
    expect(before.passed).toEqual([false, false]);
    const after = fly(fixed);
    expect(after.frame.over).toBe(true);
    expect(after.frame.p[2]).toBeGreaterThan(0.45);
    expect(after.passed).toEqual([true, true]);
  }, 60_000);

  it("never ends a free flight by itself", () => {
    const flight = new Flight(hex("arena-drone-v2"), 1);
    for (let ms = 0; ms < 3000; ms++) flight.step();
    expect(flight.done).toBe(false);
    expect(flight.frame().over).toBe(false);
  });
});
