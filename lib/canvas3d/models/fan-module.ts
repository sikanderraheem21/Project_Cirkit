// The fan module (L9110): its drawing on a thin board, like any part with no model of its own,
// and over the drawn propeller a disc of blur with three streaks that turn while the fan runs.
// shortcut: the motor and the propeller are not modelled, so the fan is flat and the blur lies on
// the drawing. Model the motor and blades (the buzzer's file shows how) if the fan should stand up.
//
// three.js 0.187.0, read in the installed source on 2026-12-26: CircleGeometry lies in the XY
// plane and faces +Z (src/geometries/CircleGeometry.js), so it is turned to lie on the desk.
import { CircleGeometry, Group, MeshStandardMaterial } from "three";
import { FLAT_T, slab, socketsUp } from "./flat";
import type { ModelBuilder } from "./types";

/** Turns of the propeller in a second at full speed: slow enough to see that it turns. */
const TURNS = 2.2;

export const buildFan: ModelBuilder = (kit, spec) => {
  const { w, h, spin } = spec.layout;
  const [cx, cz, r] = spin ?? [w / 2, h / 2, Math.min(w, h) / 2];
  const group = slab(kit, spec.slug, w, h, FLAT_T);

  const blur = new Group();
  blur.position.set(cx, FLAT_T + 0.6, cz);
  blur.visible = false;
  const disc = kit.mesh(
    kit.share(`fan-disc:${r}`, () => new CircleGeometry(r, 48).rotateX(-Math.PI / 2)),
    kit.share(
      "fan-disc",
      () =>
        new MeshStandardMaterial({
          color: "#f5a623",
          transparent: true,
          opacity: 0.62,
          roughness: 0.7,
          depthWrite: false,
        }),
    ),
  );
  disc.castShadow = disc.receiveShadow = false;
  blur.add(disc);
  const streak = kit.plain("#fff3d6", 0.6);
  for (let i = 0; i < 3; i++) {
    const arm = new Group();
    arm.rotation.y = (i * 2 * Math.PI) / 3;
    const bar = kit.mesh(kit.box(r * 0.82, 0.5, 5, 0.2), streak, r * 0.52, 0.5, 0);
    bar.castShadow = bar.receiveShadow = false;
    arm.add(bar);
    blur.add(arm);
  }
  group.add(blur);

  let speed = 0;
  let last = 0;
  return {
    group,
    sockets: socketsUp(spec, FLAT_T),
    height: FLAT_T,
    setOutput(state) {
      speed = state.kind === "fan" ? state.speed : 0;
      blur.visible = speed !== 0;
    },
    tick(now, moving) {
      if (speed === 0) return false;
      // Standing still (less motion asked for), the blur alone says the fan is running.
      if (moving)
        blur.rotation.y -= (speed * TURNS * 2 * Math.PI * Math.min(50, now - last)) / 1000;
      last = now;
      return moving;
    },
  };
};
