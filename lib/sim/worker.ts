// Web Worker entry: keeps the CPU-heavy simulation off the page's main thread.
// Created by lib/sim/bridge.ts with `new Worker(new URL("./worker.ts", import.meta.url))`.
import type { FromWorker, ToWorker } from "./protocol";
import { FRAME_MS, SimRunner } from "./runner";

// The project's TypeScript lib is "dom", so describe the two worker globals we use.
const scope = self as unknown as {
  postMessage(msg: FromWorker): void;
  addEventListener(type: "message", fn: (e: MessageEvent<ToWorker>) => void): void;
};

const runner = new SimRunner(
  (msg) => scope.postMessage(msg),
  () => performance.now(),
);

scope.addEventListener("message", (e) => runner.handle(e.data));
setInterval(() => runner.tick(), FRAME_MS);
