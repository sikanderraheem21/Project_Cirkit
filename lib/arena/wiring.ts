// Reads a robot's wiring out of the lab's circuit, so the ring drives the robot the student
// really built: a motor with its two wires swapped turns backwards, a driver with no battery
// does not turn at all, a sensor on the wrong pin is not heard. Pure and Zod-free, like lib/netlist.
//
// How the L298N driver behaves (HowToMechatronics, "Arduino DC Motor Control Tutorial – L298N",
// read 2026-12-25): IN1 and IN2 at different levels turn motor A one way or the other, the same
// level stops it; a PWM signal on ENA sets the speed; IN3, IN4 and ENB do the same for motor B.
// Which level is "forward" depends on how the motor is wired to OUT1 and OUT2. Ours: forward is
// the motor's red wire (+) being the positive one.
import { BOARD_ID, Circuit, isAnalogPin, isDigitalPin, type PinKey } from "@/lib/netlist/graph";
import type { Netlist } from "@/lib/netlist/schema";

/** The Uno pins that run one wheel. A null pin is not wired, so that part of the wheel is dead. */
export type WheelWiring = {
  /** PWM: how fast (the driver's ENA or ENB). */
  speed: string | null;
  /** HIGH turns the wheel forward. */
  fwd: string | null;
  /** HIGH turns the wheel backward. */
  back: string | null;
};

export type SumoWiring = {
  left: WheelWiring;
  right: WheelWiring;
  eyesTrig: string | null;
  eyesEcho: string | null;
  lineLeft: string | null;
  lineRight: string | null;
};

/** The pins the sumo programs use: the wiring of the finished robot, and of every rival. */
export const SUMO_KIT: SumoWiring = {
  left: { fwd: "D2", back: "D3", speed: "D5" },
  right: { fwd: "D4", back: "D7", speed: "D6" },
  eyesEcho: "D8",
  eyesTrig: "D9",
  lineLeft: "A0",
  lineRight: "A1",
};

export const SUMO_PARTS = {
  driver: "motor-driver-l298n",
  motor: "gear-motor-tt",
  line: "line-sensor-tcrt5000",
  eyes: "hc-sr04",
  battery: "battery-pack-4aa",
} as const;

const DEAD: WheelWiring = { speed: null, fwd: null, back: null };
/** The driver's two channels: speed pin, the two direction pins, the two motor terminals. */
const CHANNELS = [
  { en: "ENA", a: "IN1", b: "IN2", outA: "OUT1", outB: "OUT2" },
  { en: "ENB", a: "IN3", b: "IN4", outA: "OUT3", outB: "OUT4" },
] as const;

/** True when the circuit holds a robot to put in the ring (a motor driver or a motor). */
export const hasSumoRobot = (netlist: Netlist): boolean =>
  netlist.components.some((c) => c.part === SUMO_PARTS.driver || c.part === SUMO_PARTS.motor);

export function sumoWiring(netlist: Netlist): SumoWiring {
  const circuit = new Circuit(netlist);
  const key = (id: string, pin: string): PinKey => `${id}.${pin}`;
  const ids = (part: string) => netlist.components.filter((c) => c.part === part).map((c) => c.id);
  /** The left one is named so ("leftmotor"); without names, the first placed is the left. */
  const sides = (part: string): [string | undefined, string | undefined] => {
    const all = ids(part);
    const left = all.find((id) => id.includes("left")) ?? all.find((id) => !id.includes("right"));
    return [left, all.find((id) => id !== left)];
  };
  const pinOn = (k: PinKey, ok: (pin: string) => boolean) =>
    circuit.boardPinsOnNet(k).find(ok) ?? null;
  const onBoard = (k: PinKey, pin: string) => circuit.sameNet(k, key(BOARD_ID, pin));
  const fed = (id: string) => onBoard(key(id, "VCC"), "5V") && onBoard(key(id, "GND"), "GND");

  const driver = ids(SUMO_PARTS.driver)[0];
  // The driver works with motor power from a battery, 5 V for its chip and a ground shared with the Uno.
  const driverOn =
    driver !== undefined &&
    onBoard(key(driver, "5V"), "5V") &&
    onBoard(key(driver, "GND"), "GND") &&
    ids(SUMO_PARTS.battery).some(
      (b) =>
        circuit.sameNet(key(b, "+"), key(driver, "12V")) &&
        circuit.sameNet(key(b, "-"), key(driver, "GND")),
    );

  const wheel = (motor: string | undefined): WheelWiring => {
    if (!motor || !driver || !driverOn) return DEAD;
    for (const ch of CHANNELS) {
      const plusOn = (out: string) => circuit.sameNet(key(motor, "+"), key(driver, out));
      const minusOn = (out: string) => circuit.sameNet(key(motor, "-"), key(driver, out));
      const straight = plusOn(ch.outA) && minusOn(ch.outB);
      const swapped = plusOn(ch.outB) && minusOn(ch.outA);
      if (!straight && !swapped) continue;
      const a = pinOn(key(driver, ch.a), isDigitalPin);
      const b = pinOn(key(driver, ch.b), isDigitalPin);
      return {
        speed: pinOn(key(driver, ch.en), isDigitalPin),
        fwd: straight ? a : b,
        back: straight ? b : a,
      };
    }
    return DEAD;
  };

  const [leftMotor, rightMotor] = sides(SUMO_PARTS.motor);
  const [leftLine, rightLine] = sides(SUMO_PARTS.line);
  const line = (id: string | undefined) =>
    id && fed(id) ? pinOn(key(id, "AO"), isAnalogPin) : null;
  const eyes = ids(SUMO_PARTS.eyes).find(fed);

  return {
    left: wheel(leftMotor),
    right: wheel(rightMotor),
    eyesTrig: eyes ? pinOn(key(eyes, "TRIG"), isDigitalPin) : null,
    eyesEcho: eyes ? pinOn(key(eyes, "ECHO"), isDigitalPin) : null,
    lineLeft: line(leftLine),
    lineRight: line(rightLine),
  };
}

// ---------------------------------------------------------------------------------------------
// The drone

/** The Uno pins that run a drone. A null pin is not wired: that motor, sensor or stick is dead. */
export type DroneWiring = {
  /** Front-left, front-right, back-right, back-left: the order lib/arena/drone.ts uses. */
  motors: [string | null, string | null, string | null, string | null];
  heightTrig: string | null;
  heightEcho: string | null;
  /** The motion sensor answers only on the Uno's I2C pins (SDA on A4, SCL on A5), with power. */
  motion: boolean;
  stickHeight: string | null;
  stickRoll: string | null;
  stickPitch: string | null;
  stickTurn: string | null;
};

/** The pins the drone programs use: the wiring of the finished drone. */
export const DRONE_KIT: DroneWiring = {
  motors: ["D3", "D9", "D10", "D11"],
  heightTrig: "D7",
  heightEcho: "D8",
  motion: true,
  stickHeight: "A0",
  stickRoll: "A1",
  stickPitch: "A2",
  stickTurn: "A3",
};

export const DRONE_PARTS = {
  switches: "mosfet-switch-4ch",
  motor: "drone-motor",
  motion: "mpu-6050",
  height: "hc-sr04",
  stick: "joystick",
  battery: "lipo-1s",
} as const;

/** The four corners, as the build names its motors. Unnamed motors take them in this order. */
const CORNERS = ["frontleft", "frontright", "backright", "backleft"] as const;

/** True when the circuit holds a drone to fly (a drone motor or its switch board). */
export const hasDrone = (netlist: Netlist): boolean =>
  netlist.components.some((c) => c.part === DRONE_PARTS.motor || c.part === DRONE_PARTS.switches);

export function droneWiring(netlist: Netlist): DroneWiring {
  const circuit = new Circuit(netlist);
  const key = (id: string, pin: string): PinKey => `${id}.${pin}`;
  const ids = (part: string) => netlist.components.filter((c) => c.part === part).map((c) => c.id);
  const pinOn = (k: PinKey, ok: (pin: string) => boolean) =>
    circuit.boardPinsOnNet(k).find(ok) ?? null;
  const onBoard = (k: PinKey, pin: string) => circuit.sameNet(k, key(BOARD_ID, pin));
  const fed = (id: string) => onBoard(key(id, "VCC"), "5V") && onBoard(key(id, "GND"), "GND");

  const board = ids(DRONE_PARTS.switches)[0];
  // The switches work with a battery on VIN and a ground shared with the Uno.
  const boardOn =
    board !== undefined &&
    onBoard(key(board, "GND"), "GND") &&
    ids(DRONE_PARTS.battery).some(
      (b) =>
        circuit.sameNet(key(b, "+"), key(board, "VIN")) &&
        circuit.sameNet(key(b, "-"), key(board, "GND")),
    );
  const motors = ids(DRONE_PARTS.motor);
  const unnamed = motors.filter((id) => !CORNERS.some((c) => id.includes(c)));
  const motorPin = (corner: (typeof CORNERS)[number]): string | null => {
    const motor = motors.find((id) => id.includes(corner)) ?? unnamed.shift();
    if (!motor || !board || !boardOn) return null;
    for (const ch of [1, 2, 3, 4]) {
      // A drone motor on a switch turns one way only: both of its wires must be on the channel.
      if (
        circuit.sameNet(key(motor, "+"), key(board, `M${ch}+`)) &&
        circuit.sameNet(key(motor, "-"), key(board, `M${ch}-`))
      )
        return pinOn(key(board, `IN${ch}`), isDigitalPin);
    }
    return null;
  };

  const height = ids(DRONE_PARTS.height).find(fed);
  const motion = ids(DRONE_PARTS.motion).find(fed);
  const sticks = ids(DRONE_PARTS.stick).filter(fed);
  // Left stick: height (up-down) and turning. Right stick: leaning. Named, or in the order placed.
  const left =
    sticks.find((id) => id.includes("left")) ?? sticks.find((id) => !id.includes("right"));
  const right = sticks.find((id) => id !== left);
  const axis = (id: string | undefined, pin: string) =>
    id ? pinOn(key(id, pin), isAnalogPin) : null;

  return {
    motors: [
      motorPin("frontleft"),
      motorPin("frontright"),
      motorPin("backright"),
      motorPin("backleft"),
    ],
    heightTrig: height ? pinOn(key(height, "TRIG"), isDigitalPin) : null,
    heightEcho: height ? pinOn(key(height, "ECHO"), isDigitalPin) : null,
    motion:
      motion !== undefined &&
      onBoard(key(motion, "SDA"), "A4") &&
      onBoard(key(motion, "SCL"), "A5"),
    stickHeight: axis(left, "VRY"),
    stickTurn: axis(left, "VRX"),
    stickPitch: axis(right, "VRY"),
    stickRoll: axis(right, "VRX"),
  };
}

/** Which arena machine the bench holds, if any. */
export const benchMachine = (netlist: Netlist): "sumo" | "drone" | null =>
  hasSumoRobot(netlist) ? "sumo" : hasDrone(netlist) ? "drone" : null;
