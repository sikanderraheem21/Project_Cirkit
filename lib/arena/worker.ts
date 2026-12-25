// Web Worker entry for the arena: the chips and the world run here, off the page's main thread.
// Created by lib/arena/bridge.ts with `new Worker(new URL("./worker.ts", import.meta.url))`.
import type { FromArena, ToArena } from "./protocol";
import { ArenaRunner, FRAME_MS } from "./runner";

// The project's TypeScript lib is "dom", so describe the two worker globals we use.
const scope = self as unknown as {
  postMessage(msg: FromArena): void;
  addEventListener(type: "message", fn: (e: MessageEvent<ToArena>) => void): void;
};

const runner = new ArenaRunner(
  (msg) => scope.postMessage(msg),
  () => performance.now(),
);

scope.addEventListener("message", (e) => runner.handle(e.data));
setInterval(() => runner.tick(), FRAME_MS);
