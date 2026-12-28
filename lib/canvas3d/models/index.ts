// Which model draws which part. A part with no entry is shown as its 2D drawing on a thin board.
import type { Kit } from "../kit";
import {
  buildBulb,
  buildCell,
  buildFuse,
  buildMagnet,
  buildMeter,
  buildSwitch,
  buildThing,
} from "./bench";
import { buildBuzzer } from "./buzzer";
import { buildDht11 } from "./dht11";
import { buildFan } from "./fan-module";
import { buildFlat } from "./flat";
import { buildUltrasonic } from "./hc-sr04";
import { buildLcd } from "./lcd-16x2-i2c";
import { buildLdr } from "./ldr";
import { buildLed } from "./led";
import { buildPotentiometer } from "./potentiometer";
import { buildButton } from "./push-button";
import { buildRelay } from "./relay-module";
import { buildResistor } from "./resistor";
import { buildServo } from "./servo-sg90";
import { buildSoilSensor } from "./soil-moisture-capacitive";
import type { ModelBuilder, PartModel, PartSpec } from "./types";
import { buildUno } from "./uno";
import { buildWaterSensor } from "./water-level-sensor";

const MODELS: Record<string, ModelBuilder> = {
  "arduino-uno": buildUno,
  dht11: buildDht11,
  "fan-module-l9110": buildFan,
  "hc-sr04": buildUltrasonic,
  "lcd-16x2-i2c": buildLcd,
  ldr: buildLdr,
  "led-blue": buildLed,
  "led-green": buildLed,
  "led-red": buildLed,
  "led-yellow": buildLed,
  "piezo-buzzer": buildBuzzer,
  potentiometer: buildPotentiometer,
  "push-button": buildButton,
  "relay-module": buildRelay,
  resistor: buildResistor,
  "servo-sg90": buildServo,
  "soil-moisture-capacitive": buildSoilSensor,
  "water-level-sensor": buildWaterSensor,
  // The first-circuit bench (lib/bench).
  "cell-aa": buildCell,
  "torch-bulb": buildBulb,
  switch: buildSwitch,
  fuse: buildFuse,
  electromagnet: buildMagnet,
  voltmeter: buildMeter,
  ammeter: buildMeter,
  coin: buildThing,
  pencil: buildThing,
  eraser: buildThing,
};

export function buildModel(kit: Kit, spec: PartSpec): PartModel {
  return (MODELS[spec.slug] ?? buildFlat)(kit, spec);
}
