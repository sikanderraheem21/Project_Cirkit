// The arena's machines. How each is wired to its Uno is read from the circuit the student built
// (wiring.ts). Zod-free: client components import it.

export type Machine = "sumo" | "drone";
export const MACHINES: readonly Machine[] = ["sumo", "drone"];
export const isMachine = (v: string): v is Machine => (MACHINES as readonly string[]).includes(v);

/** The remote control's sticks, each 0 to 1023 as analogRead() gives them. 512 is the middle. */
export type Sticks = { height: number; roll: number; pitch: number; turn: number };
export const STICKS_HOME: Sticks = { height: 420, roll: 512, pitch: 512, turn: 512 };
