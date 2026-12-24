// Strips metadata from a JPEG without decoding it. Camera photos carry EXIF, which often holds the
// exact GPS point where the photo was taken, so this runs on every upload, even though the form
// already re-encodes the photo on the phone (a request can skip the form).

const SOI = 0xd8;
const SOS = 0xda;
const EOI = 0xd9;
const APP0 = 0xe0; // JFIF header: no personal data
const APP14 = 0xee; // Adobe colour info: no personal data
const COM = 0xfe;

/** True for markers that carry no length bytes (TEM and the restart markers RST0–RST7). */
const standalone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

/** Drops APP1–APP15 (EXIF, XMP, ICC, …) except APP14, and comments. */
const dropped = (marker: number) =>
  marker === COM || (marker > APP0 && marker <= 0xef && marker !== APP14);

/** The same image without its metadata, or null if the bytes are not a JPEG we can read. */
export function stripJpegMetadata(input: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== SOI) return null;

  const kept: Uint8Array[] = [input.subarray(0, 2)];
  let i = 2;
  while (i + 1 < input.length) {
    if (input[i] !== 0xff) return null;
    const marker = input[i + 1]!;
    if (marker === 0xff) {
      i += 1; // fill byte
      continue;
    }
    if (marker === EOI) return null; // an image with no scan data
    if (standalone(marker)) {
      kept.push(input.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 3 >= input.length) return null;
    const length = (input[i + 2]! << 8) | input[i + 3]!;
    const end = i + 2 + length;
    if (length < 2 || end > input.length) return null;
    if (marker === SOS) {
      // The compressed image and everything after it are copied as they are.
      kept.push(input.subarray(i));
      return concat(kept);
    }
    if (!dropped(marker)) kept.push(input.subarray(i, end));
    i = end;
  }
  return null;
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
