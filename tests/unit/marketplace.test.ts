import { describe, expect, it } from "vitest";
import { canMarkDelivered, mergeFeed, showWaiting, type FeedListing } from "@/lib/marketplace/feed";
import { NO_FILTER, distanceKm, filterFeed, isFiltered } from "@/lib/marketplace/filter";
import { stripJpegMetadata } from "@/lib/marketplace/jpeg";
import { roundCoordinate } from "@/lib/marketplace/limits";
import { mapTiles, metersPerPixel, project, TILE_SIZE } from "@/lib/marketplace/map-tiles";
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
  const valid = {
    name: "Old charger",
    description: "Works fine",
    category: "other",
    condition: "works",
    area: "Gulberg, Lahore",
  };

  it("accepts a listing with no location (form fields arrive as null)", () => {
    const parsed = ListingFieldsSchema.parse({ ...valid, latitude: null, longitude: null });
    expect(parsed.latitude).toBeUndefined();
  });

  it("needs a known condition", () => {
    expect(ListingFieldsSchema.safeParse({ ...valid, condition: "salvage" }).success).toBe(true);
    expect(ListingFieldsSchema.safeParse({ ...valid, condition: "brand-new" }).success).toBe(false);
  });

  it("needs a known category", () => {
    expect(ListingFieldsSchema.safeParse({ ...valid, category: "sensors" }).success).toBe(true);
    expect(ListingFieldsSchema.safeParse({ ...valid, category: "weapons" }).success).toBe(false);
    expect(ListingFieldsSchema.safeParse({ ...valid, category: null }).success).toBe(false);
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

const part = (id: string, name = `Part ${id}`): FeedListing => ({
  id,
  name,
  description: "Works fine",
  area: "Gulberg, Lahore",
  category: "other",
  condition: "works",
  latitude: null,
  longitude: null,
  photoUrl: `/api/marketplace/photos/${id}.jpg`,
  createdAt: "2026-12-25T09:00:00.000Z",
  owner: "ayesha",
  mine: false,
});

describe("mergeFeed", () => {
  it("fills an empty screen straight away", () => {
    expect(mergeFeed([], [part("a"), part("b")])).toEqual({
      shown: [part("a"), part("b")],
      waiting: [],
    });
  });

  it("keeps new parts waiting, so the list does not jump", () => {
    const { shown, waiting } = mergeFeed([part("a")], [part("new"), part("a")]);
    expect(shown.map((l) => l.id)).toEqual(["a"]);
    expect(waiting.map((l) => l.id)).toEqual(["new"]);
  });

  it("drops delivered parts at once and updates the ones still there", () => {
    const { shown, waiting } = mergeFeed(
      [part("a"), part("gone"), part("b")],
      [part("a", "Renamed"), part("b")],
    );
    expect(shown.map((l) => l.name)).toEqual(["Renamed", "Part b"]);
    expect(waiting).toEqual([]);
  });
});

describe("showWaiting", () => {
  it("puts waiting parts on top, newest first", () => {
    const feed = showWaiting({ shown: [part("a")], waiting: [part("c"), part("b")] });
    expect(feed.shown.map((l) => l.id)).toEqual(["c", "b", "a"]);
    expect(feed.waiting).toEqual([]);
  });
});

describe("canMarkDelivered", () => {
  const student = { id: "u1", role: "STUDENT" as const };

  it("lets the owner mark their own part", () => {
    expect(canMarkDelivered(student, "u1")).toBe(true);
  });

  it("refuses anyone else, and ownerless parts", () => {
    expect(canMarkDelivered(student, "u2")).toBe(false);
    expect(canMarkDelivered(student, null)).toBe(false);
    expect(canMarkDelivered({ id: "m1", role: "MENTOR" }, "u1")).toBe(false);
  });

  it("lets an admin clear any listing", () => {
    expect(canMarkDelivered({ id: "a1", role: "ADMIN" }, "u1")).toBe(true);
    expect(canMarkDelivered({ id: "a1", role: "ADMIN" }, null)).toBe(true);
  });
});

describe("filterFeed", () => {
  const NOW = new Date("2026-12-25T12:00:00.000Z");
  const LAHORE = { latitude: 31.52, longitude: 74.36 };
  const listings: FeedListing[] = [
    {
      ...part("charger", "Old phone charger"),
      category: "other",
      createdAt: "2026-12-25T11:00:00.000Z", // an hour ago
      latitude: 31.53, // about 1 km away
      longitude: 74.36,
    },
    {
      ...part("servo", "Servo motor"),
      category: "motors",
      description: "Still turns",
      createdAt: "2026-12-20T12:00:00.000Z", // 5 days ago
      latitude: 31.62, // about 11 km away
      longitude: 74.36,
      owner: "bilal",
    },
    {
      ...part("sensor", "Soil sensor"),
      category: "sensors",
      area: "Model Town, Karachi",
      createdAt: "2026-11-01T12:00:00.000Z", // weeks ago
    },
  ];
  const ids = (list: FeedListing[]) => list.map((l) => l.id);

  it("shows everything, newest first, with no filter", () => {
    expect(ids(filterFeed(listings, NO_FILTER, null, NOW))).toEqual(["charger", "servo", "sensor"]);
    expect(isFiltered(NO_FILTER)).toBe(false);
  });

  it("searches name, description, area and owner; every word must match", () => {
    const search = (query: string) => ids(filterFeed(listings, { ...NO_FILTER, query }, null, NOW));
    expect(search("CHARGER")).toEqual(["charger"]);
    expect(search("turns")).toEqual(["servo"]);
    expect(search("karachi")).toEqual(["sensor"]);
    expect(search("bilal")).toEqual(["servo"]);
    expect(search("servo karachi")).toEqual([]);
  });

  it("filters by category and by when it was posted", () => {
    expect(ids(filterFeed(listings, { ...NO_FILTER, category: "motors" }, null, NOW))).toEqual([
      "servo",
    ]);
    expect(ids(filterFeed(listings, { ...NO_FILTER, posted: "day" }, null, NOW))).toEqual([
      "charger",
    ]);
    expect(ids(filterFeed(listings, { ...NO_FILTER, posted: "week" }, null, NOW))).toEqual([
      "charger",
      "servo",
    ]);
  });

  it("keeps parts within the distance, and drops parts with no location", () => {
    const near = { ...NO_FILTER, withinKm: 5 };
    expect(ids(filterFeed(listings, near, LAHORE, NOW))).toEqual(["charger"]);
    expect(ids(filterFeed(listings, { ...near, withinKm: 25 }, LAHORE, NOW))).toEqual([
      "charger",
      "servo",
    ]);
  });

  it("ignores distance until the viewer's location is known", () => {
    expect(filterFeed(listings, { ...NO_FILTER, withinKm: 5 }, null, NOW)).toHaveLength(3);
  });

  it("sorts oldest first, or nearest first with unknown distances last", () => {
    expect(ids(filterFeed(listings, { ...NO_FILTER, sort: "oldest" }, null, NOW))).toEqual([
      "sensor",
      "servo",
      "charger",
    ]);
    expect(ids(filterFeed(listings, { ...NO_FILTER, sort: "nearest" }, LAHORE, NOW))).toEqual([
      "charger",
      "servo",
      "sensor",
    ]);
  });
});

describe("distanceKm", () => {
  it("measures about 1.1 km for 0.01 degrees of latitude", () => {
    const d = distanceKm(
      { latitude: 31.52, longitude: 74.36 },
      { latitude: 31.53, longitude: 74.36 },
    );
    expect(d).toBeGreaterThan(1.05);
    expect(d).toBeLessThan(1.17);
  });
});

describe("map tiles", () => {
  it("projects the centre of the world to the centre of the map", () => {
    expect(project({ latitude: 0, longitude: 0 }, 0)).toEqual({ x: 128, y: 128 });
  });

  it("knows a pixel covers about 156 km at the equator at zoom 0, less near the poles", () => {
    expect(metersPerPixel(0, 0)).toBeCloseTo(156_543, 0);
    expect(metersPerPixel(31.52, 14)).toBeLessThan(metersPerPixel(0, 14));
  });

  it("covers the whole window with tiles, and no more than needed", () => {
    const tiles = mapTiles({ latitude: 31.52, longitude: 74.36 }, 14, 512, 288);
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    expect(tiles.length).toBeLessThanOrEqual(9);
    // Every pixel of the 512 × 288 window is inside some tile.
    for (const [x, y] of [
      [0, 0],
      [511, 0],
      [0, 287],
      [511, 287],
      [256, 144],
    ] as const) {
      expect(
        tiles.some(
          (t) => x >= t.left && x < t.left + TILE_SIZE && y >= t.top && y < t.top + TILE_SIZE,
        ),
      ).toBe(true);
    }
  });
});
