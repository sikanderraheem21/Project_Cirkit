import arduinoUno from "@/data/parts/arduino-uno.json";
import breadboard from "@/data/parts/breadboard.json";
import dht11 from "@/data/parts/dht11.json";
import hcSr04 from "@/data/parts/hc-sr04.json";
import jumperWires from "@/data/parts/jumper-wires.json";
import lcd from "@/data/parts/lcd-16x2-i2c.json";
import ldr from "@/data/parts/ldr.json";
import ledGreen from "@/data/parts/led-green.json";
import ledRed from "@/data/parts/led-red.json";
import piezoBuzzer from "@/data/parts/piezo-buzzer.json";
import potentiometer from "@/data/parts/potentiometer.json";
import pushButton from "@/data/parts/push-button.json";
import relayModule from "@/data/parts/relay-module.json";
import resistor from "@/data/parts/resistor.json";
import servo from "@/data/parts/servo-sg90.json";
import soilMoisture from "@/data/parts/soil-moisture-capacitive.json";
import waterLevel from "@/data/parts/water-level-sensor.json";
import { z } from "zod";
import { PartSchema, type Part, type PartCategory } from "./schema";

// Display order: board first, then by how a beginner meets them.
const RAW: unknown[] = [
  arduinoUno,
  breadboard,
  jumperWires,
  ledRed,
  ledGreen,
  resistor,
  pushButton,
  potentiometer,
  ldr,
  soilMoisture,
  waterLevel,
  dht11,
  hcSr04,
  piezoBuzzer,
  servo,
  lcd,
  relayModule,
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
