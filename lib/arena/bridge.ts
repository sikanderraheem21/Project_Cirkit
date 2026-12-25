// Page side of the arena: starts the worker and turns calls into messages.
// Browser only (uses Worker); import it from client components.
import type { Machine, Sticks } from "./machines";
import type { ArenaFrame, FromArena, ToArena } from "./protocol";
import type { SumoRules } from "./sumo";
import type { DroneWiring, SumoWiring } from "./wiring";

/** What the lab adds to a run: its own wiring, and a test that ends by itself. */
export type ArenaCustom = {
  wiring?: SumoWiring;
  rules?: SumoRules;
  drone?: DroneWiring;
  limitS?: number;
};

export type ArenaBridge = {
  load(
    machine: Machine,
    hex: string[],
    seed: number,
    run: number,
    /** The machine as wired in the lab, and a shorter match or flight (see protocol.ts). */
    custom?: ArenaCustom,
  ): void;
  start(): void;
  pause(): void;
  sticks(sticks: Sticks): void;
  wind(x: number, y: number): void;
  gust(): void;
  terminate(): void;
};

export function createArenaBridge(handlers: {
  onFrame: (frame: ArenaFrame) => void;
  onError: (message: string) => void;
}): ArenaBridge {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.addEventListener("message", (e: MessageEvent<FromArena>) => {
    if (e.data.type === "frame") handlers.onFrame(e.data);
    else handlers.onError(e.data.message);
  });
  worker.addEventListener("error", (e) => handlers.onError(e.message || "The arena crashed."));

  const send = (msg: ToArena) => worker.postMessage(msg);
  return {
    load: (machine, hex, seed, run, custom) =>
      send({ type: "load", machine, hex, seed, run, ...custom }),
    start: () => send({ type: "start" }),
    pause: () => send({ type: "pause" }),
    sticks: (sticks) => send({ type: "sticks", sticks }),
    wind: (x, y) => send({ type: "wind", x, y }),
    gust: () => send({ type: "gust" }),
    terminate: () => worker.terminate(),
  };
}
