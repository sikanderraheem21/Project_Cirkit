// The common 12 mm piezo buzzer: a black moulded can 9.5 mm tall with a sound hole in the top, a
// moulded "+" above the positive pin, and the "REMOVE SEAL AFTER WASHING" label half peeled off,
// so the hole shows.
//
// How it sits. Its two pins come out underneath, so it cannot stand on them. They are bent
// forward, flat on the desk, the way people bend them to use it without a breadboard. The can
// rests on its back edge and on the two pins, tipped back by about 3 degrees. Past the can the
// pins rise a little, to the middle of a jumper plug lying on the desk, and end at the layout's
// two pins.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - LatheGeometry(points, segments) turns the outline around Y; a face's normal is (dy, -dx) of
//   its piece of the outline, so the outline must run up the outside and inwards across the top.
//   `uv.y` is the point's number, not its distance (src/geometries/LatheGeometry.js), so the UVs
//   are set again here: the grain of `absMatte` then has the same size all over the can.
// - CurvePath.getPoint(t) walks its curves by length, and TubeGeometry(path, tubularSegments,
//   radius, radialSegments) asks the path for evenly spaced points and frames; its ends are open
//   (src/extras/core/CurvePath.js, src/geometries/TubeGeometry.js). So a pin gets an end cap.
// - CircleGeometry lies in the XY plane and faces +Z (src/geometries/CircleGeometry.js).
// - mergeGeometries(list) needs every geometry indexed (or none) with the same attributes, and
//   returns null if they differ (examples/jsm/utils/BufferGeometryUtils.js).
// - A FrontSide material is drawn into the shadow map from its back and the other way round,
//   unless `shadowSide` says otherwise (src/renderers/webgl/WebGLShadowMap.js): the label's two
//   one-sided meshes together cast one whole shadow.
import {
  BackSide,
  BufferGeometry,
  CircleGeometry,
  CurvePath,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  LineCurve3,
  type Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  QuadraticBezierCurve3,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Kit, MM, PITCH } from "../kit";
import { absMatte, BLACK_PLASTIC, epoxy, tin } from "../materials";
import type { ModelBuilder, Socket } from "./types";

// ---- the real part, in millimetres ----

const R = 6;
const H = 9.5;
const WALL = 0.8;
/** The can stands on this ring: its bottom edge, just inside the rounded corner. */
const RIM_R = R - 0.2;
/** The potting compound that seals the bottom sits this far up inside the can. */
const POTTING = 1.2;
const HOLE_R = 1.05;
const HOLE_DEEP = 1.7;
const PIN_R = 0.3;
/** The pins leave the potting 6.5 mm apart. */
const PIN_GAP = 6.5;
/** From the middle of the can to the tips of the bent pins. */
const REACH = 11;
/** The "+" is moulded this far from the middle, above the positive pin. */
const PLUS_AT = 4.75;

const LABEL_R = 4.2;
const TAB = 1.3;
const TAB_HALF = 1.05;
/** The label is still stuck from its far edge up to this line; the rest is peeled back. */
const FOLD = -1.75;
/** The way the label was peeled, as an angle from the part's x towards the student. */
const PEEL = (24 * Math.PI) / 180;

const FRONT = new Vector3(0, 0, 1);
const mm = (n: number) => n * MM;

// ---- the can ----

function shellOutline(high: boolean): [number, number][] {
  const inner = R - WALL;
  const outline: [number, number][] = [
    [inner, POTTING + 0.2],
    [inner, 0.14],
    [inner + 0.05, 0.04],
    [inner + 0.16, 0],
    [RIM_R, 0],
    [R - 0.06, 0.05],
    [R, 0.2],
  ];
  // The top edge is rounded: a moulded part never has a sharp one.
  const fillet = 0.55;
  const steps = high ? 7 : 3;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    outline.push([R - 0.03 - fillet + fillet * Math.cos(a), H - fillet + fillet * Math.sin(a)]);
  }
  outline.push(
    [HOLE_R + 0.16, H],
    [HOLE_R + 0.05, H - 0.04],
    [HOLE_R, H - 0.15],
    [HOLE_R, H - HOLE_DEEP],
    [0, H - HOLE_DEEP],
  );
  return outline;
}

function shellGeometry(kit: Kit): BufferGeometry {
  return kit.share(`buzzer-shell:${kit.tier}`, () => {
    const high = kit.tier === "high";
    const points = shellOutline(high).map(([r, y]) => new Vector2(mm(r), mm(y)));
    const geometry = new LatheGeometry(points, high ? 64 : 20);
    // v is the distance along the outline in the same measure as u (once around the can), so
    // the plastic's grain is not stretched.
    const round = Math.PI * 2 * mm(R);
    const along = [0];
    for (let j = 1; j < points.length; j++) {
      along.push((along[j - 1] ?? 0) + points[j]!.distanceTo(points[j - 1]!));
    }
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setY(i, (along[i % points.length] ?? 0) / round);
    return geometry;
  });
}

// ---- the label ----

/** Half the label's width at `u` along the peel: a disc with a small pull tab on its free end. */
function labelHalfWidth(u: number): number {
  const disc = Math.sqrt(Math.max(0, LABEL_R * LABEL_R - u * u));
  if (u <= 0) return disc;
  const end = LABEL_R + TAB;
  const tab = u > end - 0.35 ? TAB_HALF * (0.55 + (0.45 * (end - u)) / 0.35) : TAB_HALF;
  return Math.max(disc, tab);
}

/**
 * The label as a strip of columns across the peel direction (x), lying on the plane y = 0 up
 * to the fold and curling up and back over itself after it. Paper peeled off bends tightly at
 * the fold and less and less towards its free end.
 */
function labelGeometry(kit: Kit): BufferGeometry {
  return kit.share(`buzzer-label:${kit.tier}`, () => {
    const high = kit.tier === "high";
    const us: number[] = [];
    const stuck = high ? 8 : 4;
    for (let i = 0; i < stuck; i++) {
      us.push(-LABEL_R * Math.cos((i / stuck) * Math.acos(-FOLD / LABEL_R)));
    }
    const end = LABEL_R + TAB;
    const loose = high ? 30 : 10;
    for (let i = 0; i <= loose; i++) us.push(FOLD + ((end - FOLD) * i) / loose);

    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    let x = FOLD;
    let y = 0;
    let before = FOLD;
    us.forEach((u, i) => {
      if (u <= FOLD) {
        x = u;
      } else {
        // Walk along the paper: its slope grows quickly at first, then settles.
        const pieces = 6;
        for (let k = 1; k <= pieces; k++) {
          const t = before + ((u - before) * (k - 0.5)) / pieces - FOLD;
          const slope = 2.6 * (1 - Math.exp(-t / 2.1));
          x += (Math.cos(slope) * (u - before)) / pieces;
          y += (Math.sin(slope) * (u - before)) / pieces;
        }
        before = u;
      }
      const half = labelHalfWidth(u);
      for (const side of [-1, 1]) {
        position.push(mm(x), mm(y), mm(half * side));
        // The picture is the label seen from above: x along the peel, y towards the student.
        uv.push((u + LABEL_R) / (LABEL_R * 2 + TAB), 1 - (half * side + LABEL_R) / (LABEL_R * 2));
      }
      if (i > 0) {
        const a = (i - 1) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    return geometry;
  });
}

const LABEL_PX = 56;

function labelPrint(kit: Kit) {
  const w = Math.round((LABEL_R * 2 + TAB) * LABEL_PX);
  const h = Math.round(LABEL_R * 2 * LABEL_PX);
  return kit.texture("buzzer-label", w, h, (ctx) => {
    ctx.fillStyle = "#f3f1e9";
    ctx.fillRect(0, 0, w, h);
    const c = LABEL_R * LABEL_PX;
    // Printed so it reads from the student's side, whichever way the label was peeled.
    ctx.translate(c, c);
    ctx.rotate(-PEEL);
    ctx.fillStyle = "#1b1b1c";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const line = (text: string, y: number, size: number) => {
      ctx.font = `700 ${size * LABEL_PX}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
      ctx.fillText(text, 0, y * LABEL_PX, LABEL_R * 1.9 * LABEL_PX);
    };
    line("REMOVE SEAL", -1.5, 1.02);
    line("AFTER", 0, 1.02);
    line("WASHING", 1.5, 1.02);
  });
}

// ---- the pins ----

/** A path through `points` with the corners in between rounded off by `radius`. */
function bentPath(points: Vector3[], radius: number[]): CurvePath<Vector3> {
  const path = new CurvePath<Vector3>();
  let from = points[0]!;
  for (let i = 1; i < points.length - 1; i++) {
    const corner = points[i]!;
    const r = radius[i - 1] ?? 0;
    const a = corner.clone().add(from.clone().sub(corner).setLength(r));
    const b = corner.clone().add(points[i + 1]!.clone().sub(corner).setLength(r));
    path.add(new LineCurve3(from, a));
    path.add(new QuadraticBezierCurve3(a, corner, b));
    from = b;
  }
  path.add(new LineCurve3(from, points[points.length - 1]!));
  return path;
}

/** How far in front of the can's middle a bent pin passes under the can's bottom edge. */
function underRim(offset: number, tipOffset: number): number {
  let z = 0;
  for (let i = 0; i < 24; i++) {
    const x = offset + ((tipOffset - offset) * z) / REACH;
    z = Math.sqrt(Math.max(0, RIM_R * RIM_R - x * x));
  }
  return z;
}

/** Both pins as one shape, in the part's own space. `tips` are [x, z] of the two layout pins. */
function pinsGeometry(kit: Kit, cx: number, cz: number, tips: [number, number][]) {
  const key = tips.map((tip) => tip.join(",")).join(":");
  return kit.share(`buzzer-pins:${kit.tier}:${cx}:${cz}:${key}`, () => {
    const high = kit.tier === "high";
    const r = mm(PIN_R);
    const pieces: BufferGeometry[] = [];
    for (const [px, pz] of tips) {
      const side = px >= cx ? 1 : -1;
      const x0 = cx + side * mm(PIN_GAP / 2);
      const lift = Math.min(0.8, (mm(R) + 6) / (pz - cz));
      const points = [
        new Vector3(x0, mm(POTTING + 0.6), cz),
        new Vector3(x0, r, cz),
        new Vector3(x0 + (px - x0) * lift, r, cz + (pz - cz) * lift),
        new Vector3(px, PITCH / 2, pz),
      ];
      const path = bentPath(points, [mm(0.7), mm(1.6)]);
      pieces.push(new TubeGeometry(path, high ? 36 : 14, r, high ? 10 : 6));
      // The cut end of the pin.
      const cap = new CircleGeometry(r, high ? 10 : 6);
      cap.lookAt(points[3]!.clone().sub(points[2]!));
      cap.translate(px, PITCH / 2, pz);
      pieces.push(cap);
    }
    const merged = mergeGeometries(pieces);
    for (const piece of pieces) piece.dispose();
    return merged ?? new BufferGeometry();
  });
}

// ---- the sign that it is sounding ----

const RINGS = 3;

const ringPaint = (kit: Kit, i: number) =>
  kit.share(`buzzer-ring:${i}`, () => {
    // A soft-edged ring, so it reads as sound and not as a hard part of the buzzer.
    const map = kit.texture("buzzer-ring", 128, 128, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.7, "rgba(255,255,255,0)");
      g.addColorStop(0.84, "rgba(255,255,255,1)");
      g.addColorStop(0.9, "rgba(255,255,255,1)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
    return new MeshBasicMaterial({
      map,
      color: kit.theme.lime,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
  });

export const buildBuzzer: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const group = new Group();
  const tips = Object.values(layout.pins);
  const cx = tips.reduce((sum, [x]) => sum + x, 0) / Math.max(1, tips.length);
  const pz = Math.max(...tips.map(([, z]) => z), mm(REACH));
  const cz = pz - mm(REACH);
  const plus = layout.pins["+"];
  const plusSide = plus && plus[0] < cx ? -1 : 1;

  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [x, z]] of Object.entries(layout.pins)) {
    sockets[pin] = [{ at: new Vector3(x, PITCH / 2, z), dir: FRONT.clone() }];
  }
  const pins = kit.mesh(pinsGeometry(kit, cx, cz, tips), tin(kit));
  group.add(pins);

  // The can leans back on its rear edge, its front edge resting on the two pins under it.
  const tipOffset = Math.abs((tips[0]?.[0] ?? cx) - cx) / MM;
  const tilt = Math.asin((2 * PIN_R) / (RIM_R + underRim(PIN_GAP / 2, tipOffset)));
  const can = new Group();
  can.position.set(cx, 0, cz - mm(RIM_R));
  can.rotation.x = -tilt;
  group.add(can);
  const back = mm(RIM_R);

  const plastic = absMatte(kit, BLACK_PLASTIC, 4);
  can.add(kit.mesh(shellGeometry(kit), plastic, 0, 0, back));
  const potting = kit.mesh(
    kit.share(`buzzer-potting:${kit.tier}`, () =>
      new CircleGeometry(mm(R - WALL), kit.tier === "high" ? 40 : 16).rotateX(Math.PI / 2),
    ),
    epoxy(kit),
    0,
    mm(POTTING),
    back,
  );
  potting.castShadow = false;
  can.add(potting);
  // Nothing comes back out of the sound hole.
  const dark = kit.mesh(
    kit.share(`buzzer-hole:${kit.tier}`, () =>
      new CircleGeometry(mm(HOLE_R), kit.tier === "high" ? 20 : 10).rotateX(-Math.PI / 2),
    ),
    kit.plain("#030303", 1),
    0,
    mm(H - HOLE_DEEP) + 0.05,
    back,
  );
  dark.castShadow = false;
  can.add(dark);

  // The moulded "+": two low bars, part of the same plastic.
  const bar = kit.box(mm(1.5), mm(0.16), mm(0.34), mm(0.07));
  for (const turn of [0, Math.PI / 2]) {
    const mark = kit.mesh(bar, plastic, plusSide * mm(PLUS_AT), mm(H) + mm(0.05), back);
    mark.rotation.y = turn;
    mark.castShadow = false;
    can.add(mark);
  }

  // The label: printed on top, plain paper underneath.
  const paper = labelGeometry(kit);
  const printed = kit.std("buzzer-label-top", { map: labelPrint(kit), roughness: 0.5 });
  const plain = kit.std("buzzer-label-under", { color: "#dcd9cf", roughness: 0.7, side: BackSide });
  for (const material of [printed, plain]) {
    const sheet = kit.mesh(paper, material, 0, mm(H) + 0.12, back);
    sheet.rotation.y = -PEEL;
    can.add(sheet);
  }
  const top = mm(H) + mm(2 * PIN_R) + 0.4;
  const height = top + (paper.boundingBox?.max.y ?? 0);

  // Rings of sound that leave the hole, grow and rise while it sounds.
  const wave = kit.share("buzzer-wave", () => new PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
  const rings: Mesh[] = [];
  for (let i = 0; i < RINGS; i++) {
    const ring = kit.mesh(wave, ringPaint(kit, i), 0, mm(H), back);
    ring.castShadow = ring.receiveShadow = false;
    ring.visible = false;
    ring.renderOrder = 4;
    can.add(ring);
    rings.push(ring);
  }
  let sounding = false;

  return {
    group,
    sockets,
    height,
    labelAt: new Vector3(cx, height + 9, cz),
    setOutput(state) {
      sounding = state.kind === "buzzer" && state.hz > 0;
      for (const ring of rings) ring.visible = sounding;
    },
    tick(now, moving) {
      if (!sounding) return false;
      rings.forEach((ring, i) => {
        // Standing still, the three rings are spread out evenly: still clearly sound.
        const phase = moving ? (now / 900 + i / RINGS) % 1 : (i + 0.6) / RINGS;
        ringPaint(kit, i).opacity = 0.95 * (1 - phase) ** 1.3;
        ring.scale.setScalar(mm(2.4) + phase * mm(10.5));
        ring.position.y = mm(H) + 1 + phase * mm(5.5);
      });
      return moving;
    },
  };
};
