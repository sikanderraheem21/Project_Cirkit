// The sumo ring and its robots, at real size in the lab's own units (3.78 to the millimetre):
// a 77 cm black ring with a white border, and two 10 cm robots made of the lab's parts. An Uno
// on top, an ultrasonic sensor for eyes, two wheels and a sloped blade at the front.
//
// A robot is built facing +x with its left side towards -z, standing on y = 0.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - CircleGeometry lies in the x-y plane facing +z with UVs 0 to 1 across it; rotateX(-π/2)
//   turns it to face up and puts the picture's top at -z (src/geometries/CircleGeometry.js).
// - CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded)
//   stands on the y axis (src/geometries/CylinderGeometry.js).
import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { BORDER, HALF, RING_R } from "@/lib/arena/sumo";
import { type Kit, MM } from "../kit";
import { absGlossy, absMatte, aluminium, nylon, rubber, steel } from "../materials";
import { mountEyesForward, mountUno } from "./parts";

const mm = (n: number) => n * MM;
const M = 1000 * MM;

/** How high the ring stands above the mat (2.5 cm). */
export const RING_TOP = mm(25);
const WHEEL_R = mm(17);

export function buildRing(kit: Kit): Group {
  const high = kit.tier === "high";
  const r = RING_R * M;
  const sides = high ? 128 : 48;
  const group = new Group();

  const wall = kit.mesh(
    kit.share(
      `arena-ring-wall:${sides}`,
      () => new CylinderGeometry(r, r, RING_TOP, sides, 1, true),
    ),
    absMatte(kit, "#101112", 6),
    0,
    RING_TOP / 2,
    0,
  );
  const picture = kit.texture(
    "arena-ring-top",
    high ? 2048 : 1024,
    high ? 2048 : 1024,
    (ctx, w) => {
      const c = w / 2;
      const px = (metres: number) => (metres / RING_R) * c;
      ctx.fillStyle = "#f3f2ec";
      ctx.fillRect(0, 0, w, w);
      // The black playing surface inside the white border.
      ctx.fillStyle = "#17181a";
      ctx.beginPath();
      ctx.arc(c, c, px(RING_R - BORDER), 0, Math.PI * 2);
      ctx.fill();
      // Scuffs from earlier matches: faint arcs, the same on every device.
      let seed = 7;
      const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      ctx.lineCap = "round";
      for (let i = 0; i < 70; i++) {
        const at = rand() * Math.PI * 2;
        const from = rand() * px(RING_R - BORDER - 0.03);
        ctx.strokeStyle = `rgba(255,255,255,${0.015 + rand() * 0.03})`;
        ctx.lineWidth = 1 + rand() * 3;
        ctx.beginPath();
        ctx.arc(
          c + Math.cos(at) * from * 0.3,
          c + Math.sin(at) * from * 0.3,
          from,
          at,
          at + 0.2 + rand() * 0.7,
        );
        ctx.stroke();
      }
      // The two brown starting lines, 10 cm apart.
      ctx.fillStyle = "#8a5a2b";
      for (const side of [-1, 1]) {
        ctx.fillRect(c + side * px(0.05) - px(0.005), c - px(0.05), px(0.01), px(0.1));
      }
    },
  );
  const top = kit.mesh(
    kit.share(`arena-ring-top:${sides}`, () => new CircleGeometry(r, sides).rotateX(-Math.PI / 2)),
    kit.std("arena-ring-top", { map: picture, roughness: 0.58 }),
    0,
    RING_TOP,
    0,
  );
  top.castShadow = false;
  group.add(wall, top);
  return group;
}

export type SumoBotModel = {
  group: Group;
  /** Turn the wheels: each side's speed from -1 to 1, and the seconds since the last picture. */
  roll(left: number, right: number, seconds: number): void;
  /** The Uno's own light (pin 13), 0 to 1. */
  setLight(brightness: number): void;
  dispose(): void;
};

/** `colour` is the team's colour: the top plate, the wheel hubs and the ball on the aerial. */
export function buildSumoBot(kit: Kit, colour: string): SumoBotModel {
  const high = kit.tier === "high";
  const group = new Group();
  const half = HALF * M;
  const body = absMatte(kit, "#1a1b1e", 3);
  const team = absGlossy(kit, colour);

  // The motor block between the wheels and the coloured plate on top of it.
  group.add(kit.mesh(kit.box(mm(84), mm(11), mm(60), mm(1.5)), body, mm(-4), mm(9), 0));
  const deckY = mm(15.5);
  group.add(kit.mesh(kit.box(half * 2 - mm(4), mm(3), mm(72), mm(1.2)), team, 0, deckY, 0));

  // Wheels: a rubber tyre on a coloured hub, with a bar across it so its turning shows.
  const tyre = kit.share(`arena-tyre:${high}`, () =>
    new CylinderGeometry(WHEEL_R, WHEEL_R, mm(11), high ? 40 : 18).rotateX(Math.PI / 2),
  );
  const hub = kit.share(`arena-hub:${high}`, () =>
    new CylinderGeometry(mm(10.5), mm(10.5), mm(11.8), high ? 28 : 12).rotateX(Math.PI / 2),
  );
  const wheels = [-1, 1].map((side) => {
    const wheel = new Group();
    wheel.position.set(mm(-6), WHEEL_R, side * mm(43.5));
    wheel.add(kit.mesh(tyre, rubber(kit)), kit.mesh(hub, team));
    wheel.add(kit.mesh(kit.box(mm(17), mm(3), mm(0.8)), nylon(kit), 0, 0, side * mm(6)));
    group.add(wheel);
    return wheel;
  });

  // The blade: a sloped sheet of metal across the front, to get under the other robot.
  const blade = kit.mesh(
    kit.box(mm(1.6), mm(27), half * 2 - mm(2), mm(0.6)),
    aluminium(kit, true, 2),
    half - mm(8),
    mm(11.5),
    0,
  );
  blade.rotation.z = 0.55;
  group.add(blade);
  // A steel ball under the nose, so the blade rides just above the ring.
  group.add(
    kit.mesh(
      kit.share(
        `arena-caster:${high}`,
        () => new SphereGeometry(mm(4.2), high ? 20 : 10, high ? 14 : 8),
      ),
      steel(kit),
      mm(30),
      mm(4.2),
      0,
    ),
  );

  // The Uno on four standoffs, its USB socket to the back.
  const uno = mountUno(kit);
  const unoY = deckY + mm(1.5) + mm(5);
  uno.holder.position.set(mm(-12), unoY, 0);
  group.add(uno.holder);
  for (const [x, z] of [
    [-44, -22],
    [-44, 22],
    [18, -22],
    [18, 22],
  ] as const) {
    group.add(
      kit.mesh(kit.cyl(mm(2.4), mm(2.4), mm(5), 10), nylon(kit), mm(x), deckY + mm(4), mm(z)),
    );
  }

  // The eyes, looking forward over the blade, on a small bracket.
  const eyes = mountEyesForward(kit);
  eyes.holder.position.set(mm(29), mm(32), 0);
  group.add(eyes.holder);
  group.add(kit.mesh(kit.box(mm(2), mm(14), mm(40), mm(0.5)), body, mm(27.5), mm(24), 0));

  // An aerial with a ball in the team's colour: who is who, from any side.
  const aerialFrom = new Vector3(mm(-44), deckY, mm(-30));
  const aerialTo = new Vector3(mm(-46), mm(86), mm(-30));
  group.add(kit.rod(aerialFrom, aerialTo, mm(0.7), steel(kit), 6));
  const ballColour = new Color(colour);
  const ball = new Mesh(
    kit.share(
      `arena-ball:${high}`,
      () => new SphereGeometry(mm(4.5), high ? 20 : 10, high ? 14 : 8),
    ),
    kit.std(`arena-ball:${colour}`, {
      color: ballColour,
      emissive: ballColour,
      emissiveIntensity: 0.55,
      roughness: 0.35,
    }),
  );
  ball.position.copy(aerialTo);
  ball.castShadow = true;
  group.add(ball);

  const angle = [0, 0];
  return {
    group,
    roll(left, right, seconds) {
      // The drawing's z is the ring's -y, so a wheel going forward turns the other way round.
      [left, right].forEach((speed, i) => {
        angle[i] = (angle[i]! - ((speed * 0.6) / (WHEEL_R / M)) * seconds) % (Math.PI * 2);
        wheels[i]!.rotation.z = angle[i]!;
      });
    },
    setLight(brightness) {
      uno.model.setOutput?.({ kind: "led", brightness });
    },
    dispose() {
      uno.model.dispose?.();
      eyes.model.dispose?.();
    },
  };
}

/** A flash where the robots hit each other. Lives in the scene, not on a robot. */
export function buildSpark(kit: Kit): { sprite: Sprite; material: SpriteMaterial } {
  const material = new SpriteMaterial({
    map: kit.glow,
    color: "#ffd27a",
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
    toneMapped: false,
  });
  const sprite = new Sprite(material);
  sprite.scale.setScalar(mm(70));
  return { sprite, material };
}

/** A ring of light on the floor under a robot: lit under the one that just scored. */
export function buildHalo(kit: Kit, colour: string): Mesh<CircleGeometry, MeshBasicMaterial> {
  const halo = new Mesh(
    kit.share("arena-halo", () => new CircleGeometry(mm(95), 40).rotateX(-Math.PI / 2)),
    new MeshBasicMaterial({
      map: kit.glow,
      color: colour,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0,
      toneMapped: false,
    }),
  );
  halo.renderOrder = 2;
  return halo;
}
