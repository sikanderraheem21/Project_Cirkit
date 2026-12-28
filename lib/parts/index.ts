import arduinoUno from "@/data/parts/arduino-uno.json";
import batteryPack from "@/data/parts/battery-pack-4aa.json";
import breadboard from "@/data/parts/breadboard.json";
import cellAa from "@/data/parts/cell-aa.json";
import dht11 from "@/data/parts/dht11.json";
import electromagnet from "@/data/parts/electromagnet.json";
import fuse from "@/data/parts/fuse.json";
import voltmeter from "@/data/parts/voltmeter.json";
import ammeter from "@/data/parts/ammeter.json";
import coin from "@/data/parts/coin.json";
import pencil from "@/data/parts/pencil.json";
import eraser from "@/data/parts/eraser.json";
import fanModule from "@/data/parts/fan-module-l9110.json";
import gearMotor from "@/data/parts/gear-motor-tt.json";
import hcSr04 from "@/data/parts/hc-sr04.json";
import jumperWires from "@/data/parts/jumper-wires.json";
import lcd from "@/data/parts/lcd-16x2-i2c.json";
import droneMotor from "@/data/parts/drone-motor.json";
import joystick from "@/data/parts/joystick.json";
import ldr from "@/data/parts/ldr.json";
import ledBlue from "@/data/parts/led-blue.json";
import ledGreen from "@/data/parts/led-green.json";
import ledRed from "@/data/parts/led-red.json";
import ledYellow from "@/data/parts/led-yellow.json";
import lineSensor from "@/data/parts/line-sensor-tcrt5000.json";
import lipo from "@/data/parts/lipo-1s.json";
import lm35 from "@/data/parts/lm35.json";
import switchBoard from "@/data/parts/mosfet-switch-4ch.json";
import motorDriver from "@/data/parts/motor-driver-l298n.json";
import motionSensor from "@/data/parts/mpu-6050.json";
import piezoBuzzer from "@/data/parts/piezo-buzzer.json";
import potentiometer from "@/data/parts/potentiometer.json";
import pushButton from "@/data/parts/push-button.json";
import relayModule from "@/data/parts/relay-module.json";
import resistor from "@/data/parts/resistor.json";
import servo from "@/data/parts/servo-sg90.json";
import soilMoisture from "@/data/parts/soil-moisture-capacitive.json";
import simpleSwitch from "@/data/parts/switch.json";
import torchBulb from "@/data/parts/torch-bulb.json";
import waterLevel from "@/data/parts/water-level-sensor.json";
import { z } from "zod";
import { PartSchema, type Part, type PartCategory } from "./schema";

// Display order: board first, then by how a beginner meets them.
const RAW: unknown[] = [
  arduinoUno,
  breadboard,
  jumperWires,
  // The first circuit in class 5 and 6 science: a cell, a bulb, a switch (and the wires above),
  // a fuse, then an electromagnet. They go on the first-circuit bench (lib/bench), not beside
  // the Uno.
  cellAa,
  torchBulb,
  simpleSwitch,
  fuse,
  electromagnet,
  // The bench's two meters: wired in like any part, each shows what it reads.
  voltmeter,
  ammeter,
  // Everyday things to test in the loop: which let current through, and which do not.
  coin,
  pencil,
  eraser,
  ledRed,
  ledYellow,
  ledGreen,
  ledBlue,
  resistor,
  pushButton,
  potentiometer,
  ldr,
  soilMoisture,
  waterLevel,
  dht11,
  lm35,
  hcSr04,
  piezoBuzzer,
  servo,
  fanModule,
  lcd,
  relayModule,
  // The sumo robot (docs/arena.md).
  lineSensor,
  motorDriver,
  gearMotor,
  batteryPack,
  // The drone (docs/arena.md).
  motionSensor,
  joystick,
  switchBoard,
  droneMotor,
  lipo,
];

/** Every verified part, validated. Throws (and fails the build) if a data file is invalid. */
export const PARTS: readonly Part[] = z.array(PartSchema).parse(RAW);

const BY_SLUG = new Map(PARTS.map((p) => [p.slug, p]));

export function getPart(slug: string): Part | undefined {
  return BY_SLUG.get(slug);
}

export function partsInCategory(category: PartCategory): Part[] {
  return PARTS.filter((p) => p.category === category);
}

/** The part after this one in display order (wraps around), for "Got it, next part". */
export function nextPart(slug: string): Part {
  const i = PARTS.findIndex((p) => p.slug === slug);
  const next = PARTS[(i + 1) % PARTS.length];
  if (!next) throw new Error("Parts library is empty");
  return next;
}
