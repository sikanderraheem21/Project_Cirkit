// The browser's own ears and voice (the Web Speech API). No dependency and no key: nothing here
// calls our server. Browser only: call these from effects and event handlers.
//
// What the documentation says (MDN, read 2026-12-25):
// - "SpeechRecognition" and "Using the Web Speech API": the constructor is `SpeechRecognition`,
//   `webkitSpeechRecognition` in some browsers. Limited availability: not every browser has it.
//   `continuous` defaults to false (one phrase, then it ends). The default of `interimResults`
//   is not stated, so it is set here. A result is read as `event.results[i][0].transcript`, and
//   each result has `isFinal`.
// - Where the sound goes: "The browser decides where speech recognition is performed. Depending
//   on the browser, your audio might be sent to a server-based recognition service ... or it
//   might be processed on the user's device." So the lab tells the student before the first use.
// - "SpeechRecognition: processLocally" and "available()": `processLocally = true` means it "must
//   be done locally". `available({ langs, processLocally })` resolves to available, downloading,
//   downloadable or unavailable. We use on-device recognition only when it is already there;
//   `install()` downloads a language pack, which we do not start for a student.
// - "SpeechRecognitionErrorEvent: error": not-allowed, service-not-allowed, no-speech, aborted,
//   audio-capture, network, language-not-supported, phrases-not-supported.
// - "SpeechSynthesis" and "SpeechSynthesisUtterance": `speak()` queues an utterance, `cancel()`
//   empties the queue, `getVoices()` lists voices; in Chrome the list is empty until the
//   `voiceschanged` event. An utterance fires `end` and `error`. The pages read give no default
//   for `rate` or `volume`, so neither is set.
// - "SpeechRecognition: continuous" and "SpeechRecognitionEvent: results": with `continuous`
//   true, "recognition can return any number of final results, one for each consecutive
//   recognition, as in dictation". `results` "will contain all final results that have been
//   returned, followed by the current best hypothesis for all interim results"; an interim result
//   "may be overwritten ... they may even be removed". When a continuous session ends is not
//   stated, so the microphone card starts a new one on `end`.
// - "SpeechRecognition: start()": throws InvalidStateError when "recognition has already started,
//   and no end or error event has fired since". Each session here is a new object.
// - Not stated on any page read: whether a secure page or a tap is needed (so also whether a
//   session may start again without a tap), and which languages work. Urdu is not mentioned, so
//   Urdu is tried and the lab says so when it fails.

import { useVoice } from "./store";

export type VoiceLocale = "en" | "ur";
const LANG: Record<VoiceLocale, string> = { en: "en-US", ur: "ur-PK" };

type Heard = {
  readonly isFinal: boolean;
  readonly [index: number]: { transcript: string } | undefined;
};
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((event: { results: ArrayLike<Heard> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
};
type RecognitionClass = (new () => Recognition) & {
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
};

function recognitionClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const canListen = (): boolean => recognitionClass() !== null;

/** Languages this browser can recognise without sending the sound anywhere. */
const onDevice = new Set<string>();

/** Asks the browser, ahead of the first tap, whether it can listen on the device itself. */
export function prepareListening(locale: VoiceLocale): void {
  const lang = LANG[locale];
  void recognitionClass()
    ?.available?.({ langs: [lang], processLocally: true })
    .then((state) => {
      if (state === "available") onDevice.add(lang);
    })
    .catch(() => undefined);
  // Asking for the voices makes Chrome load them (it fires `voiceschanged` when they are in).
  if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
}

export type ListenProblem = "denied" | "silence" | "unavailable";

/**
 * Listens for sentence after sentence, until it is stopped or the browser ends the session.
 * `heard(text, false)` gives the words so far of the sentence being said; `heard(text, true)`
 * gives each whole sentence, once. `done` is called once at the end.
 * Returns a function that stops listening.
 */
export function listen(
  locale: VoiceLocale,
  on: {
    heard: (text: string, final: boolean) => void;
    done: (problem: ListenProblem | null) => void;
  },
): () => void {
  const Recognition = recognitionClass();
  if (!Recognition) {
    on.done("unavailable");
    return () => {};
  }
  const rec = new Recognition();
  rec.lang = LANG[locale];
  rec.continuous = true;
  rec.interimResults = true;
  if (onDevice.has(rec.lang)) rec.processLocally = true;
  let problem: ListenProblem | null = null;
  /** Results before this one were whole sentences, already passed on. */
  let next = 0;
  rec.onresult = (event) => {
    let saying = "";
    for (let i = next; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result?.[0]?.transcript.trim() ?? "";
      if (!result?.isFinal) saying = `${saying} ${text}`.trim();
      else {
        next = i + 1;
        saying = "";
        if (text) on.heard(text, true);
      }
    }
    if (saying) on.heard(saying, false);
  };
  rec.onerror = ({ error }) => {
    if (error === "aborted") return;
    problem =
      error === "not-allowed" || error === "service-not-allowed"
        ? "denied"
        : error === "no-speech"
          ? "silence"
          : "unavailable";
  };
  rec.onend = () => on.done(problem);
  try {
    rec.start();
  } catch {
    on.done("unavailable");
  }
  return () => rec.abort();
}

let talking = 0;
// Held until each line has been said. Not from MDN (the pages read do not cover it): Chrome can
// drop an utterance nobody holds before it fires `end`, and the microphone waits for that `end`.
const saying = new Set<SpeechSynthesisUtterance>();

// The helper is a robot, but it must be easy to follow: a clear voice, a little lower and a
// little slower than usual. (Changed by a human's request, 2026-12-26: the novelty voices
// Zarvox and Trinoids were hard to understand.) MDN (read 2026-12-26): a voice's `name` is "a
// human-readable name that represents the voice", `default` says "whether the voice is the
// default voice for the current app" (a note: on some devices, for the voice's language), and
// `getVoices()` lists "all the available voices on the
// current device"; which voices a device has is not stated. So the names below are only a wish:
// clear voices seen on macOS (`say -v '?'`, 2026-12-26), then common Windows and Chrome ones (not
// checked on those devices). Voices on the device come before Chrome's "Google" voices, which
// are made on a server. A device with none of them uses its default voice for the language.
// `pitch` goes from 0 to 2 and `rate` from 0.1 to 10, both 1 when unset; "some speech synthesis
// engines or voices may constrain the minimum and maximum rates further".
const CLEAR_VOICES = [
  "samantha",
  "daniel",
  "karen",
  "microsoft aria",
  "microsoft jenny",
  "microsoft zira",
  "google us english",
  "google uk english",
];
const ROBOT_PITCH = 0.8;
const ROBOT_RATE = 0.95;

function voiceFor(locale: VoiceLocale): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith(locale));
  for (const name of CLEAR_VOICES) {
    const voice = voices.find((v) => v.name.toLowerCase().includes(name));
    if (voice) return voice;
  }
  // Not simply the first: on macOS that is a novelty voice.
  return voices.find((v) => v.default) ?? voices[0];
}

/** True while something queued by `speak` has not finished. */
export const isTalking = (): boolean => talking > 0;

/**
 * Says the text aloud. Answers false when it cannot: no speech in this browser, or no Urdu
 * voice installed (an English voice reading Urdu letters would say nothing useful).
 */
export function speak(text: string, locale: VoiceLocale): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  const voice = voiceFor(locale);
  if (locale === "ur" && !voice) return false;
  // Bidi isolates and backticks are for the eye, not the ear.
  const utterance = new SpeechSynthesisUtterance(text.replace(/[\u2066-\u2069`*_]/g, ""));
  utterance.lang = LANG[locale];
  if (voice) utterance.voice = voice;
  utterance.pitch = ROBOT_PITCH;
  utterance.rate = ROBOT_RATE;
  talking++;
  useVoice.setState({ talking: true });
  saying.add(utterance);
  const finished = () => {
    if (!saying.delete(utterance)) return;
    talking = Math.max(0, talking - 1);
    useVoice.setState({ talking: talking > 0 });
  };
  utterance.onend = finished;
  utterance.onerror = finished;
  window.speechSynthesis.speak(utterance);
  return true;
}

/** Stops talking at once, and drops what was waiting to be said. */
export function hush(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  saying.clear();
  talking = 0;
  useVoice.setState({ talking: false });
}
