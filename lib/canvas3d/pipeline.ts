// How a picture of the scene reaches the screen.
//
// On a cheap phone ("low"): one plain picture, as before.
//
// Everywhere else ("high") the picture is developed like a photograph:
//   1. the scene, in high dynamic range, with smooth edges;
//   2. ambient occlusion: the soft darkness where two surfaces meet;
//   3. while nothing moves, many pictures are averaged. Each one looks through a slightly
//      different point of the lens and is lit from a slightly different point of the lamp, so
//      the average has soft shadows that sharpen where things touch, smooth edges and a gentle
//      depth of field, the things a real camera and a real lamp give for free;
//   4. bloom (bright things glow a little), a soft darkening towards the corners, then tone
//      mapping onto the screen.
// While something moves there is no time to average, so the student sees one sharp picture, and
// it refines as soon as they stop.
//
// A light that only blinks (the Uno's TX) would start that average over every time, so it is
// kept out of it: the scene is drawn once with the light dark and once lit, the difference is
// kept as its own thin picture (the "glint"), and that is added on top of the average while the
// blink lasts. shortcut: the glint is drawn through the middle of the lens, so a blinking light
// far outside the sharp zone stays sharp while the things round it are soft. Upgrade when
// something bigger than a 2 mm board light needs to blink.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - A material applies the renderer's tone mapping only when drawing to the screen, not into a
//   render target (src/renderers/WebGLRenderer.js, getProgram: `toneMapping` is NoToneMapping
//   when a render target is set), so the passes work on linear light and OutputPass tone-maps once.
// - A render target with `samples` > 0 is anti-aliased, and with `resolveDepthBuffer` (default
//   true) its depth texture is filled when it is resolved (src/core/RenderTarget.js,
//   src/renderers/webgl/WebGLTextures.js updateMultisampleRenderTarget).
// - GTAOPass given `{ depthTexture }` and no normal texture works out normals from depth
//   (NORMAL_VECTOR_TYPE 0) and does not draw the scene a second time. Its `render(renderer,
//   writeBuffer, readBuffer)` copies readBuffer into writeBuffer and multiplies the occlusion in.
//   Its radius is in world units (examples/jsm/postprocessing/GTAOPass.js, shaders/GTAOShader.js).
// - UnrealBloomPass adds its glow on top of readBuffer itself; OutputPass draws readBuffer to the
//   screen when `renderToScreen` is true, with the renderer's tone mapping and exposure
//   (examples/jsm/postprocessing/UnrealBloomPass.js, OutputPass.js).
// - PerspectiveCamera.setViewOffset(fullW, fullH, x, y, w, h) shifts the picture by parts of a
//   pixel without moving the camera (src/cameras/PerspectiveCamera.js).
import {
  DepthTexture,
  HalfFloatType,
  NoBlending,
  NormalBlending,
  type PerspectiveCamera,
  type Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { Tier } from "./kit";
import type { Stage } from "./stage";

/** A cheap phone gets the light path; anything with a mouse and a few cores gets the full one. */
export function pickTier(): Tier {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return coarse || (navigator.hardwareConcurrency ?? 4) <= 4 ? "low" : "high";
}

/** Lights a blinking light for one drawing (true), or puts it out again (false). */
export type Blink = (on: boolean) => void;

/** How many pictures a still is averaged from. */
const SAMPLES = 48;
/**
 * The lens: its radius as a part of the distance to what is in focus. Small, so every pin of
 * the circuit stays sharp and only the far and near desk go soft.
 */
const APERTURE = 0.0045;
/**
 * A real lens does not shrink when it goes close, so a close-up has a thinner sharp zone than a
 * picture of the whole desk. Closer than MACRO_FROM (canvas units, about 26 cm) the lens here
 * grows with the square root of how much closer, up to MACRO_MAX times: enough to look like a
 * close-up photograph, not so much that the print on the part itself goes soft.
 */
const MACRO_FROM = 1000;
const MACRO_MAX = 2.2;
/** Ambient occlusion reaches this far, in canvas units (about 7 mm). */
const AO_RADIUS = 26;
/** A moving picture slower than this (milliseconds) drops the costliest step, twice at most. */
const SLOW_MS = 30;
const SLOW_FRAMES = 14;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Bare metal that mirrors the key lamp into the lens is hundreds of times brighter than white
 * paper. Anything over GLARE is white on the screen anyway, but left as it is, it pours through
 * the glow pass and a tinned pad shines like a neon tube. So cap the brightness and keep the
 * colour (a lit red LED stays red).
 */
const CAPPED = /* glsl */ `
  const float GLARE = 8.0;
  vec3 capped(vec3 c) {
    float top = max(c.r, max(c.g, c.b));
    return c * min(1.0, GLARE / max(top, 1e-4));
  }
`;

/** The n-th number of the Halton sequence: points that fill a range evenly in any count. */
function halton(index: number, base: number): number {
  let result = 0;
  let f = 1 / base;
  let i = index;
  while (i > 0) {
    result += f * (i % base);
    i = Math.floor(i / base);
    f /= base;
  }
  return result;
}

type Rich = {
  /** The scene itself: anti-aliased, high dynamic range, with its depth kept. */
  beauty: WebGLRenderTarget;
  /** The scene with ambient occlusion. */
  shaded: WebGLRenderTarget;
  /** The running average of the still picture. */
  mean: WebGLRenderTarget;
  /** The picture being finished: averaged, vignetted, bloomed. */
  work: WebGLRenderTarget;
  /** What a blinking light adds to the picture: the scene lit by it, less the scene without. */
  glint: WebGLRenderTarget;
  occlusion: GTAOPass;
  bloom: UnrealBloomPass;
  output: OutputPass;
  quad: FullScreenQuad;
  /** Blends one picture into the average. */
  blend: ShaderMaterial;
  /** Copies the average and darkens the corners. */
  finish: ShaderMaterial;
  /** Takes one picture from another. */
  differ: ShaderMaterial;
};

export class Pipeline {
  private rich: Rich | null = null;
  /** Pictures in the average so far. */
  private count = 0;
  /** 2: every step while moving. 1: no ambient occlusion while moving. 0: no bloom either. */
  private level = 2;
  private slow = 0;
  private lastMove = 0;
  /** The glint is of the scene and the view as they are now. */
  private glinting = false;
  private w = 1;
  private h = 1;
  private right = new Vector3();
  private up = new Vector3();
  private home = new Vector3();

  constructor(
    private renderer: WebGLRenderer,
    private scene: Scene,
    private camera: PerspectiveCamera,
    readonly tier: Tier,
    private stage: Stage,
  ) {
    if (tier === "high") this.rich = this.build();
  }

  private build(): Rich {
    // `depthTexture` must be a texture or null: the render target reads it when it is undefined.
    const target = (samples = 0, depthTexture: DepthTexture | null = null) =>
      new WebGLRenderTarget(1, 1, {
        type: HalfFloatType,
        samples,
        depthBuffer: depthTexture !== null,
        depthTexture,
      });
    const beauty = target(4, new DepthTexture(1, 1));
    const occlusion = new GTAOPass(this.scene, this.camera, 1, 1, {
      depthTexture: beauty.depthTexture ?? undefined,
    });
    occlusion.updateGtaoMaterial({
      radius: AO_RADIUS,
      distanceExponent: 1.4,
      thickness: AO_RADIUS * 0.6,
      scale: 1.1,
    });
    occlusion.renderToScreen = false;
    // Glow is for things that give off light. The picture is still linear light here: white
    // print in the lamp is near 1, and the brightest thing a shiny surface can mirror from the
    // room (stage.ts: a softbox of 7 at half strength) is 3.5. So the glow starts above that, and
    // a wide flat piece of bare metal does not shine like a neon tube; the sharp glint of the key
    // lamp on a pin still sparkles, and so does the heart of a lit LED.
    const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.45, 0.6, 3.6);
    // The pass lets a pixel through whole once it is over the threshold, and by default the step
    // is 0.01 wide (UnrealBloomPass.js, LuminosityHighPassShader.js, read 2026-12-25). A ramp
    // lets it come in gently.
    (bloom.highPassUniforms as Record<string, { value: unknown }>).smoothWidth!.value = 2.4;
    bloom.renderToScreen = false;
    const output = new OutputPass();
    output.renderToScreen = true;
    const blend = new ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, weight: { value: 1 } },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform float weight;
        varying vec2 vUv;
        ${CAPPED}
        void main() {
          gl_FragColor = vec4(capped(texture2D(tDiffuse, vUv).rgb), weight);
        }
      `,
      transparent: true,
      blending: NormalBlending,
      depthTest: false,
      depthWrite: false,
    });
    const finish = new ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tGlint: { value: null },
        glint: { value: 0 },
        aspect: { value: 1 },
      },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tGlint;
        uniform float glint;
        uniform float aspect;
        varying vec2 vUv;
        void main() {
          vec3 colour = texture2D(tDiffuse, vUv).rgb + texture2D(tGlint, vUv).rgb * glint;
          // A lens is a little darker towards its corners.
          vec2 p = (vUv - 0.5) * vec2(min(aspect, 1.6), 1.0);
          float edge = smoothstep(0.38, 0.95, length(p));
          gl_FragColor = vec4(colour * (1.0 - 0.2 * edge), 1.0);
        }
      `,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    const differ = new ShaderMaterial({
      uniforms: { tLit: { value: null }, tDark: { value: null } },
      vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        uniform sampler2D tLit;
        uniform sampler2D tDark;
        varying vec2 vUv;
        ${CAPPED}
        void main() {
          // Both pictures are capped the way the average is, so everything the light does not
          // touch comes out as exactly nothing.
          vec3 lit = capped(texture2D(tLit, vUv).rgb);
          vec3 dark = capped(texture2D(tDark, vUv).rgb);
          gl_FragColor = vec4(max(lit - dark, 0.0), 1.0);
        }
      `,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    const glint = target();
    finish.uniforms.tGlint!.value = glint.texture;
    return {
      beauty,
      shaded: target(),
      mean: target(),
      work: target(),
      glint,
      occlusion,
      bloom,
      output,
      quad: new FullScreenQuad(blend),
      blend,
      finish,
      differ,
    };
  }

  /** The size of the picture in CSS pixels; the renderer's pixel ratio is applied here. */
  setSize(w: number, h: number) {
    this.w = w;
    this.h = h;
    const rich = this.rich;
    if (!rich) return;
    const ratio = this.renderer.getPixelRatio();
    const pw = Math.max(1, Math.floor(w * ratio));
    const ph = Math.max(1, Math.floor(h * ratio));
    for (const t of [rich.beauty, rich.shaded, rich.mean, rich.work, rich.glint]) t.setSize(pw, ph);
    // Occlusion is soft by nature: half the pixels each way is a quarter of the work.
    rich.occlusion.setSize(Math.ceil(pw / 2), Math.ceil(ph / 2));
    rich.bloom.setSize(pw, ph);
    rich.finish.uniforms.aspect!.value = w / h;
    this.count = 0;
    this.slow = 0;
    this.glinting = false;
  }

  /**
   * Draw one picture. `changed` says the scene or the view is different from the last picture;
   * `focus` is the point the camera looks at (what the lens keeps sharpest). `blink` is given
   * while a blinking light is on: it is lit only for the drawings made here, and left dark.
   * Returns true when another picture of the same, still scene would make it look better.
   */
  render(changed: boolean, focus: Vector3, now: number, blink: Blink | null = null): boolean {
    const { renderer, scene, camera } = this;
    const rich = this.rich;
    if (!rich) {
      blink?.(true);
      renderer.render(scene, camera);
      blink?.(false);
      return false;
    }
    if (changed) {
      this.count = 0;
      this.watchSpeed(now);
    }
    const keep = renderer.autoClear;
    if (blink && (changed || !this.glinting)) this.drawGlint(rich, blink);
    this.glinting = blink !== null;

    const first = this.count === 0;
    // A finished still gets no more pictures: only what is laid over it can still change.
    if (this.count < SAMPLES) {
      // The light and the lens for this picture. The first one is the plain, sharp picture.
      if (this.stage.sample(this.count)) renderer.shadowMap.needsUpdate = true;
      if (!first) this.lookThrough(this.count, focus);

      renderer.setRenderTarget(rich.beauty);
      renderer.render(scene, camera);

      let picture = rich.beauty;
      if (!first || this.level >= 2) {
        rich.occlusion.render(renderer, rich.shaded, rich.beauty, 0, false);
        picture = rich.shaded;
      }
      if (!first) this.lookStraight();

      renderer.autoClear = false;
      rich.blend.uniforms.tDiffuse!.value = picture.texture;
      rich.blend.uniforms.weight!.value = 1 / (this.count + 1);
      rich.quad.material = rich.blend;
      renderer.setRenderTarget(rich.mean);
      rich.quad.render(renderer);
      this.count += 1;
    }

    renderer.autoClear = false;
    rich.finish.uniforms.tDiffuse!.value = rich.mean.texture;
    rich.finish.uniforms.glint!.value = blink ? 1 : 0;
    rich.quad.material = rich.finish;
    renderer.setRenderTarget(rich.work);
    rich.quad.render(renderer);
    renderer.autoClear = keep;

    if (!first || this.level >= 1) rich.bloom.render(renderer, rich.work, rich.work, 0, false);
    rich.output.render(renderer, rich.work, rich.work, 0, false);
    renderer.setRenderTarget(null);

    return this.count < SAMPLES;
  }

  /**
   * What the blinking light adds, as the camera sees it now: the scene with the light dark,
   * then lit, and the first taken from the second. Uses `beauty` and `shaded` as scratch paper,
   * so it runs before the picture of the scene itself.
   */
  private drawGlint(rich: Rich, blink: Blink) {
    const { renderer, scene, camera } = this;
    const keep = renderer.autoClear;
    renderer.setRenderTarget(rich.beauty);
    renderer.render(scene, camera);
    // Keep the dark picture: `beauty` is about to be drawn over. (Weight 1 makes `blend` a copy.)
    renderer.autoClear = false;
    rich.blend.uniforms.tDiffuse!.value = rich.beauty.texture;
    rich.blend.uniforms.weight!.value = 1;
    rich.quad.material = rich.blend;
    renderer.setRenderTarget(rich.shaded);
    rich.quad.render(renderer);
    renderer.autoClear = keep;

    blink(true);
    renderer.setRenderTarget(rich.beauty);
    renderer.render(scene, camera);
    blink(false);

    renderer.autoClear = false;
    rich.differ.uniforms.tLit!.value = rich.beauty.texture;
    rich.differ.uniforms.tDark!.value = rich.shaded.texture;
    rich.quad.material = rich.differ;
    renderer.setRenderTarget(rich.glint);
    rich.quad.render(renderer);
    renderer.autoClear = keep;
  }

  /** Put the camera at one point of the lens, aimed so that `focus` stays where it was. */
  private lookThrough(i: number, focus: Vector3) {
    const { camera, w, h } = this;
    const ratio = this.renderer.getPixelRatio();
    this.home.copy(camera.position);
    const distance = camera.position.distanceTo(focus);
    // A point on the lens, spread evenly over its disc.
    const macro = Math.min(MACRO_MAX, Math.max(1, Math.sqrt(MACRO_FROM / distance)));
    const r = Math.sqrt(halton(i, 2)) * distance * APERTURE * macro;
    const angle = halton(i, 3) * Math.PI * 2;
    const lx = Math.cos(angle) * r;
    const ly = Math.sin(angle) * r;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.position.addScaledVector(this.right, lx).addScaledVector(this.up, ly);
    camera.updateMatrixWorld();
    // Shift the picture so that things at the focus distance land on the same pixel from every
    // point of the lens (they stay sharp); nearer and further things spread out (they soften).
    // Plus a part of a pixel each time, which smooths every edge.
    const focal = h / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const jx = (halton(i, 5) - 0.5) / ratio;
    const jy = (halton(i, 7) - 0.5) / ratio;
    camera.setViewOffset(w, h, jx - (lx * focal) / distance, jy + (ly * focal) / distance, w, h);
  }

  private lookStraight() {
    this.camera.position.copy(this.home);
    this.camera.clearViewOffset();
    this.camera.updateMatrixWorld();
  }

  /** While the picture moves, time it: a device that cannot keep up gets a lighter moving picture. */
  private watchSpeed(now: number) {
    const gap = now - this.lastMove;
    this.lastMove = now;
    if (gap > 120 || this.level === 0) {
      this.slow = 0;
      return;
    }
    this.slow = gap > SLOW_MS ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow >= SLOW_FRAMES) {
      this.level -= 1;
      this.slow = 0;
    }
  }

  dispose() {
    const rich = this.rich;
    if (!rich) return;
    rich.beauty.depthTexture?.dispose();
    for (const t of [rich.beauty, rich.shaded, rich.mean, rich.work, rich.glint]) t.dispose();
    rich.occlusion.dispose();
    rich.bloom.dispose();
    rich.output.dispose();
    rich.quad.dispose();
    rich.blend.dispose();
    rich.finish.dispose();
    rich.differ.dispose();
    this.rich = null;
  }
}
