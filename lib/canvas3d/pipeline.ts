// How a picture of the scene reaches the screen.
import type { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { Tier } from "./kit";
import type { Stage } from "./stage";

/** A cheap phone gets the light path; anything with a mouse and a few cores gets the full one. */
export function pickTier(): Tier {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return coarse || (navigator.hardwareConcurrency ?? 4) <= 4 ? "low" : "high";
}

export class Pipeline {
  constructor(
    private renderer: WebGLRenderer,
    private scene: Scene,
    private camera: PerspectiveCamera,
    readonly tier: Tier,
    private stage: Stage,
  ) {}

  setSize(w: number, h: number) {
    void w;
    void h;
  }

  /**
   * Draw one picture. `changed` says the scene or the view is different from the last picture.
   * Returns true when another picture of the same, still scene would make it look better.
   */
  render(changed: boolean): boolean {
    void changed;
    void this.stage;
    this.renderer.render(this.scene, this.camera);
    return false;
  }

  dispose() {}
}
