// Part drawings as bitmaps for the 3D view. Browser only.

/** Bitmap pixels per canvas unit: sharp when zoomed in, small enough for a low-end phone. */
const PX_PER_UNIT = 3;
const MAX_SIDE = 1024;

const cache = new Map<string, Promise<HTMLCanvasElement>>();

/** The part's drawing, drawn once onto a canvas `w` × `h` canvas units big. */
export function loadPartBitmap(url: string, w: number, h: number): Promise<HTMLCanvasElement> {
  let hit = cache.get(url);
  if (!hit) {
    hit = rasterise(url, w, h);
    // A failed load is not kept, so the next visit can try again.
    hit.catch(() => cache.delete(url));
    cache.set(url, hit);
  }
  return hit;
}

async function rasterise(url: string, w: number, h: number): Promise<HTMLCanvasElement> {
  const k = Math.min(PX_PER_UNIT, MAX_SIDE / Math.max(w, h));
  const pw = Math.max(1, Math.round(w * k));
  const ph = Math.max(1, Math.round(h * k));

  let src = url;
  let blobUrl: string | null = null;
  if (url.endsWith(".svg")) {
    // Our part SVGs have a viewBox but no width or height. Giving them a size makes every
    // browser draw them at the size we ask for, not at a default 300 × 150.
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Could not load ${url}`);
    const doc = new DOMParser().parseFromString(await res.text(), "image/svg+xml");
    doc.documentElement.setAttribute("width", String(pw));
    doc.documentElement.setAttribute("height", String(ph));
    const svg = new XMLSerializer().serializeToString(doc);
    blobUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    src = blobUrl;
  }

  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = pw;
    canvas.height = ph;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas");
    ctx.drawImage(img, 0, 0, pw, ph);
    return canvas;
  } finally {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  }
}
