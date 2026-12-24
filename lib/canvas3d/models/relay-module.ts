// A one-channel 5 V relay module: the blue board with a blue Songle SRD-05VDC-SL-C relay, a
// three-way screw terminal (NO, COM, NC) at the right edge and a three-pin angled header (DC+,
// DC-, IN) at the left. Between them: the driver transistor (a TO-92), the flyback diode (a
// black 1N4007 with its silver band), three chip resistors and two chip lights. The red power
// light glows softly all the time; the green "on" light is dark (the simulator has no output for
// this part yet, so there is no `setOutput`).
//
// How it fits the layout. The pins are where `layouts.json` puts them, and that decides the
// rest: the header pins' roots are at the layout's x (their plugs slide on from the left), and
// the mouths of the screw terminal are at the layout's x on the right (a wire goes in from the
// right). That makes the board 49 mm long, the real module's size; it is shorter than the 2D
// drawing's board, inside the same footprint. The layout's pins are further apart than the real
// part's (4.5 mm for the header, 5.8 mm for the terminal), so the header is three single cells on
// one moulded bar, and the terminal block is the shared 5.08 mm one made 15% bigger all round.
//
// How it rests: on its solder tails, 1.2 mm off the desk (`TAIL`): the header's legs at one end,
// the relay's blades and the terminal's pins at the other.
//
// On a cheap phone (`kit.tier === "low"`): the board with its print, the blue relay with its top
// print, the terminal and the header. The small parts are painted on the board instead.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - LatheGeometry spins [radius, y] points around the y axis (x = r sin φ, z = r cos φ). Its
//   `uv.y` is the point's number divided by the last point's number, not a distance, and normals
//   are averaged between neighbouring pieces of the outline (src/geometries/LatheGeometry.js).
//   So the diode's band is a stripe of a tiny picture between its fourth and fifth point.
// - Matrix4.makeRotationY(θ) gives x' = x cos θ + z sin θ, z' = -x sin θ + z cos θ, so
//   `rotation.y = π/2` turns a piece's +z to +x (the terminal's mouths face right) and -π/2
//   turns +z to -x (the header's pins point left). makeRotationX(θ) gives y' = y cos θ - z sin θ,
//   z' = y sin θ + z cos θ, so `rotation.x = π/2` stands a flat print up facing +z with its far
//   edge on top (src/math/Matrix4.js).
// - Object3D.updateMatrix() composes position, rotation and scale, and Vector3.transformDirection
//   normalises its result, so the sockets of a scaled, turned `Pinned` piece are still unit
//   directions (src/core/Object3D.js, src/math/Vector3.js).
// - MeshStandardMaterial.copy() copies colour, roughness, emissive and `normalScale`, and shares
//   the maps, so a `.clone()` with other numbers costs no texture
//   (src/materials/MeshStandardMaterial.js). The emissive colour is multiplied by
//   `emissiveIntensity` and added to the lit colour (ShaderLib/meshphysical.glsl.js).
// - CylinderGeometry(radiusTop, radiusBottom, height, radialSegments) stands on the y axis,
//   centred on the origin (src/geometries/CylinderGeometry.js).
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  type Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Vector2,
  Vector3,
} from "three";
import type { PartLayout } from "@/lib/canvas/layout";
import { type Kit, MM, PITCH, UP } from "../kit";
import { absMatte, epoxy, ledEpoxy, MASK, tin, withPrint } from "../materials";
import {
  block,
  board,
  boardArt,
  type BoardPainter,
  BOARD_T,
  chipParts,
  circle,
  decal,
  fuse,
  label,
  loft,
  pinHeader,
  place,
  type Ring,
  roundRect,
  screwTerminal,
  smdLed,
  solderJoints,
  TAIL,
  write,
} from "./common";
import type { ModelBuilder, Socket } from "./types";

const mm = (n: number) => n * MM;
const SLUG = "relay-module";
type Spot = readonly [number, number];

/** The board's top above the desk: it stands on its solder tails. */
const TOP = TAIL + BOARD_T;

// ---- the real parts, in canvas units ----

/** The Songle SRD relay: 19 mm long, 15.5 mm wide, 15 mm tall. */
const CASE: readonly [number, number, number] = [mm(19), mm(15.5), mm(15)];
/** How round the top edge of its moulded cap is. */
const CASE_ROUND = mm(0.7);
/** The cap stands this far off the board on its sealed base. */
const CASE_GAP = mm(0.35);
const CASE_BLUE = "#2a80d6";
/** Pad-printed white ink. */
const INK = "#eef1f4";
const TERMINAL_GREEN = "#1f8a4c";
/** A screw terminal's ways are 5.08 mm apart and it is 7.6 mm deep (see `screwTerminal`). */
const WAY = mm(5.08);
const TERMINAL_HALF = mm(3.8);
/** Room between the relay and the terminal for the names of the three ways. */
const NAME_GAP = 13.5;

/** The TO-92 transistor: a 4.6 mm round body with one flat face, standing on its legs. */
const TO92_R = mm(2.3);
const TO92_FLAT = mm(1.4);
const TO92_H = mm(4.6);
const TO92_STAND = mm(1.8);
const TO92_LEGS = mm(1.27);
/** The 1N4007 diode: a 5 mm long, 2.6 mm thick body lying on the board, leads 10.16 mm apart. */
const DIODE_L = mm(5);
const DIODE_R = mm(1.3);
const DIODE_Y = DIODE_R + mm(0.25);
const DIODE_REACH = mm(5.08);
const LEAD_R = mm(0.38);

/** A red chip light's epoxy, and the purer red it glows in. */
const LED_RED = "#b3151a";
const LED_RED_LIT = "#ff1c0a";
const LED_GREEN = "#2fa856";

// ---- where the small parts are, in the part's own space (the drawing's x and y) ----

const LED_PWR: Spot = [30, 15];
const R1: Spot = [44, 15];
const LED_ON: Spot = [30, 95];
const R3: Spot = [44, 95];
const R2: Spot = [43, 59.8];
const Q1: Spot = [43, 39];
const D1: Spot = [59, 55.2];
/** From the middle of a 0805 chip part to the middle of each of its pads. */
const PAD = mm(1);

/** Everything the layout decides. */
type Plan = {
  key: string;
  /** The header: its pins' roots, and each pin's z. */
  hx: number;
  vcc: number;
  gnd: number;
  inn: number;
  /** Where the header's legs go down into the board. */
  legX: number;
  /** The terminal: its wire mouths' x, its middle, how much bigger than 5.08 mm it is. */
  tx: number;
  termX: number;
  scale: number;
  /** Its ways in the order the block is built (its row runs away from the student). */
  ways: readonly { pin: string; z: number }[];
  /** The board's far-left corner and its size. */
  bx: number;
  bz: number;
  bw: number;
  bd: number;
  /** The relay's middle. */
  rx: number;
  rz: number;
};

function planOf(layout: PartLayout): Plan {
  const pin = (name: string, x: number, z: number): Spot => layout.pins[name] ?? [x, z];
  const [vcc, gnd, inn] = [pin("VCC", 1, 34.3), pin("GND", 1, 51.3), pin("IN", 1, 68.3)];
  const [nc, com, no] = [pin("NC", 186, 77), pin("COM", 186, 55), pin("NO", 186, 33)];
  const hx = vcc[0];
  const tx = com[0];
  const scale = Math.abs(nc[1] - no[1]) / 2 / WAY;
  const termX = tx - TERMINAL_HALF * scale;
  const bx = hx + 1;
  return {
    key: [vcc, gnd, inn, nc, com, no].map(([x, z]) => `${x},${z}`).join(";") + `;${layout.h}`,
    hx,
    vcc: vcc[1],
    gnd: gnd[1],
    inn: inn[1],
    // An angled header's legs are one pitch and 1.5 mm behind its pins' roots (`pinHeader`).
    legX: hx + PITCH + mm(1.5),
    tx,
    termX,
    scale,
    ways: [
      { pin: "NC", z: nc[1] },
      { pin: "COM", z: com[1] },
      { pin: "NO", z: no[1] },
    ],
    bx,
    bz: 6,
    bw: tx + 1 - bx,
    bd: layout.h - 12,
    rx: termX - TERMINAL_HALF * scale - NAME_GAP - CASE[0] / 2,
    rz: com[1],
  };
}

/** Where the relay's five blades come through the board: the common and the coil, then NO and NC. */
function relayPins(at: Plan): Spot[] {
  const x0 = at.rx - CASE[0] / 2;
  return [
    [x0 + mm(1.7), at.rz],
    [x0 + mm(3.7), at.rz - mm(6)],
    [x0 + mm(3.7), at.rz + mm(6)],
    [x0 + mm(15.9), at.rz - mm(6)],
    [x0 + mm(15.9), at.rz + mm(6)],
  ];
}

/** A TO-92's outline from above: a circle with a flat cut on the +z side, `k` times the size. */
function dShape(k = 1, n = 12): [number, number][] {
  const a0 = Math.asin(TO92_FLAT / TO92_R);
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 - (i / n) * (Math.PI + 2 * a0);
    pts.push([TO92_R * Math.cos(a) * k, TO92_R * Math.sin(a) * k]);
  }
  // Two more points just inside the flat's ends keep the flat face flat when it is shaded.
  const half = TO92_R * Math.cos(a0) - 0.3;
  pts.push([-half * k, TO92_FLAT * k], [half * k, TO92_FLAT * k]);
  return pts;
}

// ---------------------------------------------------------------------------------------------
// The board's print

/** The same painter, taking the part's own coordinates instead of the board's. */
function moved(p: BoardPainter, dx: number, dz: number): BoardPainter {
  return {
    copper: (x, z, w, d, r) => p.copper(x - dx, z - dz, w, d, r),
    track: (points, width) =>
      p.track(
        points.map(([x, z]) => [x - dx, z - dz] as const),
        width,
      ),
    pad: (x, z, w, d, finish, r) => p.pad(x - dx, z - dz, w, d, finish, r),
    ringPad: (x, z, r, hole, finish) => p.ringPad(x - dx, z - dz, r, hole, finish),
    via: (x, z, r) => p.via(x - dx, z - dz, r),
    text: (text, x, z, size, opts) => p.text(text, x - dx, z - dz, size, opts),
    line: (x0, z0, x1, z1, width) => p.line(x0 - dx, z0 - dz, x1 - dx, z1 - dz, width),
    frame: (x, z, w, d, width, r) => p.frame(x - dx, z - dz, w, d, width, r),
    patch: (x, z, w, d, r) => p.patch(x - dx, z - dz, w, d, r),
    dot: (x, z, r) => p.dot(x - dx, z - dz, r),
    draw: (fn) =>
      p.draw((ctx) => {
        ctx.translate(-dx, -dz);
        fn(ctx);
      }),
  };
}

/**
 * Tracks, pads and silkscreen. The circuit is the real one: DC+ feeds the power light and the
 * relay's coil, IN drives the transistor through R2, the transistor switches the coil to DC-,
 * and the diode sits across the coil. `flat` also paints the small parts (for a cheap phone).
 */
function paintBoard(p: BoardPainter, at: Plan, flat: boolean) {
  const { legX, vcc, gnd, inn } = at;
  const [caseL, caseW] = CASE;
  const thin = 1.7;
  const wide = 2.3;
  const [d0, d1] = [D1[1] - DIODE_REACH, D1[1] + DIODE_REACH];
  // Tracks to the coil end a little way under the relay.
  const under = at.rx - caseL / 2 + 3;

  // DC+ to the power light, on through R1 and down a via to ground.
  p.track(
    [
      [legX, vcc],
      [legX, 28],
      [LED_PWR[0] - PAD, 19.4],
      [LED_PWR[0] - PAD, LED_PWR[1]],
    ],
    thin,
  );
  p.track(
    [
      [LED_PWR[0] + PAD, LED_PWR[1]],
      [R1[0] - PAD, R1[1]],
    ],
    thin,
  );
  p.track(
    [
      [R1[0] + PAD, R1[1]],
      [53.5, R1[1]],
    ],
    thin,
  );
  p.via(53.5, R1[1]);
  // DC+ to the diode's banded end and the coil.
  p.track(
    [
      [legX, 28],
      [19, 25.3],
      [D1[0] - 7, 25.3],
      [D1[0], 32.3],
      [D1[0], d0],
      [under, d0],
    ],
    wide,
  );
  // DC- to the transistor's emitter, between the two pin names.
  p.track(
    [
      [legX, gnd],
      [legX, 46.6],
      [20.1, 42.8],
      [Q1[0] - TO92_LEGS - 1.8, 42.8],
      [Q1[0] - TO92_LEGS, 41],
      [Q1[0] - TO92_LEGS, Q1[1]],
    ],
    wide,
  );
  // IN through R2 to the base.
  p.track(
    [
      [legX, inn],
      [legX, 64.2],
      [20.7, R2[1]],
      [R2[0] - PAD, R2[1]],
    ],
    thin,
  );
  p.track(
    [
      [R2[0] + PAD, R2[1]],
      [R2[0] + PAD, 52.3],
      [Q1[0], 48.5],
      [Q1[0], Q1[1]],
    ],
    thin,
  );
  // The collector to the diode's other end and the coil; the "on" light hangs off it through R3.
  p.track(
    [
      [Q1[0] + TO92_LEGS, Q1[1]],
      [Q1[0] + TO92_LEGS, 45.5],
      [52, 49.7],
      [52, 70],
      [56.4, d1],
      [under, d1],
    ],
    thin,
  );
  p.track(
    [
      [R3[0] + PAD, R3[1]],
      [52, 90.8],
      [52, 70],
    ],
    thin,
  );
  p.track(
    [
      [LED_ON[0] + PAD, LED_ON[1]],
      [R3[0] - PAD, R3[1]],
    ],
    thin,
  );
  p.track(
    [
      [LED_ON[0] - PAD, LED_ON[1]],
      [LED_ON[0] - PAD, 87.6],
    ],
    thin,
  );
  p.via(LED_ON[0] - PAD, 87.2);
  p.via(63.5, 19.5);
  p.via(63.5, 90.5);

  // Bare metal: a pad for every leg that goes through the board and under each chip part's ends.
  for (const z of [vcc, gnd, inn]) p.ringPad(legX, z, mm(0.95), mm(0.42));
  for (const z of [d0, d1]) p.ringPad(D1[0], z, mm(1), mm(0.45));
  for (const i of [-1, 0, 1]) p.ringPad(Q1[0] + i * TO92_LEGS, Q1[1], mm(0.56), mm(0.27));
  for (const [x, z] of [LED_PWR, R1, LED_ON, R3, R2]) {
    for (const side of [-1, 1]) p.pad(x + side * PAD, z, mm(1.1), mm(1.5));
  }

  // Silkscreen. The pin names are the drawing's.
  const name = { align: "left", weight: 700 } as const;
  p.text("DC+", legX + 5.2, vcc, 5, name);
  p.text("DC\u2212", legX + 5.2, gnd, 5, name);
  p.text("IN", legX + 5.2, inn, 5, name);
  const small = 3.1;
  p.text("PWR", LED_PWR[0], 9.4, small);
  p.text("R1", R1[0], 9.4, small);
  p.text("ON", LED_ON[0], 100.7, small);
  p.text("R3", R3[0], 100.7, small);
  p.text("R2", R2[0], R2[1] + 5.9, small);
  p.text("Q1", Q1[0] - 7, Q1[1] - 9.2, small);
  p.text("D1", D1[0], d1 + 8.2, small);
  // The diode's outline, with a bar at its banded end.
  p.frame(D1[0] - mm(1.55), D1[1] - mm(2.8), mm(3.1), mm(5.6), 0.5);
  p.line(D1[0] - mm(1.55), D1[1] - mm(1.9), D1[0] + mm(1.55), D1[1] - mm(1.9), 0.9);
  // The relay's outline, and what the board is.
  p.frame(at.rx - caseL / 2 - 1.3, at.rz - caseW / 2 - 1.3, caseL + 2.6, caseW + 2.6, 0.7, mm(0.9));
  p.text("LOW VOLTAGE ONLY", at.rx, (at.bz + at.rz - caseW / 2) / 2 + 0.2, 4.3, { weight: 700 });
  p.text("1 Relay Module", at.rx, (at.bz + at.bd + at.rz + caseW / 2) / 2 - 0.2, 6);
  // The three ways' names, between the relay and the terminal. They run along the terminal, hard
  // against it, so the tall relay hides none of them, and read upright from the side the wires
  // go in.
  const nameX = at.termX - TERMINAL_HALF * at.scale - 3.4;
  for (const way of at.ways) {
    p.text(way.pin, nameX, way.z, 4.6, { turn: -Math.PI / 2, weight: 700 });
  }

  if (!flat) return;
  p.draw((ctx) => {
    const metal = "#c9ccd1";
    const chip = ([x, z]: Spot, body: string) => {
      ctx.fillStyle = metal;
      ctx.fillRect(x - mm(1), z - mm(0.62), mm(2), mm(1.24));
      ctx.fillStyle = body;
      ctx.fillRect(x - mm(0.6), z - mm(0.62), mm(1.2), mm(1.24));
    };
    chip(LED_PWR, "#ff4a38");
    chip(LED_ON, "#5fbf7c");
    for (const r of [R1, R2, R3]) chip(r, "#151516");
    // The diode: its leads, its body and its band.
    ctx.fillStyle = metal;
    ctx.fillRect(D1[0] - LEAD_R, D1[1] - DIODE_REACH, LEAD_R * 2, DIODE_REACH * 2);
    ctx.fillStyle = "#1e1f21";
    ctx.fillRect(D1[0] - DIODE_R, D1[1] - DIODE_L / 2, DIODE_R * 2, DIODE_L);
    ctx.fillStyle = metal;
    ctx.fillRect(D1[0] - DIODE_R, D1[1] - DIODE_L / 2 + mm(0.75), DIODE_R * 2, mm(0.8));
    // The transistor from above.
    ctx.fillStyle = "#1e1f21";
    ctx.beginPath();
    dShape().forEach(([x, z], i) =>
      i ? ctx.lineTo(Q1[0] + x, Q1[1] + z) : ctx.moveTo(Q1[0] + x, Q1[1] + z),
    );
    ctx.fill();
  });
}

// ---------------------------------------------------------------------------------------------
// The relay

/** The relay's plastic: moulded like matte ABS, but with the satin shine of a Songle cap. */
const casePlastic = (kit: Kit): MeshStandardMaterial =>
  kit.share("relay-case-plastic", () => {
    const plastic = absMatte(kit, CASE_BLUE).clone();
    // The grain's roughness map multiplies this, so the shine runs from about 0.3 to 0.42.
    plastic.roughness = 0.42;
    plastic.normalScale.set(0.065, 0.065);
    return plastic;
  });

/** What is printed on the relay's top, drawn in canvas units from its far-left corner. */
function paintCaseTop(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = ctx.strokeStyle = INK;
  ctx.globalAlpha = 0.94;
  // The maker's mark: a striped disc, then the name.
  const [ex, ey, er] = [8.6, 9.6, 4.4];
  ctx.save();
  ctx.beginPath();
  ctx.arc(ex, ey, er, 0, Math.PI * 2);
  ctx.clip();
  for (let y = ey - er + 0.2; y < ey + er; y += 1.55) ctx.fillRect(ex - er, y, er * 2, 0.9);
  ctx.restore();
  write(ctx, "SONGLE", 15.4, 9.6, 8.4, { align: "left", weight: 800 });
  write(ctx, "SRD-05VDC-SL-C", w / 2, 21.8, 6, { weight: 700 });
  // The real cube also prints its mains ratings (250VAC, 125VAC). Cirkit is low-voltage DC only,
  // and the team's 2D drawing (public/parts/relay-module.svg) prints these two lines instead.
  write(ctx, "10A 30VDC", w / 2, 30.6, 4.25);
  write(ctx, "LOW VOLTAGE ONLY", w / 2, 37.2, 4.25, { weight: 700 });
  // The row of approval marks along the bottom, and the batch number.
  const y = h - 6.6;
  ctx.lineWidth = 0.45;
  ctx.save();
  ctx.translate(10.5, y);
  ctx.scale(1.55, 1);
  ctx.beginPath();
  ctx.arc(0, 0, 2.9, 0, Math.PI * 2);
  ctx.restore();
  ctx.stroke();
  write(ctx, "CQC", 10.5, y, 2.9, { weight: 700 });
  write(ctx, "c", 20.6, y + 0.7, 2.6);
  write(ctx, "RU", 24.6, y, 4.4, { weight: 800 });
  write(ctx, "us", 29, y + 0.7, 2.6);
  ctx.beginPath();
  ctx.moveTo(37.2, y - 3);
  ctx.lineTo(40.8, y + 2.7);
  ctx.lineTo(33.6, y + 2.7);
  ctx.closePath();
  ctx.stroke();
  write(ctx, "2648 B", w - 4, y, 3.4, { align: "right" });
}

function relay(kit: Kit): Group {
  const rich = kit.tier === "high";
  const [l, w, h] = CASE;
  const r = mm(1);
  const seg = rich ? 4 : 1;
  const group = new Group();
  const ring = (y: number, inset = 0): Ring => ({ y, pts: roundRect(l, w, r, seg, inset) });

  // The cap: straight sides, a rounded top edge and, on top, the small vent nub near a corner.
  const shell = kit.share(`relay-case:${rich}`, () => {
    const rings = [ring(CASE_GAP, mm(0.15)), ring(CASE_GAP + mm(0.2)), ring(h - CASE_ROUND)];
    const steps = rich ? 4 : 1;
    for (let i = 1; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2);
      rings.push(ring(h - CASE_ROUND + CASE_ROUND * Math.sin(a), CASE_ROUND * (1 - Math.cos(a))));
    }
    const walls = loft(rings, { top: false });
    if (!rich) return walls;
    const nr = mm(0.85);
    const nub = loft([
      { y: h - 0.2, pts: circle(nr, 16) },
      { y: h + mm(0.22), pts: circle(nr, 16) },
      { y: h + mm(0.3), pts: circle(nr - mm(0.12), 16) },
    ]);
    const from = CASE_ROUND + mm(1.9);
    return fuse([walls, [nub, place(l / 2 - from, 0, -(w / 2 - from))]], true);
  });
  group.add(kit.mesh(shell, casePlastic(kit)));

  // The top is its own piece so the print fits it exactly.
  const lid = kit.share(`relay-lid:${rich}`, () => loft([ring(h, CASE_ROUND)], { bottom: false }));
  const print = label(
    kit,
    "relay-top",
    l - CASE_ROUND * 2,
    w - CASE_ROUND * 2,
    paintCaseTop,
    CASE_BLUE,
  );
  const top = kit.mesh(lid, withPrint(kit, casePlastic(kit), print));
  top.castShadow = false;
  group.add(top);
  if (!rich) return group;

  // The black sealed base shows as a dark line where the cap stops short of the board.
  const base = kit.mesh(
    block(kit, l - mm(0.5), CASE_GAP + mm(0.3), w - mm(0.5), r),
    kit.plain("#17181a", 0.7),
  );
  base.castShadow = false;
  group.add(base);

  // The same marking again on the side that faces the student.
  const [sw, sh] = [44, 13];
  const side = decal(
    kit,
    label(kit, "relay-side", sw, sh, (ctx, cw) => {
      ctx.fillStyle = INK;
      ctx.globalAlpha = 0.92;
      write(ctx, "SONGLE", cw / 2, 3.6, 5.6, { weight: 800 });
      write(ctx, "SRD-05VDC-SL-C", cw / 2, 9.7, 4.3, { weight: 700 });
    }),
    sw,
    sh,
  );
  side.rotation.x = Math.PI / 2;
  side.position.set(0, h * 0.56, w / 2 + 0.05);
  group.add(side);
  return group;
}

// ---------------------------------------------------------------------------------------------
// The small parts

function transistor(kit: Kit): Group {
  const group = new Group();
  const top = TO92_STAND + TO92_H;
  const body = kit.share("relay-to92", () =>
    loft([
      { y: TO92_STAND, pts: dShape(0.93) },
      { y: TO92_STAND + mm(0.3), pts: dShape() },
      { y: top - mm(0.35), pts: dShape() },
      { y: top, pts: dShape(0.92) },
    ]),
  );
  group.add(kit.mesh(body, epoxy(kit)));
  // Its type, laser-marked on the flat face.
  const [w, h] = [11.6, 9];
  const mark = decal(
    kit,
    label(kit, "relay-to92", w, h, (ctx, cw) => {
      ctx.fillStyle = "#b4b7ba";
      ctx.globalAlpha = 0.85;
      write(ctx, "S8050", cw / 2, 2.6, 3.5, { weight: 500 });
      write(ctx, "D 331", cw / 2, 6.6, 3.5, { weight: 500 });
    }),
    w,
    h,
  );
  mark.rotation.x = Math.PI / 2;
  mark.position.set(0, TO92_STAND + TO92_H * 0.52, TO92_FLAT + 0.05);
  group.add(mark);
  return group;
}

/** The diode's body, lying along z with its silver band at the far end (towards DC+). */
function diode(kit: Kit): Mesh {
  const rich = kit.tier === "high";
  const geometry = kit.share(`relay-diode:${rich}`, () => {
    const [half, r, round] = [DIODE_L / 2, DIODE_R, mm(0.35)];
    // Eight points: the band lies between the fourth and the fifth (see the header).
    const outline: Spot[] = [
      [0.01, -half],
      [r - round, -half],
      [r, -half + round],
      [r, -half + mm(0.75)],
      [r, -half + mm(1.55)],
      [r, half - round],
      [r - round, half],
      [0.01, half],
    ];
    return new LatheGeometry(
      outline.map(([x, y]) => new Vector2(x, y)),
      rich ? 16 : 8,
    ).rotateX(Math.PI / 2);
  });
  const band = kit.texture("relay-diode-band", 4, 70, (ctx, w, h) => {
    ctx.fillStyle = "#1e1f21";
    ctx.fillRect(0, 0, w, h);
    // v runs up the picture: 3/7 to 4/7 of the way is rows 30 to 40 from the top.
    ctx.fillStyle = "#c6c9cc";
    ctx.fillRect(0, 30, w, 10);
  });
  return kit.mesh(geometry, withPrint(kit, epoxy(kit), band));
}

/**
 * All the plain tinned metal in one piece: the tails the board stands on (the relay's blades
 * and the terminal's pins), and on a good device the transistor's legs and the diode's leads.
 */
function metalwork(at: Plan, rich: boolean): BufferGeometry {
  const parts: [BufferGeometry, Matrix4][] = [];
  const drop = TAIL + mm(0.3);
  const blade = new BoxGeometry(mm(1), drop, mm(0.5));
  const post = new BoxGeometry(mm(0.9), drop, mm(0.9));
  for (const [x, z] of relayPins(at)) parts.push([blade, place(x, drop / 2, z)]);
  for (const way of at.ways) parts.push([post, place(at.termX, drop / 2, way.z)]);
  if (rich) {
    const foot = TAIL * 0.2;
    const legH = TOP + TO92_STAND + mm(0.3) - foot;
    const leg = new BoxGeometry(mm(0.45), legH, mm(0.4));
    for (const i of [-1, 0, 1]) {
      parts.push([leg, place(Q1[0] + i * TO92_LEGS, foot + legH / 2, Q1[1])]);
    }
    // Each lead leaves the end of the body, runs level, and turns down through the board.
    const y = TOP + DIODE_Y;
    const down = new CylinderGeometry(LEAD_R, LEAD_R, y - foot, 8);
    const reach = DIODE_REACH - DIODE_L / 2 + mm(0.3) + LEAD_R;
    const level = new CylinderGeometry(LEAD_R, LEAD_R, reach, 8);
    for (const side of [-1, 1]) {
      const z = D1[1] + side * DIODE_REACH;
      parts.push([down, place(D1[0], (y + foot) / 2, z)]);
      parts.push([level, place(D1[0], y, z - side * (reach / 2 - LEAD_R), 0, Math.PI / 2)]);
    }
  }
  return fuse(parts, true);
}

/** The power light's lens: the shared red epoxy, lit softly. Every relay module shares it. */
const litLens = (kit: Kit): MeshStandardMaterial =>
  kit.share("relay-power-lens", () => {
    const lens = ledEpoxy(kit, LED_RED).clone();
    // Lit softly: bright and still red. The picture's tone mapping fades anything much brighter
    // towards white, so a red strong enough to bloom would come out pink.
    lens.emissive.set(LED_RED_LIT);
    lens.emissiveIntensity = 0.9;
    return lens;
  });

// ---------------------------------------------------------------------------------------------

export const buildRelay: ModelBuilder = (kit, spec) => {
  const rich = kit.tier === "high";
  const at = planOf(spec.layout);
  const group = new Group();
  const sockets: Record<string, Socket[]> = {};

  // The board.
  const art = boardArt(kit, `${SLUG}:${at.key}`, at.bw, at.bd, MASK.blue, (p) =>
    paintBoard(moved(p, at.bx, at.bz), at, !rich),
  );
  const inset = mm(2.3);
  const pcb = board(kit, {
    w: at.bw,
    d: at.bd,
    radius: mm(1.2),
    colour: MASK.blue,
    art,
    holes: [inset, at.bw - inset].flatMap((x) =>
      [inset, at.bd - inset].map((z) => ({ x, z, r: mm(1.5), ring: mm(2.05) })),
    ),
  });
  pcb.position.set(at.bx, TAIL, at.bz);
  group.add(pcb);

  // The header: three single cells of the shared angled header, their pins pointing left, as one
  // piece of plastic and one of metal.
  const headerZ = [at.vcc, at.gnd, at.inn];
  const turn = -Math.PI / 2;
  const cell = pinHeader(kit, 1, { angled: true });
  cell.object.rotation.y = turn;
  cell.object.children.forEach((child, i) => {
    if (!(child instanceof Mesh)) return;
    const source: BufferGeometry = child.geometry;
    const geometry = kit.share(`relay-header:${i}:${at.key}`, () => {
      const parts: (readonly [BufferGeometry, Matrix4])[] = headerZ.map(
        (z) => [source, place(at.hx, TOP, z, turn)] as const,
      );
      // `pinHeader` adds the plastic first: join the cells with the bar they are moulded on.
      if (i === 0) {
        const [first, last] = [Math.min(...headerZ), Math.max(...headerZ)];
        const bar = block(kit, PITCH * 0.7, PITCH * 0.8, last - first, 0.6);
        parts.push([bar, place(at.hx + PITCH / 2, TOP, (first + last) / 2)]);
      }
      return fuse(parts);
    });
    group.add(kit.mesh(geometry, child.material));
  });
  (["VCC", "GND", "IN"] as const).forEach((pin, i) => {
    const z = headerZ[i] ?? 0;
    cell.object.position.set(at.hx, TOP, z);
    const socket = cell.sockets()[0];
    if (socket) sockets[pin] = [socket];
  });

  // The relay.
  const cube = relay(kit);
  cube.position.set(at.rx, TOP, at.rz);
  group.add(cube);

  // The screw terminal: its mouths at the layout's pins, facing right.
  // Green, as in the part's 2D drawing (public/parts/relay-module.svg), so a student matches the
  // two views at a glance. Real blocks come in both blue and green.
  const terminal = screwTerminal(kit, at.ways.length, { colour: TERMINAL_GREEN });
  terminal.object.scale.setScalar(at.scale);
  terminal.object.rotation.y = Math.PI / 2;
  terminal.object.position.set(at.termX, TOP, at.ways[0]?.z ?? 0);
  group.add(terminal.object);
  terminal.sockets().forEach((socket, i) => {
    const way = at.ways[i];
    if (!way) return;
    // Exactly at the layout's pin, whatever the block's own spacing rounds to.
    socket.at.x = at.tx;
    socket.at.z = way.z;
    sockets[way.pin] = [socket];
  });

  // What it stands on, and the small parts' legs.
  const metal = kit.mesh(
    kit.share(`relay-metal:${rich}:${at.key}`, () => metalwork(at, rich)),
    tin(kit),
  );
  metal.castShadow = false;
  group.add(metal);

  if (rich) {
    const q1 = transistor(kit);
    q1.position.set(Q1[0], TOP, Q1[1]);
    const d1 = diode(kit);
    d1.position.set(D1[0], TOP + DIODE_Y, D1[1]);
    const resistors = chipParts(
      kit,
      `${SLUG}:${at.key}`,
      [R1, R2, R3].map(([x, z]) => ({
        kind: "resistor" as const,
        size: "0805" as const,
        x: x - at.bx,
        z: z - at.bz,
        text: "102",
      })),
    );
    resistors.position.set(at.bx, TOP, at.bz);
    const power = smdLed(kit, LED_RED, "0805", litLens(kit));
    power.position.set(LED_PWR[0], TOP, LED_PWR[1]);
    const on = smdLed(kit, LED_GREEN, "0805");
    on.position.set(LED_ON[0], TOP, LED_ON[1]);
    group.add(q1, d1, resistors, power, on);

    // Solder: a cone under the board on every leg that comes through, and a smaller one on top
    // where the header's legs and the diode's leads go in.
    const diodeEnds = [-1, 1].map((side): Spot => [D1[0], D1[1] + side * DIODE_REACH]);
    const legs = headerZ.map((z): Spot => [at.legX, z]);
    const under = solderJoints(
      kit,
      [
        ...legs,
        ...diodeEnds,
        ...relayPins(at),
        ...at.ways.map((way): Spot => [at.termX, way.z]),
        ...[-1, 0, 1].map((i): Spot => [Q1[0] + i * TO92_LEGS, Q1[1]]),
      ],
      { down: true, h: mm(0.8) },
    );
    under.position.y = TAIL;
    const over = solderJoints(kit, [...legs, ...diodeEnds], {
      r: mm(0.74),
      h: mm(0.5),
      tip: mm(0.4),
    });
    over.position.y = TOP;
    group.add(under, over);
  }

  // The contract wants a socket for every pin: one the layout names that this model does not
  // know gets a plain one, straight up from the board.
  for (const [pin, [x, z]] of Object.entries(spec.layout.pins)) {
    sockets[pin] ??= [{ at: new Vector3(x, TOP, z), dir: UP.clone() }];
  }

  return { group, sockets, height: TOP + CASE[2] + mm(0.3) };
};
