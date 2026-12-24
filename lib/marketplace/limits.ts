// Plain constants and helpers, kept apart from schema.ts so the upload form can import them
// without pulling Zod into the browser bundle.

export const LISTING_LIMITS = {
  nameMin: 2,
  nameMax: 80,
  descriptionMin: 3,
  descriptionMax: 500,
  areaMin: 2,
  areaMax: 80,
  /** After shrinking on the phone a photo is ~300 KB; this only stops abuse. */
  photoMaxBytes: 5 * 1024 * 1024,
  /** Longest side of the photo after shrinking, in pixels. */
  photoMaxSide: 1280,
} as const;

/**
 * Two decimal places: about 1.1 km north–south and 1 km east–west in Pakistan. Close enough to
 * pin a part near its area on a map, too rough to find anyone's home.
 */
export function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}
