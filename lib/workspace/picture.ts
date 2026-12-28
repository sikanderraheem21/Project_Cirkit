// "Save a picture": the circuit diagram, the project's name, the parts it needs and how to wire
// them, as one image a student can keep, print or show a teacher. It is drawn dark on white, so
// printing it uses little ink. Made in the browser; nothing is sent anywhere.
// `pictureSvg` is pure (unit-tested); `savePicture` needs a browser.
//
// What MDN says (read 2026-12-29):
// - XMLSerializer.serializeToString: "A string containing the XML representation of the specified
//   DOM tree." Baseline since July 2015.
// - drawImage "uses the source element's intrinsic size in CSS pixels", so the SVG we draw carries
//   its own width and height. The page is silent on SVG images without them.
// - toBlob: "The default type is image/png"; "null may be passed if the image cannot be created
//   for any reason", and it throws SecurityError when "the canvas's bitmap is not origin-clean".
//   The CORS page is silent on whether a data: URL taints the canvas, so on null or a throw the
//   student gets the same picture as an SVG file instead.

export const PICTURE_WIDTH = 1200;
const PAD = 48;
const TITLE_Y = 92;
const BOX_Y = 132;
const MAX_BOX_H = 900;
const LINE_H = 40;

export type PictureColors = {
  bg: string;
  panel: string;
  ink: string;
  muted: string;
  accent: string;
};

export type PictureText = {
  title: string;
  /** "What you need" (one line per kind of part), then "How to wire it" (one line per wire). */
  sections: { heading: string; lines: string[] }[];
  footer: string;
  /** Urdu: the words start at the right edge. */
  rtl: boolean;
};

/** Where the diagram goes on the picture, for a drawing `aspect` times as wide as it is tall. */
export function pictureBox(aspect: number): { x: number; y: number; w: number; h: number } {
  const w = PICTURE_WIDTH - PAD * 2;
  const h = Math.min(MAX_BOX_H, Math.round(w / Math.max(aspect, 0.1)));
  return { x: PAD, y: BOX_Y, w, h };
}

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The whole picture as one SVG. `diagram` is the circuit diagram's own `<svg>`, already placed
 * at `pictureBox(aspect)` and with its colours written into it.
 */
export function pictureSvg(
  diagram: string,
  aspect: number,
  text: PictureText,
  colors: PictureColors,
): { svg: string; width: number; height: number } {
  const box = pictureBox(aspect);
  const x = text.rtl ? PICTURE_WIDTH - PAD : PAD;
  const words = (y: number, size: number, weight: number, fill: string, s: string) =>
    `<text x="${x}" y="${y}" font-family="system-ui, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}"${
      text.rtl ? ' direction="rtl"' : ""
    }>${escapeXml(s)}</text>`;
  // The lists run down the page, one under the other.
  let y = box.y + box.h + 64;
  const lists: string[] = [];
  for (const section of text.sections) {
    lists.push(words(y, 30, 700, colors.accent, section.heading));
    for (const line of section.lines) lists.push(words((y += LINE_H), 28, 400, colors.ink, line));
    y += LINE_H + 32;
  }
  const height = y + 40;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PICTURE_WIDTH}" height="${height}" viewBox="0 0 ${PICTURE_WIDTH} ${height}">`,
    `<rect width="${PICTURE_WIDTH}" height="${height}" fill="${colors.bg}"/>`,
    words(TITLE_Y, 52, 700, colors.ink, text.title),
    `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="24" fill="${colors.panel}"/>`,
    diagram,
    ...lists,
    words(height - 36, 22, 400, colors.muted, text.footer),
    "</svg>",
  ].join("");
  return { svg, width: PICTURE_WIDTH, height };
}

/** How each shape is painted. Read from the live drawing, because its colours come from CSS. */
const PAINT = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
] as const;

/** A copy of the diagram that needs no stylesheet, placed in the picture's box. */
function standalone(svg: SVGSVGElement, box: ReturnType<typeof pictureBox>): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...svg.querySelectorAll<SVGElement>("*")];
  const to = [copy, ...copy.querySelectorAll<SVGElement>("*")];
  from.forEach((el, i) => {
    const style = getComputedStyle(el);
    const target = to[i];
    if (!target) return;
    for (const prop of PAINT) {
      const value = style.getPropertyValue(prop);
      // A fill that points at a pattern stays as the attribute says: computed, it may name this page.
      if (value && !value.includes("url(")) target.style.setProperty(prop, value);
    }
    target.removeAttribute("class");
  });
  copy.removeAttribute("style");
  copy.setAttribute("x", String(box.x + 16));
  copy.setAttribute("y", String(box.y + 16));
  copy.setAttribute("width", String(box.w - 32));
  copy.setAttribute("height", String(box.h - 32));
  return new XMLSerializer().serializeToString(copy);
}

function toPng(svg: string, width: number, height: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onerror = () => resolve(null);
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(image, 0, 0, width, height);
        canvas.toBlob(resolve);
      } catch {
        resolve(null);
      }
    };
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/**
 * Saves the picture to the device as `<name>.png` (or `.svg` if this browser will not make the
 * PNG). `svg` is the circuit diagram as it is drawn on the page right now.
 */
export async function savePicture(
  svg: SVGSVGElement,
  name: string,
  text: PictureText,
  colors: PictureColors,
): Promise<void> {
  const view = svg.viewBox.baseVal;
  const aspect = view.height > 0 ? view.width / view.height : 1;
  const picture = pictureSvg(standalone(svg, pictureBox(aspect)), aspect, text, colors);
  const png = await toPng(picture.svg, picture.width, picture.height);
  const blob = png ?? new Blob([picture.svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}.${png ? "png" : "svg"}`;
  document.body.append(link);
  link.click();
  link.remove();
  // The download has started by now; the address is no longer needed.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
