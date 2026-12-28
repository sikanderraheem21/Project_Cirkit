// Which circuit-diagram symbol each part uses (IEC style). Two-pin parts get a real symbol drawn
// in a row; parts with three or more pins are drawn as a labelled box, as real schematics show
// modules. Pure and Zod-free, so the lab can import it.

/** IEC symbols for two-pin parts. */
export type SymbolKind =
  | "resistor"
  | "led"
  | "ldr"
  | "button"
  | "buzzer"
  | "motor"
  | "battery"
  // The first circuit's parts (lib/bench).
  | "cell"
  | "lamp"
  | "switch"
  | "fuse"
  | "coil"
  | "voltmeter"
  | "ammeter"
  // An everyday thing being tested (a coin, a pencil, an eraser): there is no IEC symbol.
  | "object";

/** A small picture inside a box, for boxes that have a well-known symbol of their own. */
export type BlockIcon = "pot" | "relay" | "servo";

type TwoPin = {
  kind: SymbolKind;
  /** The pin drawn on the left when the symbol is not mirrored. */
  pins: [string, string];
};

const TWO_PIN: Record<string, TwoPin> = {
  resistor: { kind: "resistor", pins: ["1", "2"] },
  "led-red": { kind: "led", pins: ["A", "C"] },
  "led-green": { kind: "led", pins: ["A", "C"] },
  "led-yellow": { kind: "led", pins: ["A", "C"] },
  "led-blue": { kind: "led", pins: ["A", "C"] },
  ldr: { kind: "ldr", pins: ["1", "2"] },
  "push-button": { kind: "button", pins: ["1", "2"] },
  "piezo-buzzer": { kind: "buzzer", pins: ["+", "-"] },
  "gear-motor-tt": { kind: "motor", pins: ["+", "-"] },
  "drone-motor": { kind: "motor", pins: ["+", "-"] },
  "battery-pack-4aa": { kind: "battery", pins: ["+", "-"] },
  "lipo-1s": { kind: "battery", pins: ["+", "-"] },
  "cell-aa": { kind: "cell", pins: ["+", "-"] },
  "torch-bulb": { kind: "lamp", pins: ["1", "2"] },
  switch: { kind: "switch", pins: ["1", "2"] },
  fuse: { kind: "fuse", pins: ["1", "2"] },
  electromagnet: { kind: "coil", pins: ["1", "2"] },
  voltmeter: { kind: "voltmeter", pins: ["+", "-"] },
  ammeter: { kind: "ammeter", pins: ["+", "-"] },
  coin: { kind: "object", pins: ["1", "2"] },
  pencil: { kind: "object", pins: ["1", "2"] },
  eraser: { kind: "object", pins: ["1", "2"] },
};

const BLOCK_ICON: Record<string, BlockIcon> = {
  potentiometer: "pot",
  "relay-module": "relay",
  "servo-sg90": "servo",
};

/** The two-pin symbol for a part, or null when it is drawn as a box. */
export const twoPinSymbol = (part: string): TwoPin | null => TWO_PIN[part] ?? null;

export const blockIcon = (part: string): BlockIcon | undefined => BLOCK_ICON[part];

/** Every two-pin symbol is this wide, leads included; its pins are at both ends. */
export const SYMBOL_W = 40;
