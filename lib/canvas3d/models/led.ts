// A 5 mm LED standing where its drawing is, with its legs bent along the desk to the pins.
import {
  AdditiveBlending,
  Color,
  Group,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  type BufferGeometry,
} from "three";
import { pinDirection } from "@/lib/canvas/layout";
import { tin } from "../materials";
import type { ModelBuilder, Socket } from "./types";

const GREEN = { on: "#5fe07a", off: "#1f4a2a" };
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export const buildLed: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const group = new Group();
  const [cx, cz] = layout.glow ?? [layout.w / 2, layout.h / 2, 10];
  const metal = tin(kit);
  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [px, pz]] of Object.entries(layout.pins)) {
    group.add(kit.rod(new Vector3(px, 2, pz), new Vector3(px, 2, cz), 0.9, metal, 8));
    group.add(kit.rod(new Vector3(px, 2, cz), new Vector3(px, 19, cz), 0.9, metal, 8));
    const out = pinDirection(spec.slug, pin);
    sockets[pin] = [{ at: new Vector3(px, 2, pz), dir: new Vector3(out.x, 0, out.y) }];
  }
  const tint =
    spec.props.color === "green" ? GREEN : { on: kit.theme.ledOn, off: kit.theme.ledOff };
  const on = new Color(tint.on);
  const off = new Color(tint.off);
  const body = new MeshStandardMaterial({
    color: tint.off,
    emissive: tint.on,
    emissiveIntensity: 0,
    roughness: 0.12,
    transparent: true,
    opacity: 0.9,
  });
  const piece = (geometry: BufferGeometry, y: number) => {
    const mesh = kit.mesh(geometry, body, cx, y, cz);
    mesh.receiveShadow = false;
    group.add(mesh);
  };
  piece(kit.cyl(11.5, 11.5, 2.5, 32), 19.5);
  piece(kit.cyl(9.5, 9.5, 12, 32), 26.5);
  piece(
    kit.share("led-dome", () => new SphereGeometry(9.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)),
    32.5,
  );

  // The glow: a soft halo around the dome and a pool of light on the desk.
  const halo = new SpriteMaterial({
    map: kit.glow,
    color: tint.on,
    blending: AdditiveBlending,
    depthWrite: false,
    opacity: 0,
    toneMapped: false,
  });
  const sprite = new Sprite(halo);
  sprite.position.set(cx, 31, cz);
  sprite.scale.setScalar(96);
  const pool = new MeshBasicMaterial({
    map: kit.glow,
    color: tint.on,
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  });
  const floor = kit.mesh(
    kit.share("led-pool", () => new PlaneGeometry(190, 190).rotateX(-Math.PI / 2)),
    pool,
    cx,
    0.4,
    cz,
  );
  floor.castShadow = floor.receiveShadow = false;
  group.add(sprite, floor);

  return {
    group,
    sockets,
    height: 42,
    labelAt: new Vector3(cx, 51, cz),
    light: { at: new Vector3(cx, 36, cz), colour: on },
    setOutput(state) {
      const b = state.kind === "led" ? clamp01(state.brightness) : 0;
      body.color.copy(off).lerp(on, b * 0.85);
      body.emissiveIntensity = b * 1.15;
      halo.opacity = b * 0.8;
      pool.opacity = b * 0.42;
    },
    dispose() {
      body.dispose();
      halo.dispose();
      pool.dispose();
    },
  };
};
