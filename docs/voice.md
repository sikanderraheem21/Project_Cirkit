# Voice in the lab

Built on 2026-12-25, on `main` since 2026-12-26.

## What it does

A small "Talk to me" pill sits at the bottom of the lab, whichever tab is open. One tap opens it
into a bar and the microphone stays open, sentence after sentence, until the bar is closed: the
student just talks. The bar shows a moving sound wave (lime while it listens, quicker while words
come in, blue while the helper talks), the words as they are heard, and the helper's answer. It
has a button for the helper's voice and one to close it. Until the first sentence it also shows
two things to try. The AI helper tab keeps one line, until the microphone is first used: where
the voice goes.

- **Commands change the bench at once.** "Add a red LED", "connect pin 13 to the LED", "connect the
  LED to ground", "remove the buzzer", "run", "stop", "undo". The part or wire appears as the
  sentence ends, and the helper answers in a short line ("Connected pin 13 to Red LED.").
- **The part being talked about is the newest one on the bench.** After "add an LED", "connect it
  to pin 8", "connect its short leg to ground" and "connect pin 9 to the other leg" all mean that
  LED. With only the part named ("connect the buzzer", "connect wires to it", "wire it up") every
  pin that has no wire yet goes where it usually goes: power to 5V, ground to GND, a signal to the
  first free Uno pin of its kind (D2 upward, the ~ pins for a servo, A0 upward, A4 and A5 for SDA
  and SCL). It does not add a resistor for an LED (the safety check says so) and it leaves a
  resistor's own legs to the student. "To" heard as "two", "too" or "2" is understood.
- **One request at a time** (asked for by a human, 2026-12-29): while the AI is working on what
  was asked (a plan, a build, a fix, a question about the circuit), the microphone rests and the
  bar says "Working on it…". It listens again when the AI has finished. A question the lab's own
  words cannot answer ("why is my LED off?") now goes to the AI with the circuit that is there
  (the `improve` stage), except on the first-circuit bench. Not tried with a real microphone.
- **On the first-circuit bench** (`/workspace/first-circuit`, no Uno; asked for by a human,
  2026-12-29) the helper also closes and opens the switch ("close the switch", "turn it off",
  "سوئچ بند کرو"), says why the circuit does what it does ("why is it dark?", "what happened?")
  and says that line by itself whenever it changes. "Plus" and "minus" there are a cell's ends,
  never an Uno pin, and "connect the bulb" holds a wire at the bulb for the student to finish.
  In every lab, "what is a fuse?" or "what does the buzzer do?" is answered with the part's one
  line from the library.
- **"Connect a wire" makes no wire: it shows where one can go** (asked for by a human,
  2026-12-28). With no place named ("connect a wire", "connect to wire", "connect to something",
  "connect the wires", "add a wire") the free pins of every part glow, and the student taps one
  to start and one to finish. With one end named ("connect the LED to something", "connect it
  somewhere", or a second end the helper did not catch) the wire is held at that end, on a pin
  with no wire yet, and the pins that fit it glow; the helper says where it usually goes. While
  a wire is held, a place said by itself finishes it: an Uno pin ("pin 8", "ground"), or a part
  after "to" or "on" ("to the buzzer"). "Connect the LED", "connect it" and "wire it up" still
  wire the whole part at once. Which pins glow is in [lab-3d.md](lab-3d.md). On a phone the
  circuit tab opens, so the glow is seen. Only parts that can go on the bench are understood
  by "add": the parts that are in the library to learn from (a cell, a bulb) are not.
- **Mute, not close.** The open bar has a microphone button beside the cross. It rests the
  microphone and keeps the bar, the last sentence and the answer; a second tap listens again. The
  cross still closes the bar. (The speaker button is separate: it mutes the helper's voice.)
- **A sentence that asks for something is an idea for the AI helper**, as if it had been typed:
  "build an alarm that beeps when my plant is thirsty" or "I want a night light" starts the plan.
  "Yes" picks the recommended choice.
- **"Explain this project" gets it explained.** Also "what does this do", "how does it work",
  "what did you build". The answer is text the lab already has, not an AI call: the AI's plan
  if it made one (title, what it senses, how it decides, how it tells you), else the ready-made
  project's explanation (`voice.intro.*`), else the parts on the bench. "What can you do" lists
  what it understands, and "hi buddy" gets a hello.
- **It says when it cannot answer.** The helper has no AI behind its ears, so it cannot hold a
  conversation. A question put to it by name ("buddy, why is the sky blue") or about itself
  ("who are you", "why…", "tell me…") gets one honest line and what to ask instead.
- **Other talk is left alone.** The microphone is open, so a sentence that is not a command and
  does not ask for anything ("so, as you can see…", "what do you think about this one", a stray
  "okay") changes nothing and gets no answer. The bar still shows what was heard.
- **It does not hear itself.** Listening stops while the helper talks and starts again 0.3 s
  after it has finished. A sentence said over the helper's voice is lost.
- **The helper talks back.** Its answers are read aloud, and so are its own lines while it builds.
  The build waits for each reason to be said before the next change (for 12 s at most), so every
  part and wire is explained; at the fastest building speed it does not wait, and a wire's
  reason is skipped while the helper is still talking. See "Building speed" in
  [lab-3d.md](lab-3d.md).
  **The voice starts muted** (asked for by a human, 2026-12-26): the speaker button on the open
  voice bar turns it on and off. Everything said is also on the screen.
- English and Urdu sentence shapes are both understood. Part names are matched in the language
  the lab is shown in.

In the 3D lab the helper has a body, the robot buddy ([lab-3d.md](lab-3d.md)): it does what was
said in front of the student, shows the answer in a speech bubble, and a tap on it is a tap on
the microphone. When it arrives it says its hello aloud as well as in the bubble (not if the
speaker button is off, and not in Urdu on a device with no Urdu voice). If the student has not
touched the page yet, the hello waits for the first tap or key and the bubble shows again with
it. In a ready-made project (the plant alarm, the sumo robot, the drone) the hello is a short
explanation of that project and which button to press (`voice.intro.*`).

The helper sounds a little like a robot, but clear first (changed by a human's request,
2026-12-26: the novelty voices Zarvox and Trinoids were hard to understand). It picks a clear
voice by name (Samantha, Daniel or Karen on Apple devices, then common Windows and Chrome ones),
else the device's default voice for the language, and speaks a little lower (`pitch` 0.8) and a
little slower (`rate` 0.95). Urdu keeps the Urdu voice, tuned the same way.

## Where the code is

| What                                  | Where                                            |
| ------------------------------------- | ------------------------------------------------ |
| Sentence to command (pure, no AI)     | `lib/voice/commands.ts`                          |
| Where a wire can go (the glow)        | `lib/workspace/targets.ts`                       |
| The browser's listening and speaking  | `lib/voice/speech.ts`                            |
| Talking or listening, right now       | `lib/voice/store.ts`                             |
| The voice bar and the note in the tab | `components/voice/voice-control.tsx`             |
| The robot that shows it in 3D         | `lib/canvas3d/buddy.ts` ([lab-3d.md](lab-3d.md)) |
| Where it is shown                     | `components/agents/ai-panel.tsx`                 |
| Strings                               | `voice` in `messages/en.json`, `ur.json`         |
| Tests                                 | `tests/unit/voice.test.ts`                       |

No new dependency, no key, no call to our server. It loads with the AI tab, so it adds nothing to
first-load JavaScript.

## What the browser's documentation says

MDN, read on 2026-12-25. Each line is something the code relies on.

- **SpeechRecognition**: the constructor is `SpeechRecognition`, `webkitSpeechRecognition` in some
  browsers. "Limited availability": not every browser has it (the support table did not load, so
  no browser is named in the app). `continuous` defaults to false. The default of
  `interimResults` is not stated, so the code sets it. A result is `event.results[i][0].transcript`
  and each result has `isFinal`.
- **Continuous listening**: with `continuous` true, "recognition can return any number of final
  results, one for each consecutive recognition, as in dictation". `results` "will contain all
  final results that have been returned, followed by the current best hypothesis for all interim
  results". When a continuous session ends is not stated: the code starts a new one on `end`, and
  turns the microphone off if three sessions in a row end at once with nothing. `start()` throws
  `InvalidStateError` if recognition has already started, so each session is a new object.
- **Where the sound goes**: "The browser decides where speech recognition is performed. Depending
  on the browser, your audio might be sent to a server-based recognition service, in which case
  recognition won't work offline, or it might be processed on the user's device."
- **On the device**: `processLocally = true` means recognition "must be done locally".
  `SpeechRecognition.available({ langs, processLocally })` resolves to `available`, `downloading`,
  `downloadable` or `unavailable`. The code asks once and uses on-device recognition only when it
  is already `available`. `install()` downloads a language pack; we never start that for a student.
- **Errors**: `not-allowed`, `service-not-allowed`, `no-speech`, `aborted`, `audio-capture`,
  `network`, `language-not-supported`, `phrases-not-supported`.
- **SpeechSynthesis**: `speak()` queues, `cancel()` empties the queue, `getVoices()` lists voices
  and in Chrome is empty until `voiceschanged`. An utterance fires `end` and `error`. Baseline,
  widely available since September 2018. Defaults for `rate` and `volume` were not read, so
  neither is set.
- **Speaking before a tap** (read 2026-12-26): "SpeechSynthesis: speak()" does not say whether a
  tap is needed first. "SpeechSynthesisErrorEvent: error" lists `not-allowed`: "The operation's
  start was not allowed." So the buddy's hello does not rely on it: it is said at once only when
  `navigator.userActivation.hasBeenActive` is true ("the current window has sticky user
  activation"; Baseline, widely available since November 2023), and otherwise waits for the
  first event that gives activation: `keydown` (not Esc), `mousedown`, `pointerdown` from a
  mouse, `pointerup` from a finger or pen, `touchend` ("User activation"). That page's lists of
  features that need activation do not name speech, and say they are not complete.
- **Voices, pitch and rate** (read 2026-12-26): a voice's `name` is "a human-readable name that
  represents the voice"; `getVoices()` lists "all the available voices on the current device",
  and which voices a device has is not stated. `pitch` is 0 to 2 and `rate` 0.1 to 10, both 1
  when unset; "some speech synthesis engines or voices may constrain the minimum and maximum
  rates further". A voice's `default` says "whether the voice is the default voice for the
  current app" (a note there: on some devices, for the voice's language). The Apple voice names were seen on a Mac (`say -v '?'`), not in MDN; the Windows and
  Chrome names were not checked on those devices.
- **Not stated on the pages read**: whether a secure page or a tap is required for listening (so
  also whether a new session may start without a tap), and which languages work. Urdu is not
  mentioned anywhere.

## Known limits

- **Not tried with a real microphone.** It was checked in headless Chrome with a pretend
  recogniser: everything after "the browser heard this sentence" works. The listening itself,
  the permission prompt and the voice need a person at a real browser.
- Fixed sentence shapes, not real understanding (`shortcut:` note at the top of `commands.ts`).
  The helper cannot chat or answer a question it has no text for. A Claude call with the lab's
  tools and the circuit would make it a real conversation; live mode is still untested.
- Urdu: whether the browser recognises Urdu, and whether the device has an Urdu voice, is not
  known. With no Urdu voice the helper answers in writing and says so. The Urdu strings and
  sentence shapes were written by the build session, not read by a native speaker.
- The browser may send the sound to its maker's speech service. The AI helper tab says so
  before the first tap, and the bar says it again when it first opens. With the side sheet put
  away or the Code tab open, the student first reads it in the bar, as the microphone opens.
  Nothing is recorded or kept by Cirkit.
- An open microphone hears the whole room. Commands said by anyone near it are done ("run",
  "stop", "add a buzzer"). Only ideas need an asking word.
- Without headphones the helper's voice would reach the microphone, which is why listening
  pauses while it talks. Nobody can interrupt it by voice; the speaker button silences it.
- The sound wave is drawn, not measured: it shows listening or talking, not how loud the voice
  is (`shortcut:` note in `voice-control.tsx`).
- "Undo" by voice undoes changes made by voice. The AI's own changes keep their Undo button.
- No Playwright test.

## Open decision (for the team)

Is it acceptable that a child's voice may go to the browser maker's speech service? If not, the
mic can be limited to browsers that listen on the device.
