// Turns a spoken sentence into one thing to do in the lab: add a part, join two pins, take a
// part away, run, stop, undo, say yes, or hand the sentence to the AI helper as an idea.
// Pure and Zod-free (no browser, no React), so it is unit-tested and the lab imports it.
//
// shortcut: fixed sentence shapes and a word list, not real understanding. "Add a red LED" and
// "connect pin 13 to the LED" work; "put the light where the button was" does not. Upgrade to a
// Claude call with the lab's tools (lib/agents/tools.ts) when live mode is in use.
import type { PinTypeLite } from "@/lib/netlist/bindings";
import { BOARD_ID } from "@/lib/netlist/graph";
import type { Endpoint, Netlist } from "@/lib/netlist/schema";
import { usualBoardPins } from "@/lib/workspace/targets";

/** What the parser needs of a part. The lab's `WorkspacePart` fits. */
export type VoicePart = {
  slug: string;
  /** In the student's language, as the lab shows it. */
  name: string;
  pins: readonly { id: string; type: PinTypeLite; label: string }[];
};

export type VoiceContext = {
  parts: readonly VoicePart[];
  netlist: Netlist;
  /** The pin a wire is being held at, if one is: a place said by itself then finishes it. */
  pending?: Endpoint | null;
  /**
   * The first-circuit bench (lib/bench): there is no Uno, so "plus" and "minus" are a cell's
   * ends and never an Uno pin, and a switch can be closed and opened by voice.
   */
  noBoard?: boolean;
};

/** Why a sentence that looked like a command could not be done. */
export type Unclear = "noPart" | "notOnBench" | "noPin" | "sameEnd" | "wired";

export type VoiceCommand =
  | { kind: "addPart"; slug: string }
  | { kind: "connect"; a: Endpoint; b: Endpoint }
  /** "Connect the LED", "wire it up": every free pin of one part goes where it usually goes. */
  | { kind: "wireUp"; id: string; wires: { a: Endpoint; b: Endpoint }[] }
  /**
   * "Connect a wire", "connect the LED to something": no wire is made. The lab lights up the
   * pins that fit and the student points at one. `from` is the end that was named, if any.
   */
  | { kind: "startWire"; from: Endpoint | null }
  | { kind: "removePart"; id: string }
  /** "Close the switch", "switch it off" (the first-circuit bench). */
  | { kind: "setSwitch"; id: string; closed: boolean }
  /** "What is a fuse?", "what does a cell do": the part's one line from the library. */
  | { kind: "whatIs"; slug: string }
  /** "Why is it dark?", "what happened?" (the first-circuit bench says why). */
  | { kind: "why" }
  | { kind: "run" }
  | { kind: "stop" }
  | { kind: "undo" }
  | { kind: "yes" }
  /** "Explain this project", "what does it do". */
  | { kind: "explain" }
  /** "Help", "what can you do". */
  | { kind: "help" }
  | { kind: "hello" }
  /** Some other question: the helper says what it can answer, instead of saying nothing. */
  | { kind: "question" }
  | { kind: "idea"; text: string }
  | { kind: "unclear"; why: Unclear };

/** Other words students use for a part, by slug. The first part listed wins a tie. */
const ALIASES: Record<string, string> = {
  "led-red": "led lead light lamp bulb red",
  "led-green": "led lead light lamp bulb green",
  "piezo-buzzer": "buzzer beeper speaker alarm sound",
  "push-button": "button switch",
  resistor: "resistor resistance",
  ldr: "light sensor brightness ldr",
  potentiometer: "knob dial pot potentiometer",
  "lcd-16x2-i2c": "screen display lcd",
  "hc-sr04": "distance ultrasonic sensor",
  dht11: "temperature humidity heat sensor",
  "servo-sg90": "servo motor",
  "soil-moisture-capacitive": "soil moisture plant sensor",
  "water-level-sensor": "water level sensor",
  "relay-module": "relay",
  // After the parts above, so "an LED" is still the red one and "a temperature sensor" the DHT11.
  "led-yellow": "led lead light lamp bulb yellow",
  "led-blue": "led lead light lamp bulb blue",
  "fan-module-l9110": "fan blower propeller wind",
  lm35: "temperature heat sensor lm35",
  // The first-circuit bench's parts (lib/bench). They are never offered beside the Uno's parts.
  "cell-aa": "cell battery",
  "torch-bulb": "bulb lamp light torch",
  switch: "switch key",
  fuse: "fuse",
  "gear-motor-tt": "motor wheel",
  electromagnet: "electromagnet magnet coil nail",
  // Not "volts": "connect it to 5 volts" must still mean the Uno's pin.
  voltmeter: "voltmeter voltage",
  ammeter: "ammeter amps ampere",
  coin: "coin",
  pencil: "pencil",
  eraser: "eraser rubber",
};

/** Words that say nothing about which part or pin is meant. */
const FILLER = new Set(
  (
    "a an the one another new please some my me of on in at its it s leg pin wire side end part " +
    "board bench circuit arduino uno ایک کا کی کے کو پر میں والا والی ٹانگ تار"
  ).split(" "),
);

const NUMBER_WORDS: Record<string, string> = {
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  thirteen: "13",
};

/**
 * Lower case, no vowel marks or punctuation, Western digits, "LED's" as "led s". NFC, not NFKD:
 * it keeps Urdu letters such as ؤ whole, so the Urdu patterns below match what was said.
 */
export function tidy(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/(\d)\.(\d)/g, "$1point$2")
    .replace(/[^\p{L}\p{N}+\-\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const words = (text: string) => text.split(" ").filter((w) => w && !FILLER.has(w));
const singular = (w: string) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w);

/** The part whose names share the most words with what was said, among `parts`. */
function bestPart(said: string, parts: readonly VoicePart[]): VoicePart | null {
  const asked = words(said).map(singular);
  const order = Object.keys(ALIASES);
  const rank = (p: VoicePart) => {
    const i = order.indexOf(p.slug);
    return i < 0 ? order.length : i;
  };
  let best: VoicePart | null = null;
  let bestScore = 0;
  for (const part of [...parts].sort((a, b) => rank(a) - rank(b))) {
    const names = new Set(
      words(tidy(`${part.name} ${part.slug.replaceAll("-", " ")} ${ALIASES[part.slug] ?? ""}`)).map(
        singular,
      ),
    );
    const score = asked.filter((w) => names.has(w)).length;
    if (score > bestScore) {
      best = part;
      bestScore = score;
    }
  }
  return best;
}

const NUMBER = `\\d{1,2}|${Object.keys(NUMBER_WORDS).join("|")}`;
// `\b` only knows Latin letters and digits, so the Urdu words stand outside it.
const BOARD_PINS: [RegExp, (m: RegExpMatchArray) => string | null][] = [
  [/\b3point3\b|\b3v3\b|\bthree point three\b/, () => "3V3"],
  [/\b(?:5|five)\s*(?:v|volt|volts)\b|\b5\s*وولٹ|\bpower\b|بجلی/, () => "5V"],
  [/(?:\ba|\banalog|\banalogue|اے)\s*([0-5])\b/, (m) => `A${m[1]}`],
  [
    new RegExp(`(?:\\bdigital pin|\\bdigital|\\bpin|\\bd|پن)\\s*(${NUMBER})\\b`),
    (m) => {
      const n = Number(NUMBER_WORDS[m[1] ?? ""] ?? m[1]);
      return Number.isInteger(n) && n >= 0 && n <= 13 ? `D${n}` : null;
    },
  ],
  [/\b(?:ground|gnd|earth|minus|negative)\b|گراؤنڈ|منفی/, () => "GND"],
];

function boardPin(said: string): string | null {
  for (const [re, pin] of BOARD_PINS) {
    const m = said.match(re);
    const found = m && pin(m);
    if (found) return found;
  }
  return null;
}

const POSITIVE = /\b(?:long|longer|positive|plus|anode|red)\b|لمبی|مثبت/;
const NEGATIVE = /\b(?:short|shorter|negative|minus|cathode|ground|gnd|black)\b|چھوٹی|منفی|گراؤنڈ/;
const POWER = /\b(?:power|vcc|5v)\b|\b(?:5|five)\s*(?:v|volt|volts)\b/;
const SIGNAL = /\b(?:signal|data|out|output|reading)\b|سگنل/;
const SIGNALS = new Set<PinTypeLite>(["digital", "analog", "pwm", "i2c"]);

/** The pin of a part on the bench that the words (or, failing that, the other end) point at. */
function partPin(
  said: string,
  id: string,
  part: VoicePart,
  netlist: Netlist,
  other: string | null,
): string | null {
  const free = (pin: string) =>
    !netlist.wires.some(
      (w) => (w.from.c === id && w.from.pin === pin) || (w.to.c === id && w.to.pin === pin),
    );
  // A free pin first, so "connect the resistor" twice uses both of its ends.
  const pick = (ok: (p: VoicePart["pins"][number]) => boolean) =>
    (part.pins.find((p) => ok(p) && free(p.id)) ?? part.pins.find(ok))?.id ?? null;

  // A pin named out loud: "trigger", "echo", "SDA", "signal".
  const asked = words(said);
  const named = pick((p) =>
    words(tidy(`${p.id} ${p.label}`)).some(
      (w) =>
        w.length >= 3 && asked.some((a) => a.length >= 3 && (a.startsWith(w) || w.startsWith(a))),
    ),
  );
  if (named) return named;
  // A cell's or a motor's two ends are called "+" and "-".
  if (POSITIVE.test(said) && part.pins.some((p) => p.id === "+")) return "+";
  if (NEGATIVE.test(said) && part.pins.some((p) => p.id === "-")) return "-";
  if (SIGNAL.test(said)) return pick((p) => SIGNALS.has(p.type));
  if (NEGATIVE.test(said)) return pick((p) => p.type === "ground");
  if (POWER.test(said)) return pick((p) => p.type === "power");
  if (POSITIVE.test(said)) return pick((p) => p.type !== "ground");
  // Nothing said about the pin: let the other end choose.
  if (other === "GND") return pick((p) => p.type === "ground") ?? pick(() => true);
  if (other === "5V" || other === "3V3") return pick((p) => p.type === "power") ?? pick(() => true);
  return pick((p) => SIGNALS.has(p.type)) ?? pick((p) => p.type === "passive") ?? pick(() => true);
}

type End =
  | { kind: "board"; pin: string }
  | { kind: "part"; id: string; part: VoicePart }
  | { kind: "none"; why: Unclear };

/** "It", "its long leg", "the other end": words that point at the part being talked about. */
// `\b` only knows Latin letters, so the Urdu words are matched between spaces.
const THAT_PART =
  /\b(?:it|its|that|this|them|these|those|other|leg|end|side|wires?)\b|(?:^|\s)(?:اس|اسے|یہ|وہ)(?:\s|$)|ٹانگ/;

/**
 * One side of "connect X to Y": a part on the bench, else a pin of the Uno, else the part being
 * talked about, which is the newest one on the bench ("add an LED", then "connect it to pin 8").
 */
function findEnd(said: string, ctx: VoiceContext, orNewest = true): End {
  const onBench = ctx.parts.filter((p) => ctx.netlist.components.some((c) => c.part === p.slug));
  const part = bestPart(said, onBench);
  if (part) {
    // The newest one: "the LED" is the one just added.
    const id = ctx.netlist.components.filter((c) => c.part === part.slug).at(-1)?.id;
    if (id) return { kind: "part", id, part };
  }
  const pin = ctx.noBoard ? null : boardPin(said);
  if (pin) return { kind: "board", pin };
  const newest = ctx.netlist.components.filter((c) => c.id !== BOARD_ID).at(-1);
  const meant =
    orNewest && newest && THAT_PART.test(said) && ctx.parts.find((p) => p.slug === newest.part);
  if (meant) return { kind: "part", id: newest.id, part: meant };
  return { kind: "none", why: bestPart(said, ctx.parts) ? "notOnBench" : "noPart" };
}

function connect(left: string, right: string, ctx: VoiceContext): VoiceCommand {
  const a = findEnd(left, ctx);
  const b = findEnd(right, ctx);
  // One end is clear and the other names nothing we know ("to something", or a word misheard):
  // hold the wire at the clear end, and let the student point at the other.
  // (Not on an empty bench: there is nothing to point at yet.)
  if (ctx.netlist.components.length > 0) {
    if (a.kind !== "none" && b.kind === "none" && b.why === "noPart") return hold(a, left, ctx);
    if (b.kind !== "none" && a.kind === "none" && a.why === "noPart") return hold(b, right, ctx);
  }
  if (a.kind === "none") return { kind: "unclear", why: a.why };
  if (b.kind === "none") return { kind: "unclear", why: b.why };
  const end = (me: End & { kind: "board" | "part" }, said: string, other: End): Endpoint | null => {
    if (me.kind === "board") return { c: BOARD_ID, pin: me.pin };
    const pin = partPin(
      said,
      me.id,
      me.part,
      ctx.netlist,
      other.kind === "board" ? other.pin : null,
    );
    return pin ? { c: me.id, pin } : null;
  };
  const from = end(a, left, b);
  const to = end(b, right, a);
  if (!from || !to) return { kind: "unclear", why: "noPin" };
  if (from.c === to.c && (from.c === BOARD_ID || from.pin === to.pin))
    return { kind: "unclear", why: "sameEnd" };
  return { kind: "connect", a: from, b: to };
}

const wiredOn = (netlist: Netlist, c: string, pin: string) =>
  netlist.wires.some(
    (w) => (w.from.c === c && w.from.pin === pin) || (w.to.c === c && w.to.pin === pin),
  );

/**
 * A wire held at one end, for the student to finish by pointing: the pin of the part that was
 * named, or its first pin with no wire yet.
 * shortcut: a pin named out loud that already has a wire gives way to a free one. Upgrade if
 * students ask for a second wire on the same pin by voice.
 */
function hold(
  end: End & { kind: "board" | "part" },
  said: string,
  ctx: VoiceContext,
): VoiceCommand {
  if (end.kind === "board") return { kind: "startWire", from: { c: BOARD_ID, pin: end.pin } };
  const named = partPin(said, end.id, end.part, ctx.netlist, null);
  const open = end.part.pins.filter((p) => !wiredOn(ctx.netlist, end.id, p.id));
  const pin = open.some((p) => p.id === named) ? named : (open[0]?.id ?? named);
  return pin ? { kind: "startWire", from: { c: end.id, pin } } : { kind: "unclear", why: "noPin" };
}

/**
 * The other end of a wire that is being held: "pin 8", "ground", "the buzzer". The place must be
 * named: "this" or "it" would mean the newest part, and so would half of what a room says.
 */
function finish(from: Endpoint, said: string, ctx: VoiceContext): VoiceCommand | null {
  const end = findEnd(said, ctx, false);
  if (end.kind === "none") return null;
  if (end.kind === "board") {
    if (from.c === BOARD_ID) return null;
    return { kind: "connect", a: from, b: { c: BOARD_ID, pin: end.pin } };
  }
  if (end.id === from.c) return null;
  const other = from.c === BOARD_ID ? from.pin : null;
  const pin = partPin(said, end.id, end.part, ctx.netlist, other);
  return pin ? { kind: "connect", a: from, b: { c: end.id, pin } } : null;
}

/**
 * Wires for every pin of a part that has none yet: power to 5V, ground to GND, a signal to the
 * first Uno pin of its kind that is free (SDA and SCL to A4 and A5, where the Uno has them).
 * shortcut: it does not know what the code expects or that an LED wants a resistor (the lab's
 * safety check says so). A leg with no fixed job (a resistor's, a relay's contacts) is left for
 * the student to place. Upgrade when voice goes through the AI's tools.
 */
function wireUp(end: End & { kind: "part" }, ctx: VoiceContext): VoiceCommand {
  const used = (c: string, pin: string) => wiredOn(ctx.netlist, c, pin);
  const taken = new Set<string>();
  const freeOf = (pins: string[]) => {
    const pin = pins.find((p) => !used(BOARD_ID, p) && !taken.has(p));
    if (pin) taken.add(pin);
    return pin ?? null;
  };
  const wires: { a: Endpoint; b: Endpoint }[] = [];
  const open = end.part.pins.filter((p) => !used(end.id, p.id));
  for (const pin of open) {
    // The same places that glow when the student wires by hand (lib/workspace/targets.ts).
    const usual = usualBoardPins(pin);
    // 5V and GND take many wires. A signal needs an Uno pin of its own.
    const shared = pin.type === "power" || pin.type === "ground";
    const to = shared ? (usual[0] ?? null) : freeOf(usual);
    if (to) wires.push({ a: { c: end.id, pin: pin.id }, b: { c: BOARD_ID, pin: to } });
  }
  if (wires.length === 0) return { kind: "unclear", why: open.length === 0 ? "wired" : "noPin" };
  return { kind: "wireUp", id: end.id, wires };
}

const RUN =
  /^(?:run|start|play|go|simulate|test)(?: it| the (?:circuit|code|simulation|program))?$/;
const RUN_UR = /^(?:اسے )?(?:چلاؤ|چلائیں|چلا دو|شروع کرو|شروع کریں)$/;
const STOP = /^(?:stop|pause|halt)(?: it| the (?:circuit|code|simulation|program))?$/;
const STOP_UR = /^(?:اسے )?(?:روکو|روکیں|روک دو|بند کرو|بند کریں)$/;
const UNDO = /^(?:undo|go back|take that back)(?: that| it)?$|^واپس(?: کرو| کریں)?$/;
const YES =
  /^(?:yes|yeah|yep|ok|okay|sure|do it|go ahead|sounds good|build it|let s build it)(?: please)?$|^(?:ہاں|جی ہاں|ٹھیک ہے|بنا دو|بنائیں)$/;
const ADD = /^(?:add|place|put|insert|drop)\s+(.+)$/;
const ADD_UR = /^(.+?)\s+(?:لگاؤ|لگائیں|لگا دو|شامل کرو|شامل کریں|رکھو|رکھیں)$/;
const JOIN =
  "^(?:connect|wire|attach|join|link|plug|hook)(?: up)?\\s+(?:(?:a |the |some |all |all the )?wires?\\s+)?(?:from\\s+)?";
// "to" first: "the temperature and humidity sensor to pin 2" must not be cut at "and".
const CONNECT = new RegExp(`${JOIN}(.+?)\\s+(?:to|into|with)\\s+(.+)$`);
const CONNECT_AND = new RegExp(`${JOIN}(.+?)\\s+and\\s+(.+)$`);
// The browser often hears "to" as "two", "too" or "2": "connect the LED 2 pin 8". Tried last.
const CONNECT_HEARD = new RegExp(`${JOIN}(.+?)\\s+(?:too|two|2)\\s+(.+)$`);
// One end only: "connect the LED", "connect wires to the buzzer", "wire it up".
const WIRE_UP = new RegExp(`${JOIN}(?:(?:to|for|of|on)\\s+)?(.+?)(?:\\s+up)?$`);
const WIRE_UP_UR = /^(.+?)\s+(?:کو\s+)?(?:جوڑو|جوڑیں|جوڑ دو)$/;
const CONNECT_UR = /^(.+?)\s+کو\s+(.+?)\s+(?:سے|کے ساتھ)\s+(?:جوڑو|جوڑیں|جوڑ دو|لگاؤ|لگائیں)$/;
// No place named at all: "connect a wire", "connect to something", "connect two wires", "add a
// wire". The lab then lights up where a wire can start, and the student points.
const ASKING = "(?:(?:i (?:want|need|would like) to|let s|let us|help me)\\s+)?";
const NO_PLACE = new RegExp(`^${ASKING}(connect|wire|attach|join|link|plug|hook)\\b(.*)$`);
const NO_PLACE_WORDS = new Set(
  (
    "to two too 2 a an the some with and in up together wire wires something somewhere " +
    "anything anywhere thing things pin pins point points part parts"
  ).split(" "),
);
const ADD_WIRE = new RegExp(
  `^${ASKING}(?:add|draw|make|put|place|start|lay)\\s+` +
    "(?:(?:a|an|the|one|another|some|new)\\s+)*(?:wires?|connection)$",
);
// "تار جوڑو" (connect a wire), "کسی چیز سے جوڑو" (connect to something), "جوڑو" by itself.
// "اسے جوڑو" (connect it) is not here: it still wires the newest part.
const ADD_WIRE_UR =
  /^(?:(?:ایک|نئی|کوئی)\s+)?(?:تار|تاریں)\s+(?:جوڑو|جوڑیں|جوڑ دو|لگاؤ|لگائیں|لگا دو)$|^(?:(?:اسے|اس کو)\s+)?کسی\s+(?:چیز|پن|جگہ)\s+(?:سے|کے ساتھ|پر)\s+(?:جوڑو|جوڑیں|جوڑ دو)$|^(?:جوڑو|جوڑیں|جوڑ دو)$/;
function namesNoPlace(said: string): boolean {
  const m = said.match(NO_PLACE);
  if (!m) return ADD_WIRE.test(said) || ADD_WIRE_UR.test(said);
  const rest = (m[2] ?? "").split(" ").filter(Boolean);
  // A verb by itself is only an ask when it is "connect": "wire" or "link" is talk in the room.
  return rest.length > 0 ? rest.every((w) => NO_PLACE_WORDS.has(w)) : m[1] === "connect";
}
const SOMEWHERE = /\b(?:somewhere|anywhere|something|anything)\b/;
/** The held wire, said as a thing: "connect it to pin 8". */
const HELD = /^(?:it|that|this|that one|this one|the wire|اسے|اس|یہ)$/;
/** What may come before a place said by itself: "to pin 8", "connect to ground", "on the LED". */
const TO_PLACE =
  /^(?:(?:connect|wire|attach|join|link|plug|hook)\s+(?:(?:it|that|this)\s+)?)?(?:(?:to|into|on|at)\s+)?/;
const REMOVE = /^(?:remove|delete|take away|take off|take out|get rid of)\s+(.+)$/;
// The first-circuit bench. Closed is on: the loop is complete.
const SWITCHED = "(?:the\\s+)?(?:switch|key|it|bulb|light|lamp|motor)";
const SWITCH_ON = new RegExp(
  `^(?:close|shut|press|flip)\\s+(?:the\\s+)?(?:switch|key)$` +
    `|^(?:turn|switch)\\s+on\\s+${SWITCHED}$|^(?:turn|switch)\\s+${SWITCHED}\\s+on$|^(?:turn|switch)\\s+on$`,
);
const SWITCH_OFF = new RegExp(
  `^open\\s+(?:the\\s+)?(?:switch|key)$` +
    `|^(?:turn|switch)\\s+off\\s+${SWITCHED}$|^(?:turn|switch)\\s+${SWITCHED}\\s+off$|^(?:turn|switch)\\s+off$`,
);
// "سوئچ بند کرو" closes it (on), "سوئچ کھولو" opens it (off); "آن" and "آف" are said too.
const SWITCH_ON_UR = /^سوئچ\s+(?:بند|آن)\s+(?:کرو|کریں|کر دو)$/;
const SWITCH_OFF_UR = /^سوئچ\s+(?:(?:کھولو|کھولیں|کھول دو)|آف\s+(?:کرو|کریں|کر دو))$/;
// "What is a fuse", "what does the cell do", "tell me about the bulb".
const WHAT_IS =
  /^(?:what is|what s|what are|what does|what do|tell me about|explain|describe)\s+(.+?)(?:\s+(?:do|does|for|mean))?$/;
const WHAT_IS_UR = /^(.+?)\s+کیا\s+(?:ہے|ہوتا ہے|ہوتی ہے|کرتا ہے|کرتی ہے)$/;
const WHY =
  /^why\b|^what (?:happened|went wrong|is wrong|s wrong|is happening|s happening|is going on)\b/;
const WHY_UR = /کیوں|کیا ہوا/;
const REMOVE_UR = /^(.+?)\s+(?:ہٹاؤ|ہٹائیں|ہٹا دو|نکالو|نکالیں)$/;

// Questions. The helper has no AI behind its ears, so it answers only what it knows: this project
// (EXPLAIN) and what it can do (HELP). A question put to it by name ("buddy, …") or about itself
// gets one honest line; other talk in the room is left alone, because the microphone stays open.
const CALL = /^(?:(?:hey|hi|hello|ok|okay)\s+)?buddy\s+(?=\S)/;
const THING = "(?:this|it|that|the (?:project|circuit|robot|drone|alarm))";
const EXPLAIN = new RegExp(
  "^(?:explain|describe)\\b" +
    "|^tell me (?:about|what|how)\\b.*\\b(?:this|it|that|project|circuit|robot|drone|alarm)\\b" +
    `|^(?:what|how) (?:is|s|does|do|did) ${THING}\\b` +
    "|^what (?:did|have) you (?:build|built|make|made)\\b" +
    "|^what are you (?:building|making|doing)\\b",
);
const EXPLAIN_UR = /(?:سمجھاؤ|سمجھائیں|سمجھا دو|کیا ہے|کیا کرتا|کیسے کام)/;
const HELP = /^(?:help(?: me)?|what can (?:you|i) (?:do|say)|what do you do)$/;
const HELP_UR = /(?:مدد|کیا کر سکتے)/;
const HELLO = /^(?:hi|hello|hey|salam|assalam o alaikum)(?: buddy| there| robot)?$/;
const HELLO_UR = /^(?:سلام|ہیلو|السلام علیکم)$/;
const QUESTION =
  /^(?:who are you|what are you|what is your name|what s your name|how are you|why|tell me|how do i|how can i|what should i|do you know)\b/;

const ASK =
  /^(?:(?:please|can you|could you|let s|let us|help me|i want to|i would like to|i need to)\s+)*(?:build|make|create|design|invent|add)\b|^i (?:want|need|would like)\b/;
const ASK_UR = /(?:بناؤ|بنائیں|بنا دو|بنانا|چاہیے|چاہیئے)/;

/**
 * Whether a sentence asks for something to be built ("build an alarm for my plant", "I want a
 * night light"). The microphone stays open, so other talk in the room must not start a project.
 */
export function asksToBuild(heard: string): boolean {
  const said = tidy(heard).replace(CALL, "");
  return ASK.test(said) || ASK_UR.test(said);
}

/** A sentence this long after "add" is an idea for the AI helper, not the name of a part. */
const MAX_PART_WORDS = 4;

export function parseCommand(heard: string, ctx: VoiceContext): VoiceCommand {
  const whole = tidy(heard);
  const called = CALL.test(whole);
  const said = whole.replace(CALL, "").replace(/^(?:please|can you|could you|now|and|then)\s+/, "");
  if (RUN.test(said) || RUN_UR.test(said)) return { kind: "run" };
  if (STOP.test(said) || STOP_UR.test(said)) return { kind: "stop" };
  if (UNDO.test(said)) return { kind: "undo" };
  if (YES.test(said)) return { kind: "yes" };

  if (namesNoPlace(said)) return { kind: "startWire", from: null };
  const join = said.match(CONNECT) ?? said.match(CONNECT_AND) ?? said.match(CONNECT_UR);
  // "Connect wires to the LED" names one end only: the wires are not a place.
  const justWires = join?.[1] && /^(?:(?:a|the|some|all)\s+)*wires?$/.test(join[1]);
  if (join?.[1] && join[2] && !justWires) {
    // "Connect it to pin 8" while a wire is held means the held wire, not the newest part.
    const held = ctx.pending && HELD.test(join[1]) ? finish(ctx.pending, join[2], ctx) : null;
    return held ?? connect(join[1], join[2], ctx);
  }
  // A wire is held at one end ("connect the LED to something", or a pin tapped): a place then
  // finishes it. Said bare it must be an Uno pin and short ("pin 8", "ground"); after "to", "on"
  // or "connect" it may be a part ("to the buzzer"). Anything longer is talk in the room.
  if (ctx.pending) {
    const place = said.replace(TO_PLACE, "");
    const bare = place === said;
    const fits = words(place).length <= (bare ? 2 : MAX_PART_WORDS) && (!bare || boardPin(place));
    const done = fits ? finish(ctx.pending, place, ctx) : null;
    if (done) return done;
  }
  // "to" misheard as a number: only when both sides then make sense.
  const loose = justWires ? null : said.match(CONNECT_HEARD);
  if (loose?.[1] && loose[2]) {
    const guess = connect(loose[1], loose[2], ctx);
    if (guess.kind === "connect") return guess;
  }
  const one = said.match(WIRE_UP) ?? said.match(WIRE_UP_UR);
  if (one?.[1]) {
    const end = findEnd(justWires && join?.[2] ? join[2] : one[1], ctx);
    // "Connect it somewhere": one end named and the other left open, so the student points.
    if (end.kind === "part" && SOMEWHERE.test(one[1])) return hold(end, one[1], ctx);
    // With no Uno a part has no usual place: hold a wire at it, and the pins that fit glow.
    if (end.kind === "part" && ctx.noBoard) return hold(end, one[1], ctx);
    if (end.kind === "part") return wireUp(end, ctx);
    if (end.kind === "none" && end.why === "notOnBench") return { kind: "unclear", why: end.why };
    // Anything else ("connect the dots") is talk in the room: the microphone stays open.
  }

  const remove = said.match(REMOVE) ?? said.match(REMOVE_UR);
  if (remove?.[1]) {
    const end = findEnd(remove[1], ctx);
    if (end.kind === "part") return { kind: "removePart", id: end.id };
    return { kind: "unclear", why: end.kind === "none" ? end.why : "noPart" };
  }

  if (ctx.noBoard) {
    const on = SWITCH_ON.test(said) || SWITCH_ON_UR.test(said);
    if (on || SWITCH_OFF.test(said) || SWITCH_OFF_UR.test(said)) {
      const end = findEnd("switch", ctx, false);
      if (end.kind === "part") return { kind: "setSwitch", id: end.id, closed: on };
      return { kind: "unclear", why: "notOnBench" };
    }
  }

  const add = said.match(ADD) ?? said.match(ADD_UR);
  if (add?.[1] && words(add[1]).length <= MAX_PART_WORDS) {
    const part = bestPart(add[1], ctx.parts);
    return part ? { kind: "addPart", slug: part.slug } : { kind: "unclear", why: "noPart" };
  }
  // A sentence that asks for something to be built is an idea, even when it starts like a question.
  if (!asksToBuild(heard)) {
    if (HELLO.test(said) || HELLO_UR.test(said)) return { kind: "hello" };
    if (HELP.test(said) || HELP_UR.test(said)) return { kind: "help" };
    // A question about one part is answered from the library, before "explain this project".
    const what = said.match(WHAT_IS) ?? said.match(WHAT_IS_UR);
    // "What is this", "explain the alarm" are about the whole project, not about one part.
    const project = new RegExp(`^${THING}$`).test(what?.[1] ?? "");
    if (what?.[1] && !project && words(what[1]).length <= MAX_PART_WORDS) {
      const part = bestPart(what[1], ctx.parts);
      if (part) return { kind: "whatIs", slug: part.slug };
    }
    if (ctx.noBoard && (WHY.test(said) || WHY_UR.test(said))) return { kind: "why" };
    if (EXPLAIN.test(said) || EXPLAIN_UR.test(said)) return { kind: "explain" };
    if (called || QUESTION.test(said)) return { kind: "question" };
  }
  return { kind: "idea", text: heard.trim() };
}

/** Where the n-th part added by voice lands: rows above the Uno, then below it, never stacked. */
export function voiceSpot(count: number): { x: number; y: number } {
  const rows = [20, 130, 470, 580];
  return { x: 20 + (count % 4) * 140, y: rows[Math.floor(count / 4) % rows.length] ?? 20 };
}
