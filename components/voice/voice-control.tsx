"use client";

import { Mic, MicOff, Volume2, VolumeX, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useAgentRun } from "@/lib/agents/run-store";
import { benchSpot } from "@/lib/bench/parts";
import { hasWire, type PinTypeOf } from "@/lib/netlist/edit";
import { BOARD_ID } from "@/lib/netlist/graph";
import type { Endpoint } from "@/lib/netlist/schema";
import { asksToBuild, parseCommand, voiceSpot } from "@/lib/voice/commands";
import {
  canListen,
  hush,
  isTalking,
  listen,
  prepareListening,
  speak,
  type ListenProblem,
} from "@/lib/voice/speech";
import { useVoice } from "@/lib/voice/store";
import { useWorkspace } from "@/lib/workspace/store";
import { wireTargets } from "@/lib/workspace/targets";
import type { WorkspacePart } from "@/lib/workspace/types";

const noChange = () => () => {};
/** The browser can read text aloud (speech synthesis), whether or not it can listen. */
const speechAvailable = () => "speechSynthesis" in window;

/** A pause before listening again, so the helper's own voice has left the room. */
const AGAIN_MS = 300;
/** How tall each bar of the sound wave gets, as a share of the tallest. */
const WAVE = [0.5, 0.85, 1, 0.7, 0.45];

/**
 * The bar's sound wave. Lime and quick while words come in, lime and slow while it waits, blue
 * while the helper talks, still otherwise.
 * shortcut: the bars do not follow the real sound level (that needs a second microphone stream
 * through Web Audio). Upgrade if the wave should match the voice.
 */
function Wave({ mode }: { mode: "hearing" | "waiting" | "talking" | "still" }) {
  const beat = mode === "hearing" ? "0.5s" : mode === "talking" ? "0.8s" : "1.6s";
  return (
    <span
      aria-hidden="true"
      className="flex h-11 w-14 shrink-0 items-center justify-center gap-1 rounded-full bg-ws-bg"
    >
      {WAVE.map((hi, i) => (
        <span
          key={i}
          style={{
            ["--hi" as string]: mode === "waiting" ? hi * 0.5 : hi,
            ["--beat" as string]: beat,
            animationDelay: `${i * -0.17}s`,
          }}
          className={`h-7 w-1 scale-y-25 rounded-full ${
            mode === "talking" ? "bg-wire-data" : "bg-lime"
          } ${
            mode === "still"
              ? ""
              : "animate-[voice-bar_var(--beat)_ease-in-out_infinite] motion-reduce:animate-none"
          }`}
        />
      ))}
    </span>
  );
}

/**
 * Talk to the lab. One tap opens the microphone and it stays open, sentence after sentence, until
 * it is tapped again: "add a red LED" and "connect pin 13 to the LED" change the bench at once,
 * "run" and "stop" work the simulator, "explain this project" gets the project told in a few
 * lines, and a sentence that asks for something to be built goes to the AI helper as an idea. The
 * helper answers aloud, and reads its own lines while it builds. It stops listening while it
 * talks, so it never hears itself.
 * The sentence is understood by code (lib/voice/commands.ts), so it needs no AI and no network
 * of ours; the listening itself is the browser's (lib/voice/speech.ts).
 */
export function VoiceControl({
  slot,
  parts,
  typeOf,
  about,
  coach,
  onRun,
  onStop,
  onIdea,
  onAsk,
  onShowCircuit,
}: {
  /** Where the bar is shown: an element at the bottom of the lab, outside the AI tab. */
  slot: HTMLElement | null;
  parts: ReadonlyMap<string, WorkspacePart>;
  typeOf: PinTypeOf;
  /** What this ready-made project is and does, said when the student asks "explain this". */
  about?: string;
  /**
   * The first-circuit bench only (lib/bench): the line that says what the circuit is doing and
   * why. The helper says it whenever it changes, and when asked "why?".
   */
  coach?: string;
  onRun: () => void;
  onStop: () => void;
  /** A sentence that is not a command. Answers false when no new idea can start now. */
  onIdea: (idea: string) => boolean;
  /**
   * A question the lab's own words cannot answer: it goes to the AI with the circuit that is
   * here. Answers false when the AI cannot take it now. Not given where the AI cannot help.
   */
  onAsk?: (question: string) => boolean;
  /** Brings the circuit into view (a phone shows one tab at a time), so a glow can be seen. */
  onShowCircuit?: () => void;
}) {
  const t = useTranslations("voice");
  const tAi = useTranslations("workspace.ai");
  const locale = useLocale() === "ur" ? "ur" : "en";
  // Only the browser knows. On the server (if this is ever rendered there) the answer is "no".
  const supported = useSyncExternalStore(noChange, canListen, () => false);
  // Speaking is separate from listening: a browser that cannot listen may still read answers aloud.
  const canSpeak = useSyncExternalStore(noChange, speechAvailable, () => false);
  /** The microphone is open: it listens for sentence after sentence. */
  const [on, setOn] = useState(false);
  /** The bar is open but the microphone is off for now. What was said and answered stays. */
  const [muted, setMuted] = useState(false);
  const paused = useRef(false);
  /** The browser is listening right now (not while the helper talks). */
  const [listening, setListening] = useState(false);
  /** The words of the sentence being said, and the last whole sentence. */
  const [heard, setHeard] = useState("");
  const [said, setSaid] = useState("");
  const [reply, setReply] = useState<string | null>(null);
  /** Kept in the store, so the 3D lab's buddy knows whether to say its hello aloud. */
  const loud = useVoice((v) => v.loud);
  const [used, setUsed] = useState(false);
  const [noVoice, setNoVoice] = useState(false);
  const stopListening = useRef<(() => void) | null>(null);
  const lastHeard = useRef("");
  /** Same as `on`, for the browser's callbacks. */
  const wanted = useRef(false);
  /** We stopped this sentence ourselves (mic tapped off, or the helper began to talk): drop it. */
  const cut = useRef(false);
  const again = useRef<number | null>(null);
  /** How many times in a row listening ended at once with nothing: a browser that cannot. */
  const dead = useRef(0);

  // The 3D lab's buddy leans in while the student speaks (not all the time the mic is open:
  // it would never come to rest).
  const hearing = listening && heard !== "";
  useEffect(() => {
    useVoice.setState({ listening: hearing });
    return () => useVoice.setState({ listening: false });
  }, [hearing]);

  useEffect(() => {
    prepareListening(locale);
    return () => {
      wanted.current = false;
      if (again.current !== null) window.clearTimeout(again.current);
      stopListening.current?.();
      hush();
    };
  }, [locale]);

  /** Reads a line aloud if the voice is on. Answers false when this device cannot say it. */
  const aloud = useCallback((line: string) => !loud || speak(line, locale), [loud, locale]);
  const answer = useCallback(
    (line: string) => {
      setReply(line);
      // The 3D lab's buddy shows the answer in its speech bubble.
      useVoice.setState((s) => ({ line: { text: line, n: (s.line?.n ?? 0) + 1 } }));
      if (!aloud(line)) setNoVoice(true);
    },
    [aloud],
  );

  // The AI helper's own lines, read aloud as they arrive. A wire's reason is skipped while
  // something is still being said: wires land faster than anyone can talk.
  const items = useAgentRun((s) => s.items);
  const spokenUpTo = useRef(0);
  useEffect(() => {
    for (const item of items) {
      if (item.id <= spokenUpTo.current) continue;
      spokenUpTo.current = item.id;
      if (!used) continue;
      if (item.kind === "say") aloud(item.text);
      else if (item.kind === "lab") {
        if (!isTalking()) aloud(item.text);
      } else if (item.kind === "test") aloud(t(item.passed ? "testPassed" : "testFailed"));
      // The student's own question is not read back to them.
      else if (item.kind === "note") aloud(tAi(`note.${item.note}`));
    }
  }, [items, used, aloud, t, tAi]);

  // When the AI cannot answer (demo mode, no internet), the voice bar says so too: on a phone
  // the AI tab, where the reason is written, is out of sight.
  useEffect(() => {
    if (!used) return;
    return useAgentRun.subscribe((now, was) => {
      const failure = now.error;
      if (!failure || failure === was.error) return;
      const demoAsk = failure.stage === "improve" && failure.reason === "demoOnly";
      answer(tAi(demoAsk ? "error.demoAsk" : `error.${failure.reason}`));
    });
  }, [used, answer, tAi]);

  // And the question it asks, once it has stopped working.
  const question = useAgentRun((s) => (s.running === null ? (s.choice?.id ?? null) : null));
  useEffect(() => {
    if (question && used) aloud(`${tAi(`choice.${question}.question`)} ${t("sayYes")}`);
  }, [question, used, aloud, t, tAi]);

  const handle = useCallback(
    (text: string) => {
      const lab = useWorkspace.getState();
      const run = useAgentRun.getState();
      const command = parseCommand(text, {
        // Only parts that can go on the bench: the board is there already, and a part that is
        // only in the library to learn from (a cell, a bulb) has no place on it.
        parts: [...parts.values()].filter((p) => p.simModel !== "board" && p.simModel !== "none"),
        netlist: lab.netlist,
        pending: lab.pending,
        noBoard: lab.boardless,
      });
      const nameOf = (end: Endpoint) => {
        if (end.c === BOARD_ID)
          return /^D\d+$/.test(end.pin) ? t("boardPin", { n: end.pin.slice(1) }) : end.pin;
        const part = lab.netlist.components.find((c) => c.id === end.c)?.part;
        return (part && parts.get(part)?.name) ?? end.c;
      };
      /** A pin as it is said: "pin 8", or "Red LED, Anode (+)". */
      const pinName = (end: Endpoint) => {
        if (end.c === BOARD_ID) return nameOf(end);
        const slug = lab.netlist.components.find((c) => c.id === end.c)?.part;
        const label = slug && parts.get(slug)?.pins.find((p) => p.id === end.pin)?.label;
        return `${nameOf(end)}, ${label ?? end.pin}`;
      };
      const building = run.running !== null;
      const change = (apply: () => void) => {
        onStop();
        apply();
      };

      switch (command.kind) {
        case "addPart": {
          if (building) return answer(t("busy"));
          const part = parts.get(command.slug);
          if (!part) return answer(t("unclear.noPart"));
          const count = lab.netlist.components.length;
          change(() =>
            lab.addPart(
              part.slug,
              lab.boardless ? benchSpot(count, lab.netlist.components) : voiceSpot(count),
              part.defaultProps,
            ),
          );
          return answer(t("added", { part: part.name }));
        }
        case "connect": {
          if (building) return answer(t("busy"));
          if (hasWire(lab.netlist, command.a, command.b)) return answer(t("alreadyConnected"));
          change(() => lab.connect(command.a, command.b, typeOf));
          return answer(t("connected", { a: nameOf(command.a), b: nameOf(command.b) }));
        }
        case "wireUp": {
          if (building) return answer(t("busy"));
          const slug = lab.netlist.components.find((c) => c.id === command.id)?.part;
          const part = slug ? parts.get(slug) : undefined;
          const label = (pin: string) => part?.pins.find((p) => p.id === pin)?.label ?? pin;
          change(() => {
            // The newest state each time: every wire builds on the one before.
            for (const w of command.wires) useWorkspace.getState().connect(w.a, w.b, typeOf);
          });
          const list = command.wires
            .map((w) => t("wire", { pin: label(w.a.pin), to: nameOf(w.b) }))
            .join(", ");
          return answer(t("wiredUp", { part: part?.name ?? command.id, list }));
        }
        case "startWire": {
          // No wire is made: the pins that fit glow, and the student points at one.
          if (building) return answer(t("busy"));
          if (lab.netlist.components.length === 0) return answer(t("wireNothing"));
          onShowCircuit?.();
          const { from } = command;
          if (!from) {
            lab.startWire();
            return answer(t("wireStart"));
          }
          lab.startWire(from);
          const { best } = wireTargets(lab.netlist, from, (slug) => parts.get(slug), lab.boardless);
          const pin = pinName(from);
          return answer(
            best ? t("wireHeld", { pin, to: pinName(best) }) : t("wireHeldAny", { pin }),
          );
        }
        case "removePart": {
          if (building) return answer(t("busy"));
          const part = nameOf({ c: command.id, pin: "" });
          change(() => lab.removePart(command.id));
          return answer(t("removed", { part }));
        }
        case "setSwitch": {
          if (building) return answer(t("busy"));
          change(() => lab.setPartProp(command.id, "closed", command.closed ? 1 : 0));
          return answer(t(command.closed ? "switchClosed" : "switchOpened"));
        }
        case "whatIs": {
          // The part's own line from the library: no AI, and the same words as the library page.
          const part = parts.get(command.slug);
          return answer(part ? `${part.name}. ${part.job}` : t("cannotAnswer"));
        }
        case "why":
          return answer(coach ?? t("cannotAnswer"));
        case "run":
          // Nothing to run on the first-circuit bench: say what the circuit is doing instead.
          if (coach !== undefined) return answer(coach);
          onRun();
          return answer(t("running"));
        case "stop":
          onStop();
          return answer(t("stopped"));
        case "undo": {
          // The lab's own undo: one step back, whether the change was spoken or made by hand.
          if (lab.past.length === 0) return answer(t("nothingToUndo"));
          onStop();
          lab.undo();
          return answer(t("undone"));
        }
        case "yes":
          // "Okay" said to someone else in the room: nothing was asked, so nothing happens.
          if (!run.choice || building) return;
          setReply(null);
          return run.choose(run.choice.recommended);
        case "idea":
          // The microphone is always open: talk that does not ask for anything is left alone.
          if (!asksToBuild(command.text)) return;
          if (run.idea) return answer(t("notUnderstood"));
          return answer(onIdea(command.text.slice(0, 300)) ? t("ideaHeard") : t("notUnderstood"));
        case "explain": {
          // What the AI planned, else what this ready-made project is, else what is on the bench.
          // No AI call: the answer is text the lab already has.
          const { plan } = run;
          if (plan) return answer(`${plan.title}. ${plan.sense} ${plan.decide} ${plan.alert}`);
          if (about) return answer(about);
          const names = [
            ...new Set(lab.netlist.components.map((c) => parts.get(c.part)?.name ?? c.part)),
          ];
          if (names.length === 0) return answer(t("explainEmpty"));
          return answer(t("explainBench", { parts: names.slice(0, 6).join(", ") }));
        }
        case "help":
          return answer(t(coach !== undefined ? "helpBench" : "help"));
        case "hello":
          return answer(t("hello"));
        case "question":
          // The AI reads the circuit and answers. One question at a time.
          if (building) return answer(t("busy"));
          return answer(onAsk?.(text.slice(0, 300)) ? t("thinking") : t("cannotAnswer"));
        case "unclear":
          return answer(t(`unclear.${command.why}`));
      }
    },
    [parts, typeOf, about, coach, onRun, onStop, onIdea, onAsk, onShowCircuit, answer, t],
  );

  /** Stops the microphone without closing the bar. */
  const quiet = () => {
    wanted.current = false;
    if (again.current !== null) window.clearTimeout(again.current);
    again.current = null;
    if (stopListening.current) {
      cut.current = true;
      stopListening.current();
    }
  };

  /** Mute: the microphone rests and the bar keeps what was said. Unmute: it listens again. */
  const mute = () => {
    paused.current = !paused.current;
    setMuted(paused.current);
    if (paused.current) return quiet();
    dead.current = 0;
    wanted.current = true;
    begin();
  };

  const off = () => {
    paused.current = false;
    setMuted(false);
    wanted.current = false;
    setOn(false);
    if (again.current !== null) window.clearTimeout(again.current);
    again.current = null;
    if (stopListening.current) {
      cut.current = true;
      stopListening.current();
    }
  };

  /** Listens for the next sentence, a moment from now. */
  const later = () => {
    if (!wanted.current) return;
    if (again.current !== null) window.clearTimeout(again.current);
    again.current = window.setTimeout(() => latest.current.begin(), AGAIN_MS);
  };

  const begin = () => {
    // Not while the helper talks: it would hear itself. It listens again when the voice ends.
    // Nor while the AI is working on the last thing asked: one request at a time.
    if (!wanted.current || stopListening.current || isTalking()) return;
    if (useAgentRun.getState().running !== null) return;
    lastHeard.current = "";
    cut.current = false;
    setListening(true);
    const began = Date.now();
    stopListening.current = listen(locale, {
      heard: (text, final) => {
        if (cut.current) return;
        dead.current = 0;
        lastHeard.current = final ? "" : text;
        setHeard(final ? "" : text);
        if (!final) return;
        // A whole sentence: act on it now. The microphone stays open for the next one.
        setSaid(text);
        latest.current.handle(text);
      },
      done: (problem: ListenProblem | null) => {
        setListening(false);
        setHeard("");
        stopListening.current = null;
        // Words the browser never marked as a whole sentence still count as one.
        const text = cut.current ? "" : lastHeard.current;
        lastHeard.current = "";
        if (text) {
          setSaid(text);
          latest.current.handle(text);
        } else if (paused.current) {
          // Muted while it was listening: nothing to say, and no listening again until unmuted.
          return;
        } else if (problem && problem !== "silence") {
          off();
          return latest.current.answer(t(`problem.${problem}`));
        } else if (!problem && !cut.current && Date.now() - began < 1000 && ++dead.current >= 3) {
          // It ends at once every time, with no words and no reason: stop asking.
          off();
          return latest.current.answer(t("problem.unavailable"));
        }
        later();
      },
    });
  };

  const toggle = () => {
    if (wanted.current || paused.current) return off();
    hush();
    setUsed(true);
    setReply(null);
    dead.current = 0;
    wanted.current = true;
    setOn(true);
    begin();
  };

  // The newest of each, for callbacks that outlive a render (a session can last minutes).
  const latest = useRef({ toggle, begin, later, handle, answer });
  useEffect(() => {
    latest.current = { toggle, begin, later, handle, answer };
  });
  // The first-circuit bench: the helper says the circuit's line whenever it changes (not as the
  // lab opens), in its bubble in 3D and aloud when its voice is on.
  const coachSaid = useRef(coach);
  useEffect(() => {
    if (coach === undefined || coach === coachSaid.current) return;
    coachSaid.current = coach;
    latest.current.answer(coach);
  }, [coach]);
  useEffect(
    () =>
      useVoice.subscribe((s, was) => {
        // A tap on the buddy in the 3D lab is a tap on the microphone.
        if (s.taps !== was.taps && canListen()) latest.current.toggle();
        if (s.talking === was.talking) return;
        if (!s.talking) return latest.current.later();
        // The helper began to talk: stop listening until it has finished.
        if (stopListening.current) {
          cut.current = true;
          stopListening.current();
        }
      }),
    [],
  );

  // While the AI works on what was asked, the microphone rests and the bar says so: a second
  // request would only pile up behind the first. It listens again when the AI has finished.
  const working = useAgentRun((s) => s.running !== null);
  useEffect(() => {
    if (!working) return latest.current.later();
    if (stopListening.current) {
      cut.current = true;
      stopListening.current();
    }
  }, [working]);

  // The helper's voice is on, so the wave can show when it speaks.
  const talking = useVoice((v) => v.talking);

  // Mute and unmute the helper's voice: its own round button beside the voice pill, always in
  // reach, not only while the microphone is open.
  const speaker = canSpeak && (
    <button
      type="button"
      onClick={() => {
        if (loud) hush();
        useVoice.setState({ loud: !loud });
      }}
      aria-pressed={loud}
      aria-label={t(loud ? "voiceOff" : "voiceOn")}
      title={t(loud ? "voiceOff" : "voiceOn")}
      data-testid="voice-speaker"
      className="pointer-events-auto grid size-12 shrink-0 place-items-center rounded-full border border-ws-line bg-ws-panel-2 text-ws-text shadow-lg hover:bg-ws-line"
    >
      {loud ? (
        <Volume2 className="size-5" aria-hidden="true" />
      ) : (
        <VolumeX className="size-5" aria-hidden="true" />
      )}
    </button>
  );

  if (!supported) {
    return (
      <>
        <p className="order-last text-xs text-ws-muted">{t("unsupported")}</p>
        {slot && speaker && createPortal(speaker, slot)}
      </>
    );
  }

  // Closed: one small pill at the bottom of the lab. Open: a bar with the sound wave, the words
  // as they are heard, and the helper's answer.
  const bar = !on ? (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={false}
      data-testid="voice-mic"
      data-listening={false}
      className="pointer-events-auto flex min-h-12 items-center gap-2 rounded-full border border-ws-line bg-lime ps-4 pe-5 text-sm font-semibold text-ink shadow-lg"
    >
      <Mic className="size-5" aria-hidden="true" />
      {t("open")}
    </button>
  ) : (
    <div
      data-testid="voice-bar"
      className="pointer-events-auto flex min-w-0 flex-1 animate-[rise-in_0.25s_ease-out] flex-col gap-2 motion-reduce:animate-none"
    >
      {/* Said the first time it opens: a child should know where their voice goes. */}
      {(!said || noVoice) && (
        <p className="rounded-card border border-ws-line bg-ws-panel-2 px-4 py-2 text-xs text-ws-muted">
          {noVoice ? t("noVoice") : t("privacy")}
        </p>
      )}
      <div className="flex items-center gap-2 rounded-full border border-lime bg-ws-panel-2 p-1.5 shadow-[0_0_28px_-6px_var(--color-lime)]">
        <Wave
          mode={
            hearing
              ? "hearing"
              : listening
                ? "waiting"
                : (talking || working) && !muted
                  ? "talking"
                  : "still"
          }
        />
        <div className="min-w-0 flex-1">
          {muted ? (
            <p className="truncate text-xs text-ws-muted" data-testid="voice-muted">
              {t("muted")}
            </p>
          ) : (
            said &&
            !heard && (
              <p className="truncate text-xs text-ws-muted" dir="auto" data-testid="voice-heard">
                {t("youSaid", { words: said })}
              </p>
            )
          )}
          {/* Nothing said yet: two things to try, one for the bench and one for the AI. */}
          {!muted && !said && !heard && !reply && (
            <p className="truncate text-xs text-ws-muted">{t("try")}</p>
          )}
          <p className="line-clamp-2 text-sm text-ws-text" aria-live="polite" dir="auto">
            {heard || (working ? t("working") : reply) || (muted ? t("mutedHint") : t("listening"))}
          </p>
        </div>
        {/* Mute, not close: the microphone rests, and nothing said so far is lost. */}
        <button
          type="button"
          onClick={mute}
          aria-pressed={muted}
          aria-label={t(muted ? "unmute" : "mute")}
          title={t(muted ? "unmute" : "mute")}
          data-testid="voice-mute"
          className={`grid size-11 shrink-0 place-items-center rounded-full ${
            muted ? "bg-lime text-ink" : "border border-ws-line text-ws-text hover:bg-ws-line"
          }`}
        >
          {muted ? (
            <MicOff className="size-5" aria-hidden="true" />
          ) : (
            <Mic className="size-5" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={off}
          aria-pressed={true}
          aria-label={t("stop")}
          data-testid="voice-mic"
          data-listening={listening}
          data-working={working}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-led-on text-ink"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  // In the AI tab: one line, before the first tap, so a child knows where their voice goes.
  // Everything else is in the bar.
  return (
    <>
      {!used && (
        <p className="order-last flex items-start gap-2 text-xs text-ws-muted" data-testid="voice">
          <Mic className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {t("privacy")}
        </p>
      )}
      {slot &&
        createPortal(
          // The speaker sits outside the pill, so the helper can be muted without opening it.
          <div className="flex w-full max-w-xl items-end justify-center gap-2">
            {speaker}
            {bar}
          </div>,
          slot,
        )}
    </>
  );
}
