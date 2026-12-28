// The first-circuit bench's parts (lib/bench): an AA cell in a tray, a torch bulb in its holder,
// a knife switch, a glass fuse, a nail electromagnet, the two meters and three
// everyday things to test (a coin, a pencil, an eraser). Each is built from a few plain shapes
// at the size and place of its 2D drawing, so its pins are where the drawing has them.
//
// shortcut: plain boxes, cylinders and a sphere, not the measured models the Uno's parts have.
// Upgrade each to a proper model (one file per part, like led.ts) when there is time to look at
// them on a screen.
//
// three.js 0.187.0, checked in the installed source on 2026-12-29:
// - CylinderGeometry(radiusTop, radiusBottom, height, radialSegments) stands on the Y axis,
//   centred on the origin (src/geometries/CylinderGeometry.js). Turned a quarter round Z it lies
//   along X; turned by −90° its top end points to +X.
// - SphereGeometry(radius, widthSegments, heightSegments) (src/geometries/SphereGeometry.js).
// - MeshStandardMaterial has `emissive` (a Color) and `emissiveIntensity`
//   (src/materials/MeshStandardMaterial.js).
import { Color, Group, type Material, MeshStandardMaterial, SphereGeometry, Vector3 } from "three";
import { type Kit, UP } from "../kit";
import { brass, copper, tin } from "../materials";
import { needleShare } from "@/lib/bench/outputs";
import type { ModelBuilder, PartModel, PartSpec } from "./types";

const BASE = "#2a2d30";
const isOn = (value: unknown) => Number(value) === 1;

/** A cylinder lying along X, centred at (x, y, z). With two radii, `rEnd` is the +X end. */
function lying(
  kit: Kit,
  r: number,
  length: number,
  material: Material,
  x: number,
  y: number,
  z: number,
  rEnd = r,
) {
  const mesh = kit.mesh(kit.cyl(rEnd, r, length), material, x, y, z);
  mesh.rotation.z = -Math.PI / 2;
  return mesh;
}

/** A pin's place in the drawing, as [x, z]. */
const pinAt = (spec: PartSpec, pin: string): [number, number] => spec.layout.pins[pin] ?? [0, 0];

/** A screw terminal on top of a base: a wire plugs in from above. */
function screws(kit: Kit, spec: PartSpec, group: Group, top: number): PartModel["sockets"] {
  const sockets: PartModel["sockets"] = {};
  for (const pin of Object.keys(spec.layout.pins)) {
    const [x, z] = pinAt(spec, pin);
    group.add(kit.mesh(kit.cyl(5.5, 5.5, 3), tin(kit), x, top + 1.5, z));
    sockets[pin] = [{ at: new Vector3(x, top + 3, z), dir: UP.clone() }];
  }
  return sockets;
}

/** An AA cell lying in a tray, plus end to the right as in the drawing. A shorted cell glows hot. */
export const buildCell: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const r = 19;
  const y = 4 + r;
  const z = spec.layout.h / 2;
  const [plusX] = pinAt(spec, "+");
  const [minusX] = pinAt(spec, "-");
  group.add(kit.mesh(kit.box(150, 4, 44, 1.5), kit.plain(BASE, 0.8), 80, 2, z));
  // Its own material: it changes colour when the cell is shorted.
  const jacket = new MeshStandardMaterial({ color: "#e0a82e", roughness: 0.45, metalness: 0.25 });
  group.add(lying(kit, r, 94, jacket, 95, y, z));
  group.add(lying(kit, r, 40, kit.plain("#23262a", 0.5), 28, y, z));
  group.add(lying(kit, 13, 5, tin(kit), 5.5, y, z));
  group.add(lying(kit, 16, 3, tin(kit), 143.5, y, z));
  group.add(lying(kit, 7, 10, tin(kit), 150, y, z));
  return {
    group,
    sockets: {
      "+": [{ at: new Vector3(plusX, y, z), dir: new Vector3(1, 0, 0) }],
      "-": [{ at: new Vector3(minusX, y, z), dir: new Vector3(-1, 0, 0) }],
    },
    height: 4 + 2 * r,
    setOutput(state) {
      const hot = state.kind === "hot";
      jacket.emissive.set(hot ? "#ff3b12" : "#000000");
      jacket.emissiveIntensity = hot ? 0.9 : 0;
    },
    dispose() {
      jacket.dispose();
    },
  };
};

/** A torch bulb standing in its holder. Its glass lights with the current, and goes dark for good when it burns out. */
export const buildBulb: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const blown = isOn(spec.props.blown);
  const x = spec.layout.w / 2;
  const [, z] = pinAt(spec, "1");
  group.add(kit.mesh(kit.box(112, 10, 40, 2), kit.plain(BASE, 0.8), x, 5, z));
  const sockets = screws(kit, spec, group, 10);
  group.add(kit.mesh(kit.cyl(15, 15, 12), tin(kit), x, 16, z));
  group.add(kit.mesh(kit.cyl(11, 12, 12), brass(kit), x, 28, z));
  const glass = new MeshStandardMaterial({
    color: blown ? "#3b3a37" : "#fdf3c4",
    transparent: true,
    opacity: blown ? 0.9 : 0.6,
    roughness: 0.15,
    emissive: new Color("#ffd27a"),
    emissiveIntensity: 0,
  });
  const globe = kit.mesh(
    kit.share("bench-globe", () => new SphereGeometry(24, 28, 18)),
    glass,
    x,
    54,
    z,
  );
  globe.castShadow = false;
  group.add(globe);
  return {
    group,
    sockets,
    height: 78,
    light: { at: new Vector3(x, 54, z), colour: new Color("#ffd9a0") },
    setOutput(state) {
      const b = !blown && state.kind === "led" ? Math.min(1, state.brightness) : 0;
      glass.emissiveIntensity = b * 2.4;
      glass.opacity = blown ? 0.9 : 0.6 + 0.35 * b;
    },
    dispose() {
      glass.dispose();
    },
  };
};

/** A knife switch: the lever lies across both posts when closed, and stands lifted when open. */
export const buildSwitch: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const closed = isOn(spec.props.closed);
  const [, z] = pinAt(spec, "1");
  group.add(kit.mesh(kit.box(148, 8, 40, 2), kit.plain(BASE, 0.8), 80, 4, z));
  const sockets = screws(kit, spec, group, 8);
  group.add(kit.mesh(kit.box(14, 20, 14, 1), tin(kit), 40, 18, z));
  group.add(kit.mesh(kit.box(16, 16, 14, 1), tin(kit), 120, 16, z));
  // The lever turns about the top of the left post.
  const lever = new Group();
  lever.position.set(40, 26, z);
  lever.add(kit.mesh(kit.box(84, 4, 8, 1), brass(kit), 42, 0, 0));
  lever.add(kit.mesh(kit.box(26, 12, 12, 4), kit.plain("#d8392c", 0.5), 92, 0, 0));
  const lift = closed ? 0 : 0.5;
  lever.rotation.z = lift;
  group.add(lever);
  return { group, sockets, height: 34 + Math.sin(lift) * 105 };
};

/** A glass fuse lying on its two caps. A blown one has dark glass and no wire inside. */
export const buildFuse: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const blown = isOn(spec.props.blown);
  const y = 14;
  const z = spec.layout.h / 2;
  const [x1] = pinAt(spec, "1");
  const [x2] = pinAt(spec, "2");
  const glass = kit.std(`bench-fuse-glass:${blown}`, {
    color: blown ? "#3b3430" : "#e8f3f5",
    transparent: true,
    opacity: blown ? 0.92 : 0.45,
    roughness: 0.1,
  });
  if (!blown) {
    group.add(
      kit.rod(new Vector3(34, y, z), new Vector3(96, y, z), 0.8, kit.plain("#8a8f93", 0.4, 0.8)),
    );
  }
  const tube = lying(kit, 11, 62, glass, 65, y, z);
  tube.castShadow = false;
  group.add(tube);
  group.add(lying(kit, 13, 20, tin(kit), 24, y, z));
  group.add(lying(kit, 13, 20, tin(kit), 106, y, z));
  group.add(kit.rod(new Vector3(x1, y, z), new Vector3(14, y, z), 1.6, tin(kit)));
  group.add(kit.rod(new Vector3(116, y, z), new Vector3(x2, y, z), 1.6, tin(kit)));
  return {
    group,
    sockets: {
      "1": [{ at: new Vector3(x1, y, z), dir: new Vector3(-1, 0, 0) }],
      "2": [{ at: new Vector3(x2, y, z), dir: new Vector3(1, 0, 0) }],
    },
    height: 27,
  };
};

/** An iron nail with a coil round it. While current runs, two paper clips jump to its point. */
export const buildMagnet: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const y = 13;
  const z = 40;
  const iron = kit.plain("#b9bcbf", 0.35, 0.85);
  group.add(lying(kit, 13, 5, iron, 12.5, y, z));
  group.add(lying(kit, 5, 126, iron, 77, y, z));
  group.add(lying(kit, 5, 18, iron, 149, y, z, 0.5));
  group.add(lying(kit, 9, 88, copper(kit), 76, y, z));
  // The two ends of the coil's wire run out to where the drawing has them.
  const from: Record<string, Vector3> = {
    "1": new Vector3(34, y, z - 8),
    "2": new Vector3(118, y, z + 8),
  };
  const sockets: PartModel["sockets"] = {};
  for (const pin of ["1", "2"]) {
    const [px, pz] = pinAt(spec, pin);
    const tip = new Vector3(px, 3, pz);
    group.add(kit.rod(from[pin]!, tip, 1.6, copper(kit)));
    const dir = tip.clone().sub(from[pin]!).setY(0).normalize();
    sockets[pin] = [{ at: tip, dir }];
  }
  const clips = new Group();
  const steel = kit.plain("#8a8f93", 0.4, 0.8);
  clips.add(kit.mesh(kit.box(22, 1.5, 6, 0.5), steel, 11, 2, 33));
  clips.add(kit.mesh(kit.box(22, 1.5, 6, 0.5), steel, 11, 2, 47));
  // Off: lying a little way from the point. On: pulled up against it.
  const rest = 176;
  clips.position.x = rest;
  group.add(clips);
  return {
    group,
    sockets,
    height: 2 * y,
    setOutput(state) {
      clips.position.x = state.kind === "magnet" ? 157 : rest;
    },
  };
};

/**
 * A school meter lying on the desk: a case with a white face, a needle that swings over it, and
 * two screw terminals on a step at the front (red is plus). The coloured band tells the two
 * apart: blue for the voltmeter, red for the ammeter, as on their drawings.
 */
export const buildMeter: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const band = spec.slug === "voltmeter" ? "#2f6fde" : "#d8392c";
  group.add(kit.mesh(kit.box(146, 22, 92, 3), kit.plain(BASE, 0.7), 75, 11, 48));
  group.add(kit.mesh(kit.box(146, 23, 8, 2), kit.plain(band, 0.5), 75, 11.5, 6));
  group.add(kit.mesh(kit.box(126, 1, 74, 1), kit.plain("#f6f4ee", 0.9), 75, 22.5, 53));
  // The step the terminals stand on.
  group.add(kit.mesh(kit.box(146, 8, 34, 2), kit.plain(BASE, 0.7), 75, 4, 111));
  const sockets = screws(kit, spec, group, 8);
  const [plusX, plusZ] = pinAt(spec, "+");
  group.add(kit.mesh(kit.cyl(8, 8, 1.5), kit.plain("#d8392c", 0.5), plusX, 8.75, plusZ));
  // The needle turns about its pivot, flat over the face: left end of the scale at rest.
  const needle = new Group();
  needle.position.set(75, 24.5, 82);
  needle.add(kit.mesh(kit.box(46, 1.2, 2, 0.4), kit.plain("#d8392c", 0.5), 23, 0, 0));
  group.add(needle);
  group.add(kit.mesh(kit.cyl(4, 4, 3), kit.plain(BASE, 0.5), 75, 24.5, 82));
  const point = (share: number) => {
    // Turned about Y by π the needle points left (zero); by 0 it points right (full scale).
    needle.rotation.y = Math.PI * (1 - share);
  };
  point(0);
  return {
    group,
    sockets,
    height: 27,
    setOutput(state) {
      point(state.kind === "reading" ? needleShare(state) : 0);
    },
  };
};

/**
 * An everyday thing to test in the loop, lying on the desk with a bare lead at each side: a coin,
 * a pencil sharpened at both ends (the leads touch its graphite points), or a rubber eraser.
 */
export const buildThing: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const z = spec.layout.h / 2;
  const mid = spec.layout.w / 2;
  const [x1] = pinAt(spec, "1");
  const [x2] = pinAt(spec, "2");
  let y = 6;
  let height = 12;
  // How far from the middle the thing reaches, where each lead meets it.
  let reach = 28;
  if (spec.slug === "coin") {
    y = 2;
    height = 5;
    group.add(kit.mesh(kit.cyl(28, 28, 3), kit.plain("#c9a227", 0.35, 0.9), mid, 1.5, z));
  } else if (spec.slug === "pencil") {
    reach = 71;
    group.add(lying(kit, 6, 102, kit.plain("#f2b632", 0.6), mid, y, z));
    // Each sharpened end: bare wood down to the dark graphite point.
    group.add(lying(kit, 6, 20, kit.plain("#e8cfa6", 0.8), mid + 61, y, z, 0.8));
    const left = lying(kit, 6, 20, kit.plain("#e8cfa6", 0.8), mid - 61, y, z, 0.8);
    left.rotation.z = Math.PI / 2;
    group.add(left);
  } else {
    y = 9;
    height = 19;
    reach = 40;
    group.add(kit.mesh(kit.box(80, 18, 36, 4), kit.plain("#f08aa0", 0.9), mid, 9, z));
    group.add(kit.mesh(kit.box(34, 18.4, 36.4, 1), kit.plain("#3b6fd4", 0.8), mid + 1, 9, z));
  }
  group.add(kit.rod(new Vector3(x1, y, z), new Vector3(mid - reach, y, z), 1.6, tin(kit)));
  group.add(kit.rod(new Vector3(mid + reach, y, z), new Vector3(x2, y, z), 1.6, tin(kit)));
  return {
    group,
    sockets: {
      "1": [{ at: new Vector3(x1, y, z), dir: new Vector3(-1, 0, 0) }],
      "2": [{ at: new Vector3(x2, y, z), dir: new Vector3(1, 0, 0) }],
    },
    height,
  };
};
