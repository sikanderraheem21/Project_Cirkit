# The arena: a sumo ring and a drone

On `main` since 2026-12-26, when a human said to ship it (before that, on the branch
`experiment/drone-sumo`). Built on 2026-12-25 after the presentation feedback "scale this". It
is a demo: the front is complete, the physics is a toy.

## Built in the lab, part by part

This is the main way in. "Build it with the AI" on `/arena` (or a robot or drone idea typed into
an idea box; from Home the plan page comes first) opens the lab at `/workspace/new?idea=…`, and the machine is assembled there the way
the Thirsty Plant Alarm is: a plan card, then each part lands on the bench with one reason, then
each wire, then the program. Nothing is ready-made.

- **Sumo robot**: 7 parts (L298N motor driver, two TT gear motors, a 4 × AA pack, an HC-SR04, two
  TCRT5000 line sensors) and 24 wires. **Drone**: 10 parts (a four-switch transistor board, four
  small motors, a one-cell LiPo, an MPU-6050, an HC-SR04, two joysticks) and 31 wires.
- **The test is the arena, inside the lab.** The ring or the air takes the place of the circuit,
  and the machine is driven through the wiring read from the bench (`lib/arena/wiring.ts`): a
  motor with its two wires swapped turns backwards, a board with no battery does nothing, a
  signal wire on the wrong pin is never heard. The result is judged by code from the last
  picture (`judgeRing` in `lib/arena/builds.ts`): still in the ring and won, or in the air and level.
- **The AI makes one honest mistake in each build**, the test shows it, and the fix is a wire, not
  code. Sumo: the left motor's two wires are the wrong way round on the driver, so "spin to look"
  becomes "drive backwards" and the robot leaves the ring. Drone: the back-left motor's signal
  wire is on pin 12 while the program drives pin 11 (and pin 12 has no `~`), so that propeller
  never turns and the drone tips over. The student picks "AI, find and fix it" or looks themselves.
- After the build, the lab's Run button says "Into the ring" (a full match against Bulldozer) or
  "Take off" (a free flight with the on-screen sticks). Guide me mode lists the same steps as
  hints for a student who wants to wire it alone.
- The helper is recorded (`fixtures/demo/agent-run/sumo-robot.*.json`, `drone.*.json`), as the
  plant alarm's is. `lib/agents/orchestrator.ts` picks the build from the idea's words. The test
  stage of these builds runs in the browser (`ringTest` in `lib/agents/run-store.ts`), because
  that is where the arena is; the server refuses to "pass" them on pins.

## Ready-made, from Home

Added on 2026-12-26. Home's "Ready-made projects" button opens `/projects`: three cards, numbered
1 to 3 (Thirsty Plant Alarm, Sumo Robot, Drone). A card opens the lab at `/workspace/sumo-robot`
or `/workspace/drone` with every part and wire in place and the program written, like a starter
project. Run says "Into the ring" or "Take off", and the round or the flight takes the bench's
place.

- The two circuits are `data/builds/sumo-robot.json` and `drone.json`: each recorded build played
  to its end, with its wiring mistake fixed. `lib/arena/ready.ts` checks them with Zod when the
  lab page loads. A unit test (`agent-loop.test.ts`) compares each with its recorded build, so a
  change to one without the other fails.
- They are not starter projects (`data/projects`): they have no pin tests, no impact tag and no
  entry in the database seed.
- Checked on 2026-12-26 in headless Chrome at 1440 by 900 (pictures looked at, no page errors):
  the chooser; the robot opens with 7 parts and 24 wires and wins its match 2 to 0; the drone
  opens with 10 parts and 31 wires, takes off and holds 50 cm level; the buddy explains each of
  the three projects aloud as 3D opens. Typecheck and lint pass and the 347 unit tests pass. Not
  run: the browser tests, a production build, the lab on a phone or in Urdu.

## The practice pages

`/arena/sumo` and `/arena/drone` are the same machines ready-wired, for working on the program alone.

- The student's **real compiled Arduino program** runs on a simulated Uno (the same `avr8js` chip
  as the lab) and drives the machine in a small physics world. One millisecond of chip, one
  millisecond of world, and again.
- **Sumo ring**: two robots, each on its own simulated Uno. The student's program fights a rival
  program (Bulldozer is easy, Ninja is hard). First to two points wins. The robot has two motors,
  two line sensors under the front and an ultrasonic sensor for eyes.
- **Drone**: four motors, an MPU-6050 motion sensor on the I2C pins, an ultrasonic height sensor
  and a remote control (four voltages on A0 to A3). Arrow keys or the on-screen stick lean it,
  W and S change the height, A and D turn it. A slider sets the wind and a button sends a gust.
- **AI helper** (recorded, and labelled so): it watches a run with the student, says what really
  happened (the score, the crash time), and offers a fix with its reason and a short list of
  changes. The student says yes or no, and Undo gives their own program back. Sumo has two
  lessons (edge sensors, then eyes); the drone has one (push back more gently, and calm the swing).
- On these two pages the wiring is fixed and shown as a list of pins: they teach code. Wiring is
  taught by the lab build above.

The drone stays on the screen on purpose: spinning blades and a lithium battery are not for a
first build, and Pakistan restricted outdoor quadcopter flying in 2026 (Dawn, 27 Feb 2026; we did
not find the legal text). The sumo robot runs on four AA cells, so it is the one to build for real.

## Where the code is

| What                                             | Where                                                     |
| ------------------------------------------------ | --------------------------------------------------------- |
| Pages                                            | `app/[locale]/arena/`, `app/[locale]/arena/[machine]/`    |
| Screen: view, scoreboard, controls, helper, code | `components/arena/`                                       |
| Worlds: `sumo.ts`, `drone.ts`                    | `lib/arena/`                                              |
| Chip and world in step: `runner.ts`, `worker.ts` | `lib/arena/`                                              |
| The helper's verdicts (no AI): `coach.ts`        | `lib/arena/`                                              |
| Page state: `store.ts`; machines: `machines.ts`  | `lib/arena/`                                              |
| Wiring read from the bench: `wiring.ts`          | `lib/arena/`                                              |
| Lab builds and their tests: `builds.ts`          | `lib/arena/`                                              |
| The arena inside the lab: `lab-ring.tsx`         | `components/arena/`, used by `components/workspace/`      |
| The recorded builds                              | `fixtures/demo/agent-run/sumo-robot.*`, `drone.*`         |
| The nine new parts                               | `data/parts/`, `public/parts/`, `lib/canvas/layouts.json` |
| 3D models and scene                              | `lib/canvas3d/arena/`                                     |
| Sensors on the chip: MPU-6050, HC-SR04           | `lib/sim/devices/`, bus in `lib/sim/i2c.ts`               |
| Programs (students' steps and rivals)            | `data/sketches/arena-*.json`, `lib/arena/programs.ts`     |
| Their precompiled copies                         | `fixtures/hex/arena-*.hex`                                |
| Strings                                          | `arena` in `messages/en.json` and `messages/ur.json`      |
| Tests                                            | `tests/unit/arena.test.ts`, `agent-loop.test.ts`          |

`lib/sim/core.ts` gained, without changing what was there: `attachI2c`, `onPinChange`, `after`
(a callback after so many microseconds of chip time) and `pwm` (exact duty from the last whole
period). `Stage.frame` takes an optional height for the shadow, and the three small functions the
lab's 3D view used to read the page (`readTheme`, `readQuality`, `hasWebGL`) moved to
`lib/canvas3d/theme.ts` so the arena uses the same ones.

## Running it

- The seven programs are precompiled, so the arena runs with no compile service.
- A program the student has **changed** needs the compile service. In development, when
  `COMPILER_URL` is not set, the app tries `http://127.0.0.1:3300` (`lib/compile/compile.ts`).
  On a Mac without arduino-cli, build and start the project's own image:
  `docker build -t cirkit-compiler services/compiler` and
  `docker run -d --name cirkit-compiler -p 127.0.0.1:3300:3300 cirkit-compiler`.
- After changing a program in `data/sketches/arena-*.json`, run `pnpm hex:fixtures` (it needs
  arduino-cli; inside the image: `docker run --rm --network none -v "$PWD":/work -w /work
cirkit-compiler node scripts/build-hex-fixtures.mjs`). A unit test fails if a fixture is missing.

## Measured (2026-12-25, Intel Core i9 MacBook, Chrome)

- One simulated Uno runs at 1.6 to 1.76 times real time in Node. The drone flies at real time.
- A sumo match (two chips in one worker) runs at 65 to 70% of real time. The screen says
  "Slow motion" with the number when it is under 90%.
- With the fixed seed a match plays out the same way every time. Against Bulldozer: first try
  loses 0–2 (drives off the ring, 12 s of match), the edge-sensor step loses 0–2 (pushed out,
  40 s), the eyes step wins 2–0 (13 s). Against Ninja: 0–2, 1–2 and 2–0. In Chrome the whole
  helper story (watch, fix, fix, win) took about 15 s, 50 s and 17 s of waiting.
- The first-try drone flips 3.5 to 3.8 s after take-off. The tuned one holds 50 cm with 0° lean,
  comes back level after the arrow keys and after a gust.

- Lab build, sumo: the test is one round (first point, robots side by side). With the swapped
  wires the robot is out after 6.3 s of match; fixed, it wins in 7.3 s.
- Lab build, drone: the test flight is 7 s. With the wire on pin 12 the drone is on its back
  0.6 s after take-off, and the test ends 2 s later. Fixed, it is level at 50 cm from 3.5 s on.
- In Chrome, from "Build it together" to the first failed test took 20 s for the drone (10 parts,
  31 wires, the flight), on a laptop and at 360 px.

## What the vendors' documentation says

Each line is a fact the code relies on, with where it was read. All read on 2026-12-25.

**avr8js 0.21.1** (installed source, `node_modules/avr8js/dist/esm`)

- `AVRTWI` is an I2C master only. It calls its `eventHandler` for start, stop, connect, write and
  read, and waits for the matching `complete…` call. With the default handler every address
  answers "nobody here". A transfer takes no chip time unless the handler waits.
- `cpu.addClockEvent(callback, cycles)` runs a callback after that many CPU cycles.
- `AVRIOPort.addListener` gets the new and old port value on every change; hardware PWM edges
  arrive there. `analogWrite(0)` and `analogWrite(255)` make no edges (the pin is just low or high).
- Timer input capture is not implemented (avr8js issue 125). `pulseIn`, which the programs use,
  does not need it.

**MPU-6050** (InvenSense register map RM-MPU-6000A rev 4.2; the PDF could not be opened, so the
facts come from two copies of it in code: i2cdevlib `MPU6050.h` and Adafruit's MPU6050 library)

- Address 0x68. `WHO_AM_I` (0x75) reads 0x68. `PWR_MGMT_1` (0x6B) starts at 0x40: asleep.
- 14 bytes from 0x3B, high byte first: acceleration x, y, z, temperature, turning x, y, z.
- Default scales: 16384 counts per g and 131 counts per degree a second.

**HC-SR04** (the common data sheet, as quoted in Arduino's Ping example; the sheet itself was not opened)

- A trigger pulse of at least 10 µs. The echo pulse lasts as long as the sound's trip there and
  back: centimetres = microseconds / 58. Range 2 cm to 4 m.

**Unified Sumo Robot Rules** (RoboGames, robogames.net/rules/all-sumo.php), mini class

- Robots up to 10 × 10 cm and 500 g. A ring 77 cm across with a 2.5 cm white border. First to two
  points. The rules say a 5 s start delay; the arena counts 3 s.

**L298N motor driver module** (HowToMechatronics, "Arduino DC Motor Control Tutorial – L298N";
Components101, "L298N Motor Driver Module". ST's own data sheet PDF could not be read as text.)

- IN1 and IN2 at different levels turn motor A one way or the other; the same level stops it. A
  PWM signal on ENA sets the speed (with the enable jumper removed). IN3, IN4 and ENB do the same
  for motor B. Pins: 12V, 5V, GND, ENA, IN1 to IN4, ENB, OUT1 to OUT4. Logic at 5 V.
- Motor supply 5 to 35 V, about 2 V lost in the chip, 2 A peak a channel. The 5V terminal is an
  output while the regulator jumper is on (supply up to 12 V). Our build takes the jumper off and
  feeds 5V from the Uno; neither page says what the regulator gives at 6 V, so that is our choice,
  not a documented one.

**TCRT5000** (Vishay data sheet 83760; Components101 for the module)

- A reflective sensor with a phototransistor output; best at 2.5 mm, works from 0.2 to 15 mm.
  Module supply 5 V. Which level the module's AO gives over white and over black is in none of
  the pages read: the programs treat a low reading as white.

**TT gear motor** (Adafruit product 3777) and **4 × AA holder** (Adafruit 830)

- 3 to 6 V, 1:48 gears; 160 mA and 250 RPM with no load at 6 V; 1.1 to 1.5 A stalled.
- Four alkaline cells: 6 V nominal (6.4 V fresh, 4 V flat).

**MPU-6050 GY-521 board** (Components101): supply 3 to 5 V; pins Vcc, Ground, SCL, SDA, XDA, XCL,
AD0, INT. That SDA is A4 and SCL is A5 on an Uno is from Arduino's Wire reference, not this page.

**One-cell LiPo** (Adafruit 1578): 3.7 V nominal, 4.2 V full, 3.0 V cut-off.

**Joystick KY-023** (Components101; arduinogetstarted.com): 5 V; pins GND, +5V, VRx, VRy, SW; two
10 kΩ pots giving 0 to 5 V, so `analogRead` 0 to 1023. The centre value is not stated.

**Not found**: a data sheet for the small coreless drone motor, and one for a four-channel
transistor (MOSFET) board; the pages tried gave 404. Their pins and voltages in `data/parts/` are
ours. For the transistor itself: IRLB8721 (Adafruit 355) is a logic-level N-MOSFET, 30 V, gate
threshold under 2.5 V, so an Uno pin can switch it.

**three.js 0.187.0** (installed source): see the notes at the top of `lib/canvas3d/arena/scene.ts`.

## Known limits

- Toy physics, tuned by eye. The drone has more air drag than a real one so a first-time pilot
  can keep it over the mat. No number here predicts a real machine.
- The helper is recorded: its fixes are our own tested programs, chosen by what the student's
  program lacks. A live agent that reads the run and writes its own fix is not built.
- The safety checker knows nothing about batteries or motors yet: a battery joined to the Uno's
  5V, or a motor wired straight to a pin, is not flagged. It must be before either is built for real.
- The drone's joysticks are wired to the Uno, so the remote is on a cable. A real one uses radio.
- New parts have no 3D model: the lab's 3D view shows them as their drawing on a thin board.
- While a ring or flight test runs, the helper's line still says "Testing it in the simulator".
- The student's arena program is not saved: a reload starts from the first try.
- Sumo runs in slow motion (two chips, one worker). One worker per chip would fix it.
- The Urdu text was written by the build session and has not been read by a native speaker.
- On phones the header has no room for the Arena link at 360 px; Home's footer links to it.
- No Playwright test yet. It was checked by hand in headless Chrome at 1440 px and 360 px (the
  sumo build at 1440 px only; the Urdu builds only as far as the plan card).

## What we may and may not claim

Others have joined an Arduino emulator to physics in a browser (Dawson College's `p4-robotsim`),
run real flight firmware in a browser (ArduPilot built to WebAssembly), and had AI agents test
firmware in a simulator (EmbedGym, Wokwi's MCP server). Do not say "first" about any of those.
What we did not find anywhere: a free, browser-only tool where a school student's own Arduino
program fights another program in a sumo ring, or flies a drone. Say "as far as we could find",
and check again before it goes on a slide.
