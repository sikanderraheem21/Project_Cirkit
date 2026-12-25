// The fan module (L9110), standing up: the red driver board flat on the desk with its chip and
// header, a small motor upright on it, and a three-blade propeller on the shaft, where the 2D
// drawing has it (seen from above the two match). The propeller turns while the fan runs, with a
// faint disc of blur so the turning reads from far away.
// shortcut: the real module holds its motor lying down in a clamp, with the propeller upright in
// front of the board; here the motor stands, so the propeller sits over the drawing's own. The
// sizes come from the drawing, not from a data sheet. Remodel from a measured module if it should
// match the real part.
//
// three.js 0.187.0, read in the installed source on 2026-12-26:
// - CircleGeometry lies in the XY plane and faces +Z (src/geometries/CircleGeometry.js), so it is
//   turned to lie on the desk.
// - CylinderGeometry(radiusTop, radiusBottom, height, radialSegments) stands on the Y axis,
//   centred on the origin (src/geometries/CylinderGeometry.js); `kit.cyl` wraps it.
// - ExtrudeGeometry(shape, { depth, bevelEnabled, curveSegments }) lies in the shape's x/y and
//   grows along +z (src/geometries/ExtrudeGeometry.js). Path.bezierCurveTo(cp1x, cp1y, cp2x,
//   cp2y, x, y) (src/extras/core/Path.js).
// - BufferGeometry.rotateX / rotateZ turn the geometry itself about the origin
//   (src/core/BufferGeometry.js).
import {
  CircleGeometry,
  ExtrudeGeometry,
  Group,
  MeshStandardMaterial,
  Shape,
  Vector3,
} from "three";
import { type Kit, MM, UP } from "../kit";
import type { ModelBuilder, Socket } from "./types";

/** Turns of the propeller in a second at full speed: slow enough to see that it turns. */
const TURNS = 2.2;

/** The board, from the drawing: x 45 to 105, z 52 to 152, 1.6 mm thick on short feet. */
const BOARD = { x: 45, z: 52, w: 60, d: 100 };
const FEET = 0.8 * MM;
const BOARD_T = 1.6 * MM;
const TOP = FEET + BOARD_T;
/** The motor can: 26 across in the drawing, 20 mm tall here, on a black clamp. */
const CAN_R = 13;
const CLAMP_H = 4 * MM;
const CAN_H = 20 * MM;
const SHAFT_H = 5 * MM;
const HUB_R = 8;
const HUB_H = 3 * MM;
/** How far each blade is tipped, so it looks like it pushes air. */
const PITCH = 0.32;
/** The header's pins: 0.64 mm square, lying out of the board's end, then turned up for a plug. */
const PIN_T = 0.64 * MM;
const PIN_UP = 6 * MM;

/** One blade, lying flat, from the hub (the origin) out along −z: the drawing's own outline. */
function bladeGeometry(kit: Kit) {
  return kit.share("fan-blade", () => {
    const shape = new Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(-14, -14, -16, -44, 0, -61);
    shape.bezierCurveTo(14, -42, 13, -14, 0, 0);
    // Shape y becomes z (towards the student), the thickness goes down, then the blade is tipped.
    return new ExtrudeGeometry(shape, { depth: 1.2, bevelEnabled: false, curveSegments: 10 })
      .rotateX(Math.PI / 2)
      .rotateZ(PITCH);
  });
}

export const buildFan: ModelBuilder = (kit, spec) => {
  const { w, h, spin, pins } = spec.layout;
  const [cx, cz, r] = spin ?? [w / 2, h / 2, Math.min(w, h) / 2];
  const group = new Group();

  // The board and what is soldered on it.
  const midX = BOARD.x + BOARD.w / 2;
  group.add(
    kit.mesh(
      kit.box(BOARD.w, BOARD_T, BOARD.d, 3),
      kit.plain("#b8322a", 0.55),
      midX,
      FEET + BOARD_T / 2,
      BOARD.z + BOARD.d / 2,
    ),
    // The L9110 chip, two small parts and the power light.
    kit.mesh(kit.box(18, 1.5 * MM, 11, 0.6), kit.plain("#17191b", 0.5), 75, TOP + 0.75 * MM, 117.5),
    kit.mesh(kit.box(7, 1 * MM, 4, 0.4), kit.plain("#c9a26a", 0.6), 55.5, TOP + 0.5 * MM, 116),
    kit.mesh(kit.box(7, 1 * MM, 4, 0.4), kit.plain("#c9a26a", 0.6), 94.5, TOP + 0.5 * MM, 116),
    kit.mesh(kit.box(5, 0.8 * MM, 3, 0.4), kit.plain("#ff5a4f", 0.4), 54.5, TOP + 0.4 * MM, 127.5),
    // The header's black strip, at the board's near end.
    kit.mesh(kit.box(48, 2.5 * MM, 7, 0.5), kit.plain("#1e1e1e", 0.7), 75, TOP + 1.25 * MM, 149.5),
  );

  // The pins: out of the strip to where the drawing ends them, then up, so a plug slides on.
  const metal = kit.plain("#c8cbce", 0.35, 0.9);
  const pinY = TOP + 1.25 * MM;
  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [x, z]] of Object.entries(pins)) {
    group.add(
      kit.rod(new Vector3(x, pinY, 150), new Vector3(x, pinY, z), PIN_T / 2, metal, 4),
      kit.rod(new Vector3(x, pinY, z), new Vector3(x, pinY + PIN_UP, z), PIN_T / 2, metal, 4),
    );
    sockets[pin] = [{ at: new Vector3(x, pinY + PIN_T, z), dir: UP.clone() }];
  }

  // The motor, upright where the drawing has the propeller's middle.
  const canTop = TOP + CLAMP_H + CAN_H;
  group.add(
    kit.mesh(kit.box(34, CLAMP_H, 30, 2), kit.plain("#2b2f33", 0.7), cx, TOP + CLAMP_H / 2, cz + 2),
    kit.mesh(
      kit.cyl(CAN_R, CAN_R, CAN_H, 32),
      kit.plain("#d5d9dd", 0.45, 0.35),
      cx,
      TOP + CLAMP_H + CAN_H / 2,
      cz,
    ),
    // The bearing's collar and the shaft.
    kit.mesh(
      kit.cyl(4, 4, 1.5 * MM, 16),
      kit.plain("#8d949b", 0.4, 0.8),
      cx,
      canTop + 0.75 * MM,
      cz,
    ),
    kit.mesh(kit.cyl(1.2, 1.2, SHAFT_H, 10), metal, cx, canTop + SHAFT_H / 2, cz),
  );

  // The propeller: a hub and three blades, turning about the shaft.
  const hubY = canTop + SHAFT_H;
  const rotor = new Group();
  rotor.position.set(cx, hubY, cz);
  const orange = kit.plain("#f5a623", 0.5);
  rotor.add(kit.mesh(kit.cyl(HUB_R, HUB_R, HUB_H, 24), kit.plain("#e08f0e", 0.5)));
  for (let i = 0; i < 3; i++) {
    const blade = kit.mesh(bladeGeometry(kit), orange, 0, 0.6, 0);
    blade.rotation.y = (i * 2 * Math.PI) / 3;
    rotor.add(blade);
  }
  group.add(rotor);

  // While it runs: a faint disc where the blades sweep.
  const blur = kit.mesh(
    kit.share(`fan-disc:${r}`, () => new CircleGeometry(r, 48).rotateX(-Math.PI / 2)),
    kit.share(
      "fan-disc",
      () =>
        new MeshStandardMaterial({
          color: "#f5a623",
          transparent: true,
          opacity: 0.28,
          roughness: 0.7,
          depthWrite: false,
        }),
    ),
    cx,
    hubY + 1,
    cz,
  );
  blur.castShadow = blur.receiveShadow = false;
  blur.visible = false;
  group.add(blur);

  let speed = 0;
  let last = 0;
  return {
    group,
    sockets,
    height: hubY + HUB_H,
    labelAt: new Vector3(cx, hubY + HUB_H + 14, cz),
    setOutput(state) {
      speed = state.kind === "fan" ? state.speed : 0;
      blur.visible = speed !== 0;
    },
    tick(now, moving) {
      if (speed === 0) return false;
      // Standing still (less motion asked for), the blur alone says the fan is running.
      if (moving)
        rotor.rotation.y -= (speed * TURNS * 2 * Math.PI * Math.min(50, now - last)) / 1000;
      last = now;
      return moving;
    },
  };
};
