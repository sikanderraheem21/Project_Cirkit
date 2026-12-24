// Messages between the workspace page and the simulator Web Worker. Types only: both sides
// are our own code, so there is no external input to validate here.
import type { PinLevel } from "./core";

export type ToWorker =
  | { type: "load"; hex: string }
  | { type: "start" }
  | { type: "pause" }
  | { type: "reset" }
  /** What analogRead() returns on an analog pin, 0–1023 (sensor slider). */
  | { type: "setAnalog"; pin: string; value: number }
  /** Drive a pin from outside (button pressed = LOW with INPUT_PULLUP). null = let go. */
  | { type: "setInput"; pin: string; high: boolean | null };

export type PinSnapshot = {
  level: PinLevel;
  /** 0–1 share of time HIGH, for LED brightness. */
  duty: number;
  /** Toggle frequency when it is fast enough to hear, else 0. */
  toneHz: number;
};

export type Frame = {
  type: "frame";
  running: boolean;
  /** Simulated time since reset. */
  timeMs: number;
  /** Simulated speed as a share of real time (100 = real time). */
  speedPct: number;
  pins: Record<string, PinSnapshot>;
  /** Serial text printed since the previous frame. */
  serial: string;
};

export type FromWorker = Frame | { type: "error"; message: string };
