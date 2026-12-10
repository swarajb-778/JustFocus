/// <reference lib="webworker" />

import {
  createTimerEngineCore,
  type TimerWorkerCommand,
  type TimerWorkerEvent,
} from "./time-worker";

/**
 * Dedicated Web Worker entrypoint for JustFocus timers.
 *
 * Kept separate from `time-worker.ts` (which is imported on the main thread)
 * without any `typeof window === "undefined"` guard so Next.js/Webpack never
 * tree-shakes the worker message listener during client production builds.
 */
const workerScope = self as unknown as {
  postMessage: (message: TimerWorkerEvent) => void;
  onmessage: ((event: MessageEvent<TimerWorkerCommand>) => void) | null;
};

const engine = createTimerEngineCore((event) => {
  workerScope.postMessage(event);
});

workerScope.onmessage = (event: MessageEvent<TimerWorkerCommand>) => {
  if (event.data && typeof event.data.type === "string") {
    engine.send(event.data);
  }
};
