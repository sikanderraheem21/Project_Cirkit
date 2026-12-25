// The contract between the scene and a part's 3D model. One file per part in this folder.
//
// A model is built in the part's own space, in canvas units (3.78 to the millimetre):
//   x → right, the same as the 2D drawing's x
//   z → towards the student, the same as the 2D drawing's y
//   y → up from the desk; the desk's top is y = 0
// The origin is the top-left corner of the part's 2D drawing, so the pins in
// `spec.layout.pins` ([x, z] pairs) are already in this space.
import type { Color, Group, Vector3 } from "three";
import type { PartLayout } from "@/lib/canvas/layout";
import type { OutputState } from "@/lib/workspace/circuit";
import type { Kit } from "../kit";

/**
 * Where a jumper wire plugs onto a pin.
 * `at` is where the mouth of the wire's plug ends up: the top of a header hole, or the root of
 * a bare pin or leg (the plug slides over the metal and hides it).
 * `dir` is a unit vector: the way the plug sticks out, away from the part.
 */
export type Socket = { at: Vector3; dir: Vector3 };

export type PartSpec = {
  slug: string;
  layout: PartLayout;
  props: Record<string, unknown>;
};

export type PartModel = {
  group: Group;
  /**
   * One entry for every pin id in `spec.layout.pins`, at that pin's x and z (the 2D view and
   * the wires rely on it). A pin that can be reached in several places (`layout.alts`) lists
   * them all, the main one first.
   */
  sockets: Record<string, Socket[]>;
  /** The part's highest point above the desk: sizes the selection box. */
  height: number;
  /** Where the name tag floats. Default: above the middle of the drawing. */
  labelAt?: Vector3;
  /** An LED: where its light comes from and its colour, so the scene can light what is near. */
  light?: { at: Vector3; colour: Color };
  /** Show what the simulator says this part is doing right now. */
  setOutput?(state: OutputState): void;
  /**
   * A light that blinks by itself for a moment (the Uno's TX): light it or put it out. The
   * picture pipeline calls this round its own drawings, so a blink does not start the still
   * picture over (pipeline.ts). Leave the light out otherwise.
   */
  blink?(on: boolean): void;
  /** Where the board's own small lights are, in the part's space: how soft the lens draws them. */
  lightsAt?: Vector3;
  /** A part with a "Fake the real world" slider: where the slider is, from 0 to 1. */
  setValue?(t: number): void;
  /**
   * Called for every picture while the part is on the desk. `moving` is false for students who
   * asked for less motion: then show a still. Return true to ask for another picture.
   */
  tick?(now: number, moving: boolean): boolean;
  /** Free what only this model owns. Things from `kit.share` belong to the kit. */
  dispose?(): void;
};

export type ModelBuilder = (kit: Kit, spec: PartSpec) => PartModel;
