"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { ulid } from "ulid";
import confetti from "canvas-confetti";
import type {
  FocusStatRecord,
  PomodoroTimerSettings,
  RoomState,
  RoomTimerAction,
  TimerMode,
  TimerPhase,
} from "@/types";
import {
  DEFAULT_SETTINGS,
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { useAppStore } from "@/store/useAppStore";
import { justFocusDb, type JustFocusDb } from "@/db/indexedDb";
import { holdTimerLock } from "@/hooks/useTabHeartbeat";
import {
  createTimerEngineCore,
  type TimerClockController,
  type TimerEngineMode,
  type TimerWorkerCommand,
  type TimerWorkerEvent,
} from "@/workers/time-worker";
import {
  PARTIAL_CREDIT_CHECKPOINT_SEC,
  formatBrowserTabTitle,
  formatDurationSummary,
  formatLocalDate,
  getInitialPhaseForMode,
  getNextSegmentTransition,
  getPhaseDisplayLabel,
  getPhaseDurationSec,
  isBreakPhase,
  isFocusPhase,
  mapPhaseToStatType,
  resolveEffectiveTimerMode,
  type ActiveFocusTask,
} from "@/features/timer/timerUtils";
import {
  playAlertSound,
  sendTimerNotification,
} from "@/features/timer/alertPlayer";
import {
  calculateFocusStreak,
  useSessionStore,
} from "@/features/sessions/useSessionManager";

export interface StopwatchLap {
  id: string;
  lapNumber: number;
  lapSec: number;
  totalSec: number;
  timestamp: number;
}

export interface TimerCompletionBanner {
  id: string;
  completedPhase: TimerPhase;
  segmentSeconds: number;
  todayTotalSeconds: number;
  streakLength: number;
  createdAt: number;
}

export interface TimerStoreState {
  mode: TimerMode;
  phase: TimerPhase;
  durationSec: number;
  remainingSec: number;
  elapsedSec: number;
  isRunning: boolean;
  hasStartedSegment: boolean;
  cycleCount: number;
  totalCompletedFocusTimers: number;
  laps: StopwatchLap[];
  activeTask: ActiveFocusTask | null;
  completionBanner: TimerCompletionBanner | null;

  // Partial timer credit state
  activeStatId: string | null;
  segmentStartedAt: number | null;
  creditedSecInSegment: number;
  lastCheckpointAt: number | null;

  // Shared Room sync state
  roomControlled: boolean;
  lastRoomAction: RoomTimerAction;

  // Injectable persistence backend for tests
  db: JustFocusDb;

  // Actions
  setDbAdapter: (db: JustFocusDb) => void;
  start: (options?: { now?: number }) => void;
  pause: (options?: { now?: number }) => void;
  toggle: () => void;
  resetSegment: (options?: { now?: number }) => void;
  resetCycle: () => void;
  setPhase: (phase: TimerPhase) => void;
  skipBreak: (options?: { autoStart?: boolean; now?: number }) => void;
  recordLap: (now?: number) => StopwatchLap | null;
  setActiveTask: (task: ActiveFocusTask | null) => void;
  syncFromSettings: (settings: PomodoroTimerSettings) => void;
  completeCurrentSegment: (options?: {
    db?: JustFocusDb;
    now?: number;
  }) => Promise<void>;
  flushPartialCredit: (options?: {
    forceDurationSec?: number;
    db?: JustFocusDb;
    now?: number;
  }) => Promise<FocusStatRecord | null>;
  dismissCompletionBanner: () => void;

  // Shared Room Host / Follower sync hooks
  getRoomSegmentPayload: (action?: RoomTimerAction, now?: number) => RoomState;
  applyRemoteRoomState: (
    remote: RoomState,
    options?: { isHost?: boolean; now?: number }
  ) => void;
  clearRoomControl: () => void;

  // Lifecycle / test helpers
  handleWorkerEvent: (event: TimerWorkerEvent) => void;
  resetStoreForTest: () => void;
}

let activeClockController: TimerClockController | null = null;
let releaseActiveLock: (() => void) | null = null;
let completingGuard = false;

function releaseTimerLockSafely(): void {
  if (releaseActiveLock) {
    releaseActiveLock();
    releaseActiveLock = null;
  }
}

function getEffectiveTimerSettings(): PomodoroTimerSettings {
  return useSettingsStore.getState().effectiveSettings().pomodorotimer;
}

function createClockController(
  onEvent: (event: TimerWorkerEvent) => void
): TimerClockController {
  // Use dedicated Web Worker in real browser environments; fall back cleanly to
  // the identical wall-clock core in jsdom/SSR/environments without Workers.
  const canUseWebWorker =
    typeof window !== "undefined" &&
    typeof Worker === "function" &&
    process.env.NODE_ENV !== "test";

  if (canUseWebWorker) {
    try {
      const worker = new Worker(
        new URL("../../workers/time-worker.ts", import.meta.url),
        { type: "module" }
      );
      worker.onmessage = (event: MessageEvent<TimerWorkerEvent>) => {
        if (event.data) {
          onEvent(event.data);
        }
      };
      worker.onerror = () => {
        // Fallback if bundler/browser blocks module worker at runtime
      };
      return {
        send: (command: TimerWorkerCommand) => worker.postMessage(command),
        dispose: () => worker.terminate(),
      };
    } catch {
      // Fall through to main-thread wall-clock fallback
    }
  }

  return createTimerEngineCore(onEvent);
}

function getOrCreateController(): TimerClockController {
  if (!activeClockController) {
    activeClockController = createClockController((event) => {
      useTimerStore.getState().handleWorkerEvent(event);
    });
  }
  return activeClockController;
}

function disposeController(): void {
  if (activeClockController) {
    activeClockController.dispose();
    activeClockController = null;
  }
}

function triggerCelebrationConfetti(): void {
  if (typeof window === "undefined") return;
  if (
    typeof navigator !== "undefined" &&
    /jsdom/i.test(navigator.userAgent || "")
  ) {
    return;
  }
  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion) return;

  try {
    void confetti({
      particleCount: 70,
      spread: 68,
      origin: { y: 0.62 },
      colors: ["#7432ff", "#a78bfa", "#38bdf8", "#fb7185", "#fbbf24"],
      disableForReducedMotion: true,
    });
  } catch {
    // Ignore canvas-confetti errors in headless/jsdom environments
  }
}

const initialSettings = DEFAULT_SETTINGS.pomodorotimer;
const initialMode = resolveEffectiveTimerMode(initialSettings);
const initialPhase = getInitialPhaseForMode(initialMode);
const initialDuration = getPhaseDurationSec(
  initialMode,
  initialPhase,
  initialSettings
);

export const useTimerStore = create<TimerStoreState>()((set, get) => ({
  mode: initialMode,
  phase: initialPhase,
  durationSec: initialDuration,
  remainingSec: initialDuration,
  elapsedSec: 0,
  isRunning: false,
  hasStartedSegment: false,
  cycleCount: 0,
  totalCompletedFocusTimers: 0,
  laps: [],
  activeTask: null,
  completionBanner: null,

  activeStatId: null,
  segmentStartedAt: null,
  creditedSecInSegment: 0,
  lastCheckpointAt: null,

  roomControlled: false,
  lastRoomAction: "idle",
  db: justFocusDb,

  setDbAdapter: (db) => set({ db }),

  start: (options) => {
    const state = get();
    if (state.isRunning) return;

    const now = options?.now ?? Date.now();
    const engineMode: TimerEngineMode =
      state.mode === "stopwatch" || state.phase === "stopwatch"
        ? "stopwatch"
        : "countdown";

    // Re-sync duration if starting fresh on a zero-duration non-stopwatch phase
    let durationSec = state.durationSec;
    if (engineMode === "countdown" && durationSec <= 0) {
      durationSec = getPhaseDurationSec(
        state.mode,
        state.phase,
        getEffectiveTimerSettings(),
        state.activeTask
      );
    }

    const statId = state.activeStatId ?? ulid();
    const segmentStartedAt = state.segmentStartedAt ?? now;
    const elapsedMs = Math.max(0, state.elapsedSec * 1000);

    // Ensure a Focus Session is open when starting a timer
    useSessionStore.getState().ensureSession(now);
    useSessionStore.getState().touchActivity(now);

    releaseTimerLockSafely();
    releaseActiveLock = holdTimerLock(statId);

    set({
      durationSec,
      remainingSec:
        engineMode === "stopwatch"
          ? 0
          : Math.max(0, durationSec - state.elapsedSec),
      isRunning: true,
      hasStartedSegment: true,
      activeStatId: statId,
      segmentStartedAt,
      lastRoomAction: state.hasStartedSegment ? "resume" : "start",
    });

    useAppStore.getState().setTimerRunning(true);
    useAppStore.getState().completeChecklistItem("timer");

    const controller = getOrCreateController();
    controller.send({
      type: "start",
      mode: engineMode,
      durationMs: durationSec * 1000,
      elapsedMs,
      startEpochMs: now,
    });
  },

  pause: (options) => {
    const state = get();
    if (!state.isRunning) return;

    const now = options?.now ?? Date.now();
    const controller = getOrCreateController();
    controller.send({ type: "pause" });
    releaseTimerLockSafely();

    set({
      isRunning: false,
      lastRoomAction: "pause",
    });
    useAppStore.getState().setTimerRunning(false);
    useSessionStore.getState().touchActivity(now);

    void get().flushPartialCredit({ now });
  },

  toggle: () => {
    if (get().isRunning) {
      get().pause();
    } else {
      get().start();
    }
  },

  resetSegment: (options) => {
    const state = get();
    const now = options?.now ?? Date.now();

    // Flush any accrued partial credit BEFORE resetting the active segment
    if (state.elapsedSec >= 1) {
      void get().flushPartialCredit({ now });
    }

    const controller = getOrCreateController();
    const settings = getEffectiveTimerSettings();
    const nextDuration = getPhaseDurationSec(
      state.mode,
      state.phase,
      settings,
      state.activeTask
    );

    controller.send({ type: "reset", durationMs: nextDuration * 1000 });
    releaseTimerLockSafely();

    // Segment-only reset: preserves `cycleCount` intact!
    set({
      durationSec: nextDuration,
      remainingSec: state.mode === "stopwatch" ? 0 : nextDuration,
      elapsedSec: 0,
      isRunning: false,
      hasStartedSegment: false,
      activeStatId: null,
      segmentStartedAt: null,
      creditedSecInSegment: 0,
      lastCheckpointAt: null,
      laps: state.mode === "stopwatch" ? [] : state.laps,
      lastRoomAction: "reset",
    });

    useAppStore.getState().setTimerRunning(false);
    useSessionStore.getState().touchActivity(now);
  },

  resetCycle: () => {
    get().resetSegment();
    const settings = getEffectiveTimerSettings();
    const mode = resolveEffectiveTimerMode(settings);
    const phase = getInitialPhaseForMode(mode);
    const duration = getPhaseDurationSec(mode, phase, settings, get().activeTask);
    set({
      mode,
      phase,
      cycleCount: 0,
      durationSec: duration,
      remainingSec: mode === "stopwatch" ? 0 : duration,
      elapsedSec: 0,
      hasStartedSegment: false,
      laps: [],
    });
  },

  setPhase: (nextPhase) => {
    const state = get();
    if (state.elapsedSec >= 1) {
      void get().flushPartialCredit();
    }

    const settings = getEffectiveTimerSettings();
    const nextDuration = getPhaseDurationSec(
      state.mode,
      nextPhase,
      settings,
      state.activeTask
    );

    const controller = getOrCreateController();
    controller.send({ type: "reset", durationMs: nextDuration * 1000 });
    releaseTimerLockSafely();

    set({
      phase: nextPhase,
      durationSec: nextDuration,
      remainingSec: nextPhase === "stopwatch" ? 0 : nextDuration,
      elapsedSec: 0,
      isRunning: false,
      hasStartedSegment: false,
      activeStatId: null,
      segmentStartedAt: null,
      creditedSecInSegment: 0,
      lastCheckpointAt: null,
    });
    useAppStore.getState().setTimerRunning(false);
  },

  skipBreak: (options) => {
    const state = get();
    if (!isBreakPhase(state.phase)) return;

    const now = options?.now ?? Date.now();
    if (state.elapsedSec >= 1) {
      void get().flushPartialCredit({ now });
    }

    const settings = getEffectiveTimerSettings();
    const nextPhase = getInitialPhaseForMode(state.mode);
    const nextCycleCount =
      state.mode === "pomodoro" && state.phase === "longBreak"
        ? 0
        : state.cycleCount;
    const nextDuration = getPhaseDurationSec(
      state.mode,
      nextPhase,
      settings,
      state.activeTask
    );

    const controller = getOrCreateController();
    controller.send({ type: "reset", durationMs: nextDuration * 1000 });
    releaseTimerLockSafely();

    set({
      phase: nextPhase,
      cycleCount: nextCycleCount,
      durationSec: nextDuration,
      remainingSec: nextDuration,
      elapsedSec: 0,
      isRunning: false,
      hasStartedSegment: false,
      activeStatId: null,
      segmentStartedAt: null,
      creditedSecInSegment: 0,
      lastCheckpointAt: null,
      lastRoomAction: "skip",
    });

    useAppStore.getState().setTimerRunning(false);
    useSessionStore.getState().touchActivity(now);

    if (options?.autoStart) {
      get().start({ now });
    }
  },

  recordLap: (now = Date.now()) => {
    const state = get();
    if (state.mode !== "stopwatch") return null;
    const previousTotal =
      state.laps.length > 0 ? state.laps[0].totalSec : 0;
    const lap: StopwatchLap = {
      id: ulid(),
      lapNumber: state.laps.length + 1,
      lapSec: Math.max(0, state.elapsedSec - previousTotal),
      totalSec: state.elapsedSec,
      timestamp: now,
    };
    set({ laps: [lap, ...state.laps] });
    return lap;
  },

  setActiveTask: (task) => {
    const state = get();
    const prevTask = state.activeTask;
    const changed =
      prevTask?.ulid !== task?.ulid ||
      prevTask?.durationSec !== task?.durationSec ||
      prevTask?.name !== task?.name ||
      prevTask?.emoji !== task?.emoji;

    if (!changed) return;

    if (
      state.mode === "task" &&
      state.phase === "task" &&
      !state.isRunning &&
      !state.hasStartedSegment
    ) {
      const nextDuration = getPhaseDurationSec(
        "task",
        "task",
        getEffectiveTimerSettings(),
        task
      );
      set({
        activeTask: task,
        durationSec: nextDuration,
        remainingSec: nextDuration,
      });
      return;
    }

    set({ activeTask: task });
  },

  syncFromSettings: (settings) => {
    const state = get();
    if (state.roomControlled) return;

    const nextMode = resolveEffectiveTimerMode(settings);

    // If the user switched timer modes completely, transition cleanly
    if (nextMode !== state.mode) {
      if (state.elapsedSec >= 1) {
        void get().flushPartialCredit();
      }
      const nextPhase = getInitialPhaseForMode(nextMode);
      const nextDuration = getPhaseDurationSec(
        nextMode,
        nextPhase,
        settings,
        state.activeTask
      );
      if (activeClockController) {
        activeClockController.send({
          type: "reset",
          durationMs: nextDuration * 1000,
        });
      }
      releaseTimerLockSafely();
      set({
        mode: nextMode,
        phase: nextPhase,
        durationSec: nextDuration,
        remainingSec: nextMode === "stopwatch" ? 0 : nextDuration,
        elapsedSec: 0,
        isRunning: false,
        hasStartedSegment: false,
        cycleCount: 0,
        activeStatId: null,
        segmentStartedAt: null,
        creditedSecInSegment: 0,
        lastCheckpointAt: null,
        laps: [],
      });
      useAppStore.getState().setTimerRunning(false);
      return;
    }

    // If still idle before starting the segment, immediately reflect new configured duration
    if (!state.isRunning && !state.hasStartedSegment) {
      const nextDuration = getPhaseDurationSec(
        state.mode,
        state.phase,
        settings,
        state.activeTask
      );
      if (nextDuration !== state.durationSec) {
        set({
          durationSec: nextDuration,
          remainingSec: state.mode === "stopwatch" ? 0 : nextDuration,
        });
      }
    }
  },

  flushPartialCredit: async (options) => {
    const state = get();
    const targetSec = Math.floor(
      options?.forceDurationSec !== undefined
        ? options.forceDurationSec
        : state.elapsedSec
    );
    if (targetSec < 1) return null;

    const now = options?.now ?? Date.now();
    const targetDb = options?.db ?? state.db;
    const statId = state.activeStatId ?? ulid();
    const segmentStartedAt = state.segmentStartedAt ?? now;
    const alreadyCredited = state.creditedSecInSegment;
    const deltaForSession = Math.max(0, targetSec - alreadyCredited);

    const record: FocusStatRecord = {
      id: statId,
      date: formatLocalDate(new Date(now)),
      timestamp: segmentStartedAt,
      duration: targetSec,
      expected: state.durationSec > 0 ? state.durationSec : undefined,
      type: mapPhaseToStatType(state.mode, state.phase),
    };

    // Update credit watermark synchronously before async DB write so rapid calls
    // (e.g., checkpoint + pause/reset) never double-count into Session totals.
    set({
      activeStatId: statId,
      segmentStartedAt,
      creditedSecInSegment: Math.max(alreadyCredited, targetSec),
      lastCheckpointAt: now,
    });

    if (deltaForSession > 0) {
      if (isBreakPhase(state.phase)) {
        useSessionStore.getState().recordBreakProgress(deltaForSession, now);
      } else {
        useSessionStore.getState().recordFocusProgress(deltaForSession, now);
      }
    }

    await targetDb.putStat(record);
    return record;
  },

  completeCurrentSegment: async (options) => {
    if (completingGuard) return;
    completingGuard = true;

    try {
      const state = get();
      const now = options?.now ?? Date.now();
      const targetDb = options?.db ?? state.db;
      const settings = getEffectiveTimerSettings();

      releaseTimerLockSafely();
      if (activeClockController) {
        activeClockController.send({ type: "stop" });
      }

      const completedDurationSec =
        state.durationSec > 0 ? state.durationSec : state.elapsedSec;

      // Flush final full credit to IndexedDB + active Session
      await get().flushPartialCredit({
        forceDurationSec: completedDurationSec,
        db: targetDb,
        now,
      });

      const transition = getNextSegmentTransition({
        mode: state.mode,
        phase: state.phase,
        cycleCount: state.cycleCount,
        settings,
        activeTask: state.activeTask,
      });

      if (transition.completedFocusBlock) {
        useSessionStore.getState().recordTimerCompleted(now);
      }
      useAppStore.getState().completeChecklistItem("complete");

      // Audio chime
      if (settings.playSound && settings.alertSound !== "none") {
        void playAlertSound(settings.alertSound, settings.alertVolume);
      }

      // Browser Notification
      if (settings.showNotification) {
        const finishedLabel = getPhaseDisplayLabel(state.mode, state.phase);
        const nextLabel = getPhaseDisplayLabel(state.mode, transition.nextPhase);
        sendTimerNotification(
          `${finishedLabel} complete!`,
          transition.completedFocusBlock
            ? `Great job — time for ${nextLabel.toLowerCase()}.`
            : `Break finished — ready for ${nextLabel.toLowerCase()}.`
        );
      }

      // Confetti + v2.6 Today's Focus Total banner on focus block completion
      let nextBanner: TimerCompletionBanner | null = state.completionBanner;
      if (transition.completedFocusBlock) {
        if (settings.celebrate) {
          triggerCelebrationConfetti();
        }
        const allStats = await targetDb.getAllStats();
        const todayDate = formatLocalDate(new Date(now));
        const { streakLength, todayFocusSeconds } = calculateFocusStreak(
          allStats,
          { todayDate }
        );
        nextBanner = {
          id: ulid(),
          completedPhase: state.phase,
          segmentSeconds: completedDurationSec,
          todayTotalSeconds: Math.max(todayFocusSeconds, completedDurationSec),
          streakLength,
          createdAt: now,
        };
      }

      if (typeof window !== "undefined") {
        const detail = {
          mode: state.mode,
          completedPhase: state.phase,
          nextPhase: transition.nextPhase,
          durationSec: completedDurationSec,
        };
        window.dispatchEvent(new CustomEvent("justfocus:timer-done", { detail }));
        window.dispatchEvent(new CustomEvent("timerDone", { detail }));
      }

      set({
        phase: transition.nextPhase,
        cycleCount: transition.nextCycleCount,
        durationSec: transition.nextDurationSec,
        remainingSec:
          transition.nextPhase === "stopwatch" ? 0 : transition.nextDurationSec,
        elapsedSec: 0,
        isRunning: false,
        hasStartedSegment: false,
        totalCompletedFocusTimers: transition.completedFocusBlock
          ? state.totalCompletedFocusTimers + 1
          : state.totalCompletedFocusTimers,
        completionBanner: nextBanner,
        activeStatId: null,
        segmentStartedAt: null,
        creditedSecInSegment: 0,
        lastCheckpointAt: null,
      });

      useAppStore.getState().setTimerRunning(false);

      if (transition.shouldAutoStart && !get().roomControlled) {
        get().start({ now });
      }
    } finally {
      completingGuard = false;
    }
  },

  dismissCompletionBanner: () => set({ completionBanner: null }),

  getRoomSegmentPayload: (action, now = Date.now()) => {
    const state = get();
    return {
      action: action ?? state.lastRoomAction,
      phase: state.phase,
      mode: state.mode,
      durationSec: state.durationSec,
      remainingSec: state.remainingSec,
      isRunning: state.isRunning,
      startedAt: state.segmentStartedAt,
      updatedAt: now,
      cycleCount: state.cycleCount,
    };
  },

  applyRemoteRoomState: (remote, options) => {
    const now = options?.now ?? Date.now();
    const isHost = options?.isHost ?? false;
    const isStopwatch =
      remote.mode === "stopwatch" || remote.phase === "stopwatch";
    const engineMode: TimerEngineMode = isStopwatch ? "stopwatch" : "countdown";

    // Drift-compensate based on host's updatedAt timestamp when running
    const anchor = remote.updatedAt || remote.startedAt || now;
    const driftSec = remote.isRunning
      ? Math.max(0, Math.floor((now - anchor) / 1000))
      : 0;

    const durationSec = Math.max(0, remote.durationSec);
    const remainingSec = isStopwatch
      ? 0
      : Math.max(0, remote.remainingSec - driftSec);
    const elapsedSec = isStopwatch
      ? Math.max(0, remote.remainingSec + driftSec)
      : Math.max(0, durationSec - remainingSec);

    const hasStartedSegment =
      remote.isRunning || (elapsedSec > 0 && remote.action !== "reset");

    set({
      mode: remote.mode,
      phase: remote.phase,
      durationSec,
      remainingSec,
      elapsedSec,
      isRunning: remote.isRunning,
      hasStartedSegment,
      cycleCount: remote.cycleCount,
      segmentStartedAt: remote.startedAt,
      roomControlled: !isHost,
      lastRoomAction: remote.action,
    });

    useAppStore.getState().setTimerRunning(remote.isRunning);

    const controller = getOrCreateController();
    // Elapsed/remaining have already been drift-compensated to "now", so let
    // the local worker anchor subsequent wall-clock deltas to its own Date.now().
    controller.send({
      type: "sync",
      mode: engineMode,
      durationMs: durationSec * 1000,
      elapsedMs: elapsedSec * 1000,
      running: remote.isRunning,
    });
  },

  clearRoomControl: () => set({ roomControlled: false }),

  handleWorkerEvent: (event) => {
    if (event.type === "tick") {
      const state = get();
      const isStopwatch =
        state.mode === "stopwatch" || state.phase === "stopwatch";
      const nextElapsedSec = Math.max(0, Math.floor(event.elapsedMs / 1000));
      const nextRemainingSec = isStopwatch
        ? 0
        : Math.max(0, Math.ceil(event.remainingMs / 1000));

      if (
        nextElapsedSec !== state.elapsedSec ||
        nextRemainingSec !== state.remainingSec
      ) {
        set({
          elapsedSec: nextElapsedSec,
          remainingSec: nextRemainingSec,
        });
      }

      // Checkpoint partial credit every 30 seconds while running
      if (
        state.isRunning &&
        nextElapsedSec - state.creditedSecInSegment >=
          PARTIAL_CREDIT_CHECKPOINT_SEC
      ) {
        void get().flushPartialCredit({
          forceDurationSec: nextElapsedSec,
          now: event.timestamp,
        });
      }
      return;
    }

    if (event.type === "complete") {
      void get().completeCurrentSegment({ now: event.timestamp });
    }
  },

  resetStoreForTest: () => {
    disposeController();
    releaseTimerLockSafely();
    completingGuard = false;
    const defaults = DEFAULT_SETTINGS.pomodorotimer;
    const mode = resolveEffectiveTimerMode(defaults);
    const phase = getInitialPhaseForMode(mode);
    const duration = getPhaseDurationSec(mode, phase, defaults);
    set({
      mode,
      phase,
      durationSec: duration,
      remainingSec: duration,
      elapsedSec: 0,
      isRunning: false,
      hasStartedSegment: false,
      cycleCount: 0,
      totalCompletedFocusTimers: 0,
      laps: [],
      activeTask: null,
      completionBanner: null,
      activeStatId: null,
      segmentStartedAt: null,
      creditedSecInSegment: 0,
      lastCheckpointAt: null,
      roomControlled: false,
      lastRoomAction: "idle",
      db: justFocusDb,
    });
    useAppStore.getState().setTimerRunning(false);
  },
}));

/**
 * Runtime binder hook: synchronizes effective settings into the timer store,
 * keeps `document.title` live (`⚡ 24:59 · Focus` / `☕ 04:59 · Break`), and
 * flushes partial credit on `beforeunload` / `pagehide`.
 */
export function useTimerRuntime(): void {
  const effectiveSettings = useEffectiveSettings();
  const mode = useTimerStore((s) => s.mode);
  const phase = useTimerStore((s) => s.phase);
  const remainingSec = useTimerStore((s) => s.remainingSec);
  const elapsedSec = useTimerStore((s) => s.elapsedSec);
  const isRunning = useTimerStore((s) => s.isRunning);
  const hasStartedSegment = useTimerStore((s) => s.hasStartedSegment);
  const syncFromSettings = useTimerStore((s) => s.syncFromSettings);
  const flushPartialCredit = useTimerStore((s) => s.flushPartialCredit);

  // Keep timer store synchronized with effective settings
  useEffect(() => {
    syncFromSettings(effectiveSettings.pomodorotimer);
  }, [effectiveSettings.pomodorotimer, syncFromSettings]);

  // Browser tab title sync
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = formatBrowserTabTitle({
      mode,
      phase,
      remainingSec,
      elapsedSec,
      isRunning,
      hasStartedSegment,
    });
  }, [mode, phase, remainingSec, elapsedSec, isRunning, hasStartedSegment]);

  // Partial credit flush on tab unload / pagehide
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleUnload = () => {
      const current = useTimerStore.getState();
      if (current.elapsedSec >= 1) {
        void flushPartialCredit({ now: Date.now() });
      }
    };
    window.addEventListener("beforeunload", handleUnload);
    window.addEventListener("pagehide", handleUnload);
    return () => {
      window.removeEventListener("beforeunload", handleUnload);
      window.removeEventListener("pagehide", handleUnload);
    };
  }, [flushPartialCredit]);
}

export { formatDurationSummary, isBreakPhase, isFocusPhase };
