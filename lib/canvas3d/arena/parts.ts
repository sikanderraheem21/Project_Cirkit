// Ready-made lab parts reused on the arena's machines: the same Uno and the same ultrasonic
// sensor the student wires on the desk, so the robot and the drone are plainly made of them.
import { Group } from "three";
import { LAYOUTS } from "@/lib/canvas/layout";
import type { Kit } from "../kit";
import { buildUltrasonic } from "../models/hc-sr04";
import type { PartModel } from "../models/types";
import { buildUno } from "../models/uno";

export type Mounted = { holder: Group; model: PartModel };

/** A part with the middle of its footprint at the holder's origin, lying as on the desk. */
function centred(kit: Kit, slug: "arduino-uno" | "hc-sr04"): Mounted {
  const layout = LAYOUTS[slug];
  if (!layout) throw new Error(`No layout for ${slug}`);
  const model = (slug === "arduino-uno" ? buildUno : buildUltrasonic)(kit, {
    slug,
    layout,
    props: {},
  });
  model.group.position.set(-layout.w / 2, 0, -layout.h / 2);
  const holder = new Group();
  holder.add(model.group);
  return { holder, model };
}

/** The Uno, long side along x, its USB socket towards -x. */
export const mountUno = (kit: Kit): Mounted => centred(kit, "arduino-uno");

/**
 * The ultrasonic sensor standing up with its two eyes looking along +x and its pins down.
 * The holder's origin is the middle of the board's back.
 */
export function mountEyesForward(kit: Kit): Mounted {
  const { holder: lying, model } = centred(kit, "hc-sr04");
  // Long side from x to z, then tip the eyes from up to forward.
  lying.rotation.y = Math.PI / 2;
  const holder = new Group();
  holder.rotation.z = -Math.PI / 2;
  holder.add(lying);
  return { holder, model };
}

/** The ultrasonic sensor hanging with its eyes looking down: a height sensor. */
export function mountEyesDown(kit: Kit): Mounted {
  const { holder: lying, model } = centred(kit, "hc-sr04");
  const holder = new Group();
  holder.rotation.x = Math.PI;
  holder.add(lying);
  return { holder, model };
}
