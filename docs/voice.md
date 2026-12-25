# Voice in the lab

Built on 2026-12-25, on `main` since 2026-12-26.

## What it does

The lab's AI helper tab has a microphone. One tap opens it and it stays open, sentence after
sentence, until it is tapped again: the student just talks.

- **Commands change the bench at once.** "Add a red LED", "connect pin 13 to the LED", "connect the
  LED to ground", "remove the buzzer", "run", "stop", "undo". The part or wire appears as the
  sentence ends, and the helper answers in a short line ("Connected pin 13 to Red LED.").
- **A sentence that asks for something is an idea for the AI helper**, as if it had been typed:
  "build an alarm that beeps when my plant is thirsty" or "I want a night light" starts the plan.
  "Yes" picks the recommended choice.
- **Other talk is left alone.** The microphone is open, so a sentence that is not a command and
  does not ask for anything ("so, as you can see…", a stray "okay") changes nothing and gets no
  answer. The card still shows what was heard.
- **It does not hear itself.** Listening stops while the helper talks and starts again 0.3 s
  after it has finished. A sentence said over the helper's voice is lost.
- **The helper talks back.** Its answers are read aloud, and so are its own lines while it builds
  (a wire's reason is skipped while it is still talking, because wires land faster than speech).
  The speaker button turns the voice off. Everything said is also on the screen.
- English and Urdu sentence shapes are both understood. Part names are matched in the language
  the lab is shown in.

In the 3D lab the helper has a body, the robot buddy ([lab-3d.md](lab-3d.md)): it does what was
said in front of the student, shows the answer in a speech bubble, and a tap on it is a tap on
the microphone. While the microphone is open the 3D view shows a small caption with the words as
they are heard.

## Where the code is

| What                                 | Where                                            |
| ------------------------------------ | ------------------------------------------------ |
| Sentence to command (pure, no AI)    | `lib/voice/commands.ts`                          |
| The browser's listening and speaking | `lib/voice/speech.ts`                            |
| Talking or listening, right now      | `lib/voice/store.ts`                             |
| The microphone card                  | `components/voice/voice-control.tsx`             |
| The robot that shows it in 3D        | `lib/canvas3d/buddy.ts` ([lab-3d.md](lab-3d.md)) |
| Where it is shown                    | `components/agents/ai-panel.tsx`                 |
| Strings                              | `voice` in `messages/en.json`, `ur.json`         |
| Tests                                | `tests/unit/voice.test.ts`                       |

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
- **Not stated on the pages read**: whether a secure page or a tap is required (so also whether
  a new session may start without a tap), and which languages work. Urdu is not mentioned
  anywhere.

## Known limits

- **Not tried with a real microphone.** It was checked in headless Chrome with a pretend
  recogniser: everything after "the browser heard this sentence" works. The listening itself,
  the permission prompt and the voice need a person at a real browser.
- Fixed sentence shapes, not real understanding (`shortcut:` note at the top of `commands.ts`).
  A Claude call with the lab's tools would understand more; live mode is still untested.
- Urdu: whether the browser recognises Urdu, and whether the device has an Urdu voice, is not
  known. With no Urdu voice the helper answers in writing and says so. The Urdu strings and
  sentence shapes were written by the build session, not read by a native speaker.
- The browser may send the sound to its maker's speech service. The card says so before the
  first tap. Nothing is recorded or kept by Cirkit.
- An open microphone hears the whole room. Commands said by anyone near it are done ("run",
  "stop", "add a buzzer"). Only ideas need an asking word.
- Without headphones the helper's voice would reach the microphone, which is why listening
  pauses while it talks. Nobody can interrupt it by voice; the speaker button silences it.
- "Undo" by voice undoes changes made by voice. The AI's own changes keep their Undo button.
- No Playwright test.

## Open decision (for the team)

Is it acceptable that a child's voice may go to the browser maker's speech service? If not, the
mic can be limited to browsers that listen on the device.
