"use client";

import { type RefObject, useCallback, useSyncExternalStore } from "react";

/** What the page thread (`wire-thread.tsx`) is doing to an element, from its `data-thread`. */
export type ThreadState = "none" | "drawing" | "drawn";

/**
 * Follows the `data-thread` attribute the thread sets on the closing circuit: "drawing" while the
 * thread is on its way and drawing the wire, "drawn" once the wire is whole. "none" when no thread
 * runs (reduced motion), so the element can animate on its own.
 */
export function useThreadState(ref: RefObject<HTMLElement | null>): ThreadState {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const element = ref.current;
      if (!element) return () => {};
      const observer = new MutationObserver(onChange);
      observer.observe(element, { attributes: true, attributeFilter: ["data-thread"] });
      return () => observer.disconnect();
    },
    [ref],
  );
  return useSyncExternalStore<ThreadState>(
    subscribe,
    () => {
      const value = ref.current?.dataset.thread;
      return value === "drawing" || value === "drawn" ? value : "none";
    },
    () => "none",
  );
}
