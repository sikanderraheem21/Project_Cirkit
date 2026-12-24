// A round piezo buzzer where its drawing is, with its two legs reaching the pins.
import { Group, type Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from "three";
import { pinDirection } from "@/lib/canvas/layout";
import type { Kit } from "../kit";
import { tin } from "../materials";
import type { ModelBuilder, Socket } from "./types";

const BODY = "#1b1d1f";

const ringPaint = (kit: Kit, i: number) =>
  kit.share(
    `buzzer-ring:${i}`,
    () =>
      new MeshBasicMaterial({
        color: kit.theme.lime,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
  );

export const buildBuzzer: ModelBuilder = (kit, spec) => {
  const { layout } = spec;
  const group = new Group();
  const r = layout.w / 2 - 2;
  const cx = layout.w / 2;
  const cz = layout.w / 2;
  const sockets: Record<string, Socket[]> = {};
  for (const [pin, [px, pz]] of Object.entries(layout.pins)) {
    group.add(kit.rod(new Vector3(px, 3, cz + r - 6), new Vector3(px, 3, pz), 0.9, tin(kit), 8));
    const out = pinDirection(spec.slug, pin);
    sockets[pin] = [{ at: new Vector3(px, 3, pz), dir: new Vector3(out.x, 0, out.y) }];
  }
  const at = (y: number) => new Vector3(cx, y, cz);
  group.add(kit.rod(at(0), at(24), r, kit.plain(BODY, 0.4), 40));
  group.add(kit.rod(at(24), at(24.8), r - 6, kit.plain("#2b2e31", 0.35), 40));
  group.add(kit.rod(at(24.6), at(25.1), 4, kit.plain("#050505", 1), 40));

  // Rings that spread out while it sounds.
  const geometry = kit.share("buzzer-ring", () =>
    new RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2),
  );
  const rings: Mesh[] = [0, 1, 2].map((i) => {
    const ring = kit.mesh(geometry, ringPaint(kit, i), cx, 26, cz);
    ring.castShadow = ring.receiveShadow = false;
    ring.visible = false;
    group.add(ring);
    return ring;
  });
  let sounding = false;

  return {
    group,
    sockets,
    height: 25,
    labelAt: new Vector3(cx, 34, cz),
    setOutput(state) {
      sounding = state.kind === "buzzer" && state.hz > 0;
      for (const ring of rings) ring.visible = sounding;
    },
    tick(now, moving) {
      if (!sounding) return false;
      rings.forEach((ring, i) => {
        const phase = moving ? (now / 900 + i / 3) % 1 : (i + 1) / 4;
        ringPaint(kit, i).opacity = 0.9 * (1 - phase);
        ring.scale.setScalar(12 + phase * 34);
      });
      return moving;
    },
  };
};
