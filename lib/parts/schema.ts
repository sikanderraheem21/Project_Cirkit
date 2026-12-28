import { z } from "zod";
import { LocalizedSchema } from "@/lib/i18n/localized-schema";
import { PART_CATEGORIES } from "./categories";

export { PART_CATEGORIES, type PartCategory } from "./categories";
export const PartCategorySchema = z.enum(PART_CATEGORIES);

export const LevelSchema = z.enum(["beginner", "intermediate", "advanced"]);
export type Level = z.infer<typeof LevelSchema>;

/**
 * Pin types. The brief lists power | ground | digital | analog | pwm; we add
 * i2c (LCD backpack SDA/SCL) and passive (unpolarised legs: resistor, breadboard).
 */
export const PinTypeSchema = z.enum([
  "power",
  "ground",
  "digital",
  "analog",
  "pwm",
  "i2c",
  "passive",
]);
export type PinType = z.infer<typeof PinTypeSchema>;

export const PinSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  type: PinTypeSchema,
  description: LocalizedSchema,
  maxCurrentMa: z.number().positive().optional(),
  voltage: z.number().positive().optional(),
});
export type Pin = z.infer<typeof PinSchema>;

const ToneSchema = z.enum(["info", "warn", "success", "neutral"]);

const AnalogRangeSchema = z.object({
  /** Inclusive upper bound of this range. Ranges are listed lowest first. */
  max: z.number(),
  label: LocalizedSchema,
  tone: ToneSchema,
});

/**
 * "Try it live" panel config. A tiny built-in model of the part, used until the real
 * avr8js simulator arrives in Milestone 2.
 */
export const TryItSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("analog"),
    /** Said above the control in place of the usual line about the Uno (a cell, a bulb). */
    intro: LocalizedSchema.optional(),
    /** What the slider stands for, e.g. "Soil wetness". */
    control: LocalizedSchema,
    /** Code-ish label for the reading, e.g. "analogRead(A0)". */
    readingLabel: z.string(),
    min: z.number(),
    max: z.number(),
    step: z.number().positive().default(1),
    initial: z.number(),
    unit: z.string().optional(),
    /** Slider ends, e.g. Wet ↔ Dry. */
    minLabel: LocalizedSchema,
    maxLabel: LocalizedSchema,
    ranges: z.array(AnalogRangeSchema).min(1),
    visual: z.enum(["none", "servo"]).default("none"),
  }),
  z.object({
    kind: z.literal("digital"),
    /** As for "analog": for a part that is not on an Uno pin (a switch, an electromagnet). */
    intro: LocalizedSchema.optional(),
    control: LocalizedSchema,
    readingLabel: z.string(),
    onValue: z.string(),
    offValue: z.string(),
    onLabel: LocalizedSchema,
    offLabel: LocalizedSchema,
    visual: z.enum([
      "led-red",
      "led-green",
      "led-yellow",
      "led-blue",
      "buzzer",
      "button",
      "relay",
      "fan",
    ]),
  }),
  z.object({
    kind: z.literal("ohms"),
    /** Choices offered on the slider, in ohms. */
    values: z.array(z.number().positive()).min(2),
    initial: z.number().positive(),
  }),
]);
export type TryIt = z.infer<typeof TryItSchema>;

export const PartSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: LocalizedSchema,
  category: PartCategorySchema,
  level: LevelSchema,
  /** One line: the part's job in a project. */
  job: LocalizedSchema,
  description: LocalizedSchema,
  /** Served from public/; swap for a photo or a Wokwi drawing by changing this path. */
  image: z.string().regex(/^\/parts\/[a-z0-9-]+\.(svg|png|jpg|webp)$/),
  pins: z.array(PinSchema),
  /** Safe operating range; the safety checker (M5) blocks parts used outside it. */
  ratedVoltage: z.object({ min: z.number().nonnegative(), max: z.number().positive() }).nullable(),
  /** e.g. "wokwi-led"; the simulator (M2) renders this element. */
  wokwiElement: z.string().nullable(),
  /** Which simulator model drives this part (M2). */
  simModel: z.enum([
    "board",
    "none",
    "led",
    "resistor",
    "button",
    "potentiometer",
    "analog-sensor",
    "dht",
    "ultrasonic",
    "buzzer",
    "servo",
    "lcd-i2c",
    "relay",
    "fan",
    // The arena's machines (lib/arena/wiring.ts reads these): no model in the pin simulator.
    "motor-driver",
    "dc-motor",
    "battery",
    "motion-sensor",
    "joystick",
    // The first circuit's parts (lib/bench): no Uno, the bench works the current out itself.
    "cell",
    "bulb",
    "switch",
    "fuse",
    "electromagnet",
    "voltmeter",
    "ammeter",
    "object",
  ]),
  /** Default prop values in a netlist, e.g. { "ohms": 220 }. */
  defaultProps: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
  beginnerMistakes: z.array(LocalizedSchema),
  codeExample: z.string().nullable(),
  salvageable: z.boolean(),
  salvageFrom: LocalizedSchema.optional(),
  /** Rough local price, so the Parts agent can prefer cheap parts. */
  typicalCostPkr: z.number().nonnegative().optional(),
  /** Needs an adult / teacher check before a real build (e.g. relay modules). */
  flagged: z.boolean().default(false),
  tryIt: TryItSchema.nullable(),
});
export type Part = z.infer<typeof PartSchema>;
