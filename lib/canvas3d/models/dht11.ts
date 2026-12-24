// The DHT11 temperature and humidity sensor as the common module: the light-blue sensor lying on
// its back on a small blue board, its four legs bent down into the board, a pull-up resistor, a
// power LED with its resistor, and an angled header at the near edge with the pins pointing at
// the student.
//
// The sensor's body is 12 × 15.5 × 5.5 mm of moulded plastic. Its face is a grille: a plate with
// real slots cut through it over a dark hollow, as on the real one (air has to reach the
// humidity element inside). The seam where the front shell meets the back plate runs round it
// 1.2 mm up, and "DHT11" is printed under the grille as on the drawing.
//
// The layout has three pins on a tenth-of-an-inch grid with one place left empty (the sensor's
// fourth leg is not connected), so the header is a 4-way strip with a pin missing: the names on
// the board say which is which.
//
// Gravity: the board stands on the solder tails under it (`TAIL`), but they are all in its
// near half and the sensor's weight is in the far half, so the real module tips back until its
// far edge is on the desk. The model does the same: everything is built flat, then tilted about
// the sensor's tails (about 3.8°), and moved so the pins' roots stay exactly on `layout.pins`.
// The header's legs end up half a millimetre off the desk, which is right.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - ExtrudeGeometry(shape, options) pulls a Shape (with `holes`) along z. `depth`,
//   `bevelEnabled`, `bevelThickness`, `bevelSize`, `bevelOffset`, `bevelSegments` are read as
//   written here; without a bevel all four bevel numbers are zeroed. With one, the solid is
//   `depth + 2 × bevelThickness` long, starting at z = -bevelThickness, and an outline is moved
//   out by `bevelOffset` at the lids and `bevelOffset + bevelSize` at the walls (a hole's is
//   moved in, so its mouth widens). It turns the outline and the holes the right way round
//   itself (ShapeUtils.isClockWise). UVs are the vertex's own x and y on the lids and along the
//   wall and through the depth on the walls, in the shape's units
//   (src/geometries/ExtrudeGeometry.js, WorldUVGenerator).
// - BufferGeometry.rotateX(-π/2) takes (x, y, z) to (x, z, -y): a shape drawn as (x, -z) and
//   pulled along z ends up lying flat, pulled up (src/core/BufferGeometry.js, Matrix4.makeRotationX).
// - Object3D.rotation.x = a turns y towards z for a positive angle (y' = y cos a - z sin a,
//   z' = y sin a + z cos a, src/math/Matrix4.js), so a negative angle drops the far edge.
//   Object3D.updateMatrix() composes position, quaternion and scale into `matrix`
//   (src/core/Object3D.js); Vector3.transformDirection() applies its rotation and normalises
//   (src/math/Vector3.js).
// - `side: BackSide` draws only the faces turned away from the camera and turns their normals
//   round for the light (FLIP_SIDED: `transformedNormal = - transformedNormal`,
//   src/renderers/shaders/ShaderChunk/defaultnormal_vertex.glsl.js; set from `material.side ===
//   BackSide` in src/renderers/webgl/WebGLPrograms.js), so a box becomes a room seen from inside.
import {
  BackSide,
  BoxGeometry,
  type BufferGeometry,
  ExtrudeGeometry,
  Group,
  type Matrix4,
  Path,
  Shape,
  Vector3,
} from "three";
import { type Kit, MM, PITCH } from "../kit";
import { MASK, nylon, tin } from "../materials";
import {
  board,
  boardArt,
  BOARD_T,
  chipParts,
  decal,
  fuse,
  label,
  loft,
  type Outline,
  pinHeader,
  place,
  roundRect,
  smdLed,
  solderJoints,
  TAIL,
  write,
} from "./common";
import type { ModelBuilder, Socket } from "./types";

const mm = (n: number) => n * MM;

// ---------------------------------------------------------------------------------------------
// Sizes, in millimetres. Heights are above the board's top.

/** The sensor: 12 wide, 15.5 long (lying down), 5.5 thick. */
const BODY_W = 12;
const BODY_L = 15.5;
const BODY_H = 5.5;
const BODY_R = 0.7;
/** How far the body starts from the board's far edge. */
const BODY_Z = 0.7;
/** The rounding of the body's top edge, and how far in the grille plate starts. */
const FILLET = 0.5;
/** The grille plate's thickness and the small chamfer on its edges and its slots. */
const PLATE_T = 0.7;
/**
 * On a cheap phone the plate is thinner: with no soft shadows there, a slot's lit wall would
 * show as a blue step inside every slot and the grille would stop reading as dark holes.
 */
const plateT = (kit: Kit) => (kit.tier === "high" ? PLATE_T : 0.3);
const CHAMFER = 0.1;
/** The dark floor of the hollow behind the grille, below the body's top. */
const HOLLOW = 1.7;
/** The seam between the front shell and the back plate: how high, how wide, how deep. */
const SEAM: readonly [number, number, number] = [1.15, 0.2, 0.11];
/** The legs leave the body's near end this high and go down into the board this far from it. */
const LEG_Y = 1.25;
const LEG_OUT = 1.75;
/** How far the header's strip hangs over the board's near edge. */
const OVERHANG = 1;
/** From a pin's root back to its leg through the board: the strip, then 1.5 mm (`pinHeader`). */
const LEG_BACK = 2.54 + 1.5;
/** The sky blue of the real sensor. */
const BLUE = "#3d8fd9";

/**
 * The grille's slots as [x, z, width, length] from the body's far-left corner: a row of three
 * tall slots, then five rows of a long slot, three square ones and a long slot, as on the
 * drawing.
 */
const SLOTS: readonly (readonly [number, number, number, number])[] = (() => {
  const made: [number, number, number, number][] = [];
  const columns = [3.73, 5.46, 7.19];
  for (const x of columns) made.push([x, 1.05, 1.08, 2]);
  for (let row = 0; row < 5; row++) {
    const z = 3.8 + row * 1.78;
    made.push([1.0, z, 2.1, 1.05], [8.9, z, 2.1, 1.05]);
    for (const x of columns) made.push([x, z, 1.08, 1.05]);
  }
  return made;
})();
/** Where "DHT11" is printed on the face: the middle of the strip under the grille. */
const PRINT_Z = 13.75;

/** Straight lines through [x, z] points, as an outline or a hole (drawn as x, minus z). */
function trace<T extends Path>(path: T, pts: Outline): T {
  pts.forEach(([x, z], i) => (i ? path.lineTo(x, -z) : path.moveTo(x, -z)));
  path.closePath();
  return path;
}

/**
 * The sensor's body, standing on y = 0 with its middle on the origin: the shell (bottom, walls
 * with the seam, rounded top edge) and the grille plate that closes it, as one piece.
 */
function bodyGeometry(kit: Kit): BufferGeometry {
  const rich = kit.tier === "high";
  const seg = rich ? 4 : 2;
  const ring = (y: number, inset: number) => ({
    y: mm(y),
    pts: roundRect(mm(BODY_W), mm(BODY_L), mm(BODY_R), seg, mm(inset)),
  });
  const [seamY, seamW, seamIn] = SEAM;
  const rings = [ring(0, 0.12), ring(0.12, 0)];
  if (rich) {
    rings.push(
      ring(seamY, 0),
      ring(seamY, seamIn),
      ring(seamY + seamW, seamIn),
      // The front shell is a hair smaller than the back plate, with a little draft.
      ring(seamY + seamW, 0.02),
    );
  }
  rings.push(ring(BODY_H - FILLET - CHAMFER, 0.05));
  // The rounded top edge, up to where the plate's own chamfer takes over.
  const steps = rich ? 4 : 2;
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    rings.push(
      ring(
        BODY_H - CHAMFER - FILLET * (1 - Math.sin(a)),
        0.05 + (FILLET - 0.05) * (1 - Math.cos(a)),
      ),
    );
  }
  const shell = loft(rings, { top: false });

  const b = rich ? mm(CHAMFER) : 0;
  const face = trace(
    new Shape(),
    roundRect(mm(BODY_W), mm(BODY_L), mm(BODY_R), seg, mm(FILLET + (rich ? 0 : CHAMFER))),
  );
  for (const [x, z, w, l] of SLOTS) {
    const [x0, z0] = [mm(x - BODY_W / 2), mm(z - BODY_L / 2)];
    face.holes.push(
      trace(new Path(), [
        [x0, z0],
        [x0 + mm(w), z0],
        [x0 + mm(w), z0 + mm(l)],
        [x0, z0 + mm(l)],
      ]),
    );
  }
  const plate = new ExtrudeGeometry(
    face,
    rich
      ? {
          depth: mm(plateT(kit)) - 2 * b,
          bevelEnabled: true,
          bevelThickness: b,
          bevelSize: b,
          bevelOffset: -b,
          bevelSegments: 1,
        }
      : { depth: mm(plateT(kit)), bevelEnabled: false },
  )
    .rotateX(-Math.PI / 2)
    .translate(0, mm(BODY_H - plateT(kit)) + b, 0);
  // The plate's UVs are in canvas units; the shell's repeat every 10 mm. Make them agree, so
  // the plastic's grain is the same size on both.
  const uv = plate.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / mm(10), uv.getY(i) / mm(10));
  return fuse([shell, plate], true);
}

/** The sensor's four legs: out of its near end, then bent down through the board to the desk. */
function legGeometry(xs: readonly number[], fromZ: number, holeZ: number): BufferGeometry {
  const [wide, thick] = [mm(0.5), mm(0.25)];
  const along = new BoxGeometry(wide, thick, holeZ - fromZ + thick / 2);
  const down = new BoxGeometry(wide, mm(LEG_Y) + BOARD_T + TAIL, thick);
  const parts: [BufferGeometry, Matrix4][] = [];
  for (const x of xs) {
    parts.push([along, place(x, mm(LEG_Y), (fromZ + holeZ + thick / 2) / 2)]);
    parts.push([down, place(x, (mm(LEG_Y) - BOARD_T - TAIL) / 2, holeZ)]);
  }
  return fuse(parts, true);
}

export const buildDht11: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const rich = kit.tier === "high";
  const group = new Group();
  const pins = Object.entries(layout.pins).sort((a, b) => a[1][0] - b[1][0]);
  const xs = pins.map(([, [x]]) => x);
  const x0 = Math.min(...xs, layout.w / 2);
  const x1 = Math.max(...xs, layout.w / 2);
  const w = layout.w;
  // Where the pins leave the strip: the line the layout's pins are on.
  const rootZ = Math.max(...pins.map(([, [, z]]) => z), mm(BODY_Z + BODY_L + 10));
  const d = rootZ - mm(OVERHANG);
  const top = TAIL + BOARD_T;
  const pinKey = pins.map(([pin, [x, z]]) => `${pin}:${x},${z}`).join(";");

  // The header: one place every tenth of an inch from the first pin to the last. A place with
  // no pin of the layout near it stays empty.
  const places = Math.max(2, Math.round((x1 - x0) / PITCH) + 1);
  const stretch = (x1 - x0) / ((places - 1) * PITCH);
  const placeX = Array.from({ length: places }, (_, i) => x0 + i * PITCH * stretch);
  const skip = placeX.flatMap((x, i) => (xs.some((px) => Math.abs(px - x) < PITCH * 0.3) ? [] : i));
  const headerZ = rootZ - mm(LEG_BACK);

  // The sensor sits over the header's middle, its four legs a tenth of an inch apart.
  const bodyX = (x0 + x1) / 2;
  const bodyZ = mm(BODY_Z + BODY_L / 2);
  const legX = [-1.5, -0.5, 0.5, 1.5].map((i) => bodyX + i * PITCH);
  const bodyEnd = mm(BODY_Z + BODY_L);
  const legZ = bodyEnd + mm(LEG_OUT);
  // Between the sensor's legs and the header: the small parts, then the pin names.
  const partsZ = legZ + mm(1.8);
  const pullUp = ((legX[0] ?? 0) + (legX[1] ?? 0)) / 2;
  const ledX = ((legX[2] ?? 0) + (legX[3] ?? 0)) / 2;
  const dropX = legX[2] ?? 0;
  const dropZ = partsZ + mm(2.9);

  // Built flat, in the part's own space; tilted as one at the end.
  const flat = new Group();

  const art = boardArt(kit, `dht11:${pinKey}`, w, d, MASK.blue, (p) => {
    // Each sensor leg that is used runs straight down to its pin.
    for (const [, [x]] of pins) {
      p.track(
        [
          [x, legZ],
          [x, headerZ],
        ],
        1.5,
      );
    }
    // The LED's little chain: LED, its resistor in the empty lane, a via to the other side.
    p.track([
      [ledX - mm(0.8), partsZ],
      [dropX, partsZ + mm(0.9)],
      [dropX, dropZ + mm(1.9)],
    ]);
    p.via(dropX, dropZ + mm(1.9));
    p.track([
      [ledX + mm(0.8), partsZ],
      [legX[3] ?? 0, partsZ],
    ]);
    p.track([
      [legX[0] ?? 0, partsZ],
      [legX[1] ?? 0, partsZ],
    ]);
    // Bare metal: the pads of the small parts, the sensor's legs, the header's legs.
    for (const [x, z, turned] of [
      [pullUp, partsZ, false],
      [ledX, partsZ, false],
      [dropX, dropZ, true],
    ] as const) {
      for (const side of [-1, 1]) {
        const [dx, dz] = turned ? [0, side * mm(0.78)] : [side * mm(0.78), 0];
        p.pad(x + dx, z + dz, mm(turned ? 0.95 : 0.8), mm(turned ? 0.8 : 0.95), "tin", mm(0.1));
      }
    }
    for (const x of legX) p.ringPad(x, legZ, mm(0.72), mm(0.34));
    placeX.forEach((x, i) => {
      if (i === 0) p.pad(x, headerZ, mm(1.7), mm(1.7), "tin", mm(0.15));
      p.ringPad(x, headerZ, mm(0.88), mm(0.46));
    });
    // Print: a line round where the sensor goes, and each pin's name running up from its pin.
    p.frame(
      bodyX - mm(BODY_W / 2 + 0.35),
      mm(BODY_Z - 0.35),
      mm(BODY_W + 0.7),
      mm(BODY_L + 0.7),
      0.6,
      mm(0.6),
    );
    for (const [pin, [x]] of pins) {
      p.text(pin, x, headerZ - mm(1.5), mm(1.42), { turn: -Math.PI / 2, align: "left" });
    }
  });
  const pcb = board(kit, { w, d, radius: mm(1), colour: MASK.blue, art });
  pcb.position.y = TAIL;
  flat.add(pcb);

  // The sensor: one piece of blue plastic, a dark floor inside it, and its print.
  const body = kit.mesh(
    kit.share("dht11-body", () => bodyGeometry(kit)),
    // Smooth moulded plastic with a soft shine: the fine, shallow grain of nylon suits it.
    nylon(kit, BLUE, 2),
    bodyX,
    top,
    bodyZ,
  );
  // The hollow behind the grille: a dark box seen from the inside (its back faces), from the
  // floor up to the plate. Its walls matter: without them a low look through a slot goes
  // straight through the sensor.
  const hollow = kit.mesh(
    kit.box(mm(BODY_W - 0.3), mm(HOLLOW - plateT(kit)), mm(BODY_L - 0.3)),
    kit.std("dht11-hollow", { color: "#08090b", roughness: 0.9, side: BackSide }),
    bodyX,
    top + mm(BODY_H - (HOLLOW + plateT(kit)) / 2),
    bodyZ,
  );
  hollow.castShadow = false;
  const [printW, printD] = [mm(8), mm(2.2)];
  const print = decal(
    kit,
    label(kit, "dht11-print", printW, printD, (ctx, lw, lh) => {
      write(ctx, "DHT11", lw / 2, lh / 2, lh * 0.82, { colour: "#16263a", weight: 700 });
    }),
    printW,
    printD,
  );
  print.position.set(bodyX, top + mm(BODY_H) + 0.1, mm(BODY_Z + PRINT_Z));
  flat.add(body, hollow, print);

  const legs = kit.mesh(
    kit.share(`dht11-legs:${bodyX}`, () => legGeometry(legX, bodyEnd - mm(0.2), legZ)),
    tin(kit),
    0,
    top,
    0,
  );
  flat.add(legs);

  // The small parts: a 10 kΩ pull-up, the power LED and its 1 kΩ resistor.
  const chips = chipParts(kit, `dht11:${pinKey}`, [
    { kind: "resistor", x: pullUp, z: partsZ, text: "103" },
    { kind: "resistor", x: dropX, z: dropZ, turn: Math.PI / 2, text: "102" },
  ]);
  chips.position.y = top;
  const led = smdLed(kit, "#e8402f", "0603");
  led.position.set(ledX, top, partsZ);
  flat.add(chips, led);

  const header = pinHeader(kit, places, { angled: true, skip });
  header.object.position.set(x0, top, rootZ);
  header.object.scale.x = stretch;
  flat.add(header.object);
  // A place with no pin still has the square hole a pin would sit in.
  for (const i of skip) {
    const seat = kit.mesh(
      kit.box(mm(0.7), mm(0.7), 0.3),
      kit.plain("#060607", 0.9),
      placeX[i] ?? x0,
      top + PITCH / 2,
      rootZ,
    );
    seat.castShadow = false;
    flat.add(seat);
  }

  if (rich) {
    const sensorLegs = legX.map((x): [number, number] => [x, legZ]);
    const headerLegs = placeX.flatMap((x, i): [number, number][] =>
      skip.includes(i) ? [] : [[x, headerZ]],
    );
    const over = solderJoints(kit, sensorLegs, { r: mm(0.66), h: mm(0.5), tip: mm(0.32) });
    over.position.y = top;
    const under = solderJoints(kit, [...sensorLegs, ...headerLegs], { down: true, h: mm(0.8) });
    under.position.y = TAIL;
    flat.add(over, under);
  }

  // Tip it back about the sensor's tails until the board's far edge is on the desk.
  const tilt = Math.atan2(TAIL, legZ);
  const tilted = new Group();
  flat.position.z = -legZ;
  tilted.add(flat);
  tilted.rotation.x = -tilt;
  tilted.position.z = legZ;
  // Turning moved the pins' roots back a little: slide the whole thing so they are on the layout.
  const root = new Vector3(0, top + PITCH / 2, rootZ - legZ);
  tilted.updateMatrix();
  tilted.position.z += rootZ - root.clone().applyMatrix4(tilted.matrix).z;
  tilted.updateMatrix();
  group.add(tilted);

  // A wire's plug slides over a pin from its root, pointing along the pin (a little upwards).
  const rootY = root.clone().applyMatrix4(tilted.matrix).y;
  const along = new Vector3(0, 0, 1).transformDirection(tilted.matrix);
  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [x, z]] of pins) {
    sockets[pin] = [{ at: new Vector3(x, rootY, z), dir: along.clone() }];
  }

  const height = top + mm(BODY_H) + 1;
  return {
    group,
    sockets,
    height,
    labelAt: new Vector3(bodyX, height + 9, bodyZ),
  };
};
