// A rotary potentiometer on its small blue board, as in the drawing: a 16 mm style carbon
// potentiometer standing on the board with its shaft up, a knurled aluminium knob with a black
// pointer line, three solder lugs at the far edge, and a 3-pin header (GND, SIG, VCC) at the near
// edge. The board stands 1.4 mm off the desk on the solder tails under it, as the real one does.
//
// The lab's slider for this part is "Turn the knob", from Left (0) to Right (1023): `setValue`
// turns the knob through 270°, the same travel as the 2D drawing's knob, clockwise for more.
//
// This file also holds the pieces a small sensor board is made of (`boardMesh`, `joint`),
// used by the light sensor too.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - ExtrudeGeometry puts its flat faces in material group 0 and its walls (bevel included) in
//   group 1; flat-face UVs are the shape's own x and y, wall UVs run along the wall and through
//   the depth. With `bevelOffset: -bevelSize` the widest part of the bevelled edge is the
//   shape's outline (src/geometries/ExtrudeGeometry.js).
// - A texture's UVs are multiplied by `repeat`, then `offset` is added (Texture.updateMatrix,
//   Matrix3.setUvTransform), and a canvas texture is flipped (`flipY` true), so the top row of
//   the canvas is v = 1 (src/textures/Texture.js).
// - CylinderGeometry(rTop, rBottom, height, radialSegments, heightSegments, openEnded) puts a
//   vertex at x = r sin θ, z = r cos θ (src/geometries/CylinderGeometry.js), which is what the
//   knob's flutes are pushed in and out from; computeVertexNormals() then smooths them
//   (src/core/BufferGeometry.js).
// - LatheGeometry, mergeGeometries, RoundedBoxGeometry: see push-button.ts.
// - Object3D.rotation.y turns anticlockwise seen from above for a positive angle
//   (Matrix4.makeRotationY: x' = x cos θ + z sin θ), so "more" is a negative angle.
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  Path,
  RepeatWrapping,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { type Kit, MM, UP } from "../kit";
import {
  absMatte,
  aluminium,
  type BoardSurface,
  fr4,
  silkscreen,
  solder,
  solderMask,
  steel,
  tin,
} from "../materials";
import { merged, strip } from "./push-button";
import type { ModelBuilder, Socket } from "./types";

// ---------------------------------------------------------------------------------------------
// A small sensor board

/** What a board's picture is painted with. Each has a colour and a way it catches the light. */
export type Ink = "mask" | "trace" | "pad" | "silk";

export type BoardPlan = {
  /** The board's far-left corner and its size, in the part's own canvas units. */
  x: number;
  z: number;
  w: number;
  d: number;
  /** Corner radius. */
  r: number;
  /** Holes drilled right through: [x, z, radius]. */
  holes: [number, number, number][];
  /** The solder mask's colour. */
  mask: string;
  /** Draw the tracks, pads and print, in the part's own canvas units. */
  paint: (ctx: CanvasRenderingContext2D, ink: (kind: Ink) => string) => void;
};

/** A board 1.6 mm thick. */
export const BOARD_T = 1.6 * MM;
/** How far the solder tails under a board hold it off the desk. */
export const BOARD_LIFT = 1.4 * MM;
export const BOARD_TOP = BOARD_LIFT + BOARD_T;

/** A rectangle with round corners, drawn anticlockwise (an outline, not a hole). */
export function roundedRect(x: number, y: number, w: number, h: number, r: number): Shape {
  const shape = new Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  shape.lineTo(x + w, y + h - r);
  shape.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  shape.lineTo(x + r, y + h);
  shape.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return shape;
}

/** The board's picture: its colours, and on a good device how each spot catches the light. */
function boardArt(kit: Kit, key: string, plan: BoardPlan): BoardSurface {
  const k = kit.tier === "high" ? 6 : 3;
  const pw = Math.round(plan.w * k);
  const ph = Math.round(plan.d * k);
  // Copper under the mask shows as a lighter shade of the mask.
  const trace = `#${new Color(plan.mask).lerp(new Color("#ffffff"), 0.1).getHexString()}`;
  const layer = (name: string, inks: Record<Ink, string>, colour: boolean) => {
    const texture = kit.texture(
      `module-board:${key}:${name}`,
      pw,
      ph,
      (ctx) => {
        ctx.fillStyle = inks.mask;
        ctx.fillRect(0, 0, pw, ph);
        ctx.scale(pw / plan.w, ph / plan.d);
        ctx.translate(-plan.x, -plan.z);
        plan.paint(ctx, (kind) => inks[kind]);
      },
      colour,
    );
    // The board's flat faces have UVs in canvas units (x, -z): stretch the picture over them.
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(1 / plan.w, 1 / plan.d);
    texture.offset.set(-plan.x / plan.w, plan.z / plan.d);
    return texture;
  };
  const map = layer("colour", { mask: plan.mask, trace, pad: "#c2c5c9", silk: "#dddcd5" }, true);
  // Red is height, green is roughness, blue is metal (see `solderMask` in materials.ts).
  const surface =
    kit.tier === "high"
      ? layer(
          "surface",
          {
            mask: "rgb(116,104,0)",
            trace: "rgb(134,104,0)",
            pad: "rgb(150,70,255)",
            silk: "rgb(144,225,0)",
          },
          false,
        )
      : null;
  return { map, surface };
}

/** The bare board: solder mask and print on its faces, layered fibreglass on its edge. */
export function boardMesh(kit: Kit, key: string, plan: BoardPlan): Mesh {
  const geometry = kit.share(`module-board:${key}`, () => {
    const bevel = 0.22;
    const shape = roundedRect(plan.x, -plan.z - plan.d, plan.w, plan.d, plan.r);
    for (const [x, z, r] of plan.holes) {
      const hole = new Path();
      hole.absarc(x, -z, r, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    return new ExtrudeGeometry(shape, {
      depth: BOARD_T - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 1,
      curveSegments: kit.tier === "high" ? 20 : 8,
    })
      .rotateX(-Math.PI / 2)
      .translate(0, BOARD_LIFT + bevel, 0);
  });
  return kit.mesh(geometry, [solderMask(kit, plan.mask, boardArt(kit, key, plan)), fr4(kit)]);
}

/**
 * A solder joint: a small cone of solder around a lead where it goes through a board. `up` is
 * the side of the board it is on: 1 for the top, -1 for underneath.
 */
export function joint(x: number, z: number, up: 1 | -1, r = 0.85 * MM): BufferGeometry {
  const h = r * 0.9;
  const cone =
    up === 1 ? new CylinderGeometry(r * 0.35, r, h, 10) : new CylinderGeometry(r, r * 0.35, h, 10);
  return cone.translate(x, up === 1 ? BOARD_TOP + h / 2 : BOARD_LIFT - h / 2, z);
}

// ---------------------------------------------------------------------------------------------
// The potentiometer. Sizes below are in millimetres, heights measured from the desk; each shape
// is scaled to canvas units when it is finished.

/** Where the shaft is on the drawing: the point its pointer line turns around. */
const AXIS: [number, number] = [10 * MM, 8 * MM];
const TOP = 3.0;
/** The knob turns 270° from end to end, as the drawing's does. */
const TRAVEL = (270 * Math.PI) / 180;
const KNOB_TOP = 23.7;
const MASK = "#0a5585";

const turned = (profile: [number, number][], sides: number) =>
  new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    sides,
  );

/** The steel of the potentiometer: can, front plate, threaded bush, washer and nut. */
function bodyGeometry(kit: Kit): BufferGeometry {
  const high = kit.tier === "high";
  const sides = high ? 48 : 20;
  const profile: [number, number][] = [
    [0, TOP + 0.02],
    [6.7, TOP + 0.02],
    [7.05, TOP + 0.15],
    [7.25, TOP + 0.5],
    [7.25, 8.7],
    [7.1, 8.93],
    [6.85, 9],
    [6.85, 9],
    [3.5, 9],
    [3.5, 9],
  ];
  // The thread: ridges 0.75 mm apart (rings, not a spiral: no eye can tell at this size).
  if (high) for (let y = 9; y < 13; y += 0.75) profile.push([3.5, y], [3.1, y + 0.375]);
  profile.push([3.5, 13.05], [3.3, 13.3], [3, 13.4], [3, 14.2], [0, 14.2]);
  const pieces: BufferGeometry[] = [turned(profile, sides)];

  pieces.push(
    turned(
      [
        [3.6, 9.02],
        [6.15, 9.02],
        [6.25, 9.12],
        [6.25, 9.4],
        [6.15, 9.5],
        [6.15, 9.5],
        [3.6, 9.5],
      ],
      sides,
    ),
  );
  // The nut: 10 mm across its flats, 2 mm thick, its corners broken.
  const bevel = 0.28;
  const hex = new Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + 0.21;
    const [x, y] = [Math.cos(a) * 5.77, Math.sin(a) * 5.77];
    if (i === 0) hex.moveTo(x, y);
    else hex.lineTo(x, y);
  }
  hex.closePath();
  const bore = new Path();
  bore.absarc(0, 0, 3.55, 0, Math.PI * 2, true);
  hex.holes.push(bore);
  pieces.push(
    new ExtrudeGeometry(hex, {
      depth: 2 - bevel * 2,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: 1,
      curveSegments: high ? 20 : 8,
    })
      .rotateX(-Math.PI / 2)
      .translate(0, 9.5 + bevel, 0),
  );
  if (high) {
    // Four tabs of the can crimped over the front plate, and the lug that stops a panel-mounted
    // potentiometer from turning.
    for (let i = 0; i < 4; i++) {
      pieces.push(
        new RoundedBoxGeometry(1.8, 0.3, 1.2, 1, 0.1)
          .translate(0, 9.1, -6.7)
          .rotateY(Math.PI / 4 + (i * Math.PI) / 2),
      );
    }
    pieces.push(
      new RoundedBoxGeometry(2, 1.5, 0.5, 1, 0.15).translate(0, 9.7, -6.95).rotateY(Math.PI / 2),
    );
  }
  return merged(pieces).scale(MM, MM, MM);
}

/** The brown resin wafer that carries the carbon track, and its tab for the three lugs. */
function waferGeometry(kit: Kit): BufferGeometry {
  const ring = turned(
    [
      [7.2, 6.9],
      [7.42, 6.9],
      [7.42, 6.9],
      [7.42, 7.9],
      [7.42, 7.9],
      [7.2, 7.9],
    ],
    kit.tier === "high" ? 48 : 20,
  );
  const tab = new RoundedBoxGeometry(9.1, 1, 2.1, 1, 0.12).translate(0, 7.4, -5.9);
  return merged([ring, tab]).scale(MM, MM, MM);
}

/** The three solder lugs: riveted to the wafer's tab, bent down and through the board. */
function lugGeometry(): BufferGeometry {
  const lug = new ExtrudeGeometry(
    strip(
      [
        [5.3, 8.08],
        [7.2, 8.08],
        [7.2, 0.05],
      ],
      0.35,
    ),
    { depth: 1.6, bevelEnabled: false },
  )
    .translate(0, 0, -0.8)
    .rotateY(Math.PI / 2);
  const pieces: BufferGeometry[] = [];
  for (const x of LUGS) {
    pieces.push(lug.clone().translate(x, 0, 0));
    pieces.push(new SphereGeometry(0.5, 10, 6).scale(1, 0.5, 1).translate(x, 8.25, -6.05));
  }
  return merged(pieces).scale(MM, MM, MM);
}
/** Where the lugs are, left to right of the shaft, and how far behind it they meet the board. */
const LUGS = [-3, 0, 3];
const LUG_Z = -7.2;

/** The knob: a smooth skirt, a fluted grip and a turned top. */
function knobGeometry(kit: Kit): BufferGeometry {
  const high = kit.tier === "high";
  const sides = high ? 48 : 20;
  const skirt = turned(
    [
      [3.3, 13.2],
      [6.3, 13.2],
      [6.6, 13.5],
      [6.6, 13.5],
      [6.6, 15.6],
      [6.6, 15.6],
      [6.3, 15.85],
    ],
    sides,
  );
  const flutes = high ? 36 : 14;
  const grip = new CylinderGeometry(6.55, 6.55, 6.45, flutes * 2, 1, true).translate(0, 19.075, 0);
  const at = grip.getAttribute("position");
  for (let i = 0; i < at.count; i++) {
    const [x, z] = [at.getX(i), at.getZ(i)];
    const step = Math.round(Math.atan2(x, z) / (Math.PI / flutes));
    if (step % 2 !== 0) at.setXYZ(i, x * (6.28 / 6.55), at.getY(i), z * (6.28 / 6.55));
  }
  grip.computeVertexNormals();
  const top = turned(
    [
      [6.3, 22.3],
      [6.55, 22.5],
      [6.55, 22.5],
      [6.55, 23.05],
      [6.55, 23.05],
      [6, KNOB_TOP],
      [6, KNOB_TOP],
      [0, KNOB_TOP],
    ],
    sides,
  );
  return merged([skirt, grip, top]).scale(MM, MM, MM);
}

/**
 * The knob's metal: bead-blasted aluminium, greyer and duller than a bright can, with the fine
 * rings a lathe leaves (the brush runs round the knob because a lathe's UVs do).
 */
const knobMetal = (kit: Kit) =>
  kit.share("pot-knob-metal", () => {
    const metal = aluminium(kit, true, 8).clone();
    metal.color.set("#b4b5b7");
    metal.roughness = 0.72;
    return metal;
  });

/** The pointer: a black line across the top, over the edge and down the grip; and the grub screw. */
function pointerGeometry(): BufferGeometry {
  const slope = Math.atan2(KNOB_TOP - 23.05, 6.55 - 6);
  const screw = new CylinderGeometry(0.8, 0.8, 0.08, 12).rotateZ(Math.PI / 2);
  return merged([
    new BoxGeometry(0.5, 0.06, 3.4).translate(0, KNOB_TOP + 0.02, -4.3),
    new BoxGeometry(0.5, 0.06, 0.88).rotateX(-slope).translate(0, 23.4, -6.3),
    new BoxGeometry(0.5, 7.2, 0.08).translate(0, 19.45, -6.57),
    screw.translate(6.6, 14.55, 0),
  ]).scale(MM, MM, MM);
}

export const buildPotentiometer: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const group = new Group();
  const [ax, az] = AXIS;
  const pins = Object.entries(layout.pins);
  const pinKey = pins.map(([, [x, z]]) => `${x},${z}`).join(";");

  group.add(
    boardMesh(kit, "potentiometer", {
      x: 0.15 * MM,
      z: 0.15 * MM,
      w: 19.5 * MM,
      d: 19.5 * MM,
      r: 1.23 * MM,
      holes: [
        [1.7 * MM, 1.85 * MM, 0.95 * MM],
        [18.1 * MM, 1.85 * MM, 0.95 * MM],
        [1.7 * MM, 18.4 * MM, 0.95 * MM],
        [18.1 * MM, 18.4 * MM, 0.95 * MM],
      ],
      mask: MASK,
      paint(ctx, ink) {
        // Tracks from the header to the lugs, under the mask.
        ctx.strokeStyle = ink("trace");
        ctx.lineWidth = 2.2;
        ctx.lineJoin = "round";
        pins.forEach(([, [x, z]], i) => {
          const lx = ax + (LUGS[pins.length - 1 - i] ?? 0) * MM;
          ctx.beginPath();
          ctx.moveTo(x, z);
          ctx.lineTo(x, z - 7);
          ctx.lineTo(lx, z - 7 - Math.abs(lx - x));
          ctx.lineTo(lx, az + LUG_Z * MM);
          ctx.stroke();
        });
        // Bare metal: a ring round each mounting hole, a pad for each pin and each lug.
        ctx.fillStyle = ink("pad");
        for (const hx of [1.7, 18.1]) {
          for (const hz of [1.85, 18.4]) {
            ctx.beginPath();
            ctx.arc(hx * MM, hz * MM, 1.45 * MM, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        for (const [, [x, z]] of pins) {
          ctx.beginPath();
          ctx.arc(x, z, 0.85 * MM, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const lug of LUGS) {
          ctx.fillRect(ax + (lug - 1.15) * MM, az + (LUG_Z - 0.6) * MM, 2.3 * MM, 1.2 * MM);
        }
        // The print: a box round the header and each pin's name above it.
        ctx.strokeStyle = ctx.fillStyle = ink("silk");
        ctx.lineWidth = 0.7;
        const xs = pins.map(([, [x]]) => x);
        const z = pins[0]?.[1][1] ?? 0;
        ctx.strokeRect(Math.min(...xs) - 6.2, z - 4.4, Math.max(...xs) - Math.min(...xs) + 12.4, 8);
        ctx.font = "600 3.7px Arial, Helvetica, sans-serif";
        ctx.textAlign = "center";
        for (const [pin, [x, pz]] of pins) ctx.fillText(pin, x, pz - 5.6);
      },
    }),
  );

  const at = (geometry: BufferGeometry, material: Material) =>
    kit.mesh(geometry, material, ax, 0, az);
  group.add(
    at(
      kit.share("pot-body", () => bodyGeometry(kit)),
      steel(kit, true, 2),
    ),
    at(
      kit.share("pot-wafer", () => waferGeometry(kit)),
      kit.plain("#7b5230", 0.62),
    ),
    at(kit.share("pot-lugs", lugGeometry), tin(kit)),
  );

  // The knob turns, so it is its own group around the shaft.
  const knob = new Group();
  knob.position.set(ax, 0, az);
  knob.add(
    kit.mesh(
      kit.share("pot-knob", () => knobGeometry(kit)),
      knobMetal(kit),
    ),
    kit.mesh(kit.share("pot-pointer", pointerGeometry), silkscreen(kit, "#141518")),
  );
  group.add(knob);

  // The header: a black block for each pin, the square pins, and solder where leads go through.
  const pinTop = (TOP + 2.54 + 6.1) * MM;
  group.add(
    kit.mesh(
      kit.share(`pot-header:${pinKey}`, () =>
        merged(
          pins.map(([, [x, z]]) =>
            new RoundedBoxGeometry(2.5 * MM, 2.54 * MM, 2.5 * MM, 1, 0.9).translate(
              x,
              BOARD_TOP + 1.27 * MM,
              z,
            ),
          ),
        ),
      ),
      absMatte(kit),
    ),
    kit.mesh(
      kit.share(`pot-pins:${pinKey}`, () =>
        merged(
          pins.flatMap(([, [x, z]]) => [
            new BoxGeometry(0.64 * MM, pinTop - 1.6, 0.64 * MM).translate(x, pinTop / 2 - 0.6, z),
            // The pin's pointed end.
            new CylinderGeometry(0.4, 0.4525 * MM, 1.4, 4)
              .rotateY(Math.PI / 4)
              .translate(x, pinTop - 0.7, z),
          ]),
        ),
      ),
      tin(kit),
    ),
    kit.mesh(
      kit.share(`pot-solder:${pinKey}`, () =>
        merged([
          ...pins.map(([, [x, z]]) => joint(x, z, -1)),
          ...LUGS.flatMap((lug) => [
            joint(ax + lug * MM, az + LUG_Z * MM, 1, 1.05 * MM),
            joint(ax + lug * MM, az + LUG_Z * MM, -1, 1.05 * MM),
          ]),
        ]),
      ),
      solder(kit),
    ),
  );

  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [x, z]] of pins) {
    sockets[pin] = [{ at: new Vector3(x, BOARD_TOP + 2.54 * MM, z), dir: UP.clone() }];
  }

  return {
    group,
    sockets,
    height: KNOB_TOP * MM,
    labelAt: new Vector3(ax, KNOB_TOP * MM + 12, az),
    setValue(t) {
      knob.rotation.y = (0.5 - t) * TRAVEL;
    },
  };
};
