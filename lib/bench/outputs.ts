// What each part of the first-circuit bench shows, in the same shape the Uno lab uses for its
// LEDs and fans, so the 2D canvas, the 3D lab and the diagram draw both the same way.
import type { OutputState } from "@/lib/workspace/circuit";
import type { BenchState } from "./solve";

export function benchOutputs(state: BenchState): Record<string, OutputState> {
  const out: Record<string, OutputState> = {};
  for (const [id, p] of Object.entries(state.parts)) {
    if (p.kind === "bulb") {
      // A bulb about to burn out flashes at full light first.
      const brightness = p.blown ? 0 : p.over ? 1 : p.brightness;
      out[id] = brightness > 0.02 ? { kind: "led", brightness } : { kind: "idle" };
    } else if (p.kind === "motor") {
      out[id] = Math.abs(p.speed) > 0.08 ? { kind: "fan", speed: p.speed } : { kind: "idle" };
    } else if (p.kind === "magnet") {
      out[id] = p.pull > 0.1 ? { kind: "magnet", pull: p.pull } : { kind: "idle" };
    } else if (p.kind === "cell") {
      out[id] = p.hot ? { kind: "hot" } : { kind: "idle" };
    } else {
      out[id] = { kind: "idle" };
    }
  }
  return out;
}
