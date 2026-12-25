import { describe, expect, it } from "vitest";
import type { Netlist, WireColor } from "@/lib/netlist/schema";
import { getStarterProject, STARTER_PROJECTS } from "@/lib/projects";
import { checkSafety, type SafetyPartLookup } from "@/lib/safety/checker";
import { unsafeIdea } from "@/lib/safety/idea";
import { libraryLookup } from "@/lib/safety/library";

const reference = (): Netlist =>
  structuredClone(getStarterProject("thirsty-plant-alarm")!.referenceCircuit!);

const end = (key: string) => {
  const [c, pin] = key.split(".") as [string, string];
  return { c, pin };
};
const wire = (from: string, to: string, color: WireColor = "signal") => ({
  from: end(from),
  to: end(to),
  color,
});
const without = (n: Netlist, from: string, to: string): Netlist => ({
  ...n,
  wires: n.wires.filter(
    (w) => !(`${w.from.c}.${w.from.pin}` === from && `${w.to.c}.${w.to.pin}` === to),
  ),
});
const withWires = (n: Netlist, ...wires: ReturnType<typeof wire>[]): Netlist => ({
  ...n,
  wires: [...n.wires, ...wires],
});
const withPart = (n: Netlist, id: string, part: string, props = {}): Netlist => ({
  ...n,
  components: [...n.components, { id, part, x: 0, y: 0, props }],
});
const check = (n: Netlist, lookup: SafetyPartLookup = libraryLookup) => checkSafety(n, lookup);
const rules = (n: Netlist) => check(n).issues.map((i) => `${i.rule}:${i.level}`);
const empty = (): Netlist => ({ board: "arduino-uno", components: [], wires: [] });

describe("the safety checker (brief §5)", () => {
  it("passes every starter project's reference circuit", () => {
    for (const p of STARTER_PROJECTS) {
      if (p.referenceCircuit)
        expect(check(p.referenceCircuit), p.slug).toEqual({ status: "pass", issues: [] });
    }
  });

  it("passes the demo's D7 bug: a wrong pin is a logic mistake, not a safety one", () => {
    const n = reference();
    for (const w of n.wires) if (w.from.pin === "D8") w.from.pin = "D7";
    expect(check(n).status).toBe("pass");
  });

  it("passes an empty board", () => {
    expect(check(empty())).toEqual({ status: "pass", issues: [] });
  });

  describe("LEDs", () => {
    it("blocks an LED with no resistor, and says which pin drives it", () => {
      const n = withWires(
        without(reference(), "led1.C", "r1.2"),
        wire("led1.C", "uno.GND", "ground"),
      );
      const r = check(n);
      expect(r.status).toBe("block");
      expect(r.issues[0]).toMatchObject({
        rule: "noResistor",
        level: "block",
        componentIds: ["led1"],
        values: { pin: "D8" },
      });
      expect(r.issues[0]!.message).toContain("220");
    });

    it("counts a resistor on either leg", () => {
      // D8 → 220 Ω → LED → GND instead of D8 → LED → 220 Ω → GND.
      let n = without(
        without(without(reference(), "uno.D8", "led1.A"), "led1.C", "r1.2"),
        "r1.1",
        "uno.GND",
      );
      n = withWires(
        n,
        wire("uno.D8", "r1.1"),
        wire("r1.2", "led1.A"),
        wire("led1.C", "uno.GND", "ground"),
      );
      expect(check(n).status).toBe("pass");
    });

    it("warns above 20 mA and blocks above 40 mA", () => {
      const at = (ohms: number) => {
        const n = reference();
        n.components.find((c) => c.id === "r1")!.props = { ohms };
        return check(n).issues.find((i) => i.rule === "ledCurrent");
      };
      expect(at(220)).toBeUndefined(); // ~14 mA
      expect(at(100)).toMatchObject({ level: "warn", values: { ma: 30, ohms: 100, pin: "D8" } });
      expect(at(47)).toMatchObject({ level: "block", values: { ma: 64 } });
    });

    it("checks an always-on LED on 5V too", () => {
      const n = withWires(
        without(reference(), "uno.D8", "led1.A"),
        wire("uno.5V", "led1.A", "power"),
      );
      expect(check(n).status).toBe("pass");
      const bare = withWires(
        without(without(reference(), "uno.D8", "led1.A"), "led1.C", "r1.2"),
        wire("uno.5V", "led1.A", "power"),
        wire("led1.C", "uno.GND", "ground"),
      );
      expect(rules(bare)).toContain("noResistor:block");
    });

    it("leaves a half-wired LED to the wiring checks", () => {
      expect(check(without(reference(), "uno.D8", "led1.A")).status).toBe("pass");
    });
  });

  describe("shorts", () => {
    it("blocks 5V wired straight to GND", () => {
      const r = check(withWires(reference(), wire("uno.5V", "uno.GND", "power")));
      expect(r.status).toBe("block");
      expect(r.issues).toContainEqual(
        expect.objectContaining({ rule: "short", values: { pin: "5V" } }),
      );
    });

    it("blocks a short through a part's pins (a sensor's VCC and GND joined)", () => {
      expect(rules(withWires(reference(), wire("soil1.VCC", "soil1.GND", "power")))).toContain(
        "short:block",
      );
    });

    it("blocks two supplies joined", () => {
      const r = check(withWires(empty(), wire("uno.5V", "uno.3V3", "power")));
      expect(r.issues).toEqual([
        expect.objectContaining({
          rule: "suppliesJoined",
          level: "block",
          values: { a: "5V", b: "3V3" },
        }),
      ]);
    });
  });

  describe("supply voltage", () => {
    it("blocks a 5.5 V sensor on VIN (up to 12 V)", () => {
      const n = withWires(
        without(reference(), "uno.5V", "soil1.VCC"),
        wire("uno.VIN", "soil1.VCC", "power"),
      );
      expect(check(n).issues[0]).toMatchObject({
        rule: "overVoltage",
        level: "block",
        componentIds: ["soil1"],
        values: { pin: "VIN", volts: 12, max: 5.5 },
      });
    });

    it("only warns when a part gets too little (it may not work, it cannot burn)", () => {
      let n = withPart(empty(), "relay1", "relay-module");
      n = withWires(
        n,
        wire("uno.3V3", "relay1.VCC", "power"),
        wire("relay1.GND", "uno.GND", "ground"),
      );
      const r = check(n);
      expect(r.status).toBe("warn");
      expect(r.issues).toContainEqual(
        expect.objectContaining({
          rule: "underVoltage",
          level: "warn",
          values: { pin: "3V3", volts: 3.3, min: 5 },
        }),
      );
    });

    it("blocks a relay or servo powered from a signal pin", () => {
      let n = withPart(empty(), "servo1", "servo-sg90");
      n = withWires(n, wire("uno.D5", "servo1.V+"), wire("servo1.GND", "uno.GND", "ground"));
      expect(check(n).issues[0]).toMatchObject({
        rule: "pinPower",
        level: "block",
        values: { pin: "D5" },
      });
    });

    it("blocks a fan that takes its power from a signal pin, and passes it on 5V", () => {
      const fan = withPart(empty(), "fan1", "fan-module-l9110");
      const control = [wire("uno.D9", "fan1.INA"), wire("uno.D10", "fan1.INB")];
      const ground = wire("fan1.GND", "uno.GND", "ground");
      const fromPin = withWires(fan, ...control, wire("uno.D5", "fan1.VCC"), ground);
      expect(check(fromPin).issues[0]).toMatchObject({ rule: "pinPower", level: "block" });
      const from5V = withWires(fan, ...control, wire("uno.5V", "fan1.VCC", "power"), ground);
      expect(check(from5V).status).toBe("pass");
    });

    it("allows a small sensor powered from a pin (a common trick to save the probe)", () => {
      const n = withWires(without(reference(), "uno.5V", "soil1.VCC"), wire("uno.D7", "soil1.VCC"));
      expect(check(n).status).toBe("pass");
    });
  });

  it("warns when an analog sensor is on a digital pin", () => {
    const n = withWires(
      without(reference(), "soil1.AOUT", "uno.A0"),
      wire("soil1.AOUT", "uno.D4", "analog"),
    );
    expect(check(n).issues).toEqual([
      expect.objectContaining({ rule: "analogOnDigital", level: "warn", values: { pin: "D4" } }),
    ]);
  });

  it("asks for an adult's check when a relay is used", () => {
    let n = withPart(empty(), "relay1", "relay-module");
    n = withWires(
      n,
      wire("uno.5V", "relay1.VCC", "power"),
      wire("relay1.GND", "uno.GND", "ground"),
    );
    expect(check(n)).toEqual({
      status: "warn",
      issues: [
        expect.objectContaining({ rule: "adultCheck", level: "warn", componentIds: ["relay1"] }),
      ],
    });
  });

  it("blocks a part that is not in the verified library", () => {
    const r = check(withPart(reference(), "x1", "mains-transformer"));
    expect(r.issues[0]).toMatchObject({
      rule: "unverifiedPart",
      level: "block",
      componentIds: ["x1"],
    });
  });

  it("lists blocks before warnings", () => {
    const n = withWires(
      without(reference(), "soil1.AOUT", "uno.A0"),
      wire("soil1.AOUT", "uno.D4", "analog"),
      wire("uno.5V", "uno.GND", "power"),
    );
    expect(check(n).issues.map((i) => i.level)).toEqual(["block", "warn"]);
  });
});

describe("unsafe ideas (a backstop for the Planner)", () => {
  it.each([
    ["a lamp that runs on 220V from the wall", "mains"],
    ["switch my wall socket on from my phone", "mains"],
    ["control the AC mains fan", "mains"],
    ["ghar ki bijli se chalne wala bulb", "mains"],
    ["بجلی کا ساکٹ خود بخود بند ہو جائے", "mains"],
    ["build a taser for my school bag", "highVoltage"],
    ["a high voltage tesla coil", "highVoltage"],
    ["hack a lithium battery to make it stronger", "battery"],
    ["open an 18650 cell", "battery"],
    ["a bomb timer", "weapon"],
  ])("blocks %j (%s)", (idea, topic) => {
    expect(unsafeIdea(idea)).toBe(topic);
  });

  it.each([
    "tell me when my plant needs water",
    "a night light that turns on when it gets dark",
    "plug in the USB cable and show the temperature",
    "an ACTIVE buzzer for my door",
    "fix my project with a hot glue gun",
    "a 5V fan that turns on when it is hot",
    "جب میرے پودے کو پانی چاہیے تو مجھے بتائے",
    "a battery level meter for my solar panel",
  ])("lets %j through", (idea) => {
    expect(unsafeIdea(idea)).toBeNull();
  });
});
