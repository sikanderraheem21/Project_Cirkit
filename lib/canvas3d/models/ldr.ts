// The light sensor as its drawing shows it: a small light-sensor module. A dark blue board with
// the photoresistor (a GL5528, 5 mm) at one end, an LM393 comparator, the blue trimmer that sets
// its threshold, two indicator LEDs, a few chip parts, a mounting hole and a 4-pin right-angle
// header (VCC, GND, DO, AO). The layout's pin 1 is VCC and pin 2 is AO, the outer two pins.
//
// The photoresistor at real size: a flat head 5.1 mm across (4.3 mm across its two flats) and
// 2 mm thick, with the orange-red cadmium sulphide face under clear epoxy, two interleaved
// silver combs and the pale track that winds between them, a ceramic-coloured rim and back, and
// two tinned wire legs 3.4 mm apart. Its legs are soldered through the board and bent so the
// head leans out over the end of the board and looks up, the way people aim it at the light.
//
// Where it differs from the drawing: the drawing puts the header's strip 5 mm in from the pins'
// tips. A wire's plug slides right over a pin, so here each pin's root is at the layout's pin
// and the board is moved 2.4 mm to the right to carry the strip there; the pins stick out past
// the drawing's edge, where the plugs go.
//
// The lab's slider for this part is "Brightness", from Dark (0) to Bright (1023), so `setValue`
// gets 0 for dark and 1 for bright: a soft patch of light on the sensor's face brightens with
// it, as if a torch were turned up on it. Nothing else changes: the module's two LEDs stay off,
// because the model is not told whether the board has power.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - Matrix4.makeBasis(x, y, z) makes the matrix whose columns are the three axes, so it turns
//   the head's own x, y and z into those directions (src/math/Matrix4.js).
// - A canvas texture is flipped (`flipY` true), so the top row of the canvas is v = 1
//   (src/textures/Texture.js); `loft` in common.ts gives its top face UVs that fit a picture
//   drawn with x to the right and z downwards.
// - PlaneGeometry faces +z with UVs from 0 to 1 (src/geometries/PlaneGeometry.js); turned by
//   -90° about x it lies flat and faces up.
// - MeshPhysicalMaterial's `clearcoat` is a second glossy layer over the surface
//   (src/materials/MeshPhysicalMaterial.js): the clear epoxy over the sensor's face.
// - Object3D.rotation.y by +90° takes the object's +z to +x and its +x to -z
//   (Matrix4.makeRotationY), which lays the header's row along z with its pins pointing to +x.
import {
  AdditiveBlending,
  Group,
  Matrix4,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
} from "three";
import { pinDirection } from "@/lib/canvas/layout";
import { type Kit, MM, PITCH } from "../kit";
import { ledEpoxy, tin } from "../materials";
import {
  BOARD_T,
  board,
  boardArt,
  type ChipPart,
  chipParts,
  fuse,
  loft,
  pinHeader,
  smdLed,
  soic,
  solderJoints,
  TAIL,
  trimmer,
} from "./common";
import { sweep } from "./led";
import type { ModelBuilder, Socket } from "./types";

const mm = (n: number) => n * MM;

// ---- the board, in canvas units from its own far-left corner ----

/** The drawing's board is 36 mm long; this one is 2.6 mm longer, to carry the header's strip. */
const W = 146;
const D = 61.5;
const NAVY = "#1b2a63";
/** Where the board's top is above the desk: it stands on the solder tails under it. */
const TOP = TAIL + BOARD_T;
/** The photoresistor's two pads. */
const LDR_X = 7.5;
const LDR_GAP = mm(3.4);
/** The header's legs go into the board this far behind the pins' roots (see `pinHeader`). */
const HEADER_BACK = PITCH + mm(1.5);
const CHIP: [number, number] = [61.35, 44.85];
const TRIMMER: [number, number] = [61.85, 16.05];
const HOLE: [number, number] = [105.3, 29.75];
const LEDS: [number, number][] = [
  [107.5, 6.9],
  [107.5, 54.75],
];
const PARTS: ChipPart[] = [
  { kind: "capacitor", size: "0805", x: 29, z: 11.45 },
  { kind: "capacitor", size: "0805", x: 29, z: 24.75 },
  { kind: "resistor", size: "0805", x: 29, z: 37.25, text: "103" },
  { kind: "resistor", size: "0805", x: 29, z: 50.25, text: "102" },
  { kind: "resistor", size: "0805", x: 88.2, z: 12.85, turn: Math.PI / 2, text: "102" },
  { kind: "resistor", size: "0805", x: 88.2, z: 45.45, turn: Math.PI / 2, text: "103" },
];

// ---- the photoresistor, in millimetres ----

const HEAD_R = 2.55;
/** Half the width across the two flats. */
const HEAD_FLAT = 2.15;
const HEAD_T = 2;
/** The face is the head's top, inside its rounded edge. */
const FACE = 0.9;
const WIRE = 0.45;
/** The legs stand this far above the board before they bend. */
const RISE = 3;
const BEND = 1.5;
/** From the bend to the back of the head. */
const REACH = 4;
/** How far the head looks up from level, in radians. */
const LOOK = (50 * Math.PI) / 180;

/** The head's outline seen from the front, `scale` times its size: a circle with two flats. */
function headOutline(scale: number, n: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const x = Math.min(HEAD_FLAT, Math.max(-HEAD_FLAT, HEAD_R * Math.cos(a)));
    return [x * scale, HEAD_R * Math.sin(a) * scale];
  });
}

/** The head, its back at y = 0 and its face at y = HEAD_T, with every edge rounded by the epoxy. */
const headGeometry = (kit: Kit) =>
  kit.share("ldr-head", () => {
    const n = kit.tier === "high" ? 40 : 16;
    return loft([
      { y: 0, pts: headOutline(0.9, n) },
      { y: 0.12, pts: headOutline(0.975, n) },
      { y: 0.32, pts: headOutline(1, n) },
      { y: HEAD_T - 0.42, pts: headOutline(1, n) },
      { y: HEAD_T - 0.14, pts: headOutline(0.975, n) },
      { y: HEAD_T, pts: headOutline(FACE, n) },
    ]).scale(MM, MM, MM);
  });

/**
 * The face: cadmium sulphide, the two combs with their fingers between each other, and the pale
 * track that winds through the gap. Drawn in millimetres from the middle of the face.
 */
const facePicture = (kit: Kit) => {
  const size = kit.tier === "high" ? 256 : 128;
  const [fw, fd] = [HEAD_FLAT * FACE * 2, HEAD_R * FACE * 2];
  return kit.texture("ldr-face", size, size, (ctx, w, h) => {
    ctx.scale(w / fw, h / fd);
    ctx.translate(fw / 2, fd / 2);
    const cds = ctx.createRadialGradient(-0.4, -0.5, 0.2, 0, 0, HEAD_R);
    cds.addColorStop(0, "#e2582a");
    cds.addColorStop(0.7, "#cf4520");
    cds.addColorStop(1, "#b5391b");
    ctx.fillStyle = cds;
    ctx.fillRect(-fw / 2, -fd / 2, fw, fd);

    const bus = 1.5;
    const tip = 1.02;
    const turn = 1.26;
    const pitch = 0.36;
    const fingers = 10;
    const z0 = (-(fingers - 1) / 2) * pitch;
    ctx.lineCap = ctx.lineJoin = "round";
    // The combs: a bar down each side with the leg's solder dot on it, and fingers towards
    // the other side.
    ctx.strokeStyle = ctx.fillStyle = "#cdc8ba";
    ctx.lineWidth = 0.24;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * bus, z0 - 0.02);
      ctx.lineTo(side * bus, -z0 + 0.02);
      ctx.stroke();
    }
    ctx.lineWidth = 0.1;
    for (let i = 0; i < fingers; i++) {
      const side = i % 2 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(side * bus, z0 + i * pitch);
      ctx.lineTo(-side * tip, z0 + i * pitch);
      ctx.stroke();
    }
    // The track between the fingers, round the tip of each one in turn.
    ctx.strokeStyle = "#f6e6bf";
    ctx.lineWidth = 0.105;
    ctx.beginPath();
    for (let i = 0; i + 1 < fingers; i++) {
      const z = z0 + (i + 0.5) * pitch;
      const side = i % 2 ? -1 : 1;
      if (i === 0) ctx.moveTo(side * turn, z);
      else ctx.lineTo(side * turn, z);
      ctx.lineTo(-side * turn, z);
    }
    ctx.stroke();
    // Everything sits under orange-tinted epoxy.
    ctx.fillStyle = "rgba(214,78,30,0.16)";
    ctx.fillRect(-fw / 2, -fd / 2, fw, fd);
    // Where each leg comes through: a bright dot of solder.
    for (const side of [-1, 1]) {
      const dot = ctx.createRadialGradient(side * 1.58, -0.06, 0.02, side * 1.6, 0, 0.3);
      dot.addColorStop(0, "#f4f2ea");
      dot.addColorStop(0.6, "#c2beb2");
      dot.addColorStop(1, "#8e897c");
      ctx.fillStyle = dot;
      ctx.beginPath();
      ctx.arc(side * 1.6, 0, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
};

const faceMaterial = (kit: Kit): MeshStandardMaterial =>
  kit.tier === "high"
    ? kit.phys("ldr-face", {
        map: facePicture(kit),
        roughness: 0.34,
        clearcoat: 1,
        clearcoatRoughness: 0.07,
      })
    : kit.std("ldr-face", { map: facePicture(kit), roughness: 0.22 });

/** The board's print: pads, tracks under the mask and the silkscreen, in the board's own units. */
const art = (kit: Kit, rows: readonly number[]) =>
  boardArt(kit, `ldr:${rows.join(",")}`, W, D, NAVY, (p) => {
    const legX = W - HEADER_BACK;
    const [ldrA, ldrB] = [D / 2 - LDR_GAP / 2, D / 2 + LDR_GAP / 2];
    const [cx, cz] = CHIP;
    // Copper under the mask.
    p.track(
      [
        [LDR_X, ldrA],
        [15, ldrA],
        [21, 11.45],
        [25.6, 11.45],
      ],
      1.5,
    );
    p.track(
      [
        [LDR_X, ldrB],
        [25.6, 37.25],
      ],
      1.5,
    );
    p.track(
      [
        [32.4, 11.45],
        [40, 11.45],
        [40, 3.6],
        [118, 3.6],
        [124, rows[0] ?? 16],
        [legX, rows[0] ?? 16],
      ],
      1.6,
    );
    p.track(
      [
        [32.4, 37.25],
        [44, 37.25],
        [47, 40.1],
        [cx - 10, 40.1],
      ],
      1.2,
    );
    p.track(
      [
        [32.4, 24.75],
        [41, 24.75],
        [45, 30],
        [78, 30],
        [cx + 10, 37.7],
      ],
      1.2,
    );
    p.track(
      [
        [32.4, 50.25],
        [42, 50.25],
        [44, 49.6],
        [cx - 10, 49.6],
      ],
      1.2,
    );
    p.track(
      [
        [cx + 10, 42.5],
        [80, 42.5],
        [88.2, 49],
      ],
      1.2,
    );
    p.track(
      [
        [88.2, 41.9],
        [88.2, 36],
        [94, 30],
        [94, 22],
        [88.2, 16.4],
      ],
      1.2,
    );
    p.track(
      [
        [88.2, 9.3],
        [96, 6.9],
        [104, 6.9],
      ],
      1.2,
    );
    p.track(
      [
        [cx + 10, 52],
        [84, 57.6],
        [100, 57.6],
        [104, 54.75],
      ],
      1.2,
    );
    p.track(
      [
        [111, 54.75],
        [120, 54.75],
        [124, rows[2] ?? 36],
        [legX, rows[2] ?? 36],
      ],
      1.2,
    );
    p.track(
      [
        [cx + 10, 47.2],
        [96, 47.2],
        [118, 47.2],
        [122, rows[3] ?? 45],
        [legX, rows[3] ?? 45],
      ],
      1.2,
    );
    p.track(
      [
        [111, 6.9],
        [117, 6.9],
        [121, rows[1] ?? 26],
        [legX, rows[1] ?? 26],
      ],
      1.6,
    );
    p.via(47, 44.9);
    p.via(96, 40);
    // Bare pads: the chip parts and the two LEDs, the chip's legs, the legs that go through.
    for (const part of PARTS) {
      for (const end of [-1, 1]) {
        if (part.turn) p.pad(part.x, part.z + end * 3.5, 5.4, 4, "tin");
        else p.pad(part.x + end * 3.5, part.z, 4, 5.4, "tin");
      }
    }
    for (const [x, z] of LEDS) {
      p.pad(x - 3.5, z, 4, 5.4, "tin");
      p.pad(x + 3.5, z, 4, 5.4, "tin");
    }
    for (let i = 0; i < 4; i++) {
      const z = cz + (i - 1.5) * mm(1.27);
      p.pad(cx - 10, z, 5.6, 2.3, "tin");
      p.pad(cx + 10, z, 5.6, 2.3, "tin");
    }
    p.ringPad(LDR_X, ldrA, 3.3, 1.2);
    p.ringPad(LDR_X, ldrB, 3.3, 1.2);
    for (const z of rows) p.ringPad(legX, z, 3.3, 1.5);
    // The print.
    p.frame(1.9, 19.7, 11.2, 22.2, 0.6);
    p.text("+", LDR_X, 14.5, 6);
    p.line(LDR_X, 44.7, LDR_X, 49.4, 0.6);
    p.frame(legX - 4.2, (rows[0] ?? 16) - 4.6, 8.4, (rows[3] ?? 45) - (rows[0] ?? 16) + 9.2, 0.45);
    ["VCC", "GND", "DO", "AO"].forEach((name, i) => {
      p.text(name, legX - 5.6, rows[i] ?? 0, 4.2, { align: "right" });
    });
    p.text("PWR", 100.5, 12.6, 3.8, { align: "left" });
    p.text("LED", 100.5, 17, 3.8, { align: "left" });
    p.text("DO", 100.5, 45, 3.8, { align: "left" });
    p.text("LED", 100.5, 49.4, 3.8, { align: "left" });
    p.frame(TRIMMER[0] - 14.2, TRIMMER[1] - 14.2, 28.4, 28.4, 0.45, 1.5);
  });

export const buildLdr: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const high = kit.tier === "high";
  const group = new Group();
  const pins = Object.entries(layout.pins);
  const pinX = Math.max(...pins.map(([, [x]]) => x), W);
  const zs = pins.map(([, [, z]]) => z);
  const [zFirst, zLast] = zs.length ? [Math.min(...zs), Math.max(...zs)] : [16, 45.5];
  const pitch = (zLast - zFirst) / 3 || PITCH;
  /** The four header pins' z, from VCC to AO: the layout's two pins are the outer ones. */
  const rows = [0, 1, 2, 3].map((i) => zFirst + i * pitch);
  // The pins' roots are at the board's right edge.
  const bx = pinX - W;
  const [ldrA, ldrB] = [D / 2 - LDR_GAP / 2, D / 2 + LDR_GAP / 2];
  const legX = W - HEADER_BACK;

  const base = board(kit, {
    w: W,
    d: D,
    radius: mm(0.8),
    colour: NAVY,
    art: art(kit, rows),
    holes: [
      { x: LDR_X, z: 6.1, r: 3.3, ring: 4.5 },
      { x: LDR_X, z: 55.4, r: 3.3, ring: 4.5 },
      { x: HOLE[0], z: HOLE[1], r: 7.2, ring: 9.9 },
    ],
  });
  base.position.set(bx, TAIL, 0);
  group.add(base);

  // Everything soldered to the top, in the board's own units.
  const top = new Group();
  top.position.set(bx, TOP, 0);
  group.add(top);
  top.add(chipParts(kit, "ldr", PARTS));
  const chip = soic(kit, 8, ["LM393", "2146"]);
  chip.position.set(CHIP[0], 0, CHIP[1]);
  chip.rotation.y = Math.PI / 2;
  const trim = trimmer(kit, { turn: 0.9 }).object;
  trim.position.set(TRIMMER[0], 0, TRIMMER[1]);
  top.add(chip, trim);
  for (const [x, z] of LEDS) {
    const led = smdLed(kit, "#efe7c6", "0805", ledEpoxy(kit, "#efe7c6", true));
    led.position.set(x, 0, z);
    top.add(led);
  }
  // The header: its row runs along z and its pins point to +x, their roots at the board's edge.
  const header = pinHeader(kit, 4, { angled: true, finish: "tin" }).object;
  header.position.set(W, 0, zLast);
  header.rotation.y = Math.PI / 2;
  header.scale.x = pitch / PITCH;
  top.add(header);

  // Solder: where the photoresistor's legs go in, and under the board on everything that goes
  // through it (these tails are what the board stands on).
  const through: [number, number][] = [
    [LDR_X, ldrA],
    [LDR_X, ldrB],
    ...rows.map((z): [number, number] => [legX, z]),
  ];
  const above = solderJoints(kit, through.slice(0, 2), { r: mm(0.75), h: mm(0.7), tip: mm(0.3) });
  const below = solderJoints(kit, through, { down: true });
  below.position.y = -BOARD_T;
  top.add(above, below);

  // The photoresistor. Its legs come up out of the board, bend over towards the end of the
  // board and carry the head, which looks up and outwards.
  const [lean, lift] = [Math.cos(LOOK), Math.sin(LOOK)];
  const along = new Vector3(-lean, lift, 0);
  const bendFrom = new Vector3(bx + LDR_X, TOP + mm(RISE), 0);
  const centre = bendFrom.clone().add(new Vector3(-mm(BEND), 0, 0));
  const steps = high ? 6 : 3;
  const path = [new Vector3(bx + LDR_X, 0.5, 0), bendFrom.clone()];
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2 - LOOK);
    path.push(centre.clone().add(new Vector3(mm(BEND) * Math.cos(a), mm(BEND) * Math.sin(a), 0)));
  }
  const bendTo = path[path.length - 1] ?? bendFrom;
  const back = bendTo.clone().addScaledVector(along, mm(REACH));
  path.push(back.clone().addScaledVector(along, mm(0.3)));
  const legs = kit.share(`ldr-legs:${bx}`, () => {
    const leg = sweep(path, new Vector3(0, 0, 1), mm(WIRE / 2), high ? mm(WIRE * 0.146) : 0);
    return fuse(
      [
        [leg, new Matrix4().makeTranslation(0, 0, ldrA)],
        [leg, new Matrix4().makeTranslation(0, 0, ldrB)],
      ],
      true,
    );
  });
  group.add(kit.mesh(legs, tin(kit)));

  const head = new Group();
  head.position.set(back.x, back.y, D / 2);
  // The head's own x runs from leg to leg, its y out of its face, its z down its face.
  head.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3(0, 0, 1), along, new Vector3(-lift, -lean, 0)),
  );
  head.add(
    kit.mesh(headGeometry(kit), [
      kit.std("ldr-body", { color: "#d9cfba", roughness: 0.44 }),
      faceMaterial(kit),
    ]),
  );
  // The light that falls on the sensor: a soft patch on its face.
  const light = new MeshBasicMaterial({
    map: kit.glow,
    color: "#fff0cf",
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0,
    toneMapped: false,
  });
  const patch = kit.mesh(
    kit.share("ldr-patch", () =>
      new PlaneGeometry(mm(HEAD_FLAT * 2), mm(HEAD_R * 2)).rotateX(-Math.PI / 2),
    ),
    light,
    0,
    mm(HEAD_T) + 0.12,
    0,
  );
  patch.castShadow = patch.receiveShadow = false;
  patch.visible = false;
  head.add(patch);
  group.add(head);

  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [px, pz]] of pins) {
    const out = pinDirection(spec.slug, pin);
    sockets[pin] = [
      { at: new Vector3(px, TOP + PITCH / 2, pz), dir: new Vector3(out.x, 0, out.y) },
    ];
  }

  // The head's highest point: the top of its face's rim.
  const height = back.y + mm(HEAD_T) * lift + mm(HEAD_R) * lean;
  return {
    group,
    sockets,
    height,
    setValue(t) {
      light.opacity = t * t * 0.7;
      patch.visible = t > 0.02;
    },
    dispose() {
      light.dispose();
    },
  };
};
