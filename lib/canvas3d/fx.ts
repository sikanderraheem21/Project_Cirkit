// Small, short-lived effects for the 3D lab: a ring where a part lands, a spark where a wire is
// plugged in, a glint at the end of a wire being laid, and confetti when the tests pass.
// Each one lives for a moment and then frees itself, so the scene can come to rest.
//
// three.js 0.187.0, installed source, read 2026-12-25:
// - RingGeometry(innerRadius, outerRadius, thetaSegments) lies in the XY plane
//   (src/geometries/RingGeometry.js), so it is turned to lie on the desk.
// - A Sprite always faces the camera; SpriteMaterial takes `map`, `color` and the usual
//   blending fields (src/objects/Sprite.js, src/materials/SpriteMaterial.js).
// - PointsMaterial `size` is in world units when `sizeAttenuation` is on, which is the default
//   (src/materials/PointsMaterial.js).
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Points,
  PointsMaterial,
  RingGeometry,
  Sprite,
  SpriteMaterial,
  type Vector3,
} from "three";
import type { Kit } from "./kit";

type Live = {
  object: Object3D;
  born: number;
  ms: number;
  /** `t` runs from 0 to 1 over the effect's life; `dt` is seconds since the last picture. */
  step(t: number, dt: number): void;
  free: { dispose(): void }[];
};

const GLINT = "#fff3bf";
const CONFETTI = ["#ffffff", "#ffb347", "#7fdcff", "#ff7eb6"];
const easeOut = (t: number) => 1 - (1 - t) ** 3;

export class Fx {
  readonly group = new Group();
  private live: Live[] = [];
  private glint: Sprite;
  private last = 0;

  constructor(private kit: Kit) {
    this.glint = new Sprite(kit.share("fx:glint", () => this.glowPaint(GLINT, false)));
    this.glint.visible = false;
    this.group.add(this.glint);
  }

  get busy(): boolean {
    return this.live.length > 0;
  }

  private glowPaint(colour: string, depthTest = true) {
    return new SpriteMaterial({
      map: this.kit.glow,
      color: colour,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest,
      toneMapped: false,
    });
  }

  private add(object: Object3D, now: number, ms: number, step: Live["step"], free: Live["free"]) {
    this.group.add(object);
    this.live.push({ object, born: now, ms, step, free });
    step(0, 0);
  }

  /** A ring that spreads over the desk and fades: "it landed here". */
  ring(at: Vector3, now: number, size = 40, colour = this.kit.theme.lime) {
    const paint = new MeshBasicMaterial({
      color: colour,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new Mesh(
      this.kit.share("fx:ring", () => new RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2)),
      paint,
    );
    ring.position.set(at.x, 1.4, at.z);
    this.add(
      ring,
      now,
      520,
      (t) => {
        ring.scale.setScalar(size * (0.3 + 0.7 * easeOut(t)));
        paint.opacity = 0.9 * (1 - t) ** 1.5;
      },
      [paint],
    );
  }

  /** A quick flash: a plug going onto a pin. */
  spark(at: Vector3, now: number, size = 34, colour = GLINT) {
    const paint = this.glowPaint(colour);
    const spark = new Sprite(paint);
    spark.position.copy(at);
    this.add(
      spark,
      now,
      340,
      (t) => {
        spark.scale.setScalar(size * (0.35 + Math.sin(Math.PI * Math.min(1, t * 1.15))));
        paint.opacity = 1 - t * t;
      },
      [paint],
    );
  }

  /** The bright end of a wire while it is being laid, or null to put it out. */
  tip(at: Vector3 | null, now = 0) {
    this.glint.visible = at !== null;
    if (!at) return;
    this.glint.position.copy(at);
    this.glint.scale.setScalar(15 + 4 * Math.sin(now / 38));
  }

  /** Paper bits thrown up and falling back onto the desk: the tests passed. */
  confetti(at: Vector3, now: number) {
    const count = this.kit.tier === "high" ? 150 : 80;
    const places = new Float32Array(count * 3);
    const speeds = new Float32Array(count * 3);
    const colours = new Float32Array(count * 3);
    const palette = [this.kit.theme.lime, ...CONFETTI].map((c) => new Color(c));
    for (let i = 0; i < count; i++) {
      const turn = Math.random() * Math.PI * 2;
      const out = 70 + Math.random() * 230;
      places.set([at.x, at.y, at.z], i * 3);
      speeds.set([Math.cos(turn) * out, 240 + Math.random() * 260, Math.sin(turn) * out], i * 3);
      palette[i % palette.length]!.toArray(colours, i * 3);
    }
    const shape = new BufferGeometry();
    const position = new BufferAttribute(places, 3);
    shape.setAttribute("position", position);
    shape.setAttribute("color", new BufferAttribute(colours, 3));
    const paint = new PointsMaterial({
      size: 10,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const bits = new Points(shape, paint);
    // The bits move every picture, so the shape's first bounds would hide them too early.
    bits.frustumCulled = false;
    this.add(
      bits,
      now,
      2100,
      (t, dt) => {
        for (let i = 0; i < count; i++) {
          const y = i * 3 + 1;
          if (places[y]! <= 2 && speeds[y]! <= 0) continue; // lying on the desk
          speeds[y] = speeds[y]! - 620 * dt;
          for (let k = 0; k < 3; k++) {
            // The air slows a paper bit down quickly.
            speeds[i * 3 + k] = speeds[i * 3 + k]! * (1 - 1.6 * dt);
            places[i * 3 + k] = places[i * 3 + k]! + speeds[i * 3 + k]! * dt;
          }
          if (places[y]! < 2) {
            places[y] = 2;
            speeds.fill(0, i * 3, i * 3 + 3);
          }
        }
        position.needsUpdate = true;
        paint.opacity = t > 0.75 ? (1 - t) / 0.25 : 1;
      },
      [paint, shape],
    );
  }

  /** Moves every effect on. Answers true while any is still alive. */
  tick(now: number): boolean {
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.live = this.live.filter((fx) => {
      const t = (now - fx.born) / fx.ms;
      if (t < 1) {
        fx.step(t, dt);
        return true;
      }
      this.end(fx);
      return false;
    });
    return this.live.length > 0;
  }

  private end(fx: Live) {
    this.group.remove(fx.object);
    for (const thing of fx.free) thing.dispose();
  }

  /** Put everything out at once: the view was hidden, or is going away. */
  clear() {
    for (const fx of this.live) this.end(fx);
    this.live = [];
    this.glint.visible = false;
  }
}
