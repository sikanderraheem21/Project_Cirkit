// Arduino flavour for CodeMirror's C++ mode: highlights the Arduino API and suggests it while typing.
import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import {
  Decoration,
  MatchDecorator,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import type { EditorView } from "@codemirror/view";

/** The functions a beginner meets first, with a one-line reminder of how to call them. */
export const ARDUINO_FUNCTIONS: Record<string, string> = {
  pinMode: "pinMode(pin, OUTPUT) — set a pin as input or output",
  digitalWrite: "digitalWrite(pin, HIGH) — turn a pin on or off",
  digitalRead: "digitalRead(pin) — HIGH or LOW",
  analogRead: "analogRead(A0) — 0 to 1023",
  analogWrite: "analogWrite(pin, 128) — PWM, 0 to 255",
  delay: "delay(ms) — wait, in milliseconds",
  delayMicroseconds: "delayMicroseconds(us) — short wait",
  millis: "millis() — ms since the board started",
  micros: "micros() — µs since the board started",
  tone: "tone(pin, hz, ms) — play a note on a buzzer",
  noTone: "noTone(pin) — stop the note",
  map: "map(value, fromLow, fromHigh, toLow, toHigh)",
  constrain: "constrain(value, low, high)",
  random: "random(max) or random(min, max)",
  pulseIn: "pulseIn(pin, HIGH) — length of a pulse in µs",
  setup: "Runs once when the board starts",
  loop: "Runs again and again",
};

export const ARDUINO_CONSTANTS = [
  "HIGH",
  "LOW",
  "INPUT",
  "OUTPUT",
  "INPUT_PULLUP",
  "LED_BUILTIN",
  "A0",
  "A1",
  "A2",
  "A3",
  "A4",
  "A5",
];

const SERIAL_METHODS: Completion[] = [
  { label: "Serial.begin", type: "method", detail: "(9600)", info: "Start the serial monitor" },
  {
    label: "Serial.println",
    type: "method",
    detail: "(value)",
    info: "Print and start a new line",
  },
  { label: "Serial.print", type: "method", detail: "(value)", info: "Print on the same line" },
];

const COMPLETIONS: Completion[] = [
  ...Object.entries(ARDUINO_FUNCTIONS).map(([label, info]) => ({ label, type: "function", info })),
  ...ARDUINO_CONSTANTS.map((label) => ({ label, type: "constant" })),
  ...SERIAL_METHODS,
  ...["int", "long", "float", "bool", "const", "void", "if", "else", "for", "while", "return"].map(
    (label) => ({ label, type: "keyword" }),
  ),
];

/** Suggests Arduino names while typing (after 2 letters, or with Ctrl+Space). */
export function arduinoCompletions(context: CompletionContext): CompletionResult | null {
  const word = context.matchBefore(/[A-Za-z_][\w.]*/);
  if (!word || (word.to - word.from < 2 && !context.explicit)) return null;
  return { from: word.from, options: COMPLETIONS, validFor: /^[\w.]*$/ };
}

const fnNames = Object.keys(ARDUINO_FUNCTIONS).join("|");
const decorator = new MatchDecorator({
  regexp: new RegExp(`\\b(?:(${fnNames}|Serial)|(${ARDUINO_CONSTANTS.join("|")}))\\b`, "g"),
  decoration: (m) => Decoration.mark({ class: m[1] ? "cm-arduino-fn" : "cm-arduino-const" }),
});

/** Colours the Arduino API, which plain C++ highlighting doesn't know about. */
export const arduinoHighlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorator.createDeco(view);
    }
    update(update: ViewUpdate) {
      this.decorations = decorator.updateDeco(update, this.decorations);
    }
  },
  { decorations: (v) => v.decorations },
);
