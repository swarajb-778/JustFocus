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
import { claimSound, holdTimerLock } from "@/hooks/useTabHeartbeat";
import { askOtherDevices } from "@/lib/otherDevices";
import { toServerTime } from "@/lib/serverClock";
import {
  createResilientWorkerController,
  createTimerEngineCore,
  type TimerClockController,
  type TimerEngineMode,
  type TimerWorkerCommand,
  type TimerWorkerEvent,
} from "@/workers/time-worker";
import {
  PARTIAL_CREDIT_CHECKPOINT_SEC,
  STOPWATCH_AWAY_LIMIT_SEC,
  formatBrowserTabTitle,
  formatDurationSummary,
  formatLocalDate,
  getFollowingBlockId,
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
  primeAlertAudio,
  primeAlertAudioOnNextTap,
  sendTimerNotification,
} from "@/features/timer/alertPlayer";
import { notifyStatsUpdated } from "@/features/stats/useStatsStore";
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
  /** Elapsed seconds that belong to someone or something else (late join, previous day). */
  creditOffsetSec: number;
  lastCheckpointAt: number | null;

  // Shared Room sync state
  roomControlled: boolean;
  lastRoomAction: RoomTimerAction;

  /** Mode chosen on another device or tab, waiting for the current segment to end. */
  heldMode: TimerMode | null;

  /** When somebody last pressed a button of this timer, on any device (server time). */
  changedAt: number;
  /**
   * A block that ran on while this device slept or was closed: the second it was at before
   * that, and the focus time until then. Another device may have stopped it meanwhile.
   */
  unconfirmed: { statId: string; atSec: number; sec: number } | null;

  // Injectable persistence backend for tests
  db: JustFocusDb;

  // Actions
  setDbAdapter: (db: JustFocusDb) => void;
  start: (options?: {
    now?: number;
    /** Not started by a person, so what happened on another device takes precedence. */
    isAutomatic?: boolean;
    /** ID for a block that has none yet. */
    blockId?: string;
  }) => void;
  pause: (options?: { now?: number }) => void;
  toggle: () => void;
  resetSegment: (options?: { now?: number }) => void;
  resetCycle: () => void;
  setPhase: (phase: TimerPhase) => void;
  skipBreak: (options?: { autoStart?: boolean; now?: number }) => void;
  recordLap: (now?: number) => StopwatchLap | null;
  setActiveTask: (task: ActiveFocusTask | null) => void;
  syncFromSettings: (settings: PomodoroTimerSettings) => void;
  /** Call before applying settings that were not changed in this tab. */
  holdMode: (incoming: PomodoroTimerSettings) => void;
  /**
   * From now on, credit goes to a new record because another account signed in.
   * Skip the flush once the database already belongs to that account.
   */
  restartCredit: (options?: { flush?: boolean }) => Promise<void>;
  completeCurrentSegment: (options?: {
    db?: JustFocusDb;
    now?: number;
    /** The block ended while the app was closed: record it without any fanfare. */
    silent?: boolean;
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
    options?: {
      isHost?: boolean;
      /** The host is the same person on another device, so this is their own timer. */
      isOwnRoom?: boolean;
      now?: number;
    }
  ) => void;
  clearRoomControl: () => void;

  // Lifecycle / test helpers
  handleWorkerEvent: (event: TimerWorkerEvent) => void;
  resetStoreForTest: () => void;
}

/** Credit bookkeeping of a segment that has not started yet. */
const FRESH_CREDIT = {
  activeStatId: null,
  segmentStartedAt: null,
  creditedSecInSegment: 0,
  creditOffsetSec: 0,
  lastCheckpointAt: null,
} as const;

/** Several devices finish the same block at slightly different moments. */
export const FINISH_TOLERANCE_SEC = 2;
/** Without a tick for this long, the device was asleep rather than busy. */
const ASLEEP_MS = 10_000;

let activeClockController: TimerClockController | null = null;
/** Tells other tabs that the current segment, running or paused, lives here. */
let ownedTimer: { statId: string; release: () => void } | null = null;
let completing: Promise<void> | null = null;
/** The state only has whole seconds, which is not enough to keep devices in step. */
let lastReading = { elapsedMs: 0, at: 0 };
/** Set while the other devices are asked what happened during a sleep. */
let asking: Promise<unknown> | null = null;

/** Resolves when a block that is just being completed has been recorded. */
export function whenCompleted(): Promise<void> {
  return completing ?? Promise.resolve();
}

/** Call after updating the state: the next owner reads what was saved by then. */
export function releaseTimerLockSafely(): void {
  ownedTimer?.release();
  ownedTimer = null;
}

/** Takes ownership of a segment with a lock that has already been granted. */
export function adoptTimerLock(statId: string, release: () => void): void {
  releaseTimerLockSafely();
  ownedTimer = { statId, release };
}

function ownTimer(statId: string): void {
  // Letting go of a lock only to request it again could hand it to another tab
  if (ownedTimer?.statId !== statId) adoptTimerLock(statId, holdTimerLock(statId));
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
    return createResilientWorkerController(
      onEvent,
      () =>
        new Worker(
          new URL("../../workers/timer-worker.entry.ts", import.meta.url),
          { type: "module" }
        )
    );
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

/** Shows a timer that is taken over instead of being started here. */
export function replaceClock(
  command: Extract<TimerWorkerCommand, { type: "sync" }>
): void {
  // A tick of the old one could be on its way, and would count for the new timer
  disposeController();
  lastReading = { elapsedMs: command.elapsedMs, at: Date.now() };
  getOrCreateController().send(command);
}

/** Elapsed seconds of the current block, with fractions while it is running. */
export function getElapsedSec(now: number): number {
  const { elapsedSec, isRunning } = useTimerStore.getState();
  const isUpToDate = Math.floor(lastReading.elapsedMs / 1000) === elapsedSec;
  if (!isRunning || !isUpToDate) return elapsedSec;
  return (lastReading.elapsedMs + now - lastReading.at) / 1000;
}

function disposeController(): void {
  if (activeClockController) {
    activeClockController.dispose();
    activeClockController = null;
  }
}

export function announceAbandonedStopwatch(elapsedSec: number): void {
  useAppStore
    .getState()
    .pushToast(
      `Stopwatch paused at ${formatDurationSummary(elapsedSec)}, because this device was away for hours.`,
      { durationMs: 10_000 }
    );
}

/** What is certain about a block, before counting time that nobody watched here. */
export function getCertainTime({
  activeStatId,
  creditedSecInSegment,
  creditOffsetSec,
}: Pick<
  TimerStoreState,
  "activeStatId" | "creditedSecInSegment" | "creditOffsetSec"
>): TimerStoreState["unconfirmed"] {
  if (!activeStatId) return null;
  return {
    statId: activeStatId,
    atSec: creditedSecInSegment,
    sec: creditedSecInSegment - creditOffsetSec,
  };
}

/** Later than every button known so far, even if this device's clock is a bit slow. */
function getPressTime({ changedAt }: TimerStoreState, now: number): number {
  return Math.max(toServerTime(now), changedAt + 1);
}

function isSameMoment(now: TimerStoreState, before: TimerStoreState): boolean {
  return (
    now.isRunning &&
    now.activeStatId === before.activeStatId &&
    now.elapsedSec === before.elapsedSec
  );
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

  ...FRESH_CREDIT,

  roomControlled: false,
  lastRoomAction: "idle",
  heldMode: null,
  changedAt: 0,
  unconfirmed: null,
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

    // Time focused today must not be added to the day the segment was started on
    const isFromEarlierDay =
      state.segmentStartedAt !== null &&
      formatLocalDate(new Date(state.segmentStartedAt)) !==
        formatLocalDate(new Date(now));
    const isFreshCredit = isFromEarlierDay || state.activeStatId === null;
    const statId = isFreshCredit
      ? (options?.blockId ?? ulid())
      : state.activeStatId!;
    const segmentStartedAt = isFromEarlierDay
      ? now
      : (state.segmentStartedAt ?? now);
    const elapsedMs = Math.max(0, state.elapsedSec * 1000);

    // Ensure a Focus Session is open when starting a timer
    useSessionStore.getState().ensureSession(now);
    useSessionStore.getState().touchActivity(now);

    ownTimer(statId);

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
      ...(isFromEarlierDay
        ? {
            creditOffsetSec: state.elapsedSec,
            creditedSecInSegment: state.elapsedSec,
          }
        : {}),
      lastRoomAction: state.hasStartedSegment ? "resume" : "start",
      ...(options?.isAutomatic ? {} : { changedAt: getPressTime(state, now) }),
    });

    useAppStore.getState().setTimerRunning(true);
    useAppStore.getState().completeChecklistItem("timer");
    if (options?.isAutomatic) primeAlertAudioOnNextTap();
    else primeAlertAudio();

    lastReading = { elapsedMs, at: now };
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
    // The lock is kept while paused, so another tab never adopts this timer too
    controller.send({ type: "pause" });

    set({
      isRunning: false,
      lastRoomAction: "pause",
      changedAt: getPressTime(state, now),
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

    // Segment-only reset: preserves `cycleCount` intact!
    set({
      durationSec: nextDuration,
      remainingSec: state.mode === "stopwatch" ? 0 : nextDuration,
      elapsedSec: 0,
      isRunning: false,
      hasStartedSegment: false,
      ...FRESH_CREDIT,
      laps: state.mode === "stopwatch" ? [] : state.laps,
      lastRoomAction: "reset",
      changedAt: getPressTime(state, now),
    });

    releaseTimerLockSafely();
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
    if (nextPhase === state.phase) return;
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

    set({
      phase: nextPhase,
      cycleCount:
        state.mode === "pomodoro" && state.phase === "longBreak"
          ? 0
          : state.cycleCount,
      durationSec: nextDuration,
      remainingSec: nextPhase === "stopwatch" ? 0 : nextDuration,
      elapsedSec: 0,
      isRunning: false,
      hasStartedSegment: false,
      ...FRESH_CREDIT,
      changedAt: getPressTime(state, Date.now()),
    });
    releaseTimerLockSafely();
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

    set({
      phase: nextPhase,
      cycleCount: nextCycleCount,
      durationSec: nextDuration,
      remainingSec: nextDuration,
      elapsedSec: 0,
      isRunning: false,
      hasStartedSegment: false,
      ...FRESH_CREDIT,
      lastRoomAction: "skip",
      changedAt: getPressTime(state, now),
    });

    releaseTimerLockSafely();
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
      if (state.hasStartedSegment && state.heldMode === nextMode) return;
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
      set({
        mode: nextMode,
        heldMode: null,
        phase: nextPhase,
        durationSec: nextDuration,
        remainingSec: nextMode === "stopwatch" ? 0 : nextDuration,
        elapsedSec: 0,
        isRunning: false,
        hasStartedSegment: false,
        cycleCount: 0,
        ...FRESH_CREDIT,
        laps: [],
      });
      releaseTimerLockSafely();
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

  holdMode: (incoming) => {
    if (get().hasStartedSegment) {
      set({ heldMode: resolveEffectiveTimerMode(incoming) });
    }
  },

  restartCredit: async (options) => {
    if (options?.flush ?? true) await get().flushPartialCredit();
    // Buttons pressed by somebody else don't count against the timer of this account
    set({ changedAt: 0, unconfirmed: null });
    const { hasStartedSegment, elapsedSec } = get();
    if (!hasStartedSegment) return;
    const statId = ulid();
    ownTimer(statId);
    set({
      activeStatId: statId,
      segmentStartedAt: Date.now(),
      creditedSecInSegment: elapsedSec,
      creditOffsetSec: elapsedSec,
      lastCheckpointAt: null,
    });
  },

  flushPartialCredit: async (options) => {
    const state = get();
    const targetSec = Math.floor(
      options?.forceDurationSec !== undefined
        ? options.forceDurationSec
        : state.elapsedSec
    );
    const creditOffsetSec = state.creditOffsetSec;
    const ownSec = targetSec - creditOffsetSec;
    if (ownSec < 1) return null;

    const now = options?.now ?? Date.now();
    const targetDb = options?.db ?? state.db;
    const statId = state.activeStatId ?? ulid();
    const segmentStartedAt = state.segmentStartedAt ?? now;
    const alreadyCredited = state.creditedSecInSegment;
    const deltaForSession = Math.max(0, targetSec - alreadyCredited);

    const record: FocusStatRecord = {
      id: statId,
      // Always the day the segment began: the row is rewritten under the same id,
      // so using "now" would move yesterday's focus time to today.
      date: formatLocalDate(new Date(segmentStartedAt)),
      timestamp: segmentStartedAt,
      duration: ownSec,
      expected:
        state.durationSec > creditOffsetSec
          ? state.durationSec - creditOffsetSec
          : undefined,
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
      const block = { id: statId, atSec: targetSec };
      const session = useSessionStore.getState();
      if (isBreakPhase(state.phase)) {
        session.recordBreakProgress(deltaForSession, now, block);
      } else {
        session.recordFocusProgress(deltaForSession, now, block);
      }
    }

    await targetDb.putStat(record);
    notifyStatsUpdated();
    return record;
  },

  completeCurrentSegment: async (options) => {
    if (completing) return completing;
    const silent = options?.silent ?? false;

    const complete = async () => {
      const state = get();
      const now = options?.now ?? Date.now();
      const targetDb = options?.db ?? state.db;
      const settings = getEffectiveTimerSettings();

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
      const blockId = get().activeStatId ?? undefined;

      const transition = getNextSegmentTransition({
        mode: state.mode,
        phase: state.phase,
        cycleCount: state.cycleCount,
        settings,
        activeTask: state.activeTask,
      });

      if (transition.completedFocusBlock) {
        useSessionStore.getState().recordTimerCompleted(now, blockId);
      }
      if (transition.completedFocusBlock) {
        useAppStore.getState().completeChecklistItem("complete");
      }

      // Audio chime
      if (!silent && settings.playSound && settings.alertSound !== "none") {
        void claimSound(blockId ?? ulid()).then((isMine) => {
          if (isMine) void playAlertSound(settings.alertSound, settings.alertVolume);
        });
      }

      // Browser Notification
      if (!silent && settings.showNotification) {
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
        if (!silent && settings.celebrate) {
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
        ...FRESH_CREDIT,
      });

      releaseTimerLockSafely();
      useAppStore.getState().setTimerRunning(false);

      if (!silent && transition.shouldAutoStart && !get().roomControlled) {
        get().start({
          now,
          isAutomatic: true,
          blockId: blockId && getFollowingBlockId(blockId),
        });
      }
    };

    completing = complete().finally(() => {
      completing = null;
    });
    return completing;
  },

  dismissCompletionBanner: () => set({ completionBanner: null }),

  getRoomSegmentPayload: (action, now = Date.now()) => {
    const state = get();
    return {
      action: action ?? state.lastRoomAction,
      phase: state.phase,
      mode: state.mode,
      durationSec: state.durationSec,
      // A stopwatch has nothing remaining, so rooms carry its elapsed time instead
      remainingSec:
        state.mode === "stopwatch" ? state.elapsedSec : state.remainingSec,
      isRunning: state.isRunning,
      startedAt: state.segmentStartedAt,
      updatedAt: now,
      cycleCount: state.cycleCount,
    };
  },

  applyRemoteRoomState: (remote, options) => {
    if (completing) {
      const applyAfterwards = () => get().applyRemoteRoomState(remote, options);
      void completing.then(applyAfterwards, applyAfterwards);
      return;
    }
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

    // E.g. the host closed the tab an hour ago: nobody here focused through it
    const endedBeforeArrival =
      remote.isRunning && !isStopwatch && remainingSec <= 0;
    const isRunning = remote.isRunning && !endedBeforeArrival;

    const state = get();
    const isNewSegment =
      !isHost &&
      (!state.roomControlled ||
        state.mode !== remote.mode ||
        state.phase !== remote.phase ||
        elapsedSec + FINISH_TOLERANCE_SEC < state.elapsedSec);
    if (isNewSegment && state.elapsedSec >= 1) {
      const wasAboutToFinish =
        state.roomControlled &&
        state.isRunning &&
        state.durationSec > 0 &&
        state.remainingSec <= FINISH_TOLERANCE_SEC;
      if (wasAboutToFinish) {
        void get()
          .completeCurrentSegment({ now })
          .then(() => get().applyRemoteRoomState(remote, options));
        return;
      }
      void get().flushPartialCredit({ now });
    }

    const hasStartedSegment =
      isRunning || (elapsedSec > 0 && remote.action !== "reset");

    set({
      mode: remote.mode,
      phase: remote.phase,
      durationSec,
      remainingSec,
      elapsedSec,
      isRunning,
      hasStartedSegment,
      cycleCount: remote.cycleCount,
      // Guests only get credit for the time they were actually in the room
      ...(isNewSegment
        ? {
            ...FRESH_CREDIT,
            creditedSecInSegment: elapsedSec,
            creditOffsetSec: elapsedSec,
          }
        : {}),
      ...(isHost ? { segmentStartedAt: remote.startedAt } : {}),
      // Joining somebody else's room replaces the own timer, on all devices
      ...(!isHost && !state.roomControlled && !options?.isOwnRoom
        ? { changedAt: getPressTime(state, now) }
        : {}),
      roomControlled: !isHost,
      lastRoomAction: remote.action,
    });

    if (isNewSegment) releaseTimerLockSafely();
    useAppStore.getState().setTimerRunning(isRunning);

    const controller = getOrCreateController();
    // Elapsed/remaining have already been drift-compensated to "now", so let
    // the local worker anchor subsequent wall-clock deltas to its own Date.now().
    controller.send({
      type: "sync",
      mode: engineMode,
      durationMs: durationSec * 1000,
      elapsedMs: elapsedSec * 1000,
      running: isRunning,
    });
  },

  clearRoomControl: () => {
    const { roomControlled, changedAt } = get();
    if (!roomControlled) return;
    // Keeps the credit earned in the room, then hands back the user's own timer
    get().resetSegment();
    set({ roomControlled: false, cycleCount: 0, changedAt });
    const settings = getEffectiveTimerSettings();
    const mode = resolveEffectiveTimerMode(settings);
    const phase = getInitialPhaseForMode(mode);
    const durationSec = getPhaseDurationSec(
      mode,
      phase,
      settings,
      get().activeTask
    );
    set({
      mode,
      phase,
      durationSec,
      remainingSec: mode === "stopwatch" ? 0 : durationSec,
    });
  },

  handleWorkerEvent: (event) => {
    if (event.type === "tick") {
      const silentMs = event.timestamp - lastReading.at;
      lastReading = { elapsedMs: event.elapsedMs, at: event.timestamp };
      const state = get();
      const isStopwatch =
        state.mode === "stopwatch" || state.phase === "stopwatch";
      const nextElapsedSec = Math.max(0, Math.floor(event.elapsedMs / 1000));
      const nextRemainingSec = isStopwatch
        ? 0
        : Math.max(0, Math.ceil(event.remainingMs / 1000));

      const isOwnTimer = state.isRunning && !state.roomControlled;
      if (isOwnTimer && silentMs > ASLEEP_MS && !asking) {
        const answer = askOtherDevices();
        if (answer && state.unconfirmed?.statId !== state.activeStatId) {
          set({ unconfirmed: getCertainTime(state) });
        }
        asking =
          answer?.finally(() => {
            asking = null;
          }) ?? null;
      }

      const missedSec = nextElapsedSec - state.elapsedSec;
      if (isStopwatch && isOwnTimer && missedSec > STOPWATCH_AWAY_LIMIT_SEC) {
        // The device slept through the night; that was not focus time
        const pauseAbandoned = () => {
          if (!isSameMoment(get(), state)) return;
          getOrCreateController().send({
            type: "sync",
            mode: "stopwatch",
            durationMs: 0,
            elapsedMs: state.elapsedSec * 1000,
            running: false,
          });
          set({ isRunning: false, lastRoomAction: "pause" });
          useAppStore.getState().setTimerRunning(false);
          void get().flushPartialCredit({ now: event.timestamp });
          announceAbandonedStopwatch(state.elapsedSec);
        };
        if (asking) void asking.then(pauseAbandoned);
        else pauseAbandoned();
        return;
      }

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
      // It was on its way when somebody stopped the timer
      if (!get().isRunning) return;
      const complete = () =>
        void get().completeCurrentSegment({ now: event.timestamp });
      if (!asking) return complete();
      // It ended while this device slept. Did another one go on, or stop it before?
      const before = get();
      void asking.then(() => {
        if (isSameMoment(get(), before)) complete();
      });
    }
  },

  resetStoreForTest: () => {
    disposeController();
    releaseTimerLockSafely();
    completing = null;
    asking = null;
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
      ...FRESH_CREDIT,
      roomControlled: false,
      lastRoomAction: "idle",
      heldMode: null,
      changedAt: 0,
      unconfirmed: null,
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
    // Re-run between segments to pick up a mode change that was held back
  }, [effectiveSettings.pomodorotimer, syncFromSettings, hasStartedSegment]);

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

/**
 * Runs `useTimerRuntime` in a component of its own. Used directly in the app shell,
 * the hook would re-render the whole dashboard on every tick.
 */
export function TimerRuntime(): null {
  useTimerRuntime();
  return null;
}

export { formatDurationSummary, isBreakPhase, isFocusPhase };
