// The deterministic safety rules (brief §5, "Deterministic safety checker"). Plain code over the
// part data: the AI may explain a result but never decides it. Pure, Zod-free and environment-free,
// so the same rules run in the lab (live, on the phone) and on the server (the agent loop's tests).
import type { PinTypeLite } from "@/lib/netlist/bindings";
import { BOARD_ID, Circuit, isAnalogPin, isDigitalPin, type BoardReach } from "@/lib/netlist/graph";
import type { Netlist } from "@/lib/netlist/schema";
import { currentVerdict, ledCurrentMa } from "@/lib/parts/try-it";

/** What a rule needs to know about a part (a subset of the library's part data). */
export type SafetyPart = {
  simModel: string;
  pins: { id: string; type: PinTypeLite }[];
  /** Safe supply range; null for parts with no supply (wires, resistors). */
  ratedVoltage: { min: number; max: number } | null;
  /** Needs an adult's check before a real build (the relay module). */
  flagged: boolean;
};
/** Undefined means the part is not in our verified library. */
export type SafetyPartLookup = (slug: string) => SafetyPart | undefined;

export type SafetyLevel = "warn" | "block";
export type SafetyRule =
  | "unverifiedPart"
  | "noResistor"
  | "ledCurrent"
  | "short"
  | "suppliesJoined"
  | "overVoltage"
  | "underVoltage"
  | "pinPower"
  | "analogOnDigital"
  | "adultCheck";

export type SafetyIssue = {
  rule: SafetyRule;
  level: SafetyLevel;
  /** The parts involved, so the lab can point at them. */
  componentIds: string[];
  /** Numbers and pins for the student's message (messages/*.json: workspace.safety.*). */
  values: Record<string, string | number>;
  /** One English line for the AI that fixes it. Students see the translated message instead. */
  message: string;
};

/** The voltage each board supply pin can give. VIN is whatever is plugged in: up to 12 V on an Uno. */
const SUPPLY_VOLTS: Record<string, number> = { "5V": 5, "3V3": 3.3, VIN: 12 };
/** A digital pin set HIGH gives 5 V, but only about 20 mA. */
const PIN_VOLTS = 5;
/** Parts that draw far more than a pin can give: they need the 5V pin. */
const HEAVY_MODELS = new Set(["relay", "servo", "fan"]);
const ANALOG_MODELS = new Set(["analog-sensor", "potentiometer"]);

type Context = { netlist: Netlist; circuit: Circuit; lookup: SafetyPartLookup };
type Rule = (ctx: Context) => SafetyIssue[];

/** Each component with its part data (unverified parts are left to their own rule). */
function parts(ctx: Context) {
  return ctx.netlist.components.flatMap((c) => {
    const part = ctx.lookup(c.part);
    return part ? [{ id: c.id, slug: c.part, part }] : [];
  });
}

const reachOf = (ctx: Context, id: string, pin: string): BoardReach[] =>
  ctx.circuit.reach(`${id}.${pin}`);

/** Board pins wired straight to a pin (no resistor between). */
const directPins = (reach: BoardReach[]) =>
  reach.filter((r) => r.ohms === 0).map((r) => r.boardPin);

export const unverifiedPart: Rule = (ctx) =>
  ctx.netlist.components
    .filter((c) => !ctx.lookup(c.part))
    .map((c) => ({
      rule: "unverifiedPart",
      level: "block",
      componentIds: [c.id],
      values: { part: c.part },
      message: `${c.id} (${c.part}) is not in the verified parts library. Use only verified parts.`,
    }));

/**
 * Every LED needs a resistor in series (on either leg), and the current it allows must stay
 * at or under 20 mA (warn above, block above 40 mA, like the Try it live panel).
 */
export const ledCurrent: Rule = (ctx) => {
  const issues: SafetyIssue[] = [];
  for (const { id, part } of parts(ctx)) {
    if (part.simModel !== "led") continue;
    const sources = reachOf(ctx, id, "A").filter(
      (r) => isDigitalPin(r.boardPin) || r.boardPin in SUPPLY_VOLTS,
    );
    const ground = reachOf(ctx, id, "C").filter((r) => r.boardPin === "GND");
    if (sources.length === 0 || ground.length === 0) continue; // not a full circuit yet
    const groundOhms = Math.min(...ground.map((g) => g.ohms));
    // The worst case: the source with the least resistance on the way.
    const source = sources.reduce((a, b) => (a.ohms <= b.ohms ? a : b));
    const ohms = source.ohms + groundOhms;
    const volts = SUPPLY_VOLTS[source.boardPin] ?? PIN_VOLTS;
    const pin = source.boardPin;
    if (ohms <= 0) {
      issues.push({
        rule: "noResistor",
        level: "block",
        componentIds: [id],
        values: { pin },
        message: `${id} has no resistor in series (anode on ${pin}). Add a resistor (220 Ω) between the LED and the pin or GND.`,
      });
      continue;
    }
    const ma = ledCurrentMa(ohms, volts);
    const verdict = currentVerdict(ma);
    if (verdict === "warn" || verdict === "block") {
      issues.push({
        rule: "ledCurrent",
        level: verdict,
        componentIds: [id],
        values: { ma: Math.round(ma), ohms, pin },
        message: `${id} would draw about ${Math.round(ma)} mA (${ohms} Ω from ${pin}); keep it at or under 20 mA with a bigger resistor (220 Ω).`,
      });
    }
  }
  return issues;
};

/** A supply pin wired straight to GND, or two different supplies wired together. */
export const shorts: Rule = (ctx) => {
  const issues: SafetyIssue[] = [];
  const supplies = Object.keys(SUPPLY_VOLTS);
  for (const s of supplies) {
    if (ctx.circuit.sameNet(`${BOARD_ID}.${s}`, `${BOARD_ID}.GND`)) {
      issues.push({
        rule: "short",
        level: "block",
        componentIds: [],
        values: { pin: s },
        message: `${s} is wired straight to GND: a short circuit. Remove that wire.`,
      });
    }
  }
  for (let i = 0; i < supplies.length; i++) {
    for (let j = i + 1; j < supplies.length; j++) {
      const [a, b] = [supplies[i]!, supplies[j]!];
      if (ctx.circuit.sameNet(`${BOARD_ID}.${a}`, `${BOARD_ID}.${b}`)) {
        issues.push({
          rule: "suppliesJoined",
          level: "block",
          componentIds: [],
          values: { a, b },
          message: `${a} and ${b} are wired together. Two supplies must never be joined.`,
        });
      }
    }
  }
  return issues;
};

/**
 * Each part's power pins against its rated voltage. Too much can burn a part out (block);
 * too little only stops it working (warn). Heavy parts must not take power from a signal pin.
 */
export const supplyVoltage: Rule = (ctx) => {
  const issues: SafetyIssue[] = [];
  for (const { id, part } of parts(ctx)) {
    for (const pin of part.pins.filter((p) => p.type === "power")) {
      const direct = directPins(reachOf(ctx, id, pin.id));
      const fromSignal = direct.find(isDigitalPin);
      if (fromSignal && HEAVY_MODELS.has(part.simModel)) {
        issues.push({
          rule: "pinPower",
          level: "block",
          componentIds: [id],
          values: { pin: fromSignal },
          message: `${id} takes its power from ${fromSignal}. A pin gives only about 20 mA; power it from 5V.`,
        });
        continue;
      }
      if (!part.ratedVoltage) continue;
      const volts = direct
        .map((p) => SUPPLY_VOLTS[p] ?? (isDigitalPin(p) ? PIN_VOLTS : undefined))
        .filter((v): v is number => v !== undefined);
      if (volts.length === 0) continue;
      const { min, max } = part.ratedVoltage;
      const high = Math.max(...volts);
      const low = Math.min(...volts);
      const where = direct.find((p) => (SUPPLY_VOLTS[p] ?? PIN_VOLTS) === high) ?? "";
      if (high > max) {
        issues.push({
          rule: "overVoltage",
          level: "block",
          componentIds: [id],
          values: { pin: where, volts: high, max },
          message: `${id} is powered from ${where} (up to ${high} V) but is rated for at most ${max} V. Use 5V or 3V3 as rated.`,
        });
      } else if (low < min) {
        const lowPin = direct.find((p) => (SUPPLY_VOLTS[p] ?? PIN_VOLTS) === low) ?? "";
        issues.push({
          rule: "underVoltage",
          level: "warn",
          componentIds: [id],
          values: { pin: lowPin, volts: low, min },
          message: `${id} is powered from ${lowPin} (${low} V) but needs at least ${min} V, so it may not work. Use 5V.`,
        });
      }
    }
  }
  return issues;
};

/** An analog sensor's signal on a digital pin cannot be read as a value. */
export const analogOnDigital: Rule = (ctx) => {
  const issues: SafetyIssue[] = [];
  for (const { id, part } of parts(ctx)) {
    if (!ANALOG_MODELS.has(part.simModel)) continue;
    for (const pin of part.pins.filter((p) => p.type === "analog")) {
      const boardPins = reachOf(ctx, id, pin.id).map((r) => r.boardPin);
      const digital = boardPins.find(isDigitalPin);
      if (digital && !boardPins.some(isAnalogPin)) {
        issues.push({
          rule: "analogOnDigital",
          level: "warn",
          componentIds: [id],
          values: { pin: digital },
          message: `${id}'s analog output is on ${digital}. Move it to an analog pin (A0 to A5) so analogRead works.`,
        });
      }
    }
  }
  return issues;
};

/** Parts flagged in the library (the relay) can switch big loads: an adult checks the real build. */
export const adultCheck: Rule = (ctx) =>
  parts(ctx)
    .filter(({ part }) => part.flagged)
    .map(({ id, slug }) => ({
      rule: "adultCheck",
      level: "warn",
      componentIds: [id],
      values: { part: slug },
      message: `${id} (${slug}) can switch big loads. Only switch things under 12 V, never a wall socket; an adult checks the real build.`,
    }));

export const RULES: Rule[] = [
  unverifiedPart,
  shorts,
  ledCurrent,
  supplyVoltage,
  analogOnDigital,
  adultCheck,
];

export type { Context as SafetyContext };
