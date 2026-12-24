# Cirkit · HackX Round 1 · Presenter Pack

Team QuadCore. Written 25 Dec 2026 for a 10-minute slot.

What is in this folder:

- `index.html`: the slides. Open it in Chrome. It needs no internet and no install.
- `cirkit-round-1-deck.pdf`: a flat copy of the same slides (14 pages), for submission or if the laptop fails.
- This file: run order, what to say, the demo, the checklist, likely questions.

## 1. How to drive the deck

| Key | What it does |
|---|---|
| Right arrow, Space or a click | Next step, then next slide |
| Left arrow | Back |
| F | Full screen |
| N | Speaker notes at the bottom of the screen, with a timer (T resets it) |
| 1 to 9, 0, -, = | Jump to slide 1 to 12 |

Double-click `index.html` to open it. Keep `index.html` and `assets` together: the fonts, pictures and the film clip sit in `assets`.

The notes panel shows on the projector too. Use it to rehearse, then turn it off (N) and present from memory or from a phone with this file open.

To make a new PDF after editing: open `index.html?print` in Chrome, press Cmd+P, choose "Save as PDF", margins "None", tick "Background graphics".

## 2. Run order (9 min 30 s, leaves 30 s spare)

| # | Slide | Guideline area | Starts | Length | Clicks |
|---|---|---|---|---|---|
| 1 | Title, then Sara's story (20 s film) | Problem | 0:00 | 55 s | 3 |
| 2 | Her idea is not the problem | Social problem, audience, scale | 0:55 | 40 s | 2 |
| 3 | What can she use today? | Shortcomings of existing services | 1:35 | 25 s | 1 |
| 4 | Say the idea. Cirkit builds it with you | Solution: features, inputs and outcomes | 2:00 | 45 s | 5 |
| 5 | A lab, a mentor, and a box of parts | Solution and impact | 2:45 | 30 s | 1 |
| 6 | The AI does not mark its own homework | Role of AI | 3:15 | 50 s | 3 |
| 7 | Live demo | Product demonstration | 4:05 | 3 min | 0 |
| 8 | Working today, being built, and next | Implemented vs planned | 7:05 | 20 s | 0 |
| 9 | The AI proposes. Code decides | Technology stack | 7:25 | 35 s | 1 |
| 10 | Built for children, so built carefully | Privacy and responsible AI | 8:00 | 35 s | 1 |
| 11 | What changes for Sara | Potential impact, indicators | 8:35 | 25 s | 1 |
| 12 | From one project to every school, then the close | Scalability | 9:00 | 30 s | 2 |

If you are running late, cut in this order: slide 3 down to its last line ("the gap"), slide 9 to one sentence ("the AI proposes, code decides"), demo beat 5 (the mentor).

A split that works for four people: one person for slides 1 to 5, one for slide 6 and the demo, one for slides 8 to 10, one for 11, 12 and questions. Fewer handovers is better than fair shares.

## 3. What to say

The full wording for each slide is in the deck's notes (press N). The short version:

1. **Title and story.** "We are Team QuadCore, and this is Cirkit: a free AI lab partner for a student who has an idea and no way to build it." Click. Let the film play (Urdu with English captions). Then: Sara is 13, she wants a plant alarm, a board is listed at Rs 1,800, her father says this month is hard. She is made up; the barriers are real.
2. **Problem.** Five things she needs and does not have: a lab, parts, someone to ask, her language, a device. Read the three figures as they are on the slide. The children hit hardest are girls, and rural and low-income children.
3. **Today's options.** A kit costs money before she knows the idea works. Labs and classes are rare and in big cities. Simulators run a circuit but do not check it, and there is no one to ask. The gap is one free place that plans with her, checks her work and answers in her language.
4. **Solution.** Six steps, one click each: Plan, Learn the parts, Wire, Code, Simulate, Build for real. Say what she gives and what she gets. The last step is the one still being built.
5. **Whole platform.** Lab for "no lab", mentors for "no one to ask", Parts Bank for "no parts". Pakistan made 559 million kg of e-waste in 2022; some of it can be a child's first circuit.
6. **Role of AI.** A team of agents, one job each. Claude plans, picks parts, designs and explains. Claude does not decide whether it works: the simulator does, and safety is fixed rules. When a test fails it finds the cause and fixes it. After three failed fixes, a verified human mentor.
7. **Demo.** Section 4 below.
8. **Status.** "We want to be exact about what is real." Left: working. Middle: being built now. Right: next.
9. **Stack.** Browser: the app and the simulator on her own device. Server: the agent loop, the tests, the safety checker, the compiler. Outside: Claude and a small database. Why: simulation costs nothing per student; a circuit only "works" when code says so; the key never reaches the browser.
10. **Privacy.** She has a made-up username, no email, no phone. Nothing personal goes to the AI. She approves each step. Mentors are ID-checked. Guardian consent and teacher approval are in scope and come before any pilot with children.
11. **Impact.** Cost of testing an idea goes to zero. A mistake becomes an explained failed test. She has someone to ask. Seven things we will measure in a pilot; no results claimed.
12. **Scale and close.** Now: one board, one full project. Next: one school, safely. Later: places with no internet. "Education is a right, not a privilege. So is learning to build."

## 4. The live demo (3 minutes)

### What I found on the live site on 25 Dec 2026

Checked on `project-cirkit.vercel.app`, once, from a laptop:

- Works: the home page in English and Urdu, the idea box, the live AI plan, "Build it together", parts placed, wires and code written with one reason per step (about 50 seconds end to end).
- **Failed:** after the wiring and code, the test step showed "The AI is not reachable right now. Check the internet and try again." A retry gave the same result. "Run simulation" on the AI-written code showed "The code checker is not reachable right now. Tested project code still runs offline." My reading: the hosted site has no compiler service, so new code cannot be compiled there. I did not confirm this in the Vercel logs.
- Works: "Try a ready project" (the Thirsty Plant Alarm). Run simulation, slider to Dry, the LED glows, the serial monitor prints the reading, Circuit check and Safety check are green.
- The marketplace was empty ("No parts shared yet.").
- **Failed:** "Add a part" on the hosted site. I submitted one sample listing with a photo and got "Something went wrong on our side. Please try again." (`POST /api/marketplace` returned 500). The code saves the photo to a folder on the server (`UPLOADS_DIR`), and Vercel does not let an app write files there, so my reading is that no listing can be added on the hosted site until photos go to file storage. Do not demo "Add a part" on the hosted site.
- "Ask a mentor" needs a signed-in student.

You are still building, so check all of this again the evening before.

### Pick one of these before judging

1. **Run it on the presenter's laptop** with the compiler service and the Claude key. Everything works, including the test and fix step. Needs a rehearsal on that exact laptop.
2. **Turn on demo mode on the hosted site** (`DEMO_MODE=true`). The recorded run for the plant alarm plays, including the wrong wire, the fix and the re-test, and the tests still compile and simulate for real according to the requirements file. No AI cost and no waiting. If asked, say plainly: "This run is recorded so it cannot stall on stage. Here is the same thing live," and show the live plan on a second tab.
3. **Host the compiler service** so the live site can do the full loop. Best outcome, most work.

Whatever you pick, keep the ready project open in a second tab as the fallback.

### The five beats

| Beat | Do | Say |
|---|---|---|
| 1. Idea to plan (30 s) | Home page. Type "Tell me when my plant needs water". Press "Plan it with me". | "She types it the way she would say it. The AI gives her three steps, the parts and their jobs, and the tests it will be judged by." |
| 2. Build together (40 s) | Press "Build it together". | Read one or two of the AI's reasons as the wires appear. "Every wire comes with one reason. She can undo any of them." |
| 3. Test, fail, fix (40 s) | Let the tests run. | "The dry-soil test fails. The AI did not get to say it works. It reads the result, finds its own wrong wire, fixes it, and the tests run again." |
| 4. Simulate (40 s) | "Run simulation". Drag the soil slider to Dry. | "This is her real code on a simulated Arduino, in the browser. Dry soil: the light comes on and the buzzer beeps. Safe to build." |
| 5. Ask a person (30 s) | Signed-in student tab: "Ask a mentor". Second tab: the mentor answers and rates the AI's answer. | "When the AI is not enough, a verified volunteer answers. Phone numbers and links are removed from every message." |

Switch the interface to Urdu once, on any screen, for five seconds. It shows the language claim without a word.

**If anything hangs for more than 10 seconds:** say "let me show you a finished one", switch to the ready-project tab, run it, drag the slider, and go back to the slides. Do not wait on stage.

## 5. Checklist before the slot

The evening before:

- [ ] Update the status slide. The three lists are near the top of the script in `index.html`, in `STATUS`. Move a line up when it ships.
- [ ] Decide the demo option (section 4) and rehearse the whole talk twice with a timer.
- [ ] Slide 4, step 6 shows a sample marketplace picture, tagged "Sample listings", because the hosted site could not accept a listing. Once real listings exist, replace `assets/img/marketplace.jpg` with a real screenshot (1280 by 800).
- [ ] Create the student and mentor accounts you will use, and have the mentor verified by an admin.
- [ ] Add a LICENSE file to the repo if you want the rubric's "reusable tools shared with developers" point. Until then the slide says "public on GitHub", not "open source".
- [ ] Confirm the team names and their spelling on the last slide: Haris Shakeel, Sikander Raheem, Shumail Hassan, Rohan Javed.
- [ ] Confirm which Claude models the hosted site uses. The slides say Sonnet 5.6 and Haiku 5.5, from the repo's example settings.

In the room:

- [ ] Open `index.html` in Chrome, press F, click through once on the projector. Check the film plays with sound.
- [ ] Tabs ready in this order: deck, home page, ready project, signed-in student, signed-in mentor.
- [ ] Laptop on power, notifications off, screen sleep off, browser zoom at 100%.
- [ ] Phone hotspot ready in case the venue internet is slow. Run one AI plan on the venue network before your slot.
- [ ] The PDF copy on a USB stick and in the team chat.

## 6. Questions judges are likely to ask

**Is the AI doing real work, or is this a recorded demo?**
Both exist and we say which is which. With a Claude key the agents plan, place parts, wire and write code live. Demo mode replays one recorded run so the stage demo cannot stall; even then the tests compile and simulate for real.

**How do you know the AI's circuit is right?**
We do not take its word. Her code is compiled and run on a simulated Arduino through the actual wiring, with the inputs set to wet soil and dry soil. A separate safety checker with fixed rules looks for shorts, missing LED resistors and anything above low voltage. Mentors also mark AI answers correct or wrong.

**What happens when the AI is wrong?**
A test fails, in front of the student. The AI gets three tries to fix it, then a human mentor takes over. She can undo any AI change.

**A simulation is not real hardware. What about the real build?**
Correct, and the product says so. The safety check allows low voltage only. The real-build step needs a teacher's approval, which is in our scope and still being built.

**Why would a child without a phone or internet be able to use this?**
The simulator runs on the device, not on our server, and the app is tested at a small phone width. Offline use and "Cirkit in a Box" (the same app on a small local computer for a school or hub) are in our scope and not built yet. Shared phones are why students sign in with a made-up username.

**How is this different from Tinkercad or Wokwi?**
Those are good simulators for people who already know what to build. Cirkit starts from the idea, builds with the student, tests the result, explains failures in English or Urdu, and has a human to ask. We did not benchmark them feature by feature, so keep this answer to what Cirkit does.

**What does it cost to run?**
Simulation costs us nothing per student because it runs in her browser. The AI calls are the cost. Tested plans for the starter projects are recorded and reused, so the common projects need no AI call. We have not measured a cost per student yet.

**What data do you keep about children?**
A made-up username and a hashed password. No email, phone or real name. The AI receives the idea, the plan, the circuit, the code and the language, nothing else. No ads and no tracking. Guardian consent for under-18s is in scope and comes before any pilot.

**How do you keep children safe from the adults on the platform?**
Volunteers send an ID photo, an admin verifies them, and the photo is deleted once decided. Phone numbers, emails, links and social handles are removed from every message, and every message has a Report button.

**Who are your partners? Have you tested with students?**
Not yet. No pilot has run, so the impact slide lists what we will measure, not results. The first step is one school.

**What exactly is built?**
Point at slide 8. Do not round up.

**How does the Parts Bank work today?**
The listing form and the browse page are built: a photo with its GPS data stripped, a location rounded to about 1 km, contact details removed. Testing donations, packing kits and matching them to schools are being built. Say this only if adding a part works on the setup you demo from; on the hosted site it failed on 25 Dec.

## 7. Where each rubric line is answered

| Criterion | Weight | Where |
|---|---|---|
| Technological implementation: a working AI solution, how AI is integrated, reliability, technical choices, the team's understanding | 30% | Slides 6, 7, 8, 9. The demo's failed test and fix is the strongest minute. |
| Design and user experience | 20% | The demo itself, the Urdu switch, slide 4's real screenshots. |
| Potential impact: a real problem, a clear audience, a path to adoption, measures, scale, responsible use | 30% | Slides 1, 2, 5, 10, 11, 12. |
| Quality of the idea: originality, difference from alternatives, whether AI adds real value | 20% | Slides 3 and 6: the AI is checked by a simulator and a rule-based safety check, and it finds its own mistake. |

The guidelines ask you to "clearly distinguish implemented features from planned features". Slide 8 does that, slide 4 tags the last step, and slides 10 and 12 name what is not built.

## 8. Sources for every figure on the slides

All opened and read on 25 Dec 2026.

| Figure | Source |
|---|---|
| 25 million+ children out of school; about half are girls | Pakistan Institute of Education, 2026: 26.2 million, 13.4 million girls (Express Tribune, tribune.com.pk/story/2594663) and 25.37 million (Dawn, dawn.com/news/1978669). UNICEF Pakistan: 25.1 million aged 5 to 16 (unicef.org/pakistan/education). The sources differ, so the slide says "25 million+". |
| 57th of 58 countries in grade 4 science and maths; science score 290 against a centre point of 500 | TIMSS 2019, IEA (timss2019.org). |
| 28% of women mobile internet users only use someone else's device; phone ownership 68% of women, 93% of men | GSMA Consumer Survey 2025, "Mobile Gender Gap in Pakistan" (PDF on moitt.gov.pk). |
| 27,932 science labs; 150,689 public schools | Pakistan Institute of Education, "Girls' Education in Pakistan: Statistics and Trends 2022-23", pages 29 and 24 (page.org.pk). The report calls the 150,689 "public institutes". |
| 559 million kg of e-waste in 2022, no formal recycling figure | Global E-waste Monitor 2024, UNITAR and ITU, Annex 2 (ewastemonitor.info). |
| Rs 1,800 for an Arduino Uno | The price in Cirkit's own parts library. Online on 25 Dec 2026: Rs 1,150 at Electrobes and Rs 1,200 at Digilog for a clone board. |
| Every product fact | `docs/requirements.md`, `docs/scope.md` and `docs/brief.md` in the Cirkit repo, plus the live site. |

Not found, so not on any slide: the share of schools with no lab at all, and any figure for schools without an electronics teacher. Do not say a number for either.

## 9. One thing to decide about the film

The 2-minute film shows the whole product as working. The guidelines ask you to separate built from planned. If you play the full film for judges, follow it with slide 8, or say one line first: "This film shows where Cirkit is going; the slides show where it is today." The deck itself only uses the first 20 seconds, which is the story and makes no product claim.
