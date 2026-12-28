// A small cheer when something works for the first time: the bulb lights, or the AI's test
// passes. Whoever notices the success calls `cheer()`; the lab's `Celebrate` component hears it
// and shows a burst of colour with a short sound. Browser only, Zod-free.

const EVENT = "cirkit:cheer";

export function cheer(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** Calls `heard` on every cheer. Returns how to stop listening. */
export function onCheer(heard: () => void): () => void {
  window.addEventListener(EVENT, heard);
  return () => window.removeEventListener(EVENT, heard);
}
