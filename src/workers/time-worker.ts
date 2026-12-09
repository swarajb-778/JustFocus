/**
 * Wall-clock precision timer worker for JustFocus.
 *
 * Uses `Date.now()` deltas instead of counting `setInterval` ticks so background
 * tab throttling never causes clock drift.
 *
 * Also exports pure tick math and message contracts so the main-thread fallback
 * engine (used in jsdom/SSR/environments without Worker support) executes the
 * exact same algorithm.
 */

export type TimerEngineMode = "countdown" | "stopwatch";

export type TimerWorkerCommand =
  | {
      type: "start";
      mode: TimerEngineMode;
      durationMs: number;
      elapsedMs?: number;
      startEpochMs?: number;
    }
  | {
      type: "pause";
    }
  | {
      type: "resume";
      startEpochMs?: number;
    }
  | {
      type: "reset";
      durationMs: number;
    }
  | {
      type: "sync";
      mode: TimerEngineMode;
      durationMs: number;
      elapsedMs: number;
      running: boolean;
      anchorEpochMs?: number;
    }
  | {
      type: "stop";
    };

export type TimerWorkerEvent =
  | {
      type: "tick";
      remainingMs: number;
      elapsedMs: number;
      durationMs: number;
      timestamp: number;
    }
  | {
      type: "complete";
      elapsedMs: number;
      durationMs: number;
      timestamp: number;
    };

export interface WallClockState {
  mode: TimerEngineMode;
  durationMs: number;
  baseElapsedMs: number;
  startedAtMs: number | null;
  running: boolean;
}

export interface WallClockSnapshot {
  elapsedMs: number;
  remainingMs: number;
  completed: boolean;
}

/**
 * Pure wall-clock computation from anchor timestamps.
 */
export function computeWallClockSnapshot(
  state: WallClockState,
  nowMs: number = Date.now()
): WallClockSnapshot {
  const delta =
    state.running && state.startedAtMs !== null
      ? Math.max(0, nowMs - state.startedAtMs)
      : 0;
  const rawElapsed = Math.max(0, state.baseElapsedMs + delta);

  if (state.mode === "stopwatch") {
    return {
      elapsedMs: rawElapsed,
      remainingMs: 0,
      completed: false,
    };
  }

  const clampedDuration = Math.max(0, state.durationMs);
  const clampedElapsed = Math.min(rawElapsed, clampedDuration);
  const remainingMs = Math.max(0, clampedDuration - clampedElapsed);
  const completed = state.running && clampedDuration > 0 && remainingMs <= 0;

  return {
    elapsedMs: clampedElapsed,
    remainingMs,
    completed,
  };
}

export interface TimerClockController {
  send(command: TimerWorkerCommand): void;
  dispose(): void;
}

export const WORKER_TICK_INTERVAL_MS = 200;

/**
 * Creates an in-process timer engine mirroring the Web Worker protocol.
 * Used both inside the Web Worker scope and as a main-thread fallback for
 * environments where `Worker` is unavailable (e.g., jsdom tests).
 */
export function createTimerEngineCore(
  emit: (event: TimerWorkerEvent) => void,
  options?: {
    now?: () => number;
    tickIntervalMs?: number;
  }
): TimerClockController {
  const getNow = options?.now ?? (() => Date.now());
  const tickIntervalMs = options?.tickIntervalMs ?? WORKER_TICK_INTERVAL_MS;

  let intervalId: ReturnType<typeof setInterval> | null = null;
  const state: WallClockState = {
    mode: "countdown",
    durationMs: 0,
    baseElapsedMs: 0,
    startedAtMs: null,
    running: false,
  };

  const clearLoop = () => {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  };

  const step = () => {
    if (!state.running) return;
    const now = getNow();
    const snap = computeWallClockSnapshot(state, now);

    emit({
      type: "tick",
      remainingMs: snap.remainingMs,
      elapsedMs: snap.elapsedMs,
      durationMs: state.durationMs,
      timestamp: now,
    });

    if (snap.completed) {
      state.running = false;
      state.baseElapsedMs = state.durationMs;
      state.startedAtMs = null;
      clearLoop();
      emit({
        type: "complete",
        elapsedMs: state.durationMs,
        durationMs: state.durationMs,
        timestamp: now,
      });
    }
  };

  const startLoop = () => {
    clearLoop();
    intervalId = setInterval(step, tickIntervalMs);
  };

  const send = (command: TimerWorkerCommand) => {
    const now = getNow();
    switch (command.type) {
      case "start": {
        state.mode = command.mode;
        state.durationMs = Math.max(0, command.durationMs);
        state.baseElapsedMs = Math.max(0, command.elapsedMs ?? 0);
        state.startedAtMs = command.startEpochMs ?? now;
        state.running = true;
        step();
        if (state.running) {
          startLoop();
        }
        break;
      }
      case "pause": {
        if (!state.running) return;
        const snap = computeWallClockSnapshot(state, now);
        state.baseElapsedMs = snap.elapsedMs;
        state.startedAtMs = null;
        state.running = false;
        clearLoop();
        emit({
          type: "tick",
          remainingMs: snap.remainingMs,
          elapsedMs: snap.elapsedMs,
          durationMs: state.durationMs,
          timestamp: now,
        });
        break;
      }
      case "resume": {
        if (state.running) return;
        state.startedAtMs = command.startEpochMs ?? now;
        state.running = true;
        step();
        if (state.running) {
          startLoop();
        }
        break;
      }
      case "reset": {
        clearLoop();
        state.durationMs = Math.max(0, command.durationMs);
        state.baseElapsedMs = 0;
        state.startedAtMs = null;
        state.running = false;
        emit({
          type: "tick",
          remainingMs: state.mode === "stopwatch" ? 0 : state.durationMs,
          elapsedMs: 0,
          durationMs: state.durationMs,
          timestamp: now,
        });
        break;
      }
      case "sync": {
        clearLoop();
        state.mode = command.mode;
        state.durationMs = Math.max(0, command.durationMs);
        state.baseElapsedMs = Math.max(0, command.elapsedMs);
        state.running = command.running;
        state.startedAtMs = command.running
          ? (command.anchorEpochMs ?? now)
          : null;
        const snap = computeWallClockSnapshot(state, now);
        emit({
          type: "tick",
          remainingMs: snap.remainingMs,
          elapsedMs: snap.elapsedMs,
          durationMs: state.durationMs,
          timestamp: now,
        });
        if (snap.completed) {
          state.running = false;
          state.baseElapsedMs = state.durationMs;
          state.startedAtMs = null;
          emit({
            type: "complete",
            elapsedMs: state.durationMs,
            durationMs: state.durationMs,
            timestamp: now,
          });
        } else if (state.running) {
          startLoop();
        }
        break;
      }
      case "stop": {
        clearLoop();
        state.running = false;
        state.startedAtMs = null;
        break;
      }
    }
  };

  const dispose = () => {
    clearLoop();
    state.running = false;
    state.startedAtMs = null;
  };

  return { send, dispose };
}

interface WorkerGlobalLike {
  postMessage: (message: TimerWorkerEvent) => void;
  onmessage: ((event: MessageEvent<TimerWorkerCommand>) => void) | null;
}

// Automatically wire up message handling ONLY when executing inside a Web Worker context
// (not on the main window thread or in jsdom test imports).
const isDedicatedWorkerScope =
  typeof window === "undefined" &&
  typeof self !== "undefined" &&
  typeof (self as unknown as Partial<WorkerGlobalLike>).postMessage ===
    "function";

if (isDedicatedWorkerScope) {
  const workerSelf = self as unknown as WorkerGlobalLike;
  const engine = createTimerEngineCore((event) => {
    workerSelf.postMessage(event);
  });
  workerSelf.onmessage = (event: MessageEvent<TimerWorkerCommand>) => {
    if (event.data && typeof event.data.type === "string") {
      engine.send(event.data);
    }
  };
}
