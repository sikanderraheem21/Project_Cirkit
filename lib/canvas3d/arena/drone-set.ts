// A small four-motor drone, at real size in the lab's own units: an Uno in the middle of a black
// X frame, four little motors with propellers inside guard rings, a motion sensor on top, a
// height sensor looking down and a flat battery slung underneath.
//
// Built facing +x with its left side towards -z. The origin is the middle of the frame; the feet
// reach `LEG` below it (lib/arena/drone.ts).
import {
  AdditiveBlending,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { ARM, LEG } from "@/lib/arena/drone";
import { type Kit, MM } from "../kit";
import { absGlossy, absMatte, aluminium, MASK, nylon, pvc, rubber } from "../materials";
import { mountEyesDown, mountUno } from "./parts";

const mm = (n: number) => n * MM;
const M = 1000 * MM;
const PROP_R = mm(56);
/** Front-left, front-right, back-right, back-left, as in lib/arena/drone.ts. Left is -z. */
const CORNERS: readonly [number, number][] = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];
/** Which way each propeller turns, seen from above (neighbours turn opposite ways). */
const SPIN = [1, -1, 1, -1] as const;

export type DroneModel = {
  group: Group;
  /** Each motor's power from 0 to 1, and the seconds since the last picture. */
  spin(thrust: readonly number[], seconds: number): void;
  dispose(): void;
};

export function buildDrone(kit: Kit, colour: string): DroneModel {
  const high = kit.tier === "high";
  const group = new Group();
  const arm = ARM * M;
  const frame = absMatte(kit, "#151618", 4);
  const own: { dispose(): void }[] = [];

  // The frame: a middle plate and four arms out to the motors.
  group.add(kit.mesh(kit.box(mm(82), mm(2.4), mm(62), mm(1)), absGlossy(kit, "#121315"), 0, 0, 0));
  const props: Group[] = [];
  const blurs: MeshBasicMaterial[] = [];
  CORNERS.forEach(([fx, fz]) => {
    const x = fx * arm;
    const z = fz * arm;
    const front = fx > 0;
    group.add(
      kit.rod(new Vector3(fx * mm(20), 0, fz * mm(16)), new Vector3(x, 0, z), mm(3.6), frame, 4),
    );
    // The motor: a small silver can standing on the end of the arm.
    group.add(
      kit.mesh(kit.cyl(mm(7.5), mm(7.5), mm(19), 20), aluminium(kit, true, 2), x, mm(8), z),
    );
    group.add(kit.mesh(kit.cyl(mm(1.2), mm(1.2), mm(6), 8), aluminium(kit), x, mm(20), z));

    // The propeller: two blades, and a faint disc that shows once they are too fast to see.
    const prop = new Group();
    prop.position.set(x, mm(21.5), z);
    const blade = kit.mesh(
      kit.box(PROP_R * 2, mm(0.9), mm(11), mm(0.4)),
      pvc(kit, front ? colour : "#e9eaec"),
    );
    blade.receiveShadow = false;
    prop.add(blade, kit.mesh(kit.cyl(mm(3.2), mm(3.2), mm(4), 12), absGlossy(kit)));
    const blur = new MeshBasicMaterial({
      color: front ? colour : "#e9eaec",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
    });
    own.push(blur);
    const disc = new Mesh(
      kit.share("arena-prop-disc", () => new CircleGeometry(PROP_R, 40).rotateX(-Math.PI / 2)),
      blur,
    );
    disc.position.set(x, mm(21.8), z);
    group.add(prop, disc);
    props.push(prop);
    blurs.push(blur);

    // A guard ring round each propeller, held by a short post: fingers stay out.
    const guard = kit.mesh(
      kit.share(`arena-guard:${high}`, () =>
        new TorusGeometry(PROP_R + mm(4), mm(1.5), high ? 10 : 6, high ? 64 : 28).rotateX(
          Math.PI / 2,
        ),
      ),
      nylon(kit, "#f2f1ea"),
      x,
      mm(20),
      z,
    );
    group.add(guard);
    const out = Math.SQRT1_2 * (PROP_R + mm(4));
    group.add(
      kit.rod(
        new Vector3(x + fx * mm(5), mm(2), z + fz * mm(5)),
        new Vector3(x + fx * out, mm(20), z + fz * out),
        mm(1.3),
        nylon(kit, "#f2f1ea"),
        6,
      ),
    );

    // A leg under each motor, with a rubber foot.
    const foot = new Vector3(x + fx * mm(6), -LEG * M + mm(3), z + fz * mm(6));
    group.add(kit.rod(new Vector3(x, mm(-1), z), foot, mm(1.7), frame, 6));
    group.add(
      kit.mesh(
        kit.share(
          `arena-foot:${high}`,
          () => new SphereGeometry(mm(3), high ? 14 : 8, high ? 10 : 6),
        ),
        rubber(kit),
        foot.x,
        foot.y,
        foot.z,
      ),
    );

    // Lights: white at the front, red at the back, as on an aircraft.
    const lamp = new Mesh(
      kit.share("arena-lamp", () => new SphereGeometry(mm(2.4), 10, 8)),
      kit.share(
        `arena-lamp:${front}`,
        () => new MeshBasicMaterial({ color: front ? "#f4f8ff" : "#ff3b30", toneMapped: false }),
      ),
    );
    lamp.position.set(x + fx * mm(9), mm(1), z + fz * mm(9));
    const haze = new Mesh(
      kit.share("arena-lamp-haze", () => new CircleGeometry(mm(13), 20)),
      kit.share(
        `arena-lamp-haze:${front}`,
        () =>
          new MeshBasicMaterial({
            map: kit.glow,
            color: front ? "#cfe0ff" : "#ff3b30",
            blending: AdditiveBlending,
            depthWrite: false,
            transparent: true,
            opacity: 0.55,
            toneMapped: false,
            side: DoubleSide,
          }),
      ),
    );
    haze.position.copy(lamp.position);
    haze.rotation.x = -Math.PI / 2;
    group.add(lamp, haze);
  });

  // The Uno on the plate, and the small blue motion sensor standing over its chip.
  const uno = mountUno(kit);
  uno.holder.position.set(mm(-2), mm(3.5), 0);
  group.add(uno.holder);
  const sensorY = mm(3.5) + mm(21);
  group.add(
    kit.mesh(
      kit.box(mm(21), mm(1.6), mm(16), mm(0.4)),
      kit.plain(MASK.blue, 0.5),
      mm(8),
      sensorY,
      mm(4),
    ),
  );
  group.add(
    kit.mesh(kit.box(mm(4), mm(1), mm(4)), absGlossy(kit), mm(8), sensorY + mm(1.2), mm(4)),
  );
  for (const [x, z] of [
    [0, -2],
    [16, 10],
  ] as const) {
    group.add(
      kit.mesh(kit.cyl(mm(1.2), mm(1.2), mm(8), 8), nylon(kit), mm(x), sensorY - mm(4.5), mm(z)),
    );
  }

  // Underneath: the battery in a strap, and the height sensor looking at the ground.
  group.add(
    kit.mesh(kit.box(mm(52), mm(11), mm(30), mm(2)), pvc(kit, "#2b4fc4"), mm(-14), mm(-7), 0),
  );
  group.add(kit.mesh(kit.box(mm(12), mm(11.6), mm(31), mm(1)), rubber(kit), mm(-14), mm(-7), 0));
  const height = mountEyesDown(kit);
  height.holder.position.set(mm(26), mm(-2.5), 0);
  height.holder.rotation.y = Math.PI / 2;
  group.add(height.holder);

  const angle = [0, 0, 0, 0];
  return {
    group,
    spin(thrust, seconds) {
      for (let i = 0; i < 4; i++) {
        const power = Math.max(0, Math.min(1, thrust[i] ?? 0));
        // Fast enough to blur, slow enough that the blades can still be made out.
        angle[i] =
          (angle[i]! + SPIN[i]! * (power > 0.01 ? 18 + power * 70 : 0) * seconds) % (Math.PI * 2);
        props[i]!.rotation.y = angle[i]!;
        blurs[i]!.opacity = Math.min(0.3, power * 0.5);
      }
    },
    dispose() {
      for (const thing of own) thing.dispose();
      uno.model.dispose?.();
      height.model.dispose?.();
    },
  };
}

/** Where the drone takes off and lands: a round pad with a target painted on it. */
export function buildPad(kit: Kit, colour: string): Mesh {
  const picture = kit.texture(`arena-pad:${colour}`, 512, 512, (ctx, w) => {
    const c = w / 2;
    ctx.fillStyle = "#1b1d1f";
    ctx.fillRect(0, 0, w, w);
    ctx.strokeStyle = colour;
    ctx.lineWidth = w * 0.035;
    ctx.beginPath();
    ctx.arc(c, c, w * 0.43, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = w * 0.02;
    ctx.beginPath();
    ctx.arc(c, c, w * 0.26, 0, Math.PI * 2);
    ctx.stroke();
    // A cross in the middle: the same from every side, so it reads in any language.
    ctx.lineWidth = w * 0.05;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(c - w * 0.11, c);
    ctx.lineTo(c + w * 0.11, c);
    ctx.moveTo(c, c - w * 0.11);
    ctx.lineTo(c, c + w * 0.11);
    ctx.stroke();
  });
  const r = mm(120);
  const pad = kit.mesh(
    kit.share("arena-pad", () => new CylinderGeometry(r, r, mm(2), 64)),
    [
      rubber(kit, "#141516"),
      kit.std(`arena-pad-top:${colour}`, { map: picture, roughness: 0.75 }),
      rubber(kit, "#141516"),
    ],
    0,
    mm(1),
    0,
  );
  pad.castShadow = false;
  return pad;
}
