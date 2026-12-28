// Writes lib/canvas/layouts.json: each placeable part's size on the circuit canvas and where
// its pins are, in canvas pixels, so wires can end exactly on the pins of the part images.
//
//   node scripts/build-part-layouts.mjs
//
// Wokwi parts: read from each element's pinInfo (same elements as render-part-images.mjs).
// Hand-drawn parts: measured from their SVGs in public/parts/ (table below).
// Breadboard and jumper wires are not placed as parts, so they have no layout.

import { createRequire } from "node:module";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("@playwright/test");
const bundle = require.resolve("@wokwi/elements/dist/wokwi-elements.bundle.js");
const root = process.cwd();

/** slug → Wokwi element, attributes, and our pin id → Wokwi pin name. */
const WOKWI = {
  "arduino-uno": {
    tag: "wokwi-arduino-uno",
    pins: {
      "5V": "5V",
      "3V3": "3.3V",
      VIN: "VIN",
      GND: "GND.1",
      ...Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`D${i}`, String(i)])),
      ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`A${i}`, `A${i}`])),
    },
    alts: { GND: ["GND.2", "GND.3"] },
  },
  "led-red": { tag: "wokwi-led", pins: { A: "A", C: "C" } },
  "led-green": { tag: "wokwi-led", pins: { A: "A", C: "C" } },
  "led-yellow": { tag: "wokwi-led", pins: { A: "A", C: "C" } },
  "led-blue": { tag: "wokwi-led", pins: { A: "A", C: "C" } },
  resistor: { tag: "wokwi-resistor", pins: { 1: "1", 2: "2" } },
  "push-button": { tag: "wokwi-pushbutton", pins: { 1: "1.l", 2: "2.l" } },
  potentiometer: { tag: "wokwi-potentiometer", pins: { VCC: "VCC", SIG: "SIG", GND: "GND" } },
  // The drawing is the LDR module; a bare LDR's two legs land on its VCC and AO pins.
  ldr: { tag: "wokwi-photoresistor-sensor", pins: { 1: "VCC", 2: "AO" } },
  "hc-sr04": {
    tag: "wokwi-hc-sr04",
    pins: { VCC: "VCC", TRIG: "TRIG", ECHO: "ECHO", GND: "GND" },
  },
  // Wokwi's buzzer: pin 1 is the black (−) lead, pin 2 the red (+) lead.
  "piezo-buzzer": { tag: "wokwi-buzzer", pins: { "+": "2", "-": "1" } },
  "servo-sg90": { tag: "wokwi-servo", pins: { GND: "GND", "V+": "V+", SIG: "PWM" } },
  "lcd-16x2-i2c": {
    tag: "wokwi-lcd1602",
    attrs: { pins: "i2c" },
    pins: { GND: "GND", VCC: "VCC", SDA: "SDA", SCL: "SCL" },
  },
  dht11: { tag: "wokwi-dht22", pins: { VCC: "VCC", DATA: "SDA", GND: "GND" } },
};

/** Hand-drawn parts: size = the SVG viewBox; pins measured from the header/terminal shapes. */
const HAND = {
  "soil-moisture-capacitive": {
    w: 240,
    h: 64,
    pins: { AOUT: [3, 26], VCC: [3, 32], GND: [3, 38] },
  },
  "water-level-sensor": { w: 220, h: 72, pins: { S: [1, 24.2], "+": [1, 36], "-": [1, 47.8] } },
  "relay-module": {
    w: 220,
    h: 110,
    pins: {
      VCC: [1, 34.3],
      GND: [1, 51.3],
      IN: [1, 68.3],
      NO: [186, 33],
      COM: [186, 55],
      NC: [186, 77],
    },
  },
  // The sumo robot's parts (docs/arena.md).
  "motor-driver-l298n": {
    w: 170,
    h: 172,
    pins: {
      "12V": [30, 153],
      GND: [50, 153],
      "5V": [70, 153],
      ENA: [100, 171],
      IN1: [110, 171],
      IN2: [120, 171],
      IN3: [130, 171],
      IN4: [140, 171],
      ENB: [150, 171],
      OUT1: [13, 60],
      OUT2: [13, 84],
      OUT3: [157, 60],
      OUT4: [157, 84],
    },
  },
  "gear-motor-tt": { w: 150, h: 70, pins: { "+": [118, 69], "-": [130, 69] } },
  "line-sensor-tcrt5000": { w: 120, h: 40, pins: { VCC: [1, 12], GND: [1, 20], AO: [1, 28] } },
  "battery-pack-4aa": { w: 160, h: 110, pins: { "+": [159, 45], "-": [159, 65] } },
  // The first circuit's parts (lib/bench): pins read off each drawing's viewBox by hand.
  "cell-aa": { w: 160, h: 70, pins: { "+": [157, 35], "-": [3, 35] } },
  "torch-bulb": { w: 140, h: 120, pins: { 1: [28, 102], 2: [112, 102] } },
  switch: { w: 160, h: 90, pins: { 1: [18, 70], 2: [142, 70] } },
  fuse: { w: 130, h: 50, pins: { 1: [3, 25], 2: [127, 25] } },
  electromagnet: { w: 170, h: 100, pins: { 1: [3, 12], 2: [57, 82] } },
  voltmeter: { w: 150, h: 130, pins: { "+": [26, 110], "-": [124, 110] } },
  coin: { w: 110, h: 70, pins: { 1: [3, 35], 2: [107, 35] } },
  pencil: { w: 170, h: 50, pins: { 1: [3, 25], 2: [167, 25] } },
  eraser: { w: 120, h: 60, pins: { 1: [3, 30], 2: [117, 30] } },
  ammeter: { w: 150, h: 130, pins: { "+": [26, 110], "-": [124, 110] } },
  // The drone's parts (docs/arena.md).
  "mpu-6050": { w: 80, h: 92, pins: { VCC: [1, 10], GND: [1, 20], SCL: [1, 30], SDA: [1, 40] } },
  "drone-motor": { w: 70, h: 78, pins: { "+": [29, 77], "-": [41, 77] } },
  "mosfet-switch-4ch": {
    w: 170,
    h: 122,
    pins: {
      VIN: [9, 52],
      GND: [9, 76],
      IN1: [60, 121],
      IN2: [72, 121],
      IN3: [84, 121],
      IN4: [96, 121],
      "M1+": [14, 9],
      "M1-": [32, 9],
      "M2+": [52, 9],
      "M2-": [70, 9],
      "M3+": [90, 9],
      "M3-": [108, 9],
      "M4+": [128, 9],
      "M4-": [146, 9],
    },
  },
  "lipo-1s": { w: 132, h: 60, pins: { "+": [131, 22], "-": [131, 38] } },
  joystick: { w: 80, h: 88, pins: { GND: [22, 1], VCC: [34, 1], VRX: [46, 1], VRY: [58, 1] } },
  // Everyday parts for small projects: a fan and a temperature sensor.
  "fan-module-l9110": {
    w: 150,
    h: 164,
    pins: { INA: [57, 163], INB: [69, 163], VCC: [81, 163], GND: [93, 163] },
  },
  lm35: { w: 44, h: 58, pins: { VS: [13, 57], OUT: [22, 57], GND: [31, 57] } },
};

/** Extra drawing anchors: where an LED's light shows (glow centre and radius). */
const GLOW = {
  "led-red": [20, 13, 13],
  "led-green": [20, 13, 13],
  "led-yellow": [20, 13, 13],
  "led-blue": [20, 13, 13],
  // The torch bulb's glass.
  "torch-bulb": [70, 34, 30],
};
/** Where a fan's propeller turns: the shaft and the blades' reach (centre and radius). */
const SPIN = { "fan-module-l9110": [75, 66, 61] };

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><html><body style='margin:0'></body></html>");
await page.addScriptTag({ path: bundle });

const round = (n) => Math.round(n * 10) / 10;
const layouts = {};

for (const [slug, spec] of Object.entries(WOKWI)) {
  const info = await page.evaluate(
    async ({ tag, attrs }) => {
      const el = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, v);
      // pinInfo is relative to the element's box; an inline host's box is only a text line.
      el.style.display = "inline-block";
      el.style.verticalAlign = "top";
      document.body.replaceChildren(el);
      await customElements.whenDefined(tag);
      await el.updateComplete;
      // Same choice as the image renderer: the biggest top-level <svg> is the drawing.
      const svgs = [...el.shadowRoot.querySelectorAll("svg")].filter(
        (s) => !s.parentElement?.closest("svg"),
      );
      const area = (s) => s.getBoundingClientRect().width * s.getBoundingClientRect().height;
      const svg = svgs.sort((a, b) => area(b) - area(a))[0];
      const host = el.getBoundingClientRect();
      const box = svg.getBoundingClientRect();
      return {
        w: box.width,
        h: box.height,
        dx: box.x - host.x,
        dy: box.y - host.y,
        pins: el.pinInfo.map((p) => ({ name: p.name, x: p.x, y: p.y })),
      };
    },
    { tag: spec.tag, attrs: spec.attrs },
  );

  const at = (wokwiName) => {
    const p = info.pins.find((q) => q.name === wokwiName);
    if (!p) throw new Error(`${slug}: Wokwi pin ${wokwiName} not found`);
    return [round(p.x - info.dx), round(p.y - info.dy)];
  };
  const pins = {};
  for (const [id, wokwiName] of Object.entries(spec.pins)) pins[id] = at(wokwiName);
  layouts[slug] = { w: round(info.w), h: round(info.h), pins };
  // Same signal on several header pins (the Uno has three GNDs): wires use the nearest one.
  if (spec.alts) {
    layouts[slug].alts = Object.fromEntries(
      Object.entries(spec.alts).map(([id, names]) => [id, names.map(at)]),
    );
  }
}
await browser.close();

// The resistor's host box sits off its drawing: its leads are simply mid-height at each end.
{
  const r = layouts.resistor;
  r.pins = { 1: [0, round(r.h / 2)], 2: [r.w, round(r.h / 2)] };
}

for (const [slug, l] of Object.entries(HAND)) layouts[slug] = l;
for (const [slug, glow] of Object.entries(GLOW)) layouts[slug].glow = glow;
for (const [slug, spin] of Object.entries(SPIN)) layouts[slug].spin = spin;

// Every part that can be placed must have a layout covering all its pins.
for (const file of readdirSync(join(root, "data", "parts"))) {
  const part = JSON.parse(readFileSync(join(root, "data", "parts", file), "utf8"));
  if (part.simModel === "none") continue;
  const l = layouts[part.slug];
  if (!l) throw new Error(`${part.slug}: no layout`);
  for (const pin of part.pins) {
    if (!l.pins[pin.id]) throw new Error(`${part.slug}: no position for pin ${pin.id}`);
  }
}

const sorted = Object.fromEntries(Object.entries(layouts).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(join(root, "lib", "canvas", "layouts.json"), JSON.stringify(sorted, null, 2) + "\n");
console.log(`layouts: ${Object.keys(sorted).length} parts`);
