// The fallback model: the part's 2D drawing on a thin board. Used by any part that has no model
// of its own yet.
import { Group, MeshStandardMaterial, PlaneGeometry, Vector3 } from "three";
import { type Kit, UP } from "../kit";
import type { ModelBuilder, PartModel, Socket } from "./types";

export const FLAT_T = 4;

/** A flat part: its drawing on top, with darker copies below to give it an edge. */
export function slab(kit: Kit, slug: string, w: number, d: number, thickness: number): Group {
  const group = new Group();
  const texture = kit.drawings.get(slug);
  const geometry = kit.share(`sheet:${w}:${d}`, () =>
    new PlaneGeometry(w, d).rotateX(-Math.PI / 2),
  );
  const top = kit.share(
    `slab-top:${slug}`,
    () =>
      new MeshStandardMaterial(
        texture ? { map: texture, alphaTest: 0.5, roughness: 0.6 } : { color: "#56605a" },
      ),
  );
  const edge = kit.share(
    `slab-edge:${slug}`,
    () =>
      new MeshStandardMaterial(
        texture
          ? { map: texture, alphaTest: 0.5, color: "#5b5e57", roughness: 0.9 }
          : { color: "#2c312e" },
      ),
  );
  const layers = Math.max(2, Math.round(thickness / 0.75));
  for (let i = 1; i <= layers; i++) {
    const sheet = kit.mesh(
      geometry,
      i === layers ? top : edge,
      w / 2,
      (thickness * i) / layers,
      d / 2,
    );
    sheet.castShadow = sheet.receiveShadow = i === layers;
    group.add(sheet);
  }
  return group;
}

/** Sockets straight up out of every pin of the layout, at one height. */
export function socketsUp(spec: Parameters<ModelBuilder>[1], y: number): PartModel["sockets"] {
  const sockets: Record<string, Socket[]> = {};
  for (const [pin, main] of Object.entries(spec.layout.pins)) {
    sockets[pin] = [main, ...(spec.layout.alts?.[pin] ?? [])].map(([x, z]) => ({
      at: new Vector3(x, y, z),
      dir: UP.clone(),
    }));
  }
  return sockets;
}

export const buildFlat: ModelBuilder = (kit, spec) => ({
  group: slab(kit, spec.slug, spec.layout.w, spec.layout.h, FLAT_T),
  sockets: socketsUp(spec, FLAT_T),
  height: FLAT_T,
});
