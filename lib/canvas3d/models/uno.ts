// The Arduino Uno: its drawing on a board, with raised blocks for the tall parts.
import { BoxGeometry, type Material, MeshStandardMaterial } from "three";
import { FLAT_T, slab, socketsUp } from "./flat";
import type { ModelBuilder } from "./types";

const UNO_T = 6;
const HEADER_H = 26;

/**
 * The tall parts of the Uno, as [x, z, width, depth, height, side colour, metal] in the
 * drawing's own units. Each block's top shows the matching piece of the drawing. Measured from
 * public/parts/arduino-uno.svg (viewBox -4 0 72.58 53.34, in millimetres).
 */
const UNO_BLOCKS: [number, number, number, number, number, string, boolean][] = [
  [81.2, 4.8, 97.4, 9.6, HEADER_H, "#1f2123", false],
  [183, 4.8, 78.2, 9.6, HEADER_H, "#1f2123", false],
  [115.8, 187.2, 78.2, 9.6, HEADER_H, "#1f2123", false],
  [202.2, 187.2, 59, 9.6, HEADER_H, "#1f2123", false],
  [0, 35.4, 54.6, 44.8, 40, "#a9adb2", true], // USB socket
  [5.4, 154.6, 53.5, 39.4, 38, "#1d1f20", false], // power jack
  [120.3, 122.1, 141.6, 35.2, 10, "#1b1c1d", false], // the chip
  [29.5, 5.3, 23.5, 22.8, 12, "#a9adb2", true], // reset button
];

export const buildUno: ModelBuilder = (kit, spec) => {
  const uno = spec.layout;
  const texture = kit.drawings.get(spec.slug);
  const group = slab(kit, spec.slug, uno.w, uno.h, UNO_T);
  for (const [x, z, w, d, h, colour, metal] of UNO_BLOCKS) {
    const side = metal ? kit.plain(colour, 0.3, 0.85) : kit.plain(colour, 0.55);
    let top: Material = side;
    if (texture) {
      // The block's top shows the piece of the drawing it stands on.
      const piece = kit.share(`uno-piece:${x}:${z}`, () => {
        const t = texture.clone();
        t.repeat.set(w / uno.w, d / uno.h);
        t.offset.set(x / uno.w, 1 - (z + d) / uno.h);
        t.needsUpdate = true;
        return t;
      });
      top = kit.share(
        `uno-top:${x}:${z}`,
        () => new MeshStandardMaterial({ map: piece, roughness: 0.7 }),
      );
    }
    // BoxGeometry face order: +x, -x, +y (top), -y, +z, -z.
    group.add(
      kit.mesh(
        kit.share(`uno-box:${w}:${h}:${d}`, () => new BoxGeometry(w, h, d)),
        [side, side, top, side, side, side],
        x + w / 2,
        UNO_T + h / 2,
        z + d / 2,
      ),
    );
  }
  return { group, sockets: socketsUp(spec, UNO_T + HEADER_H), height: Math.max(FLAT_T, 46) };
};
