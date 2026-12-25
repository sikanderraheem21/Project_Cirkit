# Cirkit: Project Brief for Claude Code

You are helping a small student team build **Cirkit**, a free, not-for-profit electronics learning platform, for a hackathon (HackX / SPADES, connected to the Global Shapers Community). Read this whole brief before writing code. Start by proposing a plan for Milestone 0 and 1 (see "Build order") and wait for our go-ahead before scaffolding.

> The scope we submitted for the hackathon is [scope.md](scope.md). [requirements.md](requirements.md) tracks each requirement's milestone and status, and lists the few places where the report and this brief differ.

---

## 1. Product summary

Cirkit helps young people turn their own ideas into working electronics projects. A student describes an idea in plain words ("an alarm that tells us when the water tank is full"). Cirkit guides them through:

**Plan → Learn the parts → Wire → Code → Simulate → Build for real**

A team of AI agents plans the project, picks parts, drafts the wiring and code, **tests the design in a simulator, finds and fixes bugs**, and checks safety. The student approves every step. When the AI is unsure, or the question is about safety, it hands the question to a verified **volunteer mentor**.

Mission line: _"Education is a right, not a privilege. So is learning to build."_

### Who it is for

- **Primary users:** secondary school students in government and low-fee schools, in rural and low-income communities, with a focus on girls. Many share a phone or have no device or internet.
- **Supporting users:**
  - **Teachers and local facilitators:** run group sessions, track progress, approve real-world builds. Not electronics experts.
  - **Volunteer mentors:** engineers, university students and hobbyists who teach for free.
  - **Donors:** people and organisations giving used, working components (Parts Bank).
  - **Admins:** moderate content, verify mentors, manage the parts library.

### Barriers we remove (drives every product decision)

| Barrier                 | Cirkit answer                                                       |
| ----------------------- | ------------------------------------------------------------------- |
| No lab                  | Free virtual lab with an in-browser simulator                       |
| No components           | Shared class kits + Parts Bank of donated parts                     |
| No specialist teacher   | AI agents + volunteer mentors + teacher dashboard                   |
| English-only material   | English and Urdu (RTL), simple words                                |
| No device / no internet | Works on low-end phones, offline-first PWA, later "Cirkit in a Box" |

### How we'll be judged (keep these in mind)

1. **Human-centred:** addresses a clear societal need
2. **Innovative:** uses **agentic AI** in a novel way (our hook: agents that test and fix their own circuit in a simulator before a student spends money)
3. **Actionable:** credible path to implementation
4. **Scalable:** can serve more communities and cities
5. **Responsible by design:** safeguards and human oversight
6. **Impact-oriented:** meaningful, measurable impact

---

## 2. Scope

### Hackathon MVP (build this first)

- One board: **Arduino Uno**
- About **15 components** in a verified parts library
- **5 starter projects** based on local problems
- The **full agent loop working end to end on one project** (Thirsty Plant Alarm), including a visible bug → fix → re-test → approve moment
- Student, teacher and mentor roles, with the mentor hand-off shown working
- English + Urdu UI toggle (Urdu content can be partial for the MVP)
- A **demo mode** that works without internet (see section 9)

### Later (design the data model and code so these fit, but don't build yet)

- Parts Bank (donate, browse, request kits, matching agent)
- "Cirkit in a Box" offline deployment on a Raspberry Pi with sync
- Live group mentor sessions
- 3D breadboard view (optional toggle, 2D stays default). Built early, with plain three.js: see [lab-3d.md](lab-3d.md)
- More boards (ESP32), more languages, impact reports

---

## 3. Tech stack

Prefer lightweight choices: the app must run on low-end Android phones and on a Raspberry Pi.

| Area          | Choice                                                                              | Notes                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Framework     | **Next.js (App Router) + TypeScript (strict)**                                      | One codebase for the cloud and the box                                                                   |
| Styling       | **Tailwind CSS** with design tokens from section 6                                  | Define tokens in `tailwind.config.ts` and CSS variables                                                  |
| UI primitives | Radix UI (or shadcn/ui built on Radix)                                              | Accessible tabs, dialogs, toggles                                                                        |
| Icons         | **lucide-react**                                                                    | Never emoji as icons                                                                                     |
| State         | Zustand                                                                             | Circuit editor and simulator state                                                                       |
| Validation    | Zod                                                                                 | Every API input and every LLM output                                                                     |
| Database      | **Prisma + SQLite** for MVP and the box; PostgreSQL for the cloud later             | Same Prisma schema                                                                                       |
| Auth          | Auth.js (NextAuth): email/phone + password, Google                                  | Role-based access                                                                                        |
| i18n          | next-intl                                                                           | `en` and `ur`; Urdu is RTL, font Noto Nastaliq Urdu                                                      |
| Code editor   | **CodeMirror 6**                                                                    | Lighter than Monaco on low-end phones                                                                    |
| Simulator     | **avr8js** (runs the compiled Arduino program) + **@wokwi/elements** (visual parts) | Run avr8js in a **Web Worker** in the browser; also runnable headless in Node for the Test Agent         |
| Compiler      | **arduino-cli** in a Docker container behind `/api/compile`                         | `arduino-cli compile --fqbn arduino:avr:uno`; returns `.hex`; cache by code hash                         |
| AI            | **Anthropic Claude API with tool use**                                              | Model IDs in env vars (e.g. `claude-sonnet-5-6` for planning/design, `claude-haiku-5-5` for tutor hints) |
| Offline       | PWA with Serwist (or next-pwa)                                                      | Cache app shell, parts library, lessons, starter projects                                                |
| Testing       | Vitest (unit), Playwright (e2e)                                                     |                                                                                                          |
| Deployment    | Docker Compose (app + compiler); Vercel/Fly/Render for the cloud demo               |                                                                                                          |

Check licences of avr8js and @wokwi/elements before shipping and note them in the README.

---

## 4. Architecture

```
┌──────────────────────── Browser / PWA (phone, tablet, laptop) ────────────────────────┐
│  Next.js UI (React)                                                                    │
│   ├─ Pages: Sign in, Home, Plan, Library, Component, Workspace, Mentor, Teacher, Impact│
│   ├─ Circuit editor (SVG + @wokwi/elements, Zustand store, netlist JSON)              │
│   ├─ Code editor (CodeMirror 6)                                                        │
│   ├─ Simulator Web Worker (avr8js: runs .hex, pin/ADC bridge to parts)                │
│   └─ Service worker (offline cache, background sync queue)                             │
└───────────────▲──────────────────────────────────────────────────────────────────────┘
                │ HTTPS / local Wi-Fi (box)
┌───────────────┴──────────────── Next.js server (route handlers) ───────────────────────┐
│  /api/auth        Auth.js, roles, guardian consent                                      │
│  /api/projects    CRUD, stages, circuit + code versions                                 │
│  /api/agents      Agent orchestrator (runs, steps, approvals, streaming via SSE)        │
│  /api/compile  →  Compiler service (arduino-cli in Docker, hex cache)                   │
│  /api/simulate    Headless avr8js runner for Test Agent scenarios                       │
│  /api/safety      Deterministic circuit rule checker (no LLM)                           │
│  /api/parts       Verified parts library                                                │
│  /api/mentor      Escalations, answers, reviews, AI-answer ratings                      │
│  /api/classroom   Teacher dashboard, build approvals, kits                              │
│  /api/moderation  Contact-detail redaction, reports/flags                               │
│  /api/sync        (later) Box ⇄ cloud sync                                              │
└───────▲────────────────────────▲──────────────────────────▲────────────────────────────┘
        │                        │                          │
   Prisma DB              Claude API (tool use)      arduino-cli container
  (SQLite / Postgres)     only from the server        (no network needed)
```

### Cirkit in a Box (later, but keep it possible)

Same Docker Compose stack on a Raspberry Pi: app + compiler + SQLite, served over the box's own Wi-Fi hotspot. Without internet, the simulator, lessons, parts library and **pre-generated, pre-tested project plans** all work. When online, a sync worker uploads projects, questions and metrics, and downloads mentor answers, new projects and agent-generated plans. So: use UUIDs for all IDs, `createdAt`/`updatedAt` on every row, soft deletes, and an outbox table for changes made offline.

### Key rules

- **The Claude API key never reaches the browser.** All LLM calls go through the server.
- **Deterministic code does safety checks.** The LLM can explain safety but is never the only check.
- **LLM outputs are validated with Zod** against strict schemas; invalid output means retry, then fail gracefully.
- **No student personal data in prompts.** Send circuit, code, project text and age band only.

---

## 5. The AI agent system (the core feature)

### Agents

| Agent                | Job                                                                                                                        | Tools it can call                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| **Planner**          | Turn the idea into 2–4 clear requirements, at the student's level; reject unsafe ideas politely                            | `search_starter_projects`                             |
| **Parts**            | Choose parts **only from the verified library**; prefer cheap, local, donated or salvageable parts                         | `search_parts`, `get_part`                            |
| **Design**           | Draft the circuit netlist and the Arduino code                                                                             | `get_part` (pin data), `create_circuit`, `write_code` |
| **Test**             | Compile, run test scenarios in the simulator, read results, diagnose failures, propose a fix, re-test (max 3 fix attempts) | `compile_code`, `run_simulation`, `diff_circuit`      |
| **Safety**           | Run the deterministic checker, explain results in simple words, block unsafe designs                                       | `check_circuit_safety`                                |
| **Tutor**            | Explain steps in simple English or Urdu; in **Guide me** mode give hints only, never the full answer                       | `get_part`, `get_project_state`                       |
| **Escalation**       | Decide when to hand over to a human mentor and package context                                                             | `create_escalation`                                   |
| **Matching** (later) | Match Parts Bank donations to hub needs; suggest substitutes and trigger a re-test                                         | `search_inventory`, `suggest_substitute`              |

### Orchestration loop (Build with me mode)

```
idea → Planner → [student approves] → Parts → [approve] → Design → [approve]
     → Test: compile → run scenarios → pass? ──no──► diagnose → fix → re-test (≤3)
                                         │
                                        yes
     → Safety check (deterministic) → [student approves fix/result]
     → Teacher approval before "Build for real"
```

- Every agent action is stored as an `AgentStep` (agent, action, input summary, output, status, timestamps, who approved). The Workspace shows this as an **activity log**.
- **Approval gates:** the run pauses at each gate until the student clicks Approve. Real-world builds also need teacher approval.
- **Guide me mode:** the student places parts and wires; the Design agent does not auto-wire. Test and Safety agents still run on the student's circuit and the Tutor gives hints.
- **Escalate to a mentor when:** any safety-related question; the agent's confidence is low; real-world behaviour differs from the simulation; the student asks for a human; 3 failed fix attempts.
- Stream progress to the UI with Server-Sent Events.
- Agents **never** buy anything, message anyone outside the platform, or use unverified parts.

### Test scenarios (example for Thirsty Plant Alarm)

```json
[
  {
    "name": "Wet soil",
    "inputs": { "A0": 350 },
    "runMs": 3000,
    "expect": { "D8": "LOW", "D9": "silent" }
  },
  {
    "name": "Dry soil",
    "inputs": { "A0": 600 },
    "runMs": 3000,
    "expect": { "D8": "HIGH", "D9": "tone" }
  }
]
```

The headless runner loads the `.hex` into avr8js, injects ADC values, records pin states and serial output, and returns a structured result the Test agent can reason about.

### Deterministic safety checker (`/lib/safety`)

Rules for the MVP (all from part data in the library, not from the LLM):

- Supply must be **low voltage DC** (USB 5 V or batteries ≤ 9 V). Anything mains (220 V AC) → **block**.
- Every LED has a series resistor; estimated current per pin ≤ **20 mA** (warn above, block above 40 mA).
- No direct short between 5V/VIN and GND.
- Analog sensors on analog pins (A0–A5).
- Parts used outside their rated voltage → block.
- Motors and relays need a driver/module, not a direct pin.
  Return `{ status: "pass" | "warn" | "block", issues: [{ rule, message, componentIds }] }`.

### Demo bug (scripted, for the pitch)

In demo mode, the Design agent's first draft puts the LED wire on **D7** while the code uses **D8**. The Test agent's "Dry soil" scenario fails, it diagnoses the mismatch, moves the wire to D8, re-tests and both scenarios pass. The UI then shows **"Approve the fix?"**

---

## 6. UI design system

Look and feel: a clean "lab bench" style. Warm off-white paper, near-black ink, **one electric-lime accent**. The workspace is dark for focus. No gradients, no emoji, no glossy "AI" effects. It must look good and stay fast on a cheap phone.

### Colours

**Light UI**

| Token                     | Hex                 | Use                                                                                     |
| ------------------------- | ------------------- | --------------------------------------------------------------------------------------- |
| `ink`                     | `#15181B`           | Primary text, primary buttons, dark cards                                               |
| `paper`                   | `#F3F4F1`           | Page background                                                                         |
| `surface`                 | `#FFFFFF`           | Cards, inputs                                                                           |
| `line`                    | `#DADDD8`           | Borders                                                                                 |
| `line-soft`               | `#E6E8E4`           | Table rows, dividers                                                                    |
| `border-input`            | `#C9CDC7`           | Input and chip borders                                                                  |
| `muted`                   | `#50565C`           | Secondary text (passes AA on white)                                                     |
| `lime`                    | `#C8F04A`           | Accent **fills only** (buttons, badges, progress, hard shadow). Never as text on white. |
| `lime-tint`               | `#EEF8D4`           | Selected states, success backgrounds                                                    |
| `copper`                  | `#B8430A`           | Accent text: eyebrows, "Learn it" links                                                 |
| `info-fg / info-bg`       | `#1D4F91 / #E3F0FF` | Info chips                                                                              |
| `warn-fg / warn-bg`       | `#8A3208 / #FDE7D9` | Warnings, safety                                                                        |
| `success-fg / success-bg` | `#3E5A06 / #EEF8D4` | Passed, approved                                                                        |
| `focus`                   | `#2563EB`           | Focus ring (2px, 2px offset)                                                            |

**Dark workspace**

| Token                                          | Hex                                                       |
| ---------------------------------------------- | --------------------------------------------------------- |
| `ws-bg`                                        | `#0C0F0D`                                                 |
| `ws-panel`                                     | `#111412`                                                 |
| `ws-panel-2`                                   | `#1A1F1C`                                                 |
| `ws-line`                                      | `#2C332F`                                                 |
| `ws-text`                                      | `#E8ECE9`                                                 |
| `ws-muted`                                     | `#9AA49E`                                                 |
| Code: keyword / function / number / comment    | `#5AA9FF` / `#C8F04A` / `#F08A4B` / `#8A958F`             |
| Wires: signal / power / data / analog / ground | `#C8F04A` / `#F08A4B` / `#5AA9FF` / `#B794F6` / `#7E8A83` |
| LED on / off                                   | `#FF6B57` / `#5A2A24`                                     |

### Typography (Google Fonts)

- **Space Grotesk** 600: headings (H1 44–56 px, tracking -0.02em; H2 22–30 px)
- **Inter** 400/500/600: body (15–18 px, line-height 1.5)
- **JetBrains Mono** 400/500: eyebrows (12–13 px, UPPERCASE, letter-spacing 0.06em), pin labels, code, serial monitor
- **Noto Nastaliq Urdu**: all Urdu text; add `dir="rtl"` and extra line-height

### Components and patterns

- Radius: 8 px (inputs, small buttons), 10 px (buttons), 14–16 px (cards); pills 999 px.
- **Signature card:** 2 px `ink` border + hard shadow `6px 6px 0 #C8F04A`. Use only for the one most important card on a screen (idea prompt, "Try it live", "Ready to build" approval).
- **Primary button:** `ink` background, white text, lime arrow icon. **Accent button:** `lime` background, `ink` text. **Secondary:** 1 px `ink` outline.
- Touch targets **≥ 44 px**. Real `<button>`, `<a>`, `<label>` everywhere.
- Status chips: small pills with the info / warn / success colour pairs.
- Use the [Cirkit brand system](brand.md) for the connected ck mark, custom wordmark and motion.
- **Accessibility:** WCAG 2.1 AA contrast, keyboard navigable, `aria-label` on icon buttons, `prefers-reduced-motion` respected.
- **Performance budget:** first load JS for student pages ≤ 200 KB gzipped where possible; lazy-load the simulator, editor and any 3D.

---

## 7. Screens

Build in this order of importance. All pages fluid and usable at 360 px wide.

1. **Sign in:** left dark panel (mission line, "No lab? No problem. Every student can build.", promises: free forever, works offline, English & اردو, no ads). Right: English/اردو toggle, role picker (**Student / Teacher / Volunteer**), Google + email-or-phone sign-in. Students under 18 see the guardian-approval note. Role decides where sign-in lands.
2. **Home (student):** "What do you want to build?" idea box (signature card) with experience and budget selects and a "Plan my project" button; example idea chips (water tank alarm, solar battery meter, night light from an old charger, a doorbell grandma can see); "Continue where you left off" with a 6-step progress bar; **"Solve a problem in your community"** cards (Water Tank Overflow Alarm, Rain and Street Flood Alert, Solar Battery Meter) with impact tags; crash course card; "Stuck? Ask a real engineer" card.
3. **Project plan:** title, the student's idea in quotes, chips (level, time, part count, board, no soldering, "Safety check passed: 5 V only"); "How it works" Sense → Decide → Alert diagram; parts table (part, its job, qty, known/new with "Learn it" links); roadmap stepper; "Tweak the plan" box that asks the Planner agent.
4. **Component library:** search, category filter chips (All, Boards, Sensors, Inputs, Outputs, Motors, Displays, Passives), responsive grid of part cards with simple line illustrations, "In your project" badge.
5. **Component page:** tabs Overview / Pinout / Code example; beginner mistakes list; **"Try it live"** panel with a slider that changes the simulated reading and status chip; "Got it, next part".
6. **Workspace (dark, the core screen):**
   - Top bar: project name, step nav (Plan, Learn, Wire · Code · Simulate, Build for real), Share, **Run simulation / Stop**.
   - Left: parts on board + "Add a part" + live **circuit check** list.
   - Centre: breadboard canvas (drag parts, click pin to wire), below it "Fake the real world" input sliders and the **serial monitor**.
   - Right panel tabs: **AI agents** (Guide me / Build with me toggle, activity log, approval card, note that agents only use verified parts and log everything), **Code** (CodeMirror, "Explain this code"), **Ask a mentor** (thread showing Tutor answer → "Handed to a mentor" → verified mentor reply; contact details hidden; report link).
7. **Volunteer sign-up:** benefits, safeguarding rules, 4-step progress (Profile → Verify ID → Safeguarding course → First review), skills and language chips, ways to help (review projects, answer questions, host group classes, write/translate lessons, school workshops, girls-only groups), time available, code of conduct agreement.
8. **Mentor dashboard:** trust level progress, stats (students helped, verified hours, projects fixed, reply time), **"Handed over by the AI"** queue with the reason for each escalation and attached context, "Check an AI answer" (Correct / Needs a fix), projects to review, safeguarding reminder.
9. **Teacher classroom:** class stats, student table (project, step, status chips like "Stuck: AI gave 3 hints", "Waiting for your approval"), **"Ready to build for real"** approval card with checks, shared kits tracker, upcoming mentor session, "Read AI and mentor chats".
10. **Impact page (public):** mission + Article 25-A, barriers table, pilot goals (clearly labelled as targets), how impact is measured, "Our promises", roadmap, SDG 4/5/9 and Global Shapers impact areas (Reskilling for the Future, Creating Inclusive Communities, Protecting the Planet), partner placeholders.

Later screens: Parts Bank (browse, donate with photo/condition/drop-off point, hub kit request with matching agent), Box admin (sync status, last synced, storage), 3D view toggle, printable Urdu project cards.

---

## 8. Data model (Prisma, starting point)

Use UUID string IDs, `createdAt`, `updatedAt`, `deletedAt?` on everything.

- `User` (name, email?, phone?, role: STUDENT | TEACHER | MENTOR | ADMIN, language: en | ur, ageBand, guardianConsentAt?, schoolId?)
- `School`, `Classroom`, `Enrollment`
- `Part` (slug, name, category, description_en/ur, pins JSON [{id, label, type: power|ground|digital|analog|pwm, maxCurrentMa?, voltage?}], ratedVoltage, wokwiElement, simModel, beginnerMistakes, salvageable, imageSvg)
- `StarterProject` (slug, title, problem, impactTag, level, partSlugs, referenceCircuit JSON, referenceCode, testScenarios JSON)
- `Project` (ownerId, title, idea, stage: PLAN|LEARN|WIRE|CODE|SIMULATE|BUILD, mode: GUIDE|BUILD_WITH_ME, status)
- `CircuitVersion` (projectId, netlist JSON, createdBy: user|agent), `CodeVersion` (projectId, source, hexHash?)
- `AgentRun` (projectId, status), `AgentStep` (runId, agent, action, summary, input JSON, output JSON, status: RUNNING|NEEDS_APPROVAL|APPROVED|REJECTED|FAILED|PASSED, approvedById?)
- `SimulationResult` (codeVersionId, circuitVersionId, scenarios JSON, passed)
- `SafetyCheck` (circuitVersionId, status, issues JSON)
- `MentorProfile` (userId, skills[], languages[], verification: PENDING|VERIFIED|REJECTED, trustLevel 1–3, safeguardingCompletedAt?, hoursLogged)
- `Escalation` (projectId, studentId, reason, category: SAFETY|LOW_CONFIDENCE|REAL_WORLD|REQUESTED|FAILED_FIXES, context JSON, assignedMentorId?, status)
- `Message` (threadId, senderId, body, redactedBody, flagged)
- `AiAnswerRating` (stepId, mentorId, verdict, note)
- `BuildApproval` (projectId, teacherId, status, kitId?)
- `Kit`, `KitItem`
- `Report` (reporterId, targetType, targetId, reason, status)
- Later: `Hub`, `Donation`, `InventoryItem`, `SyncOutbox`

### Netlist format

```json
{
  "board": "arduino-uno",
  "components": [
    { "id": "led1", "part": "led-red", "x": 451, "y": 140, "props": {} },
    { "id": "r1", "part": "resistor", "props": { "ohms": 220 } },
    { "id": "soil1", "part": "soil-moisture-capacitive" }
  ],
  "wires": [
    { "from": { "c": "uno", "pin": "D8" }, "to": { "c": "led1", "pin": "A" }, "color": "signal" },
    { "from": { "c": "led1", "pin": "C" }, "to": { "c": "r1", "pin": "1" }, "color": "ground" }
  ]
}
```

---

## 9. Safety, safeguarding and privacy (must-have, not optional)

- **Approval gates:** students approve each agent step; teachers approve before any real-world build.
- **Low voltage only** for students; mains projects blocked by the deterministic checker and refused by the Planner.
- **Verified parts only;** code must pass simulation before it is marked "working".
- **Mentor safeguarding:** ID/professional verification, safeguarding course, trust levels (Level 1: written reviews only → Level 2: answer escalations → Level 3: host live group sessions).
- **No private contact with minors:** all communication on-platform; automatically redact phone numbers (including Pakistani formats like `03xx xxxxxxx`, `+92…`), emails, URLs and social handles before saving or showing a message; keep the original for moderators only.
- Chats are logged and visible to the student's teacher; report button on every message and profile.
- Guardian consent for under-18 accounts.
- No ads, no tracking scripts, minimal personal data, data export and deletion on request.
- LLM: system prompts that refuse dangerous projects (weapons, mains wiring, high-voltage, lithium battery hacking), plus moderation of student input.
- **Honest limits:** show "Simulation isn't reality. Test real builds with an adult" before Build for real.

### Demo mode

`DEMO_MODE=true` replays recorded agent outputs (fixtures in `/fixtures/demo/`) for the Thirsty Plant Alarm, including the D7 → D8 bug fix (and for the Door Alarm, the Automatic Night Light, the sumo robot and the drone), so the pitch works with no internet and no API cost. The simulator and compiler still run for real.

---

## 10. Starter projects (seed data)

1. **Thirsty Plant Alarm** (reference project, Beginner): Arduino Uno, capacitive soil moisture sensor (A0), red LED + 220 Ω resistor (D8), piezo buzzer (D9), breadboard + jumper wires.
2. **Water Tank Overflow Alarm** (Beginner, "Saves water")
3. **Rain and Street Flood Alert** (Beginner, "Safety")
4. **Solar Battery Meter** (Intermediate, "Reuses e-waste"; low-voltage battery only)
5. **Automatic Night Light** (Beginner, LDR + LED)

Reference code for the Thirsty Plant Alarm:

```cpp
// Thirsty Plant Alarm
const int SENSOR = A0;
const int LED = 8;
const int BUZZER = 9;
const int DRY = 520;  // higher = drier

void setup() {
  pinMode(LED, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int moisture = analogRead(SENSOR);
  Serial.println(moisture);
  if (moisture > DRY) {
    digitalWrite(LED, HIGH);
    tone(BUZZER, 1000, 200);
  } else {
    digitalWrite(LED, LOW);
  }
  delay(1000);
}
```

Initial parts library (about 15): Arduino Uno, breadboard, jumper wires, LED (red/green), resistor (220 Ω, 10 kΩ), push button, potentiometer, LDR, capacitive soil moisture sensor, water level sensor, DHT11, HC-SR04 ultrasonic sensor, piezo buzzer, servo (SG90), 16×2 LCD (I²C), relay module (low-voltage side only, flagged Intermediate).

---

## 11. Suggested folder structure

```
cirkit/
  app/
    [locale]/(auth)/sign-in/
    [locale]/(student)/home/  plan/[projectId]/  library/  library/[slug]/  workspace/[projectId]/
    [locale]/(mentor)/mentor/  volunteer/
    [locale]/(teacher)/classroom/[id]/
    [locale]/impact/
    api/ auth/ projects/ agents/ compile/ simulate/ safety/ parts/ mentor/ classroom/ moderation/
  components/ ui/  circuit/  simulator/  editor/  agents/  mentor/  layout/
  lib/
    agents/ orchestrator.ts  agents/*.ts  tools/*.ts  prompts/*.md  schemas.ts
    safety/ rules.ts  checker.ts
    sim/ worker.ts  headless.ts  bridge.ts  scenarios.ts
    compile/ client.ts
    moderation/ redact.ts
    i18n/
    db.ts
  data/ parts/*.json  projects/*.json
  fixtures/demo/
  messages/ en.json  ur.json
  prisma/ schema.prisma  seed.ts
  services/compiler/ Dockerfile  server.ts
  tests/ unit/  e2e/
  docker-compose.yml
  CLAUDE.md
```

---

## 12. Build order (milestones with acceptance criteria)

**M0. Setup:** Next.js + TS strict + Tailwind tokens + ESLint/Prettier + Prisma/SQLite + next-intl (en/ur with RTL) + Vitest/Playwright + Docker Compose. _Done when:_ app runs, a token demo page shows colours/typography, Urdu toggle flips direction.

**M1. Parts library and component pages:** seed ~15 parts, library grid with filters and search, component page with tabs and a working "Try it live" slider. _Done when:_ all parts render on a 360 px screen.

**M2. Circuit editor and simulator:** place parts, draw wires, save netlist; compile service; run avr8js in a Web Worker; LED/buzzer react; input sliders inject ADC values; serial monitor. _Done when:_ the reference Thirsty Plant Alarm runs and the LED lights only when the slider is set to dry.

**M3. Code editor:** CodeMirror with Arduino syntax highlighting, compile errors shown inline, "Explain this code" via Tutor.

**M4. Agent loop (most important):** orchestrator, tools, Zod schemas, SSE streaming, activity log UI, approval gates, headless test runner, D7→D8 demo fix. _Done when:_ from an idea string, the agents produce a passing, approved project, live and in demo mode.

**M5. Safety:** deterministic checker wired into the Test/Safety step and the circuit check panel; mains and missing-resistor cases blocked or warned with unit tests.

**M6. Roles and teacher flow:** auth, roles, classroom, student table, build approval.

**M7. Mentor flow:** volunteer sign-up, mentor dashboard, escalation queue, thread with redaction, AI-answer rating, reports.

**M8. Impact page and polish:** Urdu strings for main student screens, accessibility pass, performance pass.

**M9. Offline PWA:** cache shell, parts, lessons and starter projects; simulator works offline; queue actions while offline.

Later: Parts Bank, box sync, 3D view.

---

## 13. How to work with us

- Start each milestone with a short plan (files to create, decisions, risks) and wait for approval before large changes.
- Ask before adding a new dependency, and explain why it's needed.
- Keep components small and typed; no `any`. Validate every external input.
- Write unit tests for the safety checker, redaction, netlist utilities and agent tool handlers.
- Keep secrets in `.env` (`ANTHROPIC_API_KEY`, `AGENT_MODEL_MAIN`, `AGENT_MODEL_FAST`, `DATABASE_URL`, `COMPILER_URL`, `DEMO_MODE`, `AUTH_SECRET`). Provide `.env.example`.
- Commit in small steps with clear messages.
- Keep the student experience simple: short sentences, no jargon, friendly tone, and always explain _why_.
- When unsure about a product decision, ask us instead of guessing.
