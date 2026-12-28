import { describe, expect, it } from "vitest";
import type { Netlist } from "@/lib/netlist/schema";
import { PARTS } from "@/lib/parts";
import { asksToBuild, parseCommand, tidy, voiceSpot, type VoicePart } from "@/lib/voice/commands";

const partsIn = (locale: "en" | "ur"): VoicePart[] =>
  PARTS.map((p) => ({ slug: p.slug, name: p.name[locale] ?? p.name.en, pins: p.pins }));
const parts = partsIn("en");

const bench = (...slugs: string[]): Netlist => ({
  board: "arduino-uno",
  components: slugs.map((part, i) => ({ id: `${part}-${i}`, part, x: 0, y: 0, props: {} })),
  wires: [],
});
const hear = (text: string, netlist: Netlist = bench(), list = parts) =>
  parseCommand(text, { parts: list, netlist });

describe("voice commands: adding a part", () => {
  it.each([
    ["Add a red LED", "led-red"],
    ["add an LED.", "led-red"],
    ["Please add a green light", "led-green"],
    ["put a buzzer on the board", "piezo-buzzer"],
    ["add a light sensor", "ldr"],
    ["add a temperature sensor", "dht11"],
    ["place a button", "push-button"],
    ["add another resistor", "resistor"],
    ["Add the distance sensor", "hc-sr04"],
    ["add a screen", "lcd-16x2-i2c"],
    ["add a servo motor", "servo-sg90"],
  ])("%s", (said, slug) => {
    expect(hear(said)).toEqual({ kind: "addPart", slug });
  });

  it("says so when no part has that name", () => {
    expect(hear("add a flux capacitor")).toEqual({ kind: "unclear", why: "noPart" });
  });

  it("takes a long sentence as an idea for the AI helper, not as a part", () => {
    const said = "Add a buzzer that beeps when the soil in my plant pot is dry";
    expect(hear(said)).toEqual({ kind: "idea", text: said });
    expect(hear("I want an alarm for my thirsty plant").kind).toBe("idea");
  });

  it("understands the Urdu names the lab shows", () => {
    const ur = partsIn("ur");
    expect(hear("ایک سرخ ایل ای ڈی لگاؤ", bench(), ur)).toEqual({
      kind: "addPart",
      slug: "led-red",
    });
    expect(hear("بزر شامل کریں", bench(), ur)).toEqual({ kind: "addPart", slug: "piezo-buzzer" });
  });
});

describe("voice commands: joining pins", () => {
  const withLed = bench("led-red", "resistor");

  it("joins an Uno pin to a part, choosing the pin that fits the other end", () => {
    expect(hear("Connect pin 13 to the LED", withLed)).toEqual({
      kind: "connect",
      a: { c: "uno", pin: "D13" },
      b: { c: "led-red-0", pin: "A" },
    });
    expect(hear("connect the LED to ground", withLed)).toEqual({
      kind: "connect",
      a: { c: "led-red-0", pin: "C" },
      b: { c: "uno", pin: "GND" },
    });
    expect(hear("attach the wire from pin thirteen to the LED's long leg", withLed)).toMatchObject({
      a: { c: "uno", pin: "D13" },
      b: { c: "led-red-0", pin: "A" },
    });
    expect(hear("wire the LED's short leg to ground", withLed)).toMatchObject({
      a: { c: "led-red-0", pin: "C" },
    });
  });

  it("reads analog pins, 5 volts and digital pins said in different ways", () => {
    const sensors = bench("potentiometer", "hc-sr04");
    expect(hear("connect the knob to A0", sensors)).toMatchObject({
      a: { c: "potentiometer-0", pin: "SIG" },
      b: { c: "uno", pin: "A0" },
    });
    expect(hear("connect the knob to 5 volts", sensors)).toMatchObject({
      a: { pin: "VCC" },
      b: { c: "uno", pin: "5V" },
    });
    expect(hear("connect digital pin 9 to the distance sensor trigger", sensors)).toMatchObject({
      a: { c: "uno", pin: "D9" },
      b: { c: "hc-sr04-1", pin: "TRIG" },
    });
    expect(hear("connect the distance sensor echo to pin 8", sensors)).toMatchObject({
      a: { c: "hc-sr04-1", pin: "ECHO" },
      b: { c: "uno", pin: "D8" },
    });
  });

  it("uses a resistor's free leg the second time", () => {
    const first = hear("connect pin 13 to the resistor", withLed);
    expect(first).toMatchObject({ b: { c: "resistor-1", pin: "1" } });
    const wired: Netlist = {
      ...withLed,
      wires: [
        { from: { c: "uno", pin: "D13" }, to: { c: "resistor-1", pin: "1" }, color: "signal" },
      ],
    };
    expect(hear("connect the resistor and the LED", wired)).toEqual({
      kind: "connect",
      a: { c: "resistor-1", pin: "2" },
      b: { c: "led-red-0", pin: "A" },
    });
  });

  it("means the newest part when there are two of a kind", () => {
    expect(hear("connect pin 2 to the LED", bench("led-red", "led-red"))).toMatchObject({
      b: { c: "led-red-1" },
    });
  });

  it("explains what is missing instead of guessing", () => {
    expect(hear("connect pin 13 to the buzzer", withLed)).toEqual({
      kind: "unclear",
      why: "notOnBench",
    });
    // One end is clear and the other is not: the wire is held there for the student to finish.
    expect(hear("connect pin 13 to the moon", withLed)).toEqual({
      kind: "startWire",
      from: { c: "uno", pin: "D13" },
    });
    expect(hear("connect pin 13 to ground", withLed)).toEqual({ kind: "unclear", why: "sameEnd" });
  });

  it("joins pins in Urdu", () => {
    expect(hear("پن 13 کو ایل ای ڈی سے جوڑو", withLed, partsIn("ur"))).toEqual({
      kind: "connect",
      a: { c: "uno", pin: "D13" },
      b: { c: "led-red-0", pin: "A" },
    });
    expect(hear("ایل ای ڈی کو گراؤنڈ سے جوڑیں", withLed, partsIn("ur"))).toMatchObject({
      a: { c: "led-red-0", pin: "C" },
      b: { c: "uno", pin: "GND" },
    });
  });
});

describe("voice commands: showing where a wire can go", () => {
  const b = bench("piezo-buzzer", "led-red");
  const held = (pin: string) => ({ parts, netlist: b, pending: { c: "led-red-1", pin } });

  it("makes no wire when no place is named: the lab lights up where one can start", () => {
    for (const said of [
      "connect a wire",
      "connect to wire",
      "connect to something",
      "connect two wires",
      "connect the wires",
      "Connect.",
      "add a wire",
      "I want to connect a wire",
      "let's connect something",
      "تار جوڑو",
      "کسی چیز سے جوڑو",
    ]) {
      expect(hear(said, b), said).toEqual({ kind: "startWire", from: null });
    }
    // A verb by itself is talk in the room, unless it is "connect".
    expect(hear("wire", b).kind).toBe("idea");
  });

  it("holds the wire at the end that was named, on a pin with no wire yet", () => {
    const long = { kind: "startWire", from: { c: "led-red-1", pin: "A" } };
    expect(hear("connect the LED to something", b)).toEqual(long);
    expect(hear("connect it somewhere", b)).toEqual(long);
    expect(hear("connect the LED to the Arduino", b)).toEqual(long);
    expect(hear("connect the LED's short leg to something", b)).toEqual({
      kind: "startWire",
      from: { c: "led-red-1", pin: "C" },
    });
    const half: Netlist = {
      ...b,
      wires: [{ from: { c: "uno", pin: "D8" }, to: { c: "led-red-1", pin: "A" }, color: "signal" }],
    };
    expect(hear("connect the LED to something", half)).toEqual({
      kind: "startWire",
      from: { c: "led-red-1", pin: "C" },
    });
  });

  it("finishes a held wire from a place said by itself", () => {
    const from = { c: "led-red-1", pin: "A" };
    expect(parseCommand("pin 8", held("A"))).toEqual({
      kind: "connect",
      a: from,
      b: { c: "uno", pin: "D8" },
    });
    expect(parseCommand("to the buzzer", held("A"))).toEqual({
      kind: "connect",
      a: from,
      b: { c: "piezo-buzzer-0", pin: "+" },
    });
    // "It" is the held wire, not the newest part's usual pin.
    expect(parseCommand("connect it to ground", held("A"))).toEqual({
      kind: "connect",
      a: from,
      b: { c: "uno", pin: "GND" },
    });
  });

  it("does not take other talk as the end of a held wire", () => {
    expect(parseCommand("explain this", held("A")).kind).toBe("explain");
    expect(parseCommand("add a buzzer", held("A"))).toEqual({
      kind: "addPart",
      slug: "piezo-buzzer",
    });
    // A question about a part is answered from the library; the wire stays held.
    expect(parseCommand("what does the buzzer do", held("A"))).toEqual({
      kind: "whatIs",
      slug: "piezo-buzzer",
    });
    expect(parseCommand("the buzzer is loud today", held("A")).kind).toBe("idea");
    // With no wire held, a place by itself is nothing to do.
    expect(hear("pin 8", b).kind).toBe("idea");
  });
});

describe("voice commands: wiring the part just added", () => {
  const wire = (pin: string, to: string, id = "led-red-1") => ({
    a: { c: id, pin },
    b: { c: "uno", pin: to },
  });

  it("takes 'it' and 'its long leg' as the newest part on the bench", () => {
    const b = bench("piezo-buzzer", "led-red");
    expect(hear("connect it to pin 8", b)).toEqual({
      kind: "connect",
      a: { c: "led-red-1", pin: "A" },
      b: { c: "uno", pin: "D8" },
    });
    expect(hear("connect its short leg to ground", b)).toMatchObject({
      a: { c: "led-red-1", pin: "C" },
      b: { c: "uno", pin: "GND" },
    });
    expect(hear("connect pin 9 to the other leg", b)).toMatchObject({
      a: { c: "uno", pin: "D9" },
      b: { c: "led-red-1" },
    });
    // Nothing on the bench: there is no "it" yet.
    expect(hear("connect it to pin 8")).toEqual({ kind: "unclear", why: "noPart" });
  });

  it("wires a whole part when only the part is named", () => {
    const b = bench("piezo-buzzer", "led-red");
    const led = { kind: "wireUp", id: "led-red-1", wires: [wire("A", "D2"), wire("C", "GND")] };
    for (const said of [
      "connect the LED",
      "connect wires to the LED",
      "wire it up",
      "connect it",
      "hook up the led",
      "ایل ای ڈی جوڑو",
    ]) {
      expect(hear(said, b, said.includes("جوڑو") ? partsIn("ur") : parts), said).toEqual(led);
    }
  });

  it("gives each signal a free Uno pin of its kind, and power and ground their own", () => {
    const b: Netlist = {
      ...bench("hc-sr04", "potentiometer", "servo-sg90", "lcd-16x2-i2c"),
      wires: [{ from: { c: "uno", pin: "D2" }, to: { c: "x", pin: "1" }, color: "signal" }],
    };
    expect(hear("connect the distance sensor", b)).toMatchObject({
      wires: [
        wire("VCC", "5V", "hc-sr04-0"),
        wire("TRIG", "D3", "hc-sr04-0"),
        wire("ECHO", "D4", "hc-sr04-0"),
        wire("GND", "GND", "hc-sr04-0"),
      ],
    });
    expect(hear("connect the knob", b)).toMatchObject({
      wires: expect.arrayContaining([wire("SIG", "A0", "potentiometer-1")]),
    });
    expect(hear("wire up the servo", b)).toMatchObject({
      wires: expect.arrayContaining([wire("SIG", "D9", "servo-sg90-2")]),
    });
    expect(hear("connect the screen", b)).toMatchObject({
      wires: expect.arrayContaining([
        wire("SDA", "A4", "lcd-16x2-i2c-3"),
        wire("SCL", "A5", "lcd-16x2-i2c-3"),
      ]),
    });
  });

  it("says so when there is nothing left to wire, or no way to guess", () => {
    const done: Netlist = {
      ...bench("led-red"),
      wires: [
        { from: { c: "led-red-0", pin: "A" }, to: { c: "uno", pin: "D8" }, color: "signal" },
        { from: { c: "led-red-0", pin: "C" }, to: { c: "uno", pin: "GND" }, color: "ground" },
      ],
    };
    expect(hear("connect the LED", done)).toEqual({ kind: "unclear", why: "wired" });
    expect(hear("connect the resistor", bench("resistor"))).toEqual({
      kind: "unclear",
      why: "noPin",
    });
    expect(hear("connect the buzzer", bench("led-red"))).toEqual({
      kind: "unclear",
      why: "notOnBench",
    });
    // Talk in the room is still left alone.
    expect(hear("connect the dots", bench("led-red")).kind).toBe("idea");
  });

  it("hears 'to' said as 'two', 'too' or '2'", () => {
    const b = bench("led-red");
    for (const said of [
      "connect the LED 2 pin 8",
      "connect the led two pin 8",
      "connect led too pin 8",
    ]) {
      expect(hear(said, b), said).toMatchObject({
        kind: "connect",
        a: { c: "led-red-0", pin: "A" },
        b: { c: "uno", pin: "D8" },
      });
    }
    // A real "to" still wins: pin 2 is a pin, not the word.
    expect(hear("connect pin 2 to the LED", b)).toMatchObject({ a: { c: "uno", pin: "D2" } });
  });
});

describe("voice commands: the rest", () => {
  it("removes a part that is on the bench", () => {
    expect(hear("remove the buzzer", bench("led-red", "piezo-buzzer"))).toEqual({
      kind: "removePart",
      id: "piezo-buzzer-1",
    });
    expect(hear("delete the buzzer", bench("led-red"))).toEqual({
      kind: "unclear",
      why: "notOnBench",
    });
  });

  it.each([
    ["Run", "run"],
    ["run it", "run"],
    ["start the simulation", "run"],
    ["Stop.", "stop"],
    ["undo that", "undo"],
    ["Yes please", "yes"],
    ["okay", "yes"],
    ["چلاؤ", "run"],
    ["روکو", "stop"],
    ["ہاں", "yes"],
  ])("%s", (said, kind) => {
    expect(hear(said).kind).toBe(kind);
  });

  it("hands anything else to the AI helper as it was said", () => {
    expect(hear("  An alarm that beeps when my plant is thirsty ")).toEqual({
      kind: "idea",
      text: "An alarm that beeps when my plant is thirsty",
    });
  });

  it("tidies what the browser heard", () => {
    expect(tidy("Connect Pin 13, to the LED's leg!")).toBe("connect pin 13 to the led s leg");
    expect(tidy("پن ۱۳")).toBe("پن 13");
    expect(tidy("3.3 volts")).toBe("3point3 volts");
  });

  it("starts a project only when a sentence asks for one (the microphone stays open)", () => {
    for (const said of [
      "Build an alarm that beeps when my plant is thirsty",
      "can you make a night light",
      "Let's build a doorbell",
      "I want an alarm for my thirsty plant",
      "Add a buzzer that beeps when the soil in my plant pot is dry",
      "پیاسے پودے کے لیے الارم بناؤ",
      "مجھے رات کی بتی چاہیے",
    ])
      expect(asksToBuild(said), said).toBe(true);
    for (const said of [
      "so as you can see, the robot is carrying the part",
      "okay thank you everyone",
      "what do you think about this one",
      "یہ دیکھیں، روبوٹ کام کر رہا ہے",
    ])
      expect(asksToBuild(said), said).toBe(false);
  });

  it("answers a question about the project, and says so when it cannot answer", () => {
    for (const said of [
      "Explain the project to me",
      "can you explain this circuit",
      "Hey buddy, explain this",
      "What does this do?",
      "how does it work",
      "What is this?",
      "how does the robot work",
      "tell me about this project",
      "what did you build",
      "یہ پروجیکٹ سمجھاؤ",
    ])
      expect(hear(said).kind, said).toBe("explain");
    expect(hear("what can you do").kind).toBe("help");
    expect(hear("Hi buddy!").kind).toBe("hello");
    for (const said of ["Why is the sky blue?", "who are you", "Buddy, what do you think?"])
      expect(hear(said).kind, said).toBe("question");
    // Talk in the room that is not for the helper stays an idea it does not act on.
    for (const said of ["what do you think about this one", "okay thank you everyone"])
      expect(hear(said).kind, said).toBe("idea");
    // A sentence that asks for a build is still an idea, however it starts.
    expect(hear("Buddy, build an alarm for my plant").kind).toBe("idea");
    expect(asksToBuild("Buddy, build an alarm for my plant")).toBe(true);
    expect(hear("buddy add a red LED").kind).toBe("addPart");
  });

  it("never drops two new parts on the same spot", () => {
    const spots = Array.from({ length: 12 }, (_, i) => voiceSpot(i));
    expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(12);
  });
});
