// Jumper wires: the plug on each pin, the path the wire takes between two plugs, and its shape.
// The scene decides which pins a wire joins; everything about how a wire looks is here.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - TubeGeometry builds its index one ring of the tube after another
//   (src/geometries/TubeGeometry.js), so setDrawRange() can draw a wire part of the way.
import {
  type Box3,
  type BufferGeometry,
  CubicBezierCurve3,
  type Curve,
  Group,
  type Material,
  type Object3D,
  TubeGeometry,
  Vector3,
} from "three";
import { type Kit, UP } from "./kit";
import { tin } from "./materials";
import type { Socket } from "./models/types";

const PLUG = "#232528";
const PLUG_LENGTH = 11;
const WIRE_RADIUS = 1.8;
const WIRE_SEGMENTS = 40;
const WIRE_SIDES = 8;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Where a wire leaves its plug, and which way it is heading there. */
export type WireStart = { tip: Vector3; dir: Vector3 };

/**
 * The plug of a jumper wire, pushed onto a socket (in world space). `nth` counts the plugs
 * already on the same socket: 0 for the first.
 */
export function plugOn(kit: Kit, socket: Socket, nth: number): WireStart & { object: Object3D } {
  void nth;
  const { at, dir } = socket;
  const object = new Group();
  const sleeve = at.clone().addScaledVector(dir, 2);
  const tip = at.clone().addScaledVector(dir, 2 + PLUG_LENGTH);
  // A square sleeve with a metal tip going into the pin.
  object.add(kit.rod(sleeve, tip, 2.5, kit.plain(PLUG, 0.5), 4));
  object.add(kit.rod(at.clone().addScaledVector(dir, -2), sleeve, 0.8, tin(kit), 8));
  return { object, tip, dir: dir.clone() };
}

/**
 * The path of a wire from one plug to the other. `obstacles` are the boxes of the parts on the
 * desk (world space, the desk's top is y = 0). `index` is the wire's place in the circuit, to
 * keep wires that run side by side apart.
 */
export function routeWire(
  a: WireStart,
  b: WireStart,
  obstacles: readonly Box3[],
  index: number,
): Curve<Vector3> {
  void obstacles;
  const span = Math.hypot(b.tip.x - a.tip.x, b.tip.z - a.tip.z);
  // Wires side by side get slightly different heights, so they do not hide each other.
  const lift = clamp(span * 0.45, 40, 130) + (index % 4) * 8;
  const reach = clamp(span * 0.25, 12, 60);
  const control = (end: WireStart) =>
    end.tip
      .clone()
      .addScaledVector(end.dir, reach * (Math.abs(end.dir.y) < 0.5 ? 1.6 : 0.6))
      .addScaledVector(UP, lift);
  return new CubicBezierCurve3(a.tip, control(a), control(b), b.tip);
}

/** The wire's shape along its path. `fat` is for the halo around a selected wire. */
export function wireGeometry(curve: Curve<Vector3>, fat = 1): BufferGeometry {
  return new TubeGeometry(curve, WIRE_SEGMENTS, WIRE_RADIUS * fat, WIRE_SIDES, false);
}

export function wireMaterial(kit: Kit, colour: string): Material {
  return kit.plain(colour, 0.32);
}

/** Show only the first part of a wire made by wireGeometry: 0 is nothing, 1 is all of it. */
export function growWire(geometry: BufferGeometry, t: number) {
  const rings = t >= 1 ? WIRE_SEGMENTS : Math.ceil(clamp(t, 0, 1) * WIRE_SEGMENTS);
  geometry.setDrawRange(0, rings * WIRE_SIDES * 6);
}
