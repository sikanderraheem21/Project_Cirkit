// A resistor lying between its two pins, with its real colour bands.
import { Group, SphereGeometry, Vector3 } from "three";
import { tin } from "../materials";
import type { ModelBuilder } from "./types";

const BODY = "#d9b382";
const GOLD = "#c9a227";
/** Resistor colour code, digits 0 to 9. */
const BAND = [
  "#1a1a1a",
  "#7a4a21",
  "#d0312d",
  "#f08a1c",
  "#f2d21b",
  "#3aa655",
  "#2f6fd6",
  "#8e55c7",
  "#8a8f94",
  "#f4f4f4",
];

/** The four colour bands of a resistor: two digits, a multiplier, and gold for 5%. */
export function resistorBands(ohms: number): string[] {
  if (!Number.isFinite(ohms) || ohms < 1) return [BAND[0]!, BAND[0]!, BAND[0]!, GOLD];
  let exp = Math.floor(Math.log10(ohms)) - 1;
  let two = Math.round(ohms / 10 ** exp);
  if (two >= 100) {
    two = 10;
    exp += 1;
  }
  const multiplier = exp < 0 ? GOLD : BAND[Math.min(9, exp)]!;
  return [BAND[Math.floor(two / 10)]!, BAND[two % 10]!, multiplier, GOLD];
}

const Y = 6;

export const buildResistor: ModelBuilder = (kit, spec) => {
  const group = new Group();
  const [first, second] = Object.entries(spec.layout.pins);
  if (!first || !second) return { group, sockets: {}, height: 12 };
  const a = new Vector3(first[1][0], Y, first[1][1]);
  const b = new Vector3(second[1][0], Y, second[1][1]);
  const along = (t: number) => a.clone().lerp(b, t);
  group.add(kit.rod(a, b, 1, tin(kit), 8));

  const body = kit.plain(BODY, 0.45);
  group.add(kit.rod(along(0.27), along(0.73), 5.5, body, 20));
  const cap = kit.share("resistor-cap", () => new SphereGeometry(5.5, 20, 12));
  for (const t of [0.27, 0.73]) {
    const end = kit.mesh(cap, body);
    end.position.copy(along(t));
    group.add(end);
  }
  const half = 1.6 / a.distanceTo(b);
  resistorBands(Number(spec.props.ohms ?? 220)).forEach((colour, i) => {
    const t = [0.35, 0.43, 0.51, 0.65][i]!;
    const band = kit.plain(colour, 0.45, colour === GOLD ? 0.6 : 0);
    group.add(kit.rod(along(t - half), along(t + half), 5.75, band, 20));
  });
  const out = b.clone().sub(a).normalize();
  return {
    group,
    sockets: {
      [first[0]]: [{ at: a, dir: out.clone().negate() }],
      [second[0]]: [{ at: b, dir: out }],
    },
    height: 12,
  };
};
