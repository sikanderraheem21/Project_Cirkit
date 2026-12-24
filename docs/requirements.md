# Cirkit: functional requirements

This is the list we track the build against. Every requirement comes from the scope we submitted
([scope.md](scope.md), "Report" below) or from the build brief ([brief.md](brief.md), "Brief" below).

Last checked against the code: 2026-12-24, M2 steps 4 to 7 (workspace screen and circuit editor).

## How to use this file

- When work changes a requirement, update its **Status** and **Notes** in the same commit.
- New requirements get the next free number in their area. Never reuse or renumber an ID.
- **Milestone** is the milestone in Brief §12 that delivers it. "Later" means it is outside the hackathon prototype.

| Status      | Meaning                                                                 |
| ----------- | ----------------------------------------------------------------------- |
| Done        | Built, with tests in the repo where the working agreement asks for them |
| Partly      | Some of it is built. Notes say what is missing                          |
| Not started | Nothing built yet (a database table alone does not count)               |

## 1. Learning path

Plan, learn the parts, wire, code, simulate, build for real (Report §1).

| ID     | Requirement                                                                                                                            | Source                | Milestone | Status      | Notes                                                                                                                                                                                                                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | --------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-1.1 | A student describes an idea in plain words and starts a project from it.                                                               | Report §1; Brief §7.2 | M4        | Not started | No Home page or idea box yet.                                                                                                                                                                                                         |
| FR-1.2 | Plan: the student sees a plan for the idea, with the requirements, the parts and each part's job, and the steps ahead.                 | Report §1; Brief §7.3 | M4        | Not started |                                                                                                                                                                                                                                       |
| FR-1.3 | Learn: a parts library with search and category filters.                                                                               | Report §1; Brief §7.4 | M1        | Done        | `/library`. English search also works on the Urdu page.                                                                                                                                                                               |
| FR-1.4 | Learn: each part has a page that explains what it does, its pins, example code and common mistakes, with a "Try it live" control.      | Report §1; Brief §7.5 | M1        | Done        | `/library/[slug]`. 13 of 17 parts have "Try it live"; the Uno, breadboard, jumper wires and LCD do not.                                                                                                                               |
| FR-1.5 | Wire: the student places parts and draws wires on a canvas, and the circuit is saved.                                                  | Report §1; Brief §7.6 | M2        | Done        | `/workspace/[slug]`: add, drag and remove parts; tap two pins or use "Connect pins" to wire; wire colours. Saved on the device (localStorage) only; saving to an account waits for M4/M6.                                             |
| FR-1.6 | Code: the student writes Arduino code in an editor and sees compile errors on the right line.                                          | Report §1; Brief §7.6 | M3        | Partly      | `/api/compile` returns errors with line numbers, and the workspace lists them and marks the lines. Code is read-only until the M3 editor.                                                                                             |
| FR-1.7 | Simulate: the student runs the circuit and code, changes the inputs with sliders, and sees the LED, buzzer and serial output react.    | Report §1; Brief §7.6 | M2        | Done        | Run / Stop in the workspace, "Fake the real world" sliders for analog sensors, LED glow, buzzer sound at the real `tone()` pitch, serial monitor. Outputs follow the real wiring, so the D7 miswire leaves the LED dark (e2e tested). |
| FR-1.8 | Build for real: once the design passes, the student is cleared to build with real parts, and is told that a simulation is not reality. | Report §1; Brief §9   | M6        | Not started | Depends on FR-8.2 (teacher approval).                                                                                                                                                                                                 |

## 2. Prototype content

The hackathon prototype (Report §1, last paragraph).

| ID     | Requirement                                                                                                             | Source               | Milestone | Status      | Notes                                                                                                                                                                                   |
| ------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------- | --------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-2.1 | One board: Arduino Uno.                                                                                                 | Report §1            | M1        | Done        | Part data, pin mapping and simulator are all Uno only.                                                                                                                                  |
| FR-2.2 | About 15 verified components.                                                                                           | Report §1; Brief §10 | M1        | Done        | 17 parts in `data/parts`, checked when the app loads them.                                                                                                                              |
| FR-2.3 | Five starter projects based on local problems.                                                                          | Report §1; Brief §10 | M4        | Partly      | All 5 have a title, problem, parts list and "how it works" in English and Urdu. Only the Thirsty Plant Alarm has a reference circuit, code and tests. No screen shows the projects yet. |
| FR-2.4 | The full AI agent loop works end to end on one project (Thirsty Plant Alarm), including a visible bug, fix and re-test. | Report §1; Brief §2  | M4        | Not started | The reference design and the D7 miswire test are ready. No agent code yet.                                                                                                              |

## 3. Virtual lab

| ID     | Requirement                                                                                                  | Source               | Milestone | Status      | Notes                                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------ | -------------------- | --------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| FR-3.1 | The simulator (avr8js) runs on the student's own device.                                                     | Report §4            | M2        | Done        | avr8js runs in a Web Worker in the browser at real-time speed (shown as % of real time). Checked in dev and in the production build.   |
| FR-3.2 | The simulator works without internet once the app is installed.                                              | Report §4; Brief §12 | M9        | Not started | Needs the offline cache (FR-7.5). The Thirsty Plant Alarm already has a precompiled program, so it needs no compiler.                  |
| FR-3.3 | Student code is compiled for the Uno.                                                                        | Brief §3             | M2        | Done        | `/api/compile` and `services/compiler`. Unsafe `#include` lines are refused. The compiler's Docker image has not been built or tested. |
| FR-3.4 | A design can be tested against scenarios: set the inputs (for example dry soil), run, and check the outputs. | Report §4; Brief §5  | M2        | Done        | `runScenario` in `lib/sim`. It judges the code alone or the wired circuit.                                                             |

## 4. AI agents

Each agent has one job and works through real tools (Report §4).

| ID      | Requirement                                                                                                                                                                   | Source                             | Milestone | Status      | Notes                                                                                                                                         |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | --------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-4.1  | Planning agent: turns the idea into clear requirements at the student's level.                                                                                                | Report §4; Brief §5                | M4        | Not started |                                                                                                                                               |
| FR-4.2  | Parts agent: chooses parts from the verified library only, and prefers cheap, local or donated parts.                                                                         | Report §4; Brief §5                | M4        | Not started | Part data already holds a typical price and whether a part can be salvaged.                                                                   |
| FR-4.3  | Design agent: drafts the wiring and the code.                                                                                                                                 | Report §4; Brief §5                | M4        | Not started |                                                                                                                                               |
| FR-4.4  | Test agent: runs the circuit in the simulator with different inputs. When a test fails it finds the cause, fixes it and tests again (3 tries at most).                        | Report §4; Brief §5                | M4        | Not started | The scenario runner it will call is done (FR-3.4).                                                                                            |
| FR-4.5  | Safety agent: checks every design with fixed rules, not the AI's opinion: low voltage only, current limits, a resistor on every LED, no short circuits.                       | Report §4; Brief §5                | M5        | Not started | `lib/safety` does not exist. The 20 mA and 40 mA limits exist only in the "Try it live" helper, and the short-circuit check in `lib/netlist`. |
| FR-4.6  | Tutor agent: explains each step in simple English or Urdu.                                                                                                                    | Report §4; Brief §5                | M3        | Not started | First use is "Explain this code".                                                                                                             |
| FR-4.7  | "Guide me" mode: the student does the wiring and the agent only gives hints.                                                                                                  | Report §4; Brief §5                | M4        | Not started | By default the student and the AI build together, in turns (FR-4.11). "Guide me" makes the AI hint only.                                      |
| FR-4.8  | Matching agent: pairs Parts Bank donations with what each school needs, suggests a substitute when a part is missing, and re-tests the circuit with it.                       | Report §4; Brief §5                | Later     | Not started | Needs the Parts Bank (area 6). See open question 2.                                                                                           |
| FR-4.9  | Every agent action is saved, and the student sees it happen: the change appears in the lab as it is made, with one short reason in plain words.                               | Brief §5; team decision 2026-12-24 | M4        | Not started | A prompt box beside the lab replaces the activity log table. The lab already has the edit actions the AI will use.                            |
| FR-4.10 | Demo mode: the agent run for the Thirsty Plant Alarm can be replayed with no internet and no AI cost.                                                                         | Brief §9                           | M4        | Not started | No `fixtures/demo` yet.                                                                                                                       |
| FR-4.11 | The student and the AI look after each other. The AI guides the student and catches their mistakes; the student checks the AI's work and can correct it, and the AI re-tests. | Team decision 2026-12-24           | M4        | Not started | The scripted wrong-wire bug is a natural place for the student to help the AI.                                                                |

## 5. Volunteer mentors

| ID     | Requirement                                                         | Source                | Milestone | Status      | Notes                |
| ------ | ------------------------------------------------------------------- | --------------------- | --------- | ----------- | -------------------- |
| FR-5.1 | Volunteers sign up and are verified before they can help students.  | Report §4; Brief §7.7 | M7        | Not started |                      |
| FR-5.2 | Mentors answer students' questions.                                 | Report §4; Brief §7.8 | M7        | Not started |                      |
| FR-5.3 | Mentors review students' projects.                                  | Report §4; Brief §7.8 | M7        | Not started |                      |
| FR-5.4 | Mentors run group classes.                                          | Report §4; Brief §2   | Later     | Not started | See open question 3. |
| FR-5.5 | Mentors check AI answers and mark them correct or in need of a fix. | Brief §7.8            | M7        | Not started |                      |

## 6. Parts Bank

All of this area is outside the hackathon prototype for now. See open question 2.

| ID     | Requirement                                                 | Source        | Milestone | Status      | Notes |
| ------ | ----------------------------------------------------------- | ------------- | --------- | ----------- | ----- |
| FR-6.1 | Donors offer used, working components.                      | Report §3, §4 | Later     | Not started |       |
| FR-6.2 | Volunteers test donated parts before they are used.         | Report §4     | Later     | Not started |       |
| FR-6.3 | Tested parts are sorted into kits.                          | Report §4     | Later     | Not started |       |
| FR-6.4 | Kits are sent to schools and community hubs that need them. | Report §4     | Later     | Not started |       |

## 7. Access

Free, in the student's language, on a cheap phone, with little or no internet (Report §1 to §3).

| ID     | Requirement                                                                                                                                             | Source                   | Milestone | Status      | Notes                                                                                                                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | --------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-7.1 | Free to use: no payment, no ads, no tracking.                                                                                                           | Report §1; Brief §9      | All       | Done        | True today. Check again at each milestone.                                                                                                                                                               |
| FR-7.2 | The interface is in English and Urdu, with Urdu laid out right to left and a switch between them.                                                       | Report §2; Brief §3      | M0        | Done        | A unit test checks that every English string has an Urdu one.                                                                                                                                            |
| FR-7.3 | Learning content is in Urdu, not only the buttons and labels.                                                                                           | Report §2                | M8        | Partly      | In Urdu: part names and jobs (17 of 17), starter project text (5 of 5). English only: part descriptions, pin notes and common mistakes.                                                                  |
| FR-7.4 | Works on a low-end phone: usable at 360 px wide, and light to load.                                                                                     | Report §3; Brief §6      | All       | Partly      | Every page built so far works at 360 px (e2e tested, the workspace included). First-load JS: library ~204 KB, workspace ~218 KB gzipped, over the 200 KB target; the simulator itself loads only on Run. |
| FR-7.5 | Works with little or no internet: the app, parts library, lessons and starter projects are kept on the device, and actions made offline are sent later. | Report §1, §2; Brief §12 | M9        | Not started |                                                                                                                                                                                                          |
| FR-7.6 | Sign-in with student, teacher and volunteer roles, so students who share a phone each have their own account.                                           | Report §3; Brief §7.1    | M6        | Not started |                                                                                                                                                                                                          |
| FR-7.7 | "Cirkit in a Box": a hub with no internet runs Cirkit from a small local computer and syncs when it can.                                                | Brief §2, §4             | Later     | Not started | The Docker Compose stack is the starting point.                                                                                                                                                          |

## 8. Oversight, safeguarding and impact

These are not in the report. They come from the brief and are needed to run Cirkit safely with children.

| ID     | Requirement                                                                                                                                                                          | Source                                 | Milestone | Status      | Notes                                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | --------- | ----------- | --------------------------------------------------------------------------------- |
| FR-8.1 | Approvals are simple. When the AI needs the student to choose, it explains the choice in a few plain words and marks one option as recommended. Any change in the lab can be undone. | Brief §5, §9; team decision 2026-12-24 | M4        | Not started | Replaces approve-every-step. The teacher gate before a real build (FR-8.2) stays. |
| FR-8.2 | A teacher approves before any real-world build, from a classroom view that shows each student's project and step.                                                                    | Brief §7.9, §9                         | M6        | Not started |                                                                                   |
| FR-8.3 | The AI hands a question to a mentor when it is about safety, when it is unsure, after 3 failed fixes, or when the student asks for a person.                                         | Brief §5                               | M7        | Not started |                                                                                   |
| FR-8.4 | Phone numbers (including Pakistani formats), emails, links and social handles are removed from messages. Only moderators can see the original.                                       | Brief §9                               | M7        | Not started |                                                                                   |
| FR-8.5 | Accounts for under-18s need a guardian's consent.                                                                                                                                    | Brief §9                               | M6        | Not started |                                                                                   |
| FR-8.6 | Every message and profile has a report button.                                                                                                                                       | Brief §9                               | M7        | Not started |                                                                                   |
| FR-8.7 | No student personal data is sent to the AI, and the AI key never reaches the browser.                                                                                                | Brief §4                               | M4        | Not started | Nothing calls the AI yet.                                                         |
| FR-8.8 | A public impact page: mission, barriers, pilot goals (marked as targets), how impact is measured.                                                                                    | Brief §7.10                            | M8        | Not started |                                                                                   |

## Open questions

Places where the report and the brief differ, or the report is unclear. Each needs a team decision.

1. **The fourth main part.** Report §4 says Cirkit has four main parts but lists three: Virtual lab, Volunteer mentors and Parts Bank. Which is the fourth?
2. **Parts Bank and the matching agent.** The report lists them as part of the solution. The brief says "later, do not build yet", and the report's own prototype paragraph (§1) does not mention them. They are tracked here as Later (FR-4.8 and area 6). Should any of it be in the hackathon demo?
3. **Group classes.** The report says mentors run group classes. The brief puts live group sessions under "later". Tracked as Later (FR-5.4).
4. **Teachers.** The report does not mention teachers or facilitators. The brief gives them a classroom view and the final say on real builds (FR-8.2). We are keeping the brief's version.
5. **Partners.** The report names NGOs, school networks and CSR programmes as supporting users. Nothing is planned for them except a placeholder on the impact page (FR-8.8). Is that enough?
