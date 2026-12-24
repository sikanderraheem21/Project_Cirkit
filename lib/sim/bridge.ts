// Page side of the simulator: starts the worker and turns calls into messages.
// Browser only (uses Worker); import it from client components.
import type { Frame, FromWorker, ToWorker } from "./protocol";

export type SimBridge = {
  load(hex: string): void;
  start(): void;
  pause(): void;
  reset(): void;
  setAnalog(pin: string, value: number): void;
  setInput(pin: string, high: boolean | null): void;
  terminate(): void;
};

export function createSimBridge(handlers: {
  onFrame: (frame: Frame) => void;
  onError: (message: string) => void;
}): SimBridge {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.addEventListener("message", (e: MessageEvent<FromWorker>) => {
    if (e.data.type === "frame") handlers.onFrame(e.data);
    else handlers.onError(e.data.message);
  });
  worker.addEventListener("error", (e) => handlers.onError(e.message || "Simulator crashed."));

  const send = (msg: ToWorker) => worker.postMessage(msg);
  return {
    load: (hex) => send({ type: "load", hex }),
    start: () => send({ type: "start" }),
    pause: () => send({ type: "pause" }),
    reset: () => send({ type: "reset" }),
    setAnalog: (pin, value) => send({ type: "setAnalog", pin, value }),
    setInput: (pin, high) => send({ type: "setInput", pin, high }),
    terminate: () => worker.terminate(),
  };
}
