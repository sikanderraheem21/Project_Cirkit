// The HC-SR04 ultrasonic distance sensor, lying on its back as the drawing shows it: a blue
// 45 × 20.6 mm board with its two "eyes" looking up, the crystal between them at the far edge
// and a 4-pin angled header at the near edge, its pins pointing at the student.
//
// The eyes are 40 kHz transducers: drawn aluminium cans 16 mm across and 12 mm tall. The can's
// edge is rolled over a black ring that holds a fine woven steel gauze; behind the gauze, in the
// dark, sits the small aluminium horn that makes the sound. On a good device the gauze really
// is see-through (its holes are clear in the picture) over a real dark cup with the horn in it,
// so what shows through moves as the camera does. On a cheap phone it is one flat picture.
//
// Where things are: the header's pins leave their strip exactly at `layout.pins` (a wire's plug
// starts there), so the strip and its legs lie behind that line and the board ends 1 mm short of
// it, as a real angled header overhangs its board. That puts the board 3.4 mm lower in the
// footprint than the drawing has it. The layout's pins are 10 units apart, not the 9.6 of a real
// tenth of an inch, so the header is stretched 4% along its row to meet them.
//
// It rests on what really sticks out under it: the header's legs and the trimmed legs of the
// cans and the crystal (`TAIL`, 1.2 mm), which is why the board is not flat on the desk.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - LatheGeometry(points, segments) spins [x, y] points round the y axis. A side's normal is
//   (dy, -dx): a profile that climbs faces outwards, one that falls faces the axis, one that
//   runs inwards faces up. Normals are averaged between neighbouring sides, so a point given
//   twice makes a crisp edge. UVs: u goes round (0 to 1), v is the point's number along the
//   profile, so a brushed metal's lines run round the can. Points need x > 0
//   (src/geometries/LatheGeometry.js).
// - CircleGeometry(radius, segments) lies in the x-y plane facing +z, with UVs 0 to 1 across it
//   (src/geometries/CircleGeometry.js); `rotateX(-π/2)` turns it to face up.
// - A material's `map` multiplies the whole colour, alpha included (`diffuseColor *=
//   sampledDiffuseColor`, src/renderers/shaders/ShaderChunk/map_fragment.glsl.js), so a picture
//   with clear holes makes real holes once the material is `transparent`. Transparent things are
//   drawn after the solid ones (src/renderers/webgl/WebGLRenderLists.js); `depthWrite: false`
//   (default true, src/materials/Material.js) keeps the gauze out of the depth picture, so the
//   occlusion pass sees the cup behind it. A shadow only follows a picture's holes when the
//   material has an `alphaTest` (src/renderers/webgl/WebGLShadowMap.js, getDepthMaterial), so
//   the gauze casts a solid shadow into the cup.
// - A canvas texture is not premultiplied (`premultiplyAlpha` false) and makes mipmaps
//   (`generateMipmaps` true, src/textures/Texture.js): from far away the gauze averages to a
//   grey veil, which is what the eye sees too.
import {
  type BufferGeometry,
  type CanvasTexture,
  CircleGeometry,
  Group,
  LatheGeometry,
  type Material,
  Vector2,
  Vector3,
} from "three";
import { type Kit, MM, PITCH } from "../kit";
import { aluminium, MASK, rubber, tin } from "../materials";
import {
  board,
  boardArt,
  BOARD_T,
  crystal,
  fuse,
  pinHeader,
  place,
  solderJoints,
  TAIL,
} from "./common";
import type { ModelBuilder, Socket } from "./types";

const mm = (n: number) => n * MM;

// ---------------------------------------------------------------------------------------------
// Sizes, in millimetres. Heights are above the board's top.

/** The board is 45 mm wide (the layout's width) and this deep. */
const BOARD_D = 20.6;
/** How far the header's strip hangs over the board's near edge. */
const OVERHANG = 1;
/** From a pin's root back to its leg through the board: the strip, then 1.5 mm (`pinHeader`). */
const LEG_BACK = 2.54 + 1.5;

/** The two cans: left (T, it sends) and right (R, it listens), and how far from the far edge. */
const CAN_X = [8.98, 36.1] as const;
const CAN_Z = BOARD_D / 2;
const CAN_R = 8;
const CAN_H = 12;
/** The rolled edge is half a circle of this radius. */
const RIM = 0.7;
/** Where the rolled edge ends and the black ring begins. */
const RING_R = CAN_R - 2 * RIM;
/** The opening the gauze covers. */
const MOUTH_R = 5.1;
const GAUZE_Y = 10.9;
/** The floor of the dark cup behind the gauze. */
const CUP_Y = 8.5;
/** A can's two legs are 10 mm apart. */
const CAN_LEGS = 5;

/** The crystal, between the cans at the far edge, and its legs' distance from its middle. */
const XTAL: readonly [number, number] = [22.5, 2.95];
const XTAL_LEGS = 2.44;

// ---------------------------------------------------------------------------------------------
// The cans

/**
 * A profile of [radius, height] points in millimetres, spun round. With `even`, v follows the
 * distance along the profile (one unit is once round the can) instead of the point's number,
 * so a brushed metal's lines are as fine up the wall as they are round it.
 */
function turned(profile: readonly (readonly [number, number])[], sides: number, even = false) {
  const made = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    sides,
  );
  if (even) {
    const along = [0];
    for (let j = 1; j < profile.length; j++) {
      const [r0, y0] = profile[j - 1] ?? [0, 0];
      const [r1, y1] = profile[j] ?? [0, 0];
      along.push((along[j - 1] ?? 0) + Math.hypot(r1 - r0, y1 - y0));
    }
    const uv = made.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, (along[i % profile.length] ?? 0) / (2 * Math.PI * CAN_R));
    }
  }
  return made.scale(MM, MM, MM);
}

/** The aluminium of one can, standing on the board's top. */
function canMetal(kit: Kit): BufferGeometry {
  const rich = kit.tier === "high";
  const sides = rich ? 64 : 24;
  // From under the can, round its bottom edge and up the wall. It stands 0.3 mm proud of the
  // board on its black base, which gives it the dark line a real one has there.
  const wall: [number, number][] = [
    [CAN_R - 0.5, 0.3],
    [CAN_R - 0.14, 0.37],
    [CAN_R, 0.7],
  ];
  // The crimp that holds the back plate in: a shallow groove right round, near the bottom.
  if (rich) wall.push([CAN_R, 1.45], [CAN_R - 0.09, 1.62], [CAN_R, 1.8]);
  wall.push([CAN_R, CAN_H - RIM]);
  // The edge rolled over inwards: half a circle, then a short way down inside.
  const steps = rich ? 10 : 4;
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    wall.push([CAN_R - RIM + RIM * Math.cos(a), CAN_H - RIM + RIM * Math.sin(a)]);
  }
  wall.push([RING_R, CAN_H - RIM - 0.3]);
  return turned(wall, sides, true);
}

/**
 * The horn behind the gauze: a small aluminium funnel glued to the disc that vibrates. Only its
 * inside is ever seen, dimly, as the pale disc in the middle of each eye.
 */
function canHorn(): BufferGeometry {
  return turned(
    [
      [3.45, GAUZE_Y - 0.55],
      [3.3, GAUZE_Y - 0.62],
      [0.95, CUP_Y + 0.35],
      [0.95, CUP_Y + 0.35],
      [0.01, CUP_Y + 0.35],
    ],
    32,
  );
}

/** The black of one can: the base it stands on, the ring round the gauze, the cup behind it. */
function canBlack(kit: Kit): BufferGeometry {
  const rich = kit.tier === "high";
  const sides = rich ? 48 : 20;
  const parts: BufferGeometry[] = [
    turned(
      [
        [CAN_R - 0.45, 0],
        [CAN_R - 0.45, 0.45],
      ],
      sides,
    ),
    // The ring: it slopes a little down towards the gauze and rounds over into the opening.
    turned(
      [
        [RING_R + 0.03, CAN_H - RIM - 0.12],
        [MOUTH_R + 0.3, CAN_H - RIM - 0.3],
        [MOUTH_R + 0.1, CAN_H - RIM - 0.37],
        [MOUTH_R, CAN_H - RIM - 0.52],
        [MOUTH_R, GAUZE_Y - 0.15],
      ],
      sides,
    ),
  ];
  if (rich) {
    parts.push(
      turned(
        [
          [MOUTH_R, GAUZE_Y],
          [MOUTH_R, CUP_Y],
          [MOUTH_R, CUP_Y],
          [0.01, CUP_Y],
        ],
        32,
      ),
    );
  }
  return fuse(parts, true);
}

/**
 * The gauze: a plain weave of fine steel wire, 26 wires across the opening. Each wire is drawn
 * round (dark edges, a bright middle) and goes over one crossing and under the next. On a good
 * device the holes are clear; on a cheap phone they are painted dark, with the horn's pale disc
 * showing in the middle, because there is nothing behind the picture there.
 */
function gauze(kit: Kit): CanvasTexture {
  const rich = kit.tier === "high";
  const size = rich ? 512 : 256;
  return kit.texture(`sonar-gauze:${rich}`, size, size, (ctx, w) => {
    const n = 26;
    const pitch = w / n;
    const wire = pitch * 0.44;
    if (rich) {
      // Not quite clear: a wire's own shadow and a little dust dim what is behind.
      ctx.fillStyle = "rgba(6,6,7,0.16)";
      ctx.fillRect(0, 0, w, w);
    } else {
      const inside = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      inside.addColorStop(0, "#a4a6a8");
      inside.addColorStop(0.6, "#8e9092");
      inside.addColorStop(0.66, "#0d0d0e");
      inside.addColorStop(1, "#070708");
      ctx.fillStyle = inside;
      ctx.fillRect(0, 0, w, w);
    }
    // Gradients are placed by the canvas's transform when they are used, so one set made around
    // (0, 0) serves every piece of wire, lying or standing.
    const round = ctx.createLinearGradient(0, -wire / 2, 0, wire / 2);
    round.addColorStop(0, "#4b4d50");
    round.addColorStop(0.3, "#c9cbcd");
    round.addColorStop(0.5, "#eceded");
    round.addColorStop(0.75, "#a3a5a8");
    round.addColorStop(1, "#3f4144");
    const shade = (ends: number, middle: number) => {
      const g = ctx.createLinearGradient(-pitch / 2, 0, pitch / 2, 0);
      g.addColorStop(0, `rgba(0,0,0,${ends})`);
      g.addColorStop(0.5, `rgba(0,0,0,${middle})`);
      g.addColorStop(1, `rgba(0,0,0,${ends})`);
      return g;
    };
    // A wire is highest where it crosses over and dips towards the next crossing each side.
    const over = shade(0.34, 0);
    const under = shade(0.34, 0.62);
    const piece = (cx: number, cy: number, standing: boolean, top: boolean) => {
      ctx.save();
      ctx.translate(cx, cy);
      if (standing) ctx.rotate(Math.PI / 2);
      for (const fill of [round, top ? over : under]) {
        ctx.fillStyle = fill;
        ctx.fillRect(-pitch / 2 - 0.5, -wire / 2, pitch + 1, wire);
      }
      ctx.restore();
    };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const [cx, cy] = [(i + 0.5) * pitch, (j + 0.5) * pitch];
        const lyingOnTop = (i + j) % 2 === 0;
        piece(cx, cy, lyingOnTop, false);
        piece(cx, cy, !lyingOnTop, true);
      }
    }
  });
}

const gauzeMetal = (kit: Kit): Material =>
  kit.std(
    "sonar-gauze",
    kit.tier === "high"
      ? {
          map: gauze(kit),
          metalness: 0.75,
          roughness: 0.4,
          transparent: true,
          depthWrite: false,
        }
      : { map: gauze(kit), metalness: 0.4, roughness: 0.5 },
  );

/**
 * The cans' aluminium: drawn, then tumbled to a soft satin. The shared brushed aluminium has the
 * lines the right way (round the can) but far too deep for this, and as a pure mirror its wall
 * shows only the dark room: a can this pale scatters some light of its own. So: the same metal
 * with the lines nearly gone, an even roughness and a little less mirror.
 */
const canAluminium = (kit: Kit): Material =>
  kit.share("sonar-can-metal", () => {
    const metal = aluminium(kit, true, 6).clone();
    metal.normalScale.set(0.07, 0.07);
    metal.roughnessMap = null;
    metal.color.set("#dcdee0");
    metal.roughness = 0.44;
    metal.metalness = 0.82;
    return metal;
  });

// ---------------------------------------------------------------------------------------------

export const buildUltrasonic: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const rich = kit.tier === "high";
  const group = new Group();
  const pins = Object.entries(layout.pins).sort((a, b) => a[1][0] - b[1][0]);
  const xs = pins.map(([, [x]]) => x);
  const x0 = Math.min(...xs, layout.w / 2);
  const x1 = Math.max(...xs, layout.w / 2);
  // Where the pins leave the strip: the line the layout's pins are on.
  const rootZ = Math.max(...pins.map(([, [, z]]) => z), mm(BOARD_D));
  const w = layout.w;
  const d = mm(BOARD_D);
  // The board's far edge, in the part's own space.
  const z0 = Math.max(0, rootZ - mm(OVERHANG) - d);
  const top = TAIL + BOARD_T;
  // The header: one place every tenth of an inch from the first pin to the last.
  const places = Math.max(2, Math.round((x1 - x0) / PITCH) + 1);
  const stretch = (x1 - x0) / ((places - 1) * PITCH);
  const legZ = rootZ - mm(LEG_BACK) - z0;
  const legs = Array.from({ length: places }, (_, i) => x0 + i * PITCH * stretch);
  const pinKey = pins.map(([pin, [x, z]]) => `${pin}:${x},${z}`).join(";");

  // Everything below is in the board's own space: (0, 0) is its far-left corner.
  const pcb = new Group();
  pcb.position.set(0, TAIL, z0);
  group.add(pcb);

  const holes = [1.5, 45 - 1.5].flatMap((hx) =>
    [1.5, BOARD_D - 1.5].map((hz) => ({ x: mm(hx), z: mm(hz), r: mm(0.9) })),
  );
  const art = boardArt(kit, `hc-sr04:${pinKey}`, w, d, MASK.blue, (p) => {
    const u = (pts: [number, number][]): [number, number][] => pts.map(([x, z]) => [mm(x), mm(z)]);
    const edge = BOARD_D - 1.25;
    const first = legs[0] ?? 0;
    const last = legs[legs.length - 1] ?? w;
    // Power and ground run along the near edge, out to the cans.
    p.track(
      [
        [first, legZ],
        [first - mm(1), mm(edge)],
        ...u([
          [6.2, edge],
          [4.6, edge - 1.6],
        ]),
      ],
      1.9,
    );
    p.track(
      [
        [last, legZ],
        [last + mm(1), mm(edge)],
        ...u([
          [38.8, edge],
          [40.4, edge - 1.6],
        ]),
      ],
      1.9,
    );
    // The two signals go up between the pin names to a via each.
    legs.slice(1, -1).forEach((x, i, inner) => {
      const side = i < inner.length / 2 ? -1 : 1;
      const lane = x + (side * PITCH * stretch) / 2;
      const via: [number, number] = [lane + side * mm(1.1), mm(9.4)];
      p.track([[x, legZ], [lane, legZ - mm(1.2)], [lane, mm(11.6)], [via[0], mm(10.5)], via]);
      p.via(via[0], via[1]);
    });
    // The crystal's two tracks, and a few vias down to the chips on the back.
    for (const side of [-1, 1]) {
      const at = (dx: number, z: number): [number, number] => [mm(XTAL[0] + side * dx), mm(z)];
      p.track([at(XTAL_LEGS, XTAL[1]), at(7, XTAL[1]), at(8.4, 1.55), at(9.6, 1.55)]);
      p.via(...at(9.6, 1.55));
      p.via(...at(1.2, 9.4));
    }
    // Bare metal: a pad for every header leg (square for pin 1), and the can and crystal legs.
    legs.forEach((x, i) => {
      if (i === 0) p.pad(x, legZ, mm(1.75), mm(1.75), "tin", mm(0.15));
      p.ringPad(x, legZ, mm(0.9), mm(0.46));
    });
    // Print. The pin names run up from their pins, as on the drawing.
    p.text("HC-SR04", mm(XTAL[0]), mm(7.35), mm(2.15));
    p.text("T", first - mm(2.6), mm(16.6), mm(2.1));
    p.text("R", last + mm(2.6), mm(16.6), mm(2.1));
    const NAMES: Record<string, string> = { VCC: "Vcc", TRIG: "Trig", ECHO: "Echo", GND: "Gnd" };
    for (const [pin, [x]] of pins) {
      p.text(NAMES[pin] ?? pin, x, legZ - mm(1.25), mm(1.5), { turn: -Math.PI / 2, align: "left" });
    }
  });
  pcb.add(board(kit, { w, d, radius: mm(0.8), colour: MASK.blue, art, holes }));

  // The cans: both in one piece of each stuff, so two eyes cost four draw calls (three on a
  // cheap phone, which has no horn).
  const both = (make: (kit: Kit) => BufferGeometry, name: string) =>
    kit.share(`sonar-${name}`, () => {
      const one = make(kit);
      const made = fuse(CAN_X.map((x) => [one, place(mm(x), 0, mm(CAN_Z))]));
      one.dispose();
      return made;
    });
  pcb.add(
    kit.mesh(both(canMetal, "metal"), canAluminium(kit), 0, BOARD_T, 0),
    kit.mesh(both(canBlack, "black"), rubber(kit, "#131416"), 0, BOARD_T, 0),
  );
  if (rich) {
    // Dull, pale metal: it sits in the gauze's shade and has only the room's light to show by.
    const horn = kit.mesh(both(canHorn, "horn"), kit.plain("#b4b6b8", 0.6, 0.35), 0, BOARD_T, 0);
    horn.castShadow = false;
    pcb.add(horn);
  }
  const screen = kit.mesh(
    kit.share("sonar-gauze-discs", () => {
      const disc = new CircleGeometry(mm(MOUTH_R + 0.05), rich ? 40 : 20).rotateX(-Math.PI / 2);
      return fuse(
        CAN_X.map((x) => [disc, place(mm(x), mm(GAUZE_Y), mm(CAN_Z))]),
        true,
      );
    }),
    gauzeMetal(kit),
    0,
    BOARD_T,
    0,
  );
  // Fine as it is, the gauze stops most of the lamp: it shades the cup like a solid lid (a
  // shadow ignores the picture's holes), which is what makes the inside read as dark.
  pcb.add(screen);

  // The crystal that times the pings: 4 MHz on the real board.
  const xtal = crystal(kit, "4.000");
  xtal.position.set(mm(XTAL[0]), BOARD_T, mm(XTAL[1]));
  pcb.add(xtal);

  // Under the board: the trimmed legs it stands on, each in its cone of solder.
  const under: [number, number][] = [
    ...CAN_X.flatMap((x): [number, number][] => [
      [mm(x), mm(CAN_Z - CAN_LEGS)],
      [mm(x), mm(CAN_Z + CAN_LEGS)],
    ]),
    [mm(XTAL[0] - XTAL_LEGS), mm(XTAL[1])],
    [mm(XTAL[0] + XTAL_LEGS), mm(XTAL[1])],
  ];
  pcb.add(
    kit.mesh(
      kit.share("sonar-tails", () =>
        fuse(under.map(([x, z]) => [kit.cyl(mm(0.3), mm(0.3), TAIL, 8), place(x, -TAIL / 2, z)])),
      ),
      tin(kit),
    ),
  );
  if (rich) {
    pcb.add(
      solderJoints(kit, [...under, ...legs.map((x): [number, number] => [x, legZ])], {
        down: true,
        h: mm(0.8),
      }),
    );
  }

  // The header: tin pins, as on the drawing. Its legs reach the desk like the other tails.
  const header = pinHeader(kit, places, { angled: true, finish: "tin" });
  header.object.position.set(x0, top, rootZ);
  header.object.scale.x = stretch;
  group.add(header.object);

  // A wire's plug slides over a pin from its root, lying level above the desk.
  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [x, z]] of pins) {
    sockets[pin] = [{ at: new Vector3(x, top + PITCH / 2, z), dir: new Vector3(0, 0, 1) }];
  }

  const height = top + mm(CAN_H);
  return {
    group,
    sockets,
    height,
    labelAt: new Vector3(w / 2, height + 9, z0 + d / 2),
  };
};
