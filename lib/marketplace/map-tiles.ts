// A small map without a map library: which OpenStreetMap tiles cover an area, and where each one
// goes. Standard Web Mercator ("slippy map") maths. Pure, so it is easy to test.
import type { Point } from "./filter";

export const TILE_SIZE = 256;

export type Tile = { x: number; y: number; left: number; top: number };

/** A point's position in pixels on the whole-world map at this zoom. */
export function project(p: Point, zoom: number): { x: number; y: number } {
  const world = TILE_SIZE * 2 ** zoom;
  const sin = Math.sin((p.latitude * Math.PI) / 180);
  return {
    x: ((p.longitude + 180) / 360) * world,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world,
  };
}

/** How many metres one map pixel covers at this latitude and zoom. */
export function metersPerPixel(latitude: number, zoom: number): number {
  return (156_543.033_92 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom;
}

/** The tiles that cover a width × height window centred on `center`, with their offsets in it. */
export function mapTiles(center: Point, zoom: number, width: number, height: number): Tile[] {
  const c = project(center, zoom);
  const left = c.x - width / 2;
  const top = c.y - height / 2;
  const count = 2 ** zoom;
  const firstX = Math.floor(left / TILE_SIZE);
  const lastX = Math.floor((left + width - 1) / TILE_SIZE);
  const firstY = Math.floor(top / TILE_SIZE);
  const lastY = Math.floor((top + height - 1) / TILE_SIZE);
  const tiles: Tile[] = [];
  for (let ty = firstY; ty <= lastY; ty++) {
    if (ty < 0 || ty >= count) continue; // no tiles above the North Pole or below the South
    for (let tx = firstX; tx <= lastX; tx++) {
      tiles.push({
        x: ((tx % count) + count) % count, // wraps around the date line
        y: ty,
        left: tx * TILE_SIZE - left,
        top: ty * TILE_SIZE - top,
      });
    }
  }
  return tiles;
}

export const tileUrl = (zoom: number, t: Tile) =>
  `https://tile.openstreetmap.org/${zoom}/${t.x}/${t.y}.png`;

/** The same spot on openstreetmap.org, for a full map that can pan and zoom. */
export const openStreetMapUrl = (p: Point, zoom: number) =>
  `https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=${zoom}/${p.latitude}/${p.longitude}`;
