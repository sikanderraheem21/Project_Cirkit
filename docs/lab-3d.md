# 3D view of the lab

On `main` since 2026-12-25 (FR-3.5). The brief lists a 3D breadboard view under "Later": optional,
with 2D staying the default. It was built early as an experiment and kept.

**This branch (`experiment/lab-3d-real`, not on `main`)** makes the same view look like a
photograph of real parts on a workbench. What it does for a student is unchanged; "How it looks
real" below says what is different.

## What it does

A **2D / 3D** switch above the canvas. 2D is the default. 3D shows the same circuit from the same
store, so a change made in either view, or by the AI, appears in both. `?view=3d` on a lab link
opens it straight in 3D.

**Everything the 2D canvas does**

- Drag a part to move it. It snaps to the same grid as 2D.
- Tap a pin, then another pin, to add a wire. The pin's name shows beside it, and a line follows
  the pointer from the first pin. Tapping the same pin again, or the empty desk, cancels.
- **The places a wire can go glow** (2D and 3D, asked for by a human on 2026-12-28). With a wire
  started, the pins that fit its other end glow lime and the usual one glows biggest: power to
  5V, ground to GND, a signal to the free Uno pins of its kind, and a resistor's legs for a signal
  or a ground leg. A wire the safety check would block is not offered while something else fits,
  so an LED that is already on a pin is sent to a resistor, not straight to GND. Tap a part and
  its free pins glow, as places a wire can start; "connect a wire" said aloud lights the free
  pins of every part ([voice.md](voice.md)). A tap near a glowing pin goes to it. It is a guide,
  not a gate: any pin can still be tapped, and with nothing that fits, every pin grows as
  before. The bar above the circuit says why they glow and names the usual place. The glow
  breathes while a wire is being drawn and holds still for reduced motion. The rules are one
  pure module, `lib/workspace/targets.ts` (unit-tested); it knows pin types and the safety
  rules, not which pins the code uses.
- **The first-circuit bench** (`/workspace/first-circuit`, FR-3.9) has no Uno on the desk. Its
  parts are plain-shape models (`lib/canvas3d/models/bench.ts`): the bulb's glass lights with the
  current and lights the desk round it, a tap on the switch moves its lever, a blown fuse or
  bulb goes dark, a shorted cell glows red, and paper clips jump to the electromagnet's point.
  The gear motor is still its flat drawing and does not turn in 3D. No dots run along the wires
  there yet. Not seen on a screen yet: the models were written from the drawings' measurements.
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
- The soil and water sensors show water on the board as their slider moves, and the light sensor
  shows light on its face.
- The Uno's own "L" light glows whenever the code sets pin 13 high, with nothing plugged in, as
  on the real board (on both tiers; forced on for a picture, not yet seen with real code).
- The Uno's "TX" light blinks whenever the program prints with `Serial`, as the real one does
  while it sends to the computer (on both tiers; not for students who asked for less motion).
- Both lights are laid over the finished picture, so a Blink sketch or a printing one does not
  start the picture over every second.
- With a part chosen, F goes close to it.
- The AI helper has a body: a small robot buddy that waits beside the circuit, and it does the
  building. It carries each new part over in a beam of light and sets it down, and it lays each
  new wire: one plug in, along the path, the other plug in. This is the same for a change the AI
  makes and one the student makes (by voice, or with Add a part), so "the AI and the student
  build together" is something a child can watch.
- Changes wait their turn. The buddy works faster when more are waiting, so it stays about a
  second behind the AI at most. More than 6 new things at once (a project started again, a big
  undo) are not carried one by one: they land together and the buddy only comes to look.
- **Building speed.** While the AI builds, its tab shows a pace meter (a turtle at one end, a
  rabbit at the other, 5 steps, the middle one to start with; kept in `cirkit:pace`). The lab
  takes the AI's changes one at a time and waits between them (`PACES` in
  `lib/agents/run-store.ts`), and the buddy itself moves slower (`Assembly.pace`). If the voice
  is on, the next change also waits until the reason has been said. Moving the meter works at
  once, in the middle of a build. Measured on 2026-12-26 with the recorded plant alarm (12
  parts and wires) in headless Chrome, in 2D: one change every 0.35 s and 10 s to the test
  result at the fastest step (how it was before), every 1.95 s and 34 s at the middle step,
  every 4.1 s and 65 s at the slowest; at the middle step with a voice that takes 2.5 s a line,
  every 2.65 s and 48 s, and all 19 lines were said. The 2D lab is paced the same way.
- What the helper says is shown in a speech bubble over the buddy, in the page's language: the
  reason for each change, the test results, and its answers to the student's voice
  ([voice.md](voice.md)). Its mouth moves while a line is read aloud. The bubble is a thick card:
  it leans back, turns to the middle of the picture, pops out of its tail for each new line and
  stays clear of the floating panels (CSS on three spans, `BUBBLE` and `BUBBLE_CARD` in
  `lab-3d.tsx`; the scene sets `--tail` and `--turn`). The hello is also said aloud. The Cirkit
  mark is on the buddy's tummy: the brand's own file (`public/brand/mark/light.svg`) drawn on a
  patch of the body in the shell's colour (`buddy.ts`), never redrawn.
- While the circuit is tested it hovers over it and sweeps a line of light across it. When every
  test passes it spins, smiles and throws confetti; when one fails it hangs its head and shakes
  it. It waves when the student first sees it.
- A tap on the buddy is a tap on the microphone (when the browser
  can listen). A part or a wire that is taken away leaves a small amber puff.
- It is a cartoon robot from simple shapes on purpose: a realistic person would cost a model, a
  download and animation work, and a child should see a buddy, not a boss. When it has nothing
  to do it holds perfectly still, so the still picture can go on getting sharper.

Students who ask their device for less motion get the same information without the movement.

Not built: turning a part round (the circuit format has no rotation) and a review of the Urdu
strings by a native speaker. One finger moves a part and a second finger does
not then start a pinch (a `shortcut:` comment in `scene.ts` marks it).

## The lab on a wide screen: the bench is the screen

Built on 2026-12-26 (asked for by a human: "what would this lab look like in 2050", simple enough
for a child, every feature kept). From 1024 px wide (`lg`) the lab is no longer three columns.
The circuit fills the screen and everything else floats over its edges as dark glass. A phone
keeps its four tabs. Both layouts are the same components; only the classes differ.

| Where                 | What floats there                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| Top                   | Three pills: back and the project's name, the four steps, and sound with Run.                                 |
| Under the top, middle | What is chosen (name, Connect pins, Remove) and the 2D / 3D switch.                                           |
| Start side            | A rail of the parts as pictures, Add a part, and a badge: "All good" or how many things to fix.               |
| The badge, opened     | The circuit check and the safety check, each line with "Show on the board". Opens by itself when not safe.    |
| End side              | One sheet for the code (with what it prints under it) and the AI helper. It can be put away and brought back. |
| Bottom, middle        | A slider strip for each sensor (only when the board has one), and the voice pill under it.                    |

- In 3D the bench is drawn edge to edge, under the glass. The scene is told how much of each edge
  is covered (`LabScene.setInsets`), moves the picture so the circuit's middle is the middle of
  the free part, and fits the circuit to that part. Putting the sheet away gives the bench the
  whole width, and the view glides to fit.
- In 2D the drawing sits in the free part.
- "Show on the board" chooses the part, and in 3D the view also goes close to it.
- The numbers live in one place: the `--hud-*` values on the lab's outer element in
  `workspace.tsx`. The glass is the `hud-glass` utility in `app/globals.css`.
- The serial monitor moved under the code, on phones too: it shows what the code prints.

## How it is built

| File                              | What it holds                                                          |
| --------------------------------- | ---------------------------------------------------------------------- |
| `lib/canvas3d/scene.ts`           | `LabScene`: the director. Camera, pointer, keyboard, sync. No React.   |
| `lib/canvas3d/kit.ts`             | Shared geometry, materials and textures, and the device tier.          |
| `lib/canvas3d/models/types.ts`    | The contract every part model meets (`PartModel`, `Socket`).           |
| `lib/canvas3d/models/<part>.ts`   | One file per part. `index.ts` picks the builder by part slug.          |
| `lib/canvas3d/models/common.ts`   | Pieces every board is built from: boards, headers, chips, small parts. |
| `lib/canvas3d/materials.ts`       | Named materials: solder mask, tin, gold, moulded plastic, epoxy.       |
| `lib/canvas3d/wires.ts`           | Jumper wires: the plug on a pin, the path, the tube.                   |
| `lib/canvas3d/stage.ts`           | The desk, the mat, the lamps and what shiny things reflect.            |
| `lib/canvas3d/pipeline.ts`        | How a picture reaches the screen, and which devices get the full one.  |
| `lib/canvas3d/flow.ts`            | Which wires carry current, and which way. Pure, with a unit test.      |
| `lib/canvas3d/buddy.ts`           | The AI helper's robot: its shapes, its moves and its face.             |
| `lib/canvas3d/assembly.ts`        | The buddy's building jobs: carry a part, lay a wire, in turn.          |
| `lib/canvas3d/fx.ts`              | Short effects: landing ring, plug spark, wire glint, confetti.         |
| `lib/canvas3d/textures.ts`        | Turns a part's SVG drawing into a bitmap, once per part.               |
| `components/workspace/lab-3d.tsx` | The React side: canvas, buttons, keyboard, token colours, store.       |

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
- **Every part is a model in its own file**, built in code at the real part's size, with its pins
  exactly where the 2D layout has them. A part with no model yet falls back to its drawing on a
  thin board (`models/flat.ts`), so a new part still needs nothing extra to appear.
- **Light** is a photographer's table: a warm key lamp that casts the shadows, a dim fill, a rim
  lamp behind, softboxes for shiny things to reflect, and two small lamps that move to the
  brightest lit LEDs. Two is fixed, so adding an LED never makes the graphics card rebuild its
  programs.
- **It draws only when something changes** (a turn, a new circuit, a simulator change), and
  non-stop only while something moves: a buzzer's rings, the current dots, a camera move. The rings
  and dots alone are drawn about 30 times a second, not 60, to leave a slow phone time for the
  simulator. Shadows are drawn again only when the circuit changes, not every frame.
- **Closing 3D gives the graphics context back.** A browser allows a page only so many; without
  this, Chrome started dropping the oldest after about 16 switches between 2D and 3D.
- **three.js stays out of first-load JavaScript** (`next/dynamic`). Checked in the production
  build on 2026-12-25, with the early loading below in place: none of the 11 scripts named in the
  lab page's first HTML holds three.js (they are 226 KB gzipped together). The 3D code is one
  extra file of 222 KB gzipped (826 KB before).
- **3D gets ready while the student is in 2D** (`useWarm3d` in `workspace.tsx`). When the lab
  is showing and the browser has a quiet moment, the 3D code is fetched. On a device that gets
  the full picture (a laptop or desktop, `buildsAhead` in `lab-3d.tsx`) the view is then built
  hidden behind 2D: it follows every change and draws one small picture for each, which also
  gets its shaders ready, but animates nothing (`setShown` in `scene.ts`). Opening 3D then only
  shows it. Measured in headless Chrome on this Mac, dev server, starter project: from the tap
  to the first 3D picture about 0.2 s built ahead, about 2.5 s without. The price is two pauses
  in 2D (0.24 s and 0.45 s here) about two seconds after the lab loads. A phone only gets the
  fetch: there the pause would be longer and memory is short, so it builds when 3D is opened.
  Neither happens for a student who asked the browser to save data, or on a 2G link. It is done
  once: going back to 2D takes the view away, and opening it again builds it then.
- Colours of wires, glow, desk, pins and selection are read from the design tokens at run time.
- Without WebGL 2 the student sees a short message and stays able to use 2D.
- On a wide screen the view takes the height that is left, like the 2D canvas. On a phone the page
  scrolls, so the view has a height of its own.

## How it looks real

Only on `experiment/lab-3d-real`. No new package and no downloaded model, texture or font:
every shape is three.js geometry and every print is drawn on a canvas.

- **Two tiers** (`pickTier` in `pipeline.ts`). A touch device, or one with four processor cores
  or fewer, gets the plain picture ("low"): simpler shapes, no extra texture maps, one draw (parts
  that stand up from a board stay real shapes there too: the Uno's crystal, chips, regulator
  and capacitors, the relay's transistor and diode). The
  rest get the full picture ("high"). `?gfx=high` or `?gfx=low` on the link forces one.
- **The full picture is developed like a photograph.** The scene is drawn in high dynamic range,
  soft darkness is added where surfaces meet, and while nothing moves 48 pictures are averaged:
  each is lit from a different point of the lamp and seen through a different point of the lens,
  which gives soft shadows that sharpen where things touch, smooth edges and a gentle depth of
  field. Then glow, a little darkening at the corners and tone mapping. While something moves the
  student sees one sharp picture, and it refines when they stop. If moving frames take over 30 ms,
  the costliest step is dropped, twice at most.
- **The Uno's own lights are laid over the still.** "L" and TX come and go by themselves, and
  each change would start the 48 pictures over. So the scene is drawn once with them dark and
  once lit, and the difference is added on top of the average while one is on (`drawGlint` in
  `pipeline.ts`, `boardLights` in `scene.ts`). Checked with the simulator running: the picture
  between TX blinks stayed the same, byte for byte. The difference is drawn through the middle
  of the lens and then spread over the disc the lens makes of a point at that distance, so the
  light is as soft as the board round it. One softness for the whole layer: right for small
  lights that sit together and light nothing else, so the LED parts do not go through it.
- **Going close looks like a close-up photograph.** F (or a double tap) brings the camera as
  close as the part needs to fill most of the picture, down to about 4 cm however big the
  circuit is. Closer than about 26 cm the lens stops shrinking with the distance, so the part is
  sharp and the desk around it goes soft.
- **Glow is only for things that give off light.** It starts above the brightest thing a shiny
  surface can mirror from the room, so bare metal stays metal and a lit LED flares. The LED's
  epoxy itself stays under the glow, because anything much brighter washes out to pink on the
  screen: the hot spot inside is what flares.
- **Parts are built from shared pieces** (`models/common.ts`): a board with solder mask, copper,
  pads and silkscreen, pin and socket headers, chips, chip resistors, capacitors, crystals, screw
  terminals. A model that only uses shared pieces owns nothing and has nothing to free.
- **Wires are real jumpers**: a black plug 14 mm long on each pin, and a wire that leaves it
  straight, bends over under its own weight, lies on the mat and hangs over parts in its way.
- **The relay prints "10A 30VDC" and "LOW VOLTAGE ONLY"**, as the 2D drawing does, not the mains
  ratings of the real cube: Cirkit is low-voltage DC only. Its screw terminal is green, as in
  the drawing (real ones come in blue and green).
- **Jumper plugs show the terminal's locking tongue** in their little window, as real ones do.

Left out: the LCD keeps its simpler model. A richer one was written but never looked at in a
picture, so it was not committed.

## What three.js's documentation says

three.js 0.187.0, pinned. Read on 2026-12-24, 2026-12-25 and 2026-12-26.

- `PerspectiveCamera.setViewOffset(fullWidth, fullHeight, x, y, width, height)` (installed source,
  2026-12-26): renders the part of a larger picture that starts at (x, y), and sets `aspect` to
  `fullWidth / fullHeight`; `clearViewOffset()` turns it off. With the full size equal to the
  canvas it moves the whole picture left by x and up by y. The lab uses it to centre the circuit in
  the part of the screen its floating panels leave free; the refining pass, which already used
  it, now adds its own small shifts on top (`Pipeline.setShift`).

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
  - `SphereGeometry(radius, widthSegments, heightSegments, phiStart, phiLength, thetaStart,
thetaLength)` puts a vertex at `x = -r cos(phi) sin(theta)`, `y = r cos(theta)`,
    `z = r sin(theta) sin(phi)` (`src/geometries/SphereGeometry.js`), so a patch around
    `phi = π/2` faces +z: the buddy's visor. `CapsuleGeometry`'s `height` is the middle section
    only (`src/geometries/CapsuleGeometry.js`).
  - `PMREMGenerator.fromScene(scene, sigma)` returns a render target that the caller must dispose;
    the generator's own `dispose()` does not free it (`src/extras/PMREMGenerator.js`). The
    softboxes are our own small scene, made the way `RoomEnvironment` makes its lamps
    (`examples/jsm/environments/RoomEnvironment.js`).
  - `NeutralToneMapping` exists in this release (`src/constants.js`); `Scene.environmentIntensity`
    scales the room light (`src/scenes/Scene.js`).
  - `ExtrudeGeometry` adds its lids as material group 0 and its walls as group 1, and a lid's UVs
    are the shape's own x and y. It turns an outline the right way round itself, but its holes
    only when it had to turn the outline, so `common.ts` hands every outline over anticlockwise
    (`src/geometries/ExtrudeGeometry.js`). Before that fix a header's holes were see-through.
  - `TubeGeometry` puts its rings evenly along the path (`src/geometries/TubeGeometry.js`), which
    wastes them on the straight run of a wire, so a wire's tube is built by hand with rings only
    where it bends. `setDrawRange()` counts indices (`src/core/BufferGeometry.js`), which lets a
    new wire draw itself part of the way.
  - `InstancedMesh` has `setMatrixAt`, `setColorAt` and `dispose()`
    (`src/objects/InstancedMesh.js`): all the pin dots are one draw call.
  - GPU memory is freed by `dispose()` on each geometry, material and texture, then the renderer.
  - With `shadowMap.autoUpdate = false`, shadows are drawn only in a frame where
    `shadowMap.needsUpdate` is true (`src/renderers/webgl/WebGLShadowMap.js`).
  - `renderer.dispose()` does not give the WebGL context back; `forceContextLoss()` does, through
    `WEBGL_lose_context` (`src/renderers/WebGLRenderer.js`). A canvas whose context was lost cannot
    get a new one, so we call it only after the canvas has left the page.
- For the full picture (branch `experiment/lab-3d-real`, read 2026-12-25):
  - A material applies tone mapping only when drawing to the screen, not into a render target
    (`src/renderers/WebGLRenderer.js`), so every step works on linear light and `OutputPass`
    tone-maps once, with the renderer's tone mapping and exposure
    (`examples/jsm/postprocessing/OutputPass.js`).
  - A render target with `samples` above 0 is anti-aliased, and its depth texture is filled when
    it is resolved (`src/core/RenderTarget.js`, `src/renderers/webgl/WebGLTextures.js`). Its
    `depthTexture` option must be a texture or `null`: `undefined` throws.
  - `GTAOPass` given a depth texture and no normal texture works out normals from depth and does
    not draw the scene a second time. Its radius is in world units
    (`examples/jsm/postprocessing/GTAOPass.js`). The types allow its constructor five arguments,
    so the settings go through `updateGtaoMaterial`.
  - `UnrealBloomPass` lets a pixel through whole once it is over the threshold, with a step 0.01
    wide by default (`examples/jsm/postprocessing/UnrealBloomPass.js`,
    `examples/jsm/shaders/LuminosityHighPassShader.js`). We widen the step.
  - `PerspectiveCamera.setViewOffset` shifts the picture by parts of a pixel without moving the
    camera (`src/cameras/PerspectiveCamera.js`): the lens and the edge smoothing use it.
  - An additive glow whose fade is in the alpha is added in linear light in the full picture and
    shows as a flat disc with a hard rim; a fade in the colour looks the same on both tiers
    (`kit.ts`, `glow`). Seen in pictures, not in the docs.
  - A new renderer on a canvas whose context still has `UNPACK_FLIP_Y_WEBGL` set fails to make
    its empty 3D texture and warns (`src/renderers/webgl/WebGLState.js`), so a scene that leaves
    its canvas on the page resets both upload settings.
- The docs are silent on how big the lazy bundle is for our imports, so it was measured (above).
  That number is for `main`; the branch's bundle has not been measured.

## How it was checked

On 2026-12-26, the buddy's spoken hello, the 3D bubble and the shorter AI helper tab, in headless
Chrome by script with a pretend voice (pictures looked at, no page errors): the hello is said as
3D opens; with nothing touched yet it is not said, then said with the first click and the bubble
shows again; the bubble in English at 1440 by 900 and in Urdu at 1280 by 800 (no longer under
the side sheet); the tab on a wide screen and a 360 px phone. Typecheck and lint pass; the 314
unit tests pass (with a 120 s limit on a busy machine). Playwright (the two lab files, installed
Chrome) was stopped part-way by a human: of the 27 results it reached, 23 passed. Two failed
because the compile service was not reachable from the app, one checked a sentence this change
reworded (fixed, not run again), and the phone "LED only when the soil is dry" test failed once
on a loaded machine and passed on desktop. Not tried: a real voice, a real browser's own rule
about speaking before a tap.

On 2026-12-26, the wide-screen layout, in headless Chrome by script (pictures looked at, no page
errors): 1440 by 900, 1366 by 768 in Urdu, 1024 by 700 and a 360 px phone; 2D and 3D; the sheet
put away and brought back; Add a part, the checks card, Connect pins; Run with the slider moved
(the LED lit, the serial monitor filled); the whole spoken Thirsty Plant Alarm build in 3D.
Typecheck and lint pass. Not run after this change: the unit tests and Playwright (two lab tests
were changed for the badge and one added for the sheet).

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

**The branch `experiment/lab-3d-real`**, same machine and browser, development server, on
2026-12-25:

- `pnpm typecheck` and `pnpm lint` pass on the whole project, prettier on the 3D files, and
  `pnpm build` succeeds.
- Unit tests: 273 of 274 pass. The one that fails is a simulator scenario in
  `tests/unit/sim.test.ts` that takes 9 s on this laptop against a 5 s limit; nothing in
  `lib/sim` or the tests was changed on the branch.
- e2e (`lab-3d.spec.ts` and `workspace.spec.ts`, phone-360 and desktop, in the installed
  Chrome): 37 pass, 4 are skipped, 3 fail. Five of the 37 passed only when run one at a time
  (timeouts with every test in parallel on this laptop). The 3 that fail are the AI helper
  tests that start on Home: the test types the idea before Home has hydrated, the box goes
  back to empty and "Plan it with me" stays disabled. Home is not changed on the branch. (Fixed
  on `main` the same day, in `components/agents/idea-form.tsx`: the form now keeps what was
  typed before it woke up, and the 3 pass.) The other e2e files were not run.
- Every part but the LCD was looked at in pictures by the lead. All but the servo and the LCD
  were also looked at close up, on both tiers and with wires on, by the session that built them.
- Frame times in the page (they show the main thread, not the graphics card): 17 ms median at
  rest and while turning the view, on both tiers, with the starter project and with 13 parts and
  26 wires. Moving a part 40 steps with the keyboard: 17 ms median, 50 ms at the 95th percentile
  and 67 ms at worst with 13 parts.
- Opening the 3D view with 13 parts, second visit: the canvas shows after 2.3 s on the full tier
  with one task of 660 ms, and after 1.4 s on the plain tier with one of 247 ms.
- A slow phone, estimated: phone size (360 px, touch, so the plain tier) with Chrome's CPU slowed
  six times, development server, second visit. The canvas shows after 3.9 s with the starter
  project (longest task 0.7 s) and after 5.7 to 6.0 s with 13 parts (longest 0.8 to 0.9 s).
  Without the slowdown: 1.2 s. Turning the view stays at 17 ms a frame, but the graphics card
  is still this laptop's. Of that start-up, building the part models is 0.3 s for the starter
  project and 0.7 s for 13 parts; the Uno is 0.25 s of it, 0.08 s more than before its standing
  parts became real shapes on the plain tier.
- The robot buddy, by script with a pretend microphone and voice, looked at frame by frame: it
  flies in and waves; carries a part and lays a wire for voice commands; builds the whole
  recorded Thirsty Plant Alarm (4 parts, 10 wires) with a bubble for each reason; scans during
  the test; is sorry at the failed test, takes the wrong wire off, lays the right one, and
  celebrates the pass; a tap on it starts the microphone and leaves the camera alone. Also seen:
  a circuit built behind 2D is complete when 3D opens, 8 things at once land together, the
  less-motion setting puts everything in place with no movement, the Urdu bubble, and 360 px.
  After each of these the page asks for no more pictures (0 animation frames a second).
- `tests/unit/assembly.test.ts`: the build queue (hidden until carried, order, hurry, finishing
  at once, forgetting what went away).
- Not checked for the buddy: a real voice driving the mouth, a real phone, a Playwright test, a
  student dragging a part while the buddy is carrying it.
- Not checked: a real phone, a graphics card weaker than this laptop's, browsers other than
  Chrome.

## What Arduino's documentation says

Read on 2026-12-25 on docs.arduino.cc, with the pages opened in a browser (a plain fetch gets
them empty):

- "There is a built-in LED driven by digital pin 13." (retired boards, Uno Rev3 with long pins:
  the same board design). The Blink example shows "an UNO board that has D13 as the LED_BUILTIN
  value" and says writing LOW "turns the LED off". The Uno Rev3 pinout PDF labels D13
  `LED_BUILTIN`. So the 3D board's "L" light follows pin 13.
- "The RX and TX LEDs on the board will flash when data is being transmitted via the
  USB-to-serial chip and USB connection to the computer (but not for serial communication on
  pins 0 and 1)." (same retired-board page).
- The USB chip's firmware says which light is which (github.com/arduino/ArduinoCore-avr,
  `firmwares/atmegaxxu2/arduino-usbserial/Arduino-usbserial.c` and its `makefile`, read on
  2026-12-25). Bytes that came from the main chip and go on to the computer: `LEDs_TurnOnLEDs(LEDMASK_TX)`.
  Bytes from the computer to the main chip: `LEDs_TurnOnLEDs(LEDMASK_RX)`. Each light is put out
  by a countdown that starts at `TX_RX_LED_PULSE_MS=3` and steps once each time the chip's flush
  timer runs out, so it stays lit a few milliseconds after the last byte.
- So the 3D board's TX blinks when the program prints, and RX stays dark (the lab has no way to
  type to the board). One blink is shown for 50 ms, longer than the real few milliseconds, so a
  60 Hz screen does not miss a short line. The simulator reports printed text every 33 ms, not
  byte by byte, so the blink starts up to that much late.
- The documentation and the firmware do not give the colour of the TX and RX lights. They are
  drawn the same amber as L.

## What MDN says about the browser features the early loading uses

Read on 2026-12-25 on developer.mozilla.org.

- `NetworkInformation.saveData` "returns `true` if the user has set a reduced data usage option
  on the user agent". `effectiveType` is "a string that is either `slow-2g`, `2g`, `3g`, or
  `4g`". `navigator.connection` is "Limited availability": the code looks for it and loads early
  when it is missing.
- `requestIdleCallback(callback, options)`: "Currently only one property is defined: `timeout`",
  and "a `timeout` option is strongly recommended for required work". Also "Limited
  availability": without it the code waits 1.5 s on a timer.
- The pages' browser tables did not come through, so which browsers lack each one is not
  recorded here.

## The packages

`three` 0.187.0 and `@types/three` 0.187.0 (types only), both pinned. Checked on 2026-12-24:
official repositories, npm registry only, no install hooks, and 0.187.0 was two months old (the
three-day-old 0.188.0 was skipped). `@types/three` pulls in six small type and helper packages
that never reach the browser.
