"use client";

import { useEffect, useRef } from "react";

let audio: AudioContext | null = null;

/** Browsers only allow sound after a tap: call this from the Run button's click. */
export function unlockAudio(): void {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  audio ??= new AudioContext();
  void audio.resume();
}

export type LabSound = "click" | "pop" | "success";

/**
 * One short sound for something that just happened: a switch clicks, a bulb or fuse pops, a
 * success chimes. Made with oscillators, so there are no sound files to fetch. It follows a tap,
 * which is when browsers allow sound.
 * MDN (read 2026-12-29): exponentialRampToValueAtTime "needs to be positive" (an error is thrown
 * for 0), so the notes fade to 0.001; stop(when) is "the time, in seconds, at which the sound
 * should stop playing".
 */
export function playSound(kind: LabSound): void {
  unlockAudio();
  const ctx = audio;
  if (!ctx) return;
  const note = (
    type: OscillatorType,
    from: number,
    to: number,
    after: number,
    length: number,
    level: number,
  ) => {
    const start = ctx.currentTime + after;
    const node = ctx.createOscillator();
    const gain = ctx.createGain();
    node.type = type;
    node.frequency.setValueAtTime(from, start);
    if (to !== from) node.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(level, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    node.connect(gain).connect(ctx.destination);
    node.start(start);
    node.stop(start + length);
  };
  if (kind === "click") note("square", 1400, 1400, 0, 0.03, 0.05);
  else if (kind === "pop") note("sine", 420, 70, 0, 0.16, 0.25);
  else [523, 659, 784].forEach((hz, i) => note("triangle", hz, hz, i * 0.11, 0.22, 0.12));
}

/** Plays a quiet square wave at `hz` (what a piezo driven by tone() sounds like); 0 = silent. */
export function useBuzzerSound(hz: number, muted: boolean): void {
  const osc = useRef<{ node: OscillatorNode; gain: GainNode } | null>(null);

  useEffect(() => {
    const ctx = audio;
    if (!ctx || muted || hz <= 0) {
      if (osc.current) {
        osc.current.node.stop();
        osc.current.node.disconnect();
        osc.current.gain.disconnect();
        osc.current = null;
      }
      return;
    }
    if (!osc.current) {
      const node = ctx.createOscillator();
      const gain = ctx.createGain();
      node.type = "square";
      gain.gain.value = 0.03;
      node.connect(gain).connect(ctx.destination);
      node.start();
      osc.current = { node, gain };
    }
    osc.current.node.frequency.setValueAtTime(hz, ctx.currentTime);
  }, [hz, muted]);

  useEffect(
    () => () => {
      osc.current?.node.stop();
      osc.current = null;
    },
    [],
  );
}
