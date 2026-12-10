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

export interface WorkerLike {
  postMessage: (command: TimerWorkerCommand) => void;
  terminate: () => void;
  onmessage: ((event: MessageEvent<TimerWorkerEvent>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
}

export const WORKER_LIVENESS_WATCHDOG_MS = 600;

/**
 * Wraps a browser Web Worker with automatic failover to the identical
 * wall-clock `createTimerEngineCore` on the main thread if the worker fails to
 * load (`onerror` / `onmessageerror`), throws on `postMessage`, or fails to
 * respond within `watchdogMs` after a running command.
 */
export function createResilientWorkerController(
  onEvent: (event: TimerWorkerEvent) => void,
  createWorker: () => WorkerLike,
  options?: {
    watchdogMs?: number;
    now?: () => number;
    tickIntervalMs?: number;
  }
): TimerClockController {
  const getNow = options?.now ?? (() => Date.now());
  const watchdogMs = options?.watchdogMs ?? WORKER_LIVENESS_WATCHDOG_MS;

  let worker: WorkerLike | null = null;
  let fallback: TimerClockController | null = null;
  let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  let workerAlive = false;
  let disposed = false;

  // Mirror state locally so failover replays exact wall-clock timing with 0ms loss
  const mirror: WallClockState = {
    mode: "countdown",
    durationMs: 0,
    baseElapsedMs: 0,
    startedAtMs: null,
    running: false,
  };

  const clearWatchdog = () => {
    if (watchdogTimer !== null) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  const terminateWorker = () => {
    if (worker) {
      try {
        worker.onmessage = null;
        worker.onerror = null;
        if ("onmessageerror" in worker) {
          worker.onmessageerror = null;
        }
        worker.terminate();
      } catch {
        // Ignore termination errors
      }
      worker = null;
    }
  };

  const activateFallback = () => {
    if (disposed || fallback) return;
    clearWatchdog();
    terminateWorker();
    fallback = createTimerEngineCore(onEvent, {
      now: getNow,
      tickIntervalMs: options?.tickIntervalMs,
    });
    if (mirror.running || mirror.durationMs > 0 || mirror.baseElapsedMs > 0) {
      fallback.send({
        type: "sync",
        mode: mirror.mode,
        durationMs: mirror.durationMs,
        elapsedMs: mirror.baseElapsedMs,
        running: mirror.running,
        anchorEpochMs: mirror.startedAtMs ?? undefined,
      });
    }
  };

  const armWatchdog = () => {
    if (disposed || workerAlive || fallback) return;
    clearWatchdog();
    watchdogTimer = setTimeout(() => {
      watchdogTimer = null;
      if (!workerAlive && !disposed) {
        activateFallback();
      }
    }, watchdogMs);
  };

  const updateMirror = (command: TimerWorkerCommand) => {
    const now = getNow();
    switch (command.type) {
      case "start":
        mirror.mode = command.mode;
        mirror.durationMs = Math.max(0, command.durationMs);
        mirror.baseElapsedMs = Math.max(0, command.elapsedMs ?? 0);
        mirror.startedAtMs = command.startEpochMs ?? now;
        mirror.running = true;
        break;
      case "pause": {
        if (mirror.running) {
          const snap = computeWallClockSnapshot(mirror, now);
          mirror.baseElapsedMs = snap.elapsedMs;
        }
        mirror.startedAtMs = null;
        mirror.running = false;
        break;
      }
      case "resume":
        if (!mirror.running) {
          mirror.startedAtMs = command.startEpochMs ?? now;
          mirror.running = true;
        }
        break;
      case "reset":
        mirror.durationMs = Math.max(0, command.durationMs);
        mirror.baseElapsedMs = 0;
        mirror.startedAtMs = null;
        mirror.running = false;
        break;
      case "sync":
        mirror.mode = command.mode;
        mirror.durationMs = Math.max(0, command.durationMs);
        mirror.baseElapsedMs = Math.max(0, command.elapsedMs);
        mirror.running = command.running;
        mirror.startedAtMs = command.running
          ? (command.anchorEpochMs ?? now)
          : null;
        break;
      case "stop":
        mirror.running = false;
        mirror.startedAtMs = null;
        break;
    }
  };

  try {
    worker = createWorker();
    worker.onmessage = (event: MessageEvent<TimerWorkerEvent>) => {
      if (disposed || fallback) return;
      if (event.data) {
        workerAlive = true;
        clearWatchdog();
        onEvent(event.data);
      }
    };
    worker.onerror = () => {
      activateFallback();
    };
    if ("onmessageerror" in worker) {
      worker.onmessageerror = () => {
        activateFallback();
      };
    }
  } catch {
    activateFallback();
  }

  const send = (command: TimerWorkerCommand) => {
    if (disposed) return;
    updateMirror(command);

    if (fallback) {
      fallback.send(command);
      return;
    }

    if (!worker) {
      activateFallback();
      return;
    }

    try {
      worker.postMessage(command);
    } catch {
      activateFallback();
      return;
    }

    const expectsTick =
      command.type === "start" ||
      command.type === "resume" ||
      (command.type === "sync" && command.running);

    if (expectsTick && !workerAlive) {
      armWatchdog();
    } else if (!mirror.running) {
      clearWatchdog();
    }
  };

  const dispose = () => {
    disposed = true;
    clearWatchdog();
    terminateWorker();
    if (fallback) {
      fallback.dispose();
      fallback = null;
    }
  };

  return { send, dispose };
}
