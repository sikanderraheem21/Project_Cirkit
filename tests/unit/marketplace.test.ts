import { describe, expect, it } from "vitest";
import { stripJpegMetadata } from "@/lib/marketplace/jpeg";
import { roundCoordinate } from "@/lib/marketplace/limits";
import { ListingFieldsSchema, listingFieldOf } from "@/lib/marketplace/schema";

/** A JPEG-shaped byte list: SOI, the given segments, a scan with two data bytes, EOI. */
function jpeg(...segments: number[][]): Uint8Array {
  const scan = [0xff, 0xda, 0x00, 0x02, 0x12, 0x34, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...segments.flat(), ...scan]);
}
const segment = (marker: number, ...payload: number[]) => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];

const JFIF = segment(0xe0, 0x4a, 0x46, 0x49, 0x46, 0x00);
const EXIF = segment(0xe1, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x99); // "Exif" + a GPS byte
const QUANT = segment(0xdb, 0x00, 0x01);
const COMMENT = segment(0xfe, 0x68, 0x69);

describe("stripJpegMetadata", () => {
  it("drops EXIF and comments, keeps the image segments", () => {
    const out = stripJpegMetadata(jpeg(JFIF, EXIF, QUANT, COMMENT));
    expect(out).toEqual(jpeg(JFIF, QUANT));
  });

  it("keeps a JPEG with no metadata as it is", () => {
    const input = jpeg(JFIF, QUANT);
    expect(stripJpegMetadata(input)).toEqual(input);
  });

  it("refuses bytes that are not a JPEG", () => {
    expect(stripJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull(); // PNG
    expect(stripJpegMetadata(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });

  it("refuses a segment whose length runs past the end", () => {
    expect(
      stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x40, 0x00, 0x01])),
    ).toBeNull();
  });

  it("refuses an image with no scan data", () => {
    expect(stripJpegMetadata(new Uint8Array([0xff, 0xd8, ...JFIF, 0xff, 0xd9]))).toBeNull();
  });
});

describe("roundCoordinate", () => {
  it("rounds to two decimal places (about 1 km)", () => {
    expect(roundCoordinate(31.520369)).toBe(31.52);
    expect(roundCoordinate(74.358749)).toBe(74.36);
    expect(roundCoordinate(-33.8688)).toBe(-33.87);
  });
});

describe("ListingFieldsSchema", () => {
  const valid = { name: "Old charger", description: "Works fine", area: "Gulberg, Lahore" };

  it("accepts a listing with no location (form fields arrive as null)", () => {
    const parsed = ListingFieldsSchema.parse({ ...valid, latitude: null, longitude: null });
    expect(parsed.latitude).toBeUndefined();
  });

  it("reads coordinates sent as strings", () => {
    const parsed = ListingFieldsSchema.parse({ ...valid, latitude: "31.52", longitude: "74.36" });
    expect(parsed).toMatchObject({ latitude: 31.52, longitude: 74.36 });
  });

  it("trims text and refuses fields that are too short or too long", () => {
    expect(ListingFieldsSchema.parse({ ...valid, name: "  Old charger  " }).name).toBe(
      "Old charger",
    );
    expect(ListingFieldsSchema.safeParse({ ...valid, name: " a " }).success).toBe(false);
    expect(ListingFieldsSchema.safeParse({ ...valid, area: "x".repeat(81) }).success).toBe(false);
  });

  it("refuses half a location and out-of-range numbers", () => {
    expect(ListingFieldsSchema.safeParse({ ...valid, latitude: "31.5" }).success).toBe(false);
    expect(
      ListingFieldsSchema.safeParse({ ...valid, latitude: "95", longitude: "74" }).success,
    ).toBe(false);
    expect(
      ListingFieldsSchema.safeParse({ ...valid, latitude: "north", longitude: "74" }).success,
    ).toBe(false);
  });
});

describe("listingFieldOf", () => {
  it("maps issue paths to form fields", () => {
    expect(listingFieldOf("name")).toBe("name");
    expect(listingFieldOf("longitude")).toBe("location");
    expect(listingFieldOf("somethingElse")).toBeUndefined();
    expect(listingFieldOf(undefined)).toBeUndefined();
  });
});
