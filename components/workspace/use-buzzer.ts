"use client";

import { useEffect, useRef } from "react";

let audio: AudioContext | null = null;

/** Browsers only allow sound after a tap: call this from the Run button's click. */
export function unlockAudio(): void {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  audio ??= new AudioContext();
  void audio.resume();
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
