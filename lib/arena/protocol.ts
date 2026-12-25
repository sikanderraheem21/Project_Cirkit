// Messages between the arena page and its Web Worker. Types only: both sides are our own code.
import type { Machine, Sticks } from "./machines";
import type { SumoPhase, SumoRules } from "./sumo";
import type { DroneWiring, SumoWiring } from "./wiring";

export type ToArena =
  /** One program for the drone; the student's, then the rival's, for sumo. */
  | {
      type: "load";
      machine: Machine;
      hex: string[];
      seed: number;
      run: number;
      /** Sumo: the student's robot as wired in the lab. Left out, it is the finished kit. */
      wiring?: SumoWiring;
      /** Sumo: left out, a full match (first to two points). */
      rules?: SumoRules;
      /** Drone: the drone as wired in the lab. Left out, it is the finished kit. */
      drone?: DroneWiring;
      /** Drone: a test flight that ends by itself after this many seconds. */
      limitS?: number;
    }
  | { type: "start" }
  | { type: "pause" }
  | { type: "sticks"; sticks: Sticks }
  | { type: "wind"; x: number; y: number }
  | { type: "gust" };

export type SumoBotFrame = {
  x: number;
  y: number;
  a: number;
  left: number;
  right: number;
  out: boolean;
  outFor: number;
  /** How far its eyes see the other robot, metres; null for nothing. */
  sees: number | null;
  /** The two line sensors: true over the white border. */
  edge: [boolean, boolean];
  /** The Uno's own "L" light (pin 13), 0 to 1. */
  light: number;
};

export type SumoFrame = {
  machine: "sumo";
  bots: [SumoBotFrame, SumoBotFrame];
  phase: SumoPhase;
  countdown: number;
  round: number;
  score: [number, number];
  winner: 0 | 1 | null;
  /** Seconds into the round's fight. */
  clock: number;
  impact: number;
};

export type DroneFrame = {
  machine: "drone";
  p: [number, number, number];
  q: [number, number, number, number];
  thrust: [number, number, number, number];
  /** Degrees from level. */
  tilt: number;
  crashed: boolean;
  wind: [number, number];
  /** Seconds in the air without touching down, for the score. */
  airtime: number;
  /** A test flight has ended (its time is up, or it crashed). */
  over: boolean;
};

export type ArenaFrame = {
  type: "frame";
  /** The `run` of the load this frame belongs to: frames of an older run are still on their way
   * when a new one is loaded, and the page must not take them for news. */
  run: number;
  running: boolean;
  timeMs: number;
  /** Simulated speed as a share of real time (100 = real time). */
  speedPct: number;
  /** What each chip printed with Serial since the previous frame. */
  serial: string[];
  world: SumoFrame | DroneFrame | null;
};

export type FromArena = ArenaFrame | { type: "error"; message: string };
