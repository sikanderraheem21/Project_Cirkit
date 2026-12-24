# 3D view of the lab (experiment)

Branch `experiment/lab-3d`. Not on `main`. The brief lists a 3D breadboard view under "Later":
optional, with 2D staying the default.

## What it does

- A **2D / 3D** switch above the canvas. 2D is the default and the only place to edit.
- 3D shows the same circuit from the same store: the Uno, every part, every wire, in the places
  they have in 2D. A change made by the student or by the AI appears in both.
- The simulator drives it: an LED lights up and glows, a buzzer shows rings and its pitch.
- Drag to turn, pinch or scroll to zoom, arrow keys and `+` `-` on the keyboard. A tap selects a
  part or a wire, so "Connect pins", "Remove part" and "Wire colour" still work.
- `?view=3d` on a lab link opens it straight in 3D.

Not built: moving parts or drawing wires in 3D, unit or end-to-end tests, a review of the Urdu
strings by a native speaker.

## How it is built

| File                                 | What it holds                                                   |
| ------------------------------------ | --------------------------------------------------------------- |
| `lib/canvas3d/scene.ts`              | `LabScene`: builds and draws the scene with three.js. No React. |
| `lib/canvas3d/textures.ts`           | Turns a part's SVG drawing into a bitmap, once per part.        |
| `components/workspace/lab-3d.tsx`    | The React side: canvas, zoom buttons, keyboard, token colours.  |
| `components/workspace/workspace.tsx` | The switch, and the lazy import.                                |

- **Positions come from the 2D layout** (`lib/canvas/layouts.json`): canvas x → X, canvas y → Z,
  height is Y. A new part needs nothing extra to appear in 3D.
- **LED, resistor and buzzer have real models.** Every other part is its own drawing on a thin
  board. The Uno is its drawing with raised blocks for the headers, USB socket, power jack and chip
  (`UNO_BLOCKS`, measured from the SVG).
- **It draws only when something changes** (a turn, a new circuit, a simulator change), and
  non-stop only while a buzzer sounds. That keeps a phone cool.
- **three.js loads only when 3D is opened** (`next/dynamic`), so first-load JavaScript is
  unchanged. Checked in the browser: the default lab page requests no 3D file.
- Colours of wires, glow, desk and selection are read from the design tokens at run time.
- Without WebGL 2 the student sees a short message and stays able to use 2D.

## What three.js's documentation says

three.js 0.187.0, pinned. Read on 2026-12-24.

- OrbitControls page (threejs.org/docs/pages/OrbitControls.html): the constructor takes the camera
  and the element; `update()` is needed after moving the camera by hand; it emits `change`,
  `start` and `end`; the npm import is `three/addons/controls/OrbitControls.js`.
- The manual pages on disposal, rendering on demand, colour management and resizing returned 404
  that day, so these were checked in the installed source instead:
  - Colour textures need `colorSpace = SRGBColorSpace`; the default is `NoColorSpace`
    (`src/textures/Texture.js`). Hex colours are read as sRGB (`src/math/Color.js`).
  - `PCFSoftShadowMap` is removed in this release and warns
    (`src/renderers/webgl/WebGLShadowMap.js`), so the default shadow type is used.
  - OrbitControls sets `touch-action: none` on its element itself.
  - GPU memory is freed by `dispose()` on each geometry, material and texture, then the renderer.
- The docs are silent on how big the lazy bundle is for our imports. It has not been measured.

## The packages

`three` 0.187.0 and `@types/three` 0.187.0 (types only), both pinned. Checked on 2026-12-24:
official repositories, npm registry only, no install hooks, and 0.187.0 was two months old (the
three-day-old 0.188.0 was skipped). `@types/three` pulls in six small type and helper packages
that never reach the browser.
