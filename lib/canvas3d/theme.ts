// What a 3D view reads from the page before it starts: the colours of the design tokens, the
// picture quality asked for in the address, and whether the device can draw 3D at all.
// Browser only. Shared by the lab's 3D view and the arena.
import type { LabTheme } from "./kit";

/** The scene's colours come from the design tokens, so 2D and 3D always match. */
export function readTheme(el: Element): LabTheme {
  const css = getComputedStyle(el);
  const token = (name: string) => css.getPropertyValue(`--color-${name}`).trim();
  return {
    bg: token("ws-bg"),
    desk: token("ws-panel-2"),
    dot: token("ws-line"),
    lime: token("lime"),
    pin: token("ws-text"),
    ledOn: token("led-on"),
    ledOff: token("led-off"),
    wire: {
      signal: token("wire-signal"),
      power: token("wire-power"),
      data: token("wire-data"),
      analog: token("wire-analog"),
      ground: token("wire-ground"),
    },
  };
}

/**
 * `?gfx=high` or `?gfx=low` on the page's address forces how rich the picture is; without it the
 * scene chooses by the device.
 */
export function readQuality(): "high" | "low" | "auto" {
  const asked = new URLSearchParams(window.location.search).get("gfx");
  return asked === "high" || asked === "low" ? asked : "auto";
}

/** three.js needs WebGL 2. Old or locked-down devices may not have it. */
export function hasWebGL(): boolean {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
}
