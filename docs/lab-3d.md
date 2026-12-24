# 3D view of the lab

On `main` since 2026-12-25 (FR-3.5). The brief lists a 3D breadboard view under "Later": optional,
with 2D staying the default. It was built early as an experiment and kept.

## What it does

A **2D / 3D** switch above the canvas. 2D is the default. 3D shows the same circuit from the same
store, so a change made in either view, or by the AI, appears in both. `?view=3d` on a lab link
opens it straight in 3D.

**Everything the 2D canvas does**

- Drag a part to move it. It snaps to the same grid as 2D.
- Tap a pin, then another pin, to add a wire. The pin's name shows beside it, and a line follows
  the pointer from the first pin. Tapping the same pin again, or the empty desk, cancels.
- Tap a part or a wire to select it, so "Connect pins", "Remove part" and "Wire colour" work.
- Keyboard: Enter picks the next part, the arrow keys move it (Shift for bigger steps), Delete
  removes the selected part or wire, Escape lets go. With nothing selected the arrow keys turn the
  view; `+` `-` zoom and `0` goes back to the start.

**What only 3D shows**

- Drag the desk to look around, pinch or scroll to zoom, double tap a part to go close to it,
  double tap the desk to see everything again. "Look from above" gives a flat view like 2D.
- While the simulator runs, bright dots travel along the wires that feed a lit LED or a sounding
  buzzer, from the pin, through the part, to ground. A part with no way to ground shows none: the
  same rule that keeps a miswired LED dark.
- A lit LED throws its colour on the desk and on the parts next to it. A buzzer shows rings and
  its pitch.
- A new part drops onto the desk and a new wire draws itself from its first pin to its second, so
  a change made by the AI is easy to follow.

Students who ask their device for less motion get the same information without the movement.

Not built: turning a part round (the circuit format has no rotation) and a review of the Urdu
strings by a native speaker. One finger moves a part and a second finger does
not then start a pinch (a `shortcut:` comment in `scene.ts` marks it).

## How it is built

| File                                 | What it holds                                                     |
| ------------------------------------ | ----------------------------------------------------------------- |
| `lib/canvas3d/scene.ts`              | `LabScene`: builds and draws the scene with three.js. No React.   |
| `lib/canvas3d/flow.ts`               | Which wires carry current, and which way. Pure, with a unit test. |
| `lib/canvas3d/textures.ts`           | Turns a part's SVG drawing into a bitmap, once per part.          |
| `components/workspace/lab-3d.tsx`    | The React side: canvas, buttons, keyboard, token colours, store.  |
| `components/workspace/workspace.tsx` | The switch, and the lazy import.                                  |

- **Positions come from the 2D layout** (`lib/canvas/layouts.json`): canvas x → X, canvas y → Z,
  height is Y. A new part needs nothing extra to appear in 3D.
- **The scene never changes the circuit itself.** A drag, a pin tap or a key calls the same store
  actions as 2D (`movePart`, `tapPin`, `select`, `removePart`, `removeWire`); the scene is then
  told the new circuit and brings itself in line.
- **Parts keep their models while they exist.** Moving a part only moves it and lays the wires
  again, so a drag stays smooth (measured in headless Chrome on a laptop: 16.7 ms a frame, the
  screen's own rate, with the Thirsty Plant Alarm circuit).
- **A tap and a drag are told apart, not the place.** A press near a pin on a part is a wire if
  the finger lifts, and a move if it slides, so small parts can still be dragged on a phone. Pins
  and wires are hit by distance on the screen (wider for a finger than a mouse), so they are as
  easy to hit zoomed out as zoomed in.
- **LED, resistor and buzzer have real models.** Every other part is its own drawing on a thin
  board. The Uno is its drawing with raised blocks for the headers, USB socket, power jack and chip
  (`UNO_BLOCKS`, measured from the SVG).
- **Light** comes from a soft room on all sides (so metal and plastic look real), one sun for
  shadows, and two small lamps that move to the brightest lit LEDs. Two is fixed, so adding an LED
  never makes the graphics card rebuild its programs.
- **It draws only when something changes** (a turn, a new circuit, a simulator change), and
  non-stop only while something moves: a buzzer's rings, the current dots, a camera move. The rings
  and dots alone are drawn about 30 times a second, not 60, to leave a slow phone time for the
  simulator. Shadows are drawn again only when the circuit changes, not every frame.
- **Closing 3D gives the graphics context back.** A browser allows a page only so many; without
  this, Chrome started dropping the oldest after about 16 switches between 2D and 3D.
- **three.js loads only when 3D is opened** (`next/dynamic`), so first-load JavaScript is
  unchanged. Checked in the browser and in the production build: the lab page's own scripts hold
  no three.js. The 3D code is one extra file of 157 KB gzipped (626 KB before), fetched on the
  first switch to 3D.
- Colours of wires, glow, desk, pins and selection are read from the design tokens at run time.
- Without WebGL 2 the student sees a short message and stays able to use 2D.
- On a wide screen the view takes the height that is left, like the 2D canvas. On a phone the page
  scrolls, so the view has a height of its own.

## What three.js's documentation says

three.js 0.187.0, pinned. Read on 2026-12-24 and 2026-12-25.

- OrbitControls page (threejs.org/docs/pages/OrbitControls.html): the constructor takes the camera
  and the element; `update()` is needed after moving the camera by hand; it emits `change`,
  `start` and `end`; the npm import is `three/addons/controls/OrbitControls.js`.
- The manual pages on disposal, rendering on demand, colour management and resizing returned 404,
  so everything below was checked in the installed source instead:
  - Colour textures need `colorSpace = SRGBColorSpace`; the default is `NoColorSpace`
    (`src/textures/Texture.js`). Hex colours are read as sRGB (`src/math/Color.js`).
  - `PCFSoftShadowMap` is removed in this release and warns
    (`src/renderers/webgl/WebGLShadowMap.js`), so the default shadow type is used, softened with
    `shadow.radius` (`src/renderers/shaders/ShaderChunk/shadowmap_pars_fragment.glsl.js`).
  - OrbitControls sets `touch-action: none` on its element itself, and ignores a press while
    `enabled` is false (`examples/jsm/controls/OrbitControls.js`, `onPointerDown`). Our own
    `pointerdown` listener is added before the controls are made, so it can switch them off for a
    drag that starts on a part.
  - `PMREMGenerator.fromScene(scene, sigma)` returns a render target that the caller must dispose;
    the generator's own `dispose()` does not free it (`src/extras/PMREMGenerator.js`).
    `RoomEnvironment` has a no-argument constructor and a `dispose()`
    (`examples/jsm/environments/RoomEnvironment.js`).
  - `NeutralToneMapping` exists in this release (`src/constants.js`); `Scene.environmentIntensity`
    scales the room light (`src/scenes/Scene.js`).
  - `ExtrudeGeometry` puts its flat faces in material group 0 and its walls in group 1, and the
    flat faces' UVs are the shape's own x and y (`src/geometries/ExtrudeGeometry.js`). The desk mat
    uses both.
  - `TubeGeometry` builds its index one segment after another along the tube
    (`src/geometries/TubeGeometry.js`), so `setDrawRange()` can draw a wire part of the way.
  - `InstancedMesh` has `setMatrixAt`, `setColorAt` and `dispose()`
    (`src/objects/InstancedMesh.js`): all the pin dots are one draw call.
  - GPU memory is freed by `dispose()` on each geometry, material and texture, then the renderer.
  - With `shadowMap.autoUpdate = false`, shadows are drawn only in a frame where
    `shadowMap.needsUpdate` is true (`src/renderers/webgl/WebGLShadowMap.js`).
  - `renderer.dispose()` does not give the WebGL context back; `forceContextLoss()` does, through
    `WEBGL_lose_context` (`src/renderers/WebGLRenderer.js`). A canvas whose context was lost cannot
    get a new one, so we call it only after the canvas has left the page.
- The docs are silent on how big the lazy bundle is for our imports, so it was measured (above).

## How it was checked

On 2026-12-25, on an Intel MacBook Pro, in the Chrome already on the machine (real graphics card,
no window).

- `tests/unit/canvas3d.test.ts`: which wires carry current, and which way.
- `tests/e2e/lab-3d.spec.ts`, at 360 px and desktop: the same parts show in 3D, the keyboard
  chooses, moves and removes a part, 2D shows the change, and the Urdu page does not overflow.
- By script, with a mouse and with touch: every pin can be found (33 on the Thirsty Plant Alarm), two
  taps add a wire, Delete removes it, a drag moves a part, a drag on the desk moves nothing, all 14
  part types draw, and the AI builds its project while the lab is in 3D.
- 24 switches between 2D and 3D: no warning, memory steady at 18 MB.
- Speed: 16.7 ms a frame (the screen's own rate) at rest, while dragging and while the simulator
  runs. With the processor slowed four times to stand in for a cheap phone, a drag still has a
  median of 17 ms, but with the simulator running a frame takes about 180 ms in 3D and 120 to
  170 ms in 2D: the simulator is the slow part there, in both views.
- Not checked: a real phone, and browsers other than Chrome.

## The packages

`three` 0.187.0 and `@types/three` 0.187.0 (types only), both pinned. Checked on 2026-12-24:
official repositories, npm registry only, no install hooks, and 0.187.0 was two months old (the
three-day-old 0.188.0 was skipped). `@types/three` pulls in six small type and helper packages
that never reach the browser.
