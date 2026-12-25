// Renders realistic 2D part drawings from @wokwi/elements (MIT) into static SVG files.
//
//   node scripts/render-part-images.mjs
//
// Why static files: the Wokwi parts are web components (Lit). Using them live would add
// JavaScript to every library page; pre-rendered SVGs cost nothing at runtime and work offline.
// Parts Wokwi doesn't draw are hand-made SVGs in public/parts/ and are left untouched.

import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const bundle = require.resolve("@wokwi/elements/dist/wokwi-elements.bundle.js");
const outDir = join(process.cwd(), "public", "parts");

/** slug → Wokwi element and the attributes that make it look right. */
const PARTS = {
  "arduino-uno": { tag: "wokwi-arduino-uno", attrs: { led13: "", ledPower: "" } },
  "led-red": { tag: "wokwi-led", attrs: { color: "red", value: "" } },
  "led-green": { tag: "wokwi-led", attrs: { color: "green", value: "" } },
  "led-yellow": { tag: "wokwi-led", attrs: { color: "yellow", value: "" } },
  "led-blue": { tag: "wokwi-led", attrs: { color: "blue", value: "" } },
  resistor: { tag: "wokwi-resistor", attrs: { value: "220" } },
  "push-button": { tag: "wokwi-pushbutton", attrs: { color: "green" } },
  potentiometer: { tag: "wokwi-potentiometer", attrs: { value: "40" } },
  ldr: { tag: "wokwi-photoresistor-sensor", attrs: {} },
  "hc-sr04": { tag: "wokwi-hc-sr04", attrs: {} },
  "piezo-buzzer": { tag: "wokwi-buzzer", attrs: {} },
  "servo-sg90": { tag: "wokwi-servo", attrs: { angle: "45" } },
  "lcd-16x2-i2c": {
    tag: "wokwi-lcd1602",
    // The display fills 16 characters per line, so line 1 is padded to exactly 16.
    attrs: { pins: "i2c", text: "Hello, Cirkit!".padEnd(16) + "Soil: 612 DRY" },
  },
  // Wokwi only has the DHT22: same body, but white. Recoloured to the DHT11's blue.
  dht11: {
    tag: "wokwi-dht22",
    attrs: {},
    replace: [
      ['fill="#f2f2f2"', 'fill="#2f7dd1"'],
      [/>\s*DHT22\s*</, ">DHT11<"],
    ],
  },
};

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><html><body></body></html>");
await page.addScriptTag({ path: bundle });

for (const [slug, spec] of Object.entries(PARTS)) {
  const svg = await page.evaluate(async ({ tag, attrs }) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    document.body.replaceChildren(el);
    await customElements.whenDefined(tag);
    await el.updateComplete;

    const root = el.shadowRoot;
    if (!root) throw new Error(`${tag}: no shadow root`);

    // Some parts have extra small <svg>s (e.g. the buzzer's "playing" note); take the biggest.
    const candidates = [...root.querySelectorAll("svg")].filter(
      (s) => !s.parentElement?.closest("svg"),
    );
    const area = (s) => {
      const r = s.getBoundingClientRect();
      return r.width * r.height;
    };
    const source = candidates.sort((a, b) => area(b) - area(a))[0];
    if (!source) throw new Error(`${tag}: no <svg> in shadow root`);
    const svgEl = source.cloneNode(true);

    // Lit keeps component CSS in adoptedStyleSheets (not <style> tags): copy it into the file,
    // minus :host rules, which mean nothing outside the component.
    const rules = [
      ...[...root.adoptedStyleSheets].flatMap((sheet) => [...sheet.cssRules]),
      ...[...root.querySelectorAll("style")].flatMap((s) => [...(s.sheet?.cssRules ?? [])]),
    ]
      .map((r) => r.cssText)
      .filter((t) => !t.startsWith(":host"));
    if (rules.length) {
      const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
      style.textContent = rules.join("\n");
      svgEl.prepend(style);
    }

    // Scale to whatever box the page gives it: keep a viewBox, drop fixed mm sizes.
    if (!svgEl.getAttribute("viewBox")) {
      const { width, height } = source.getBBox();
      svgEl.setAttribute("viewBox", `0 0 ${width} ${height}`);
    }
    svgEl.removeAttribute("width");
    svgEl.removeAttribute("height");
    svgEl.removeAttribute("style");
    svgEl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svgEl.removeAttribute("role");
    svgEl.removeAttribute("tabindex");
    // XMLSerializer writes valid XML (e.g. &#160; instead of HTML's &nbsp;).
    return new XMLSerializer().serializeToString(svgEl);
  }, spec);

  let out = svg;
  for (const [from, to] of spec.replace ?? []) out = out.replace(from, to);
  const header =
    "<!-- Drawing from @wokwi/elements (MIT licence). Regenerate: node scripts/render-part-images.mjs -->\n";
  writeFileSync(join(outDir, `${slug}.svg`), header + out + "\n");
  console.log(`${slug.padEnd(16)} ${(out.length / 1024).toFixed(1)} KB`);
}

await browser.close();
