// The place the circuit sits in: a silicone work mat on a wooden desk, lit like a photographer's
// table (a big soft key lamp, a dim fill, a rim lamp from behind), with a dark backdrop.
//
// three.js 0.187.0, checked in the installed source on 2026-12-25:
// - PMREMGenerator.fromScene(scene, sigma, near, far, { size }) draws the scene from the origin
//   and returns a render target the caller must dispose; the generator's own dispose() does not
//   free it. The size is never below 256 (src/extras/PMREMGenerator.js).
// - RoomEnvironment makes its lamps from MeshLambertMaterial with a black colour and an
//   `emissive` strength, so they need no light (examples/jsm/environments/RoomEnvironment.js).
//   Object3D.lookAt turns a mesh's +Z, the side a PlaneGeometry faces, to the point
//   (src/core/Object3D.js, src/geometries/PlaneGeometry.js).
// - Light strengths: a directional light adds colour × intensity × cos, and the diffuse term
//   divides by π (src/renderers/webgl/WebGLLights.js, ShaderChunk/common.glsl.js BRDF_Lambert).
//   A point light's intensity is in candela and falls off as 1 / distance^decay, faded to zero at
//   `distance` (ShaderChunk/lights_pars_begin.glsl.js, getDistanceAttenuation).
// - Shadows: PCFSoftShadowMap is removed, PCFShadowMap is the default. It takes five taps on a
//   disc `shadow.radius` texels wide. `shadow.bias` is added to the depth, in parts of the shadow
//   camera's near-to-far range; `shadow.normalBias` moves the looked-up point along the normal,
//   in world units. A front-sided material is drawn into the shadow map by its back faces. The
//   map is resized when `shadow.mapSize` changes, and the shadow camera is put at the light and
//   aimed at its target each time the map is drawn, so the light may move between two pictures
//   (src/renderers/webgl/WebGLShadowMap.js, src/lights/LightShadow.js,
//   ShaderChunk/shadowmap_pars_fragment.glsl.js, shadowmap_vertex.glsl.js).
// - NeutralToneMapping takes `x - 6.25 x²` off every channel, x being the smallest channel, when
//   x is under 0.08 (ShaderChunk/tonemapping_pars_fragment.glsl.js). So dark things come out much
//   darker than they go in: `beforeToneMapping` below undoes it for the colours of the theme.
// - A `color` attribute with four numbers and `vertexColors` gives a see-through fade when the
//   material is `transparent` (src/renderers/webgl/WebGLPrograms.js `vertexAlphas`,
//   ShaderChunk/color_fragment.glsl.js). Among see-through things, a lower `renderOrder` is drawn
//   first (src/renderers/webgl/WebGLRenderLists.js).
// - `roughnessMap` is read from the green channel and `bumpMap` from the red one, and every map
//   has its own repeat (ShaderChunk/roughnessmap_fragment.glsl.js, bumpmap_pars_fragment.glsl.js,
//   uv_pars_vertex.glsl.js). A bump's strength is per screen pixel, not per world unit.
// - `material.dithering` adds a little noise so a dark gradient shows no bands
//   (src/materials/Material.js; in the basic and the standard shader).
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  type CanvasTexture,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  Vector3,
  type WebGLRenderer,
} from "three";
import type { Disposable, Kit } from "./kit";

/** The mat: 2 mm of silicone with a rounded top edge and round corners. Its top is y = 0. */
const MAT_T = 8;
const MAT_CORNER = 30;
const MAT_EDGE = 2.6;
/** The mat reaches this far past the circuit, and grows in steps so a drag does not rebuild it. */
const MAT_MARGIN = 110;
const MAT_STEP = 95;
/** One printed dot every 19 canvas units, as on the 2D canvas. */
const DOT = 19;
/** How much desk one copy of the fine mat texture covers (not a multiple of the dots). */
const GRAIN_TILE = 233;
/** One copy of the wood covers this much desk: four staves of 41 mm, twice as long as wide. */
const WOOD_W = 1240;
const WOOD_H = 620;
/** The lamp's pool of light on the desk: full to a little past the mat, then gone this far out. */
const POOL_FULL = 60;
const POOL_REACH = 1900;

/** Where each lamp is, seen from the circuit. x: right, y: up, z: towards the student. */
const KEY_FROM = new Vector3(-0.56, 1, 0.5).normalize();
const FILL_FROM = new Vector3(0.9, 0.42, 0.55).normalize();
const RIM_FROM = new Vector3(0.42, 0.52, -1).normalize();
/** The key lamp is a softbox this wide, seen from the circuit (radians). */
const SOFTBOX = (3.2 * Math.PI) / 180;
/** Nothing on the desk stands taller than this, a part on its way down included. */
const TALLEST = 240;
/** The finest shadow detail aimed for, in canvas units to the shadow map's pixel. */
const SHADOW_TEXEL = 0.45;

/** How many lit LEDs can throw real light on what is around them (a fixed, small cost). */
const LAMPS = 2;
/**
 * A 5 mm LED at full brightness, in three.js candela with canvas units for distance: it lights
 * the mat 6 mm away about as strongly as the key lamp does, and a sixteenth of that at 25 mm.
 */
const LAMP_POWER = 1700;
const LAMP_REACH = 320;

/** Two numbers that spread points evenly over a square, however many are taken (R2 sequence). */
const R2_A = 0.7548776662466927;
const R2_B = 0.5698402909980532;

/** The part of the desk the circuit covers, in canvas units. */
export type Footprint = { minX: number; minZ: number; maxX: number; maxZ: number };
export type Lit = { at: Vector3; colour: Color; brightness: number };

export class Stage {
  private key = new DirectionalLight("#fff4e8", 2.3);
  private fill = new DirectionalLight("#dfe8ff", 0.5);
  private rim = new DirectionalLight("#f0f5ff", 0.6);
  private lamps: PointLight[] = [];
  private room: Disposable;
  private mat: Mesh<BufferGeometry, MeshStandardMaterial>;
  private desk: Mesh<BufferGeometry, MeshStandardMaterial>;
  private backdrop: Mesh<BufferGeometry, MeshBasicMaterial>;
  private matKey = "";

  /** Where the key lamp is for a plain picture, and the two directions its softbox spreads in. */
  private keyHome = new Vector3();
  private keyRight = new Vector3();
  private keyUp = new Vector3();
  private keySpread = 0;
  /** How soft one shadow map is drawn, in its pixels, for a plain picture. */
  private keySoft = 2;
  private moved = false;

  constructor(
    private kit: Kit,
    private scene: Scene,
    renderer: WebGLRenderer,
  ) {
    const { theme, tier } = kit;
    const high = tier === "high";
    // The full picture is tone-mapped at the very end, the background with it (pipeline.ts); the
    // plain one clears the screen to this colour as it is.
    const bg = new Color(theme.bg);
    scene.background = high ? beforeToneMapping(bg, new Color()) : bg;

    // What shiny things reflect: softboxes in a dark room, the way a product photograph is lit.
    const pmrem = new PMREMGenerator(renderer);
    const studio = buildStudio(kit);
    const lit = pmrem.fromScene(studio.scene, 0.035, 0.1, 100);
    for (const thing of studio.trash) thing.dispose();
    pmrem.dispose();
    this.room = lit;
    scene.environment = lit.texture;
    scene.environmentIntensity = 0.5;

    // The mat. Its colour map is the printed dots; the fine texture has its own, larger repeat.
    const dots = kit.texture("stage-dots", high ? 128 : 64, high ? 128 : 64, (ctx, w) => {
      ctx.fillStyle = lift(new Color(theme.desk)).getStyle();
      ctx.fillRect(0, 0, w, w);
      ctx.fillStyle = lift(new Color(theme.dot)).getStyle();
      ctx.beginPath();
      ctx.arc(w / 2, w / 2, (1.3 / DOT) * w, 0, Math.PI * 2);
      ctx.fill();
    });
    tile(dots, DOT, DOT);
    const matMaterial = new MeshStandardMaterial({ map: dots, roughness: 0.86 });
    if (high) {
      const grain = tile(
        kit.texture("stage-mat-grain", 512, 512, paintMatGrain, false),
        GRAIN_TILE,
      );
      matMaterial.roughnessMap = grain;
      matMaterial.bumpMap = grain;
      matMaterial.bumpScale = 0.3;
      matMaterial.roughness = 0.95;
    }
    this.mat = new Mesh(new BufferGeometry(), matMaterial);
    this.mat.castShadow = this.mat.receiveShadow = true;

    // The desk under it: dark wood, fading out with the lamp's pool of light.
    const px = high ? 1024 : 512;
    const wood = tile(
      kit.texture("stage-wood", px, px, (ctx, w, h) => paintWood(ctx, w, h, false)),
      WOOD_W,
      WOOD_H,
    );
    const deskMaterial = new MeshStandardMaterial({
      map: wood,
      roughness: 0.62,
      vertexColors: true,
      transparent: true,
      dithering: true,
    });
    if (high) {
      const pores = tile(
        kit.texture("stage-wood-pores", 512, 512, (ctx, w, h) => paintWood(ctx, w, h, true), false),
        WOOD_W,
        WOOD_H,
      );
      deskMaterial.roughnessMap = pores;
      deskMaterial.bumpMap = pores;
      deskMaterial.bumpScale = 1;
      deskMaterial.roughness = 0.78;
    }
    this.desk = new Mesh(new BufferGeometry(), deskMaterial);
    this.desk.receiveShadow = true;
    this.desk.position.y = -MAT_T;
    // Before glows and anything else that is see-through.
    this.desk.renderOrder = -1;

    // Beyond the desk: the page's own colour, a touch lighter low down where a lamp spills.
    this.backdrop = new Mesh(
      backdropGeometry(bg, new Color(theme.desk)),
      new MeshBasicMaterial({
        vertexColors: true,
        side: BackSide,
        depthWrite: false,
        fog: false,
        dithering: true,
      }),
    );
    this.backdrop.renderOrder = -2;
    this.mat.visible = this.desk.visible = this.backdrop.visible = false;

    this.key.castShadow = true;
    this.fill.position.copy(FILL_FROM);
    this.rim.position.copy(RIM_FROM);
    for (let i = 0; i < LAMPS; i++) {
      this.lamps.push(new PointLight("#ffffff", 0, LAMP_REACH, 2));
    }
    scene.add(this.backdrop, this.desk, this.mat);
    scene.add(this.key, this.key.target, this.fill, this.rim, ...this.lamps);
  }

  /**
   * Fit the desk and the light to the circuit. `centre` is the middle of the circuit and
   * `radius` reaches a little past its furthest corner. `tallest` is how high above the desk
   * something can still cast a shadow (the arena's drone flies well above any part).
   */
  frame(area: Footprint, centre: Vector3, radius: number, tallest = TALLEST) {
    // The mat already holds the whole circuit, and everything here follows the mat, so that
    // nothing (the shadows least of all) shifts while a part is dragged across it.
    void centre;
    void radius;
    const x0 = Math.floor((area.minX - MAT_MARGIN) / MAT_STEP) * MAT_STEP;
    const z0 = Math.floor((area.minZ - MAT_MARGIN) / MAT_STEP) * MAT_STEP;
    const x1 = Math.ceil((area.maxX + MAT_MARGIN) / MAT_STEP) * MAT_STEP;
    const z1 = Math.ceil((area.maxZ + MAT_MARGIN) / MAT_STEP) * MAT_STEP;
    const key = `${x0}:${z0}:${x1}:${z1}:${tallest}`;
    if (key === this.matKey) return;
    this.matKey = key;
    const high = this.kit.tier === "high";

    this.mat.geometry.dispose();
    this.mat.geometry = matGeometry(x0, z0, x1, z1, high ? 10 : 5, high ? 5 : 2);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const reach = Math.hypot(x1 - x0, z1 - z0) / 2;
    this.desk.geometry.dispose();
    this.desk.geometry = deskGeometry(
      cx,
      cz,
      reach + POOL_FULL,
      reach + POOL_REACH,
      high ? 64 : 32,
    );
    this.backdrop.position.set(cx, 0, cz);
    this.backdrop.scale.setScalar(Math.min(reach + POOL_REACH + 1500, 5000));
    this.mat.visible = this.desk.visible = this.backdrop.visible = true;

    this.aimKey(x0, z0, x1, z1, cx, cz, tallest);
  }

  /** Put the key lamp over the mat and fit its shadow map closely around what can cast on it. */
  private aimKey(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    cx: number,
    cz: number,
    tallest: number,
  ) {
    // The shadow camera's own axes: it sits at the lamp and looks at the middle of the mat.
    const back = KEY_FROM;
    const right = this.keyRight.set(0, 1, 0).cross(back).normalize();
    const up = this.keyUp.copy(back).cross(right);
    const box = { l: Infinity, r: -Infinity, b: Infinity, t: -Infinity, n: -Infinity, f: Infinity };
    // A little past the mat, so the shadow of its own edge on the desk is inside.
    const past = 26;
    for (const x of [x0 - past, x1 + past]) {
      for (const z of [z0 - past, z1 + past]) {
        for (const y of [-MAT_T, tallest]) {
          const [dx, dz] = [x - cx, z - cz];
          const across = dx * right.x + y * right.y + dz * right.z;
          const along = dx * up.x + y * up.y + dz * up.z;
          const towards = dx * back.x + y * back.y + dz * back.z;
          box.l = Math.min(box.l, across);
          box.r = Math.max(box.r, across);
          box.b = Math.min(box.b, along);
          box.t = Math.max(box.t, along);
          box.n = Math.max(box.n, towards);
          box.f = Math.min(box.f, towards);
        }
      }
    }
    // The softbox is sampled from points around the lamp, which swings the box about the mat's
    // middle: leave room for that.
    const swing = Math.tan(SOFTBOX / 2);
    const pad = 10 + Math.max(box.n, -box.f) * swing * 1.2;
    const distance = box.n + pad + 200;
    this.keyHome.set(cx, 0, cz).addScaledVector(back, distance);
    this.keySpread = distance * swing;
    this.key.position.copy(this.keyHome);
    this.key.target.position.set(cx, 0, cz);
    this.moved = false;

    const { shadow } = this.key;
    const cam = shadow.camera;
    cam.left = box.l - pad;
    cam.right = box.r + pad;
    cam.bottom = box.b - pad;
    cam.top = box.t + pad;
    cam.near = distance - box.n - pad;
    cam.far = distance - box.f + pad;
    cam.updateProjectionMatrix();

    const [w, h] = [cam.right - cam.left, cam.top - cam.bottom];
    const pixels = (span: number) =>
      this.kit.tier === "high"
        ? Math.min(4096, Math.max(1024, 2 ** Math.ceil(Math.log2(span / SHADOW_TEXEL))))
        : 1024;
    shadow.mapSize.set(pixels(w), pixels(h));
    const texel = Math.max(w / shadow.mapSize.x, h / shadow.mapSize.y);
    // Back faces cast, so a lit face cannot shadow itself; these two only have to cover the
    // blur's own width, and stay well under a pin (2.4 units) so nothing seems to float.
    shadow.normalBias = 0.15 + texel * 0.8;
    shadow.bias = -(0.12 + texel * 0.6) / (cam.far - cam.near);
    // One map alone is blurred to about a third of a millimetre.
    this.keySoft = Math.min(3, Math.max(1.2, 1.25 / texel));
    shadow.radius = this.keySoft;
  }

  /** The brightest lit LEDs light up what is around them. */
  setLamps(lit: Lit[]) {
    const brightest = [...lit].sort((a, b) => b.brightness - a.brightness);
    this.lamps.forEach((lamp, i) => {
      const from = brightest[i];
      lamp.intensity = from ? from.brightness * LAMP_POWER : 0;
      if (from) {
        lamp.position.copy(from.at);
        lamp.color.copy(from.colour);
      }
    });
  }

  /**
   * For a still picture built from many samples: put the light where sample `i` needs it (see
   * pipeline.ts). Sample 0 is the plain picture. Returns true if the shadows must be drawn again.
   *
   * Samples 1, 2, 3… are points spread evenly over the softbox, so the average of their hard
   * shadows is a soft one that sharpens where things touch.
   */
  sample(i: number): boolean {
    const { key } = this;
    if (i <= 0) {
      if (!this.moved) return false;
      this.moved = false;
      key.position.copy(this.keyHome);
      key.shadow.radius = this.keySoft;
      return true;
    }
    // A point of the square, then squeezed onto the disc without bunching (Shirley's mapping).
    const a = ((0.5 + i * R2_A) % 1) * 2 - 1;
    const b = ((0.5 + i * R2_B) % 1) * 2 - 1;
    let r = 0;
    let turn = 0;
    if (Math.abs(a) > Math.abs(b)) {
      r = a;
      turn = (Math.PI / 4) * (b / a);
    } else if (b !== 0) {
      r = b;
      turn = Math.PI / 2 - (Math.PI / 4) * (a / b);
    }
    r *= this.keySpread;
    key.position
      .copy(this.keyHome)
      .addScaledVector(this.keyRight, r * Math.cos(turn))
      .addScaledVector(this.keyUp, r * Math.sin(turn));
    // The softness now comes from the average, so each map is nearly as crisp as it gets: just
    // soft enough that the shadows of a tall wire blend into one and do not show as steps.
    key.shadow.radius = 1.5;
    this.moved = true;
    return true;
  }

  dispose() {
    for (const mesh of [this.mat, this.desk, this.backdrop]) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.room.dispose();
    this.key.dispose();
    this.fill.dispose();
    this.rim.dispose();
    for (const lamp of this.lamps) lamp.dispose();
  }
}

// ---- colour ----

/**
 * What a surface must send to the camera so that, after NeutralToneMapping at exposure 1, the
 * eye sees `seen`. Only for dark colours (nothing near white).
 */
function beforeToneMapping(seen: Color, out: Color): Color {
  const low = Math.min(seen.r, seen.g, seen.b);
  const sent = low < 0.04 ? 0.4 * Math.sqrt(low) : low + 0.04;
  return out.setRGB(seen.r - low + sent, seen.g - low + sent, seen.b - low + sent);
}

/** How much light the stage puts on a surface that faces up, as a share of what would be white. */
const LIGHT_ON_MAT = 0.9;
/** The sheen the mat adds on top of its own colour, seen from where a student usually looks. */
const MAT_SHEEN = 0.016;

/** The paint a flat surface needs so that it looks like `seen` under this stage's light. */
function lift(seen: Color): Color {
  const paint = beforeToneMapping(seen, new Color());
  const channel = (v: number) => Math.max(0, v - MAT_SHEEN) / LIGHT_ON_MAT;
  return paint.setRGB(channel(paint.r), channel(paint.g), channel(paint.b));
}

/** Repeat a texture every `w` × `h` canvas units on a surface whose UVs are canvas units. */
function tile(texture: CanvasTexture, w: number, h = w): CanvasTexture {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(1 / w, 1 / h);
  return texture;
}

/** The same "random" numbers every time, so the desk looks the same on every visit. */
function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- shapes ----

/**
 * The mat: a flat top, a rounded top edge and a short wall, with round corners. Built by hand so
 * the top stays perfectly flat and the edge perfectly smooth. UVs are canvas units (x, -z).
 */
function matGeometry(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  arc: number,
  edge: number,
): BufferGeometry {
  // The outline, corner by corner: each point and the direction that leads out of the mat.
  const R = MAT_CORNER;
  const corners: [number, number][] = [
    [x1 - R, z1 - R],
    [x0 + R, z1 - R],
    [x0 + R, z0 + R],
    [x1 - R, z0 + R],
  ];
  const outline: { x: number; z: number; nx: number; nz: number }[] = [];
  corners.forEach(([cx, cz], c) => {
    for (let s = 0; s <= arc; s++) {
      const a = ((c + s / arc) * Math.PI) / 2;
      const [nx, nz] = [Math.cos(a), Math.sin(a)];
      outline.push({ x: cx + nx * R, z: cz + nz * R, nx, nz });
    }
  });

  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const n = outline.length;
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    position.push(x, y, z);
    normal.push(nx, ny, nz);
    uv.push(x, -z);
  };
  // Rows going down the edge: round the corner between the top and the wall, then the wall.
  for (let row = 0; row <= edge + 1; row++) {
    const turn = (Math.min(row, edge) / edge) * (Math.PI / 2);
    const inset = MAT_EDGE * (1 - Math.sin(turn));
    const y = row > edge ? -MAT_T : -MAT_EDGE * (1 - Math.cos(turn));
    for (const p of outline) {
      put(
        p.x - p.nx * inset,
        y,
        p.z - p.nz * inset,
        p.nx * Math.sin(turn),
        Math.cos(turn),
        p.nz * Math.sin(turn),
      );
    }
  }
  for (let row = 0; row <= edge; row++) {
    for (let k = 0; k < n; k++) {
      const a = row * n + k;
      const b = row * n + ((k + 1) % n);
      index.push(a, b, a + n, b, b + n, a + n);
    }
  }
  // The top, as a fan from its middle.
  const middle = position.length / 3;
  put((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, 1, 0);
  for (let k = 0; k < n; k++) index.push(middle, (k + 1) % n, k);
  return fromLists(position, normal, uv, index);
}

/**
 * The desk top: a disc around the mat. Its colour attribute is the lamp's pool of light, which
 * dims outwards, and its fourth number fades the desk into the backdrop, so there is no edge
 * and no horizon to see.
 */
function deskGeometry(
  cx: number,
  cz: number,
  full: number,
  reach: number,
  spokes: number,
): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  const rings = 12;
  const smooth = (t: number) => t * t * (3 - 2 * t);
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    // Rings sit closer together near the mat, where the light changes fastest.
    const r = full + (reach - full) * t * t;
    const light = 1 - 0.8 * smooth(Math.min(1, (t * t) / 0.55));
    const there = 1 - smooth(Math.max(0, (t * t - 0.12) / 0.88));
    for (let k = 0; k < spokes; k++) {
      const a = (k / spokes) * Math.PI * 2;
      const [x, z] = [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
      position.push(x, 0, z);
      normal.push(0, 1, 0);
      uv.push(x, -z);
      colour.push(light, light, light, there);
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let k = 0; k < spokes; k++) {
      const a = ring * spokes + k;
      const b = ring * spokes + ((k + 1) % spokes);
      index.push(a, b, a + spokes, b, b + spokes, a + spokes);
    }
  }
  const middle = position.length / 3;
  position.push(cx, 0, cz);
  normal.push(0, 1, 0);
  uv.push(cx, -cz);
  colour.push(1, 1, 1, 1);
  for (let k = 0; k < spokes; k++) index.push(middle, (k + 1) % spokes, k);
  const geometry = fromLists(position, normal, uv, index);
  geometry.setAttribute("color", new Float32BufferAttribute(colour, 4));
  return geometry;
}

/**
 * The backdrop: the inside of a ball, one unit in radius, in the page's colour, with a faint
 * lighter band just above the desk's level that fades away upwards and downwards.
 */
function backdropGeometry(bg: Color, glow: Color): BufferGeometry {
  const geometry = new SphereGeometry(1, 32, 32);
  const at = geometry.getAttribute("position");
  const colour: number[] = [];
  const seen = new Color();
  const sent = new Color();
  for (let i = 0; i < at.count; i++) {
    const height = Math.asin(Math.min(1, Math.max(-1, at.getY(i))));
    const band = Math.exp(-(((height - 0.1) / 0.26) ** 2));
    beforeToneMapping(seen.copy(bg).lerp(glow, 0.5 * band), sent);
    colour.push(sent.r, sent.g, sent.b);
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colour, 3));
  return geometry;
}

function fromLists(
  position: number[],
  normal: number[],
  uv: number[],
  index: number[],
): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

// ---- the studio that shiny things reflect ----

/**
 * A dark room with four lamps, about ten units from the middle, drawn once into the reflection
 * map. Each lamp is where the matching real light is, so a highlight and a shadow agree.
 */
function buildStudio(kit: Kit): { scene: Scene; trash: Disposable[] } {
  const scene = new Scene();
  const trash: Disposable[] = [];
  // A real softbox is brightest in the middle. The cheap picture gets even ones.
  const falloff =
    kit.tier === "high"
      ? kit.texture("stage-softbox", 64, 64, (ctx, w, h) => {
          ctx.fillStyle = "#9a9a9a";
          ctx.fillRect(0, 0, w, h);
          const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.62);
          g.addColorStop(0, "rgba(255,255,255,1)");
          g.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        })
      : null;
  const glowing = (colour: string, strength: number, map: CanvasTexture | null = null) => {
    const material = new MeshLambertMaterial({
      color: "#000000",
      emissive: colour,
      emissiveIntensity: strength,
      emissiveMap: map,
    });
    trash.push(material);
    return material;
  };
  const panel = (from: Vector3, w: number, h: number, colour: string, strength: number) => {
    const geometry = new PlaneGeometry(w, h);
    trash.push(geometry);
    // Without the falloff a panel would give more light: 0.54 is the falloff's mean (worked out
    // from the gradient drawn above, in linear light).
    const mesh = new Mesh(geometry, glowing(colour, strength * (falloff ? 1 : 0.54), falloff));
    mesh.position.copy(from).multiplyScalar(10);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };

  const walls = glowing("#aab4ae", 0.035);
  walls.side = BackSide;
  const room = new BoxGeometry(44, 44, 44);
  trash.push(room);
  scene.add(new Mesh(room, walls));

  // The key softbox, upper left front: the long soft rectangle in every round, shiny thing.
  panel(KEY_FROM, 6.4, 3.6, "#fff4e8", 6);
  // The fill: a big dim reflector on the right.
  panel(FILL_FROM, 8, 5, "#dfe8ff", 1.2);
  // The rim: a long strip low behind, for the bright line along an edge.
  panel(RIM_FROM, 9.5, 1.1, "#f0f5ff", 7);
  // A wide, dim panel high behind, so flat glossy tops (a chip, a board) are never just black.
  panel(new Vector3(0.2, 1, -0.62).normalize(), 9, 6, "#ffffff", 0.9);
  return { scene, trash };
}

// ---- drawn textures ----

/**
 * The mat's fine texture. Red is height (a fine grain); green is roughness (patches a little
 * shinier or duller, as hands and wiping leave them). It wraps on every side.
 */
function paintMatGrain(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rand = dice(7);
  ctx.fillStyle = "rgb(128,218,0)";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 44; i++) {
    const [x, y, r] = [rand() * w, rand() * h, (0.05 + rand() * 0.17) * w];
    const green = Math.round(165 + rand() * 90);
    for (const ox of [-w, 0, w]) {
      for (const oy of [-h, 0, h]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(128,${green},0,0.5)`);
        g.addColorStop(1, `rgba(128,${green},0,0)`);
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  const image = ctx.getImageData(0, 0, w, h);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 128 + (rand() - 0.5) * 170;
    data[i + 1] = (data[i + 1] ?? 0) + (rand() - 0.5) * 30;
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * A dark wooden desk top made of four long staves, with the grain running left to right. Drawn
 * twice with the same strokes: once as colour, once as `relief` (red: height, the pores are
 * lower; green: roughness, the pores are duller). It wraps on every side.
 */
function paintWood(ctx: CanvasRenderingContext2D, w: number, h: number, relief: boolean) {
  const rand = dice(11);
  const k = w / 1024;
  ctx.fillStyle = relief ? "rgb(170,205,0)" : "#34271e";
  ctx.fillRect(0, 0, w, h);
  const staves = 4;
  const tall = h / staves;
  for (let s = 0; s < staves; s++) {
    const top = s * tall;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, w, tall);
    ctx.clip();
    // Each stave is its own piece of wood, a little lighter or darker than its neighbours.
    const tone = rand();
    if (!relief) {
      ctx.fillStyle =
        tone > 0.5 ? `rgba(128,88,56,${(tone - 0.5) * 0.2})` : `rgba(0,0,0,${(0.5 - tone) * 0.4})`;
      ctx.fillRect(0, top, w, tall);
    }
    // The grain: long lines that wander a little and come back to where they started.
    for (let i = 0; i < 46; i++) {
      const y0 = top + rand() * tall;
      const [a1, k1, p1] = [(1 + rand() * 5) * k, 1 + Math.floor(rand() * 2), rand() * 6.283];
      const [a2, k2, p2] = [rand() * 1.6 * k, 3 + Math.floor(rand() * 4), rand() * 6.283];
      const dark = rand() > 0.3;
      const strength = rand();
      ctx.lineWidth = (0.6 + rand() * rand() * 3.2) * k;
      if (relief) {
        ctx.strokeStyle = dark
          ? `rgba(70,255,0,${0.1 + strength * 0.25})`
          : `rgba(215,180,0,${0.1 + strength * 0.2})`;
      } else {
        ctx.strokeStyle = dark
          ? `rgba(12,7,4,${0.08 + strength * 0.24})`
          : `rgba(150,106,68,${0.03 + strength * 0.08})`;
      }
      ctx.beginPath();
      ctx.moveTo(0, y0 + a1 * Math.sin(p1) + a2 * Math.sin(p2));
      for (let x = 8; x <= w; x += 8) {
        const t = (x / w) * Math.PI * 2;
        ctx.lineTo(x, y0 + a1 * Math.sin(k1 * t + p1) + a2 * Math.sin(k2 * t + p2));
      }
      ctx.stroke();
    }
    // The pores: short dark dashes along the grain.
    ctx.fillStyle = relief ? "rgba(40,255,0,0.5)" : "rgba(8,5,3,0.3)";
    for (let i = 0; i < 300; i++) {
      const [x, y, long] = [rand() * w, top + rand() * tall, (4 + rand() * 22) * k];
      ctx.fillRect(x, y, long, k);
      ctx.fillRect(x - w, y, long, k);
    }
    ctx.restore();
    // The glue line between two staves.
    ctx.fillStyle = relief ? "rgba(30,255,0,0.7)" : "rgba(6,4,2,0.55)";
    ctx.fillRect(0, top, w, Math.max(1, k));
  }
}
