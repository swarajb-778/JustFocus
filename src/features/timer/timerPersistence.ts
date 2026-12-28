"use client";

import { useEffect } from "react";
import { useSessionStore } from "@/features/sessions/useSessionManager";
import { claimTimerLock } from "@/hooks/useTabHeartbeat";
import { readDataOwner, readJson } from "@/lib/storage";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { primeAlertAudioOnNextTap } from "./alertPlayer";
import {
  STOPWATCH_AWAY_LIMIT_SEC,
  VALID_TIMER_MODES,
  VALID_TIMER_PHASES,
  formatLocalDate,
  getPhaseDurationSec,
  resolveEffectiveTimerMode,
} from "./timerUtils";
import {
  adoptTimerLock,
  announceAbandonedStopwatch,
  getCertainTime,
  getElapsedSec,
  releaseTimerLockSafely,
  replaceClock,
  useTimerStore,
  type TimerStoreState,
} from "./useTimerStore";

export const TIMER_STORAGE_KEY = "justfocus_timer_v1";

/** `elapsedSec` is saved but not watched: the wall clock is enough to recompute it. */
const WATCHED_FIELDS = [
  "mode",
  "phase",
  "durationSec",
  "isRunning",
  "hasStartedSegment",
  "cycleCount",
  "activeStatId",
  "segmentStartedAt",
  "creditedSecInSegment",
  "creditOffsetSec",
  "changedAt",
  "roomControlled",
] as const satisfies ReadonlyArray<keyof TimerStoreState>;

/** Everything needed to continue a timer in another page load, or on another device. */
export type TimerSnapshot = Pick<
  TimerStoreState,
  Exclude<(typeof WATCHED_FIELDS)[number], "roomControlled"> | "elapsedSec"
> & {
  savedAt: number;
};

type SavedTimer = TimerSnapshot & {
  /** Whose focus time this is; `null` before the first sign-in. */
  ownerId: string | null;
};

/** Checks a timer that was read from storage or from the cloud. */
export function parseTimer<T extends TimerSnapshot>(value: unknown): T | null {
  const timer = value as Partial<T> | null;
  const isValid =
    timer &&
    VALID_TIMER_MODES.has(timer.mode!) &&
    VALID_TIMER_PHASES.has(timer.phase!) &&
    (typeof timer.activeStatId === "string" || !timer.hasStartedSegment) &&
    [
      timer.durationSec,
      timer.elapsedSec,
      timer.cycleCount,
      timer.creditedSecInSegment,
      timer.creditOffsetSec,
      timer.savedAt,
    ].every(Number.isFinite);
  if (!isValid) return null;
  // Older versions didn't save when somebody last pressed a button
  const changedAt = timer.changedAt ?? timer.segmentStartedAt ?? 0;
  return { ...(timer as T), changedAt };
}

/** The segment this tab last saved or took over; any other belongs to another tab. */
let savedStatId: string | null = null;
let restoring: Promise<void> | null = null;

/** One entry for all tabs: whichever timer was saved last is continued by a new tab. */
const sharedStorage = (): Storage => window.localStorage;
/** Survives a reload, but only this tab can see it. */
const ownStorage = (): Storage => window.sessionStorage;

export function readSavedTimer(getStorage = sharedStorage): SavedTimer | null {
  const saved = parseTimer<SavedTimer>(readJson(TIMER_STORAGE_KEY, getStorage));
  // Another account may have signed in while the tab with this timer was asleep
  const isSomeoneElses = saved?.ownerId && saved.ownerId !== readDataOwner();
  return isSomeoneElses ? null : saved;
}

function writeSavedTimer(
  timer: SavedTimer | null,
  getStorage: () => Storage
): void {
  try {
    if (timer) getStorage().setItem(TIMER_STORAGE_KEY, JSON.stringify(timer));
    else getStorage().removeItem(TIMER_STORAGE_KEY);
  } catch {
    // Storage full or blocked: the timer still runs, it just won't survive a reload
  }
}

export function takeSnapshot(now = Date.now()): TimerSnapshot {
  const state = useTimerStore.getState();
  return {
    mode: state.mode,
    phase: state.phase,
    durationSec: state.durationSec,
    elapsedSec: getElapsedSec(now),
    isRunning: state.isRunning,
    hasStartedSegment: state.hasStartedSegment,
    cycleCount: state.cycleCount,
    activeStatId: state.activeStatId,
    segmentStartedAt: state.segmentStartedAt,
    creditedSecInSegment: state.creditedSecInSegment,
    creditOffsetSec: state.creditOffsetSec,
    changedAt: state.changedAt,
    savedAt: now,
  };
}

export function persistTimer(now = Date.now()): void {
  const state = useTimerStore.getState();
  const timer: SavedTimer | null = state.roomControlled
    ? null
    : { ...takeSnapshot(now), ownerId: readDataOwner() };
  writeSavedTimer(timer, ownStorage);

  const isActive = timer?.hasStartedSegment ?? false;
  const saved = readSavedTimer();
  const belongsToOtherTab =
    saved?.hasStartedSegment && saved.activeStatId !== savedStatId;
  if (!isActive && belongsToOtherTab) return;

  savedStatId = isActive ? state.activeStatId : null;
  writeSavedTimer(timer, sharedStorage);
}

/** Where a timer stands now, including the time since it was saved. */
function projectTimer(saved: TimerSnapshot, now: number) {
  const isStopwatch = saved.mode === "stopwatch";
  const awayMs = saved.isRunning ? Math.max(0, now - saved.savedAt) : 0;
  const isAbandoned =
    isStopwatch && awayMs / 1000 > STOPWATCH_AWAY_LIMIT_SEC;
  const elapsedMs = saved.elapsedSec * 1000 + (isAbandoned ? 0 : awayMs);
  const durationMs = saved.durationSec * 1000;
  return {
    isStopwatch,
    isAbandoned,
    isRunning: saved.isRunning && !isAbandoned,
    elapsedMs: isStopwatch ? elapsedMs : Math.min(elapsedMs, durationMs),
    isOver: !isStopwatch && elapsedMs >= durationMs,
    endedAt: saved.savedAt + durationMs - saved.elapsedSec * 1000,
  };
}

/** Whether a running block has reached its end, noticed by anybody or not. */
export function hasRunOut(timer: TimerSnapshot, now = Date.now()): boolean {
  return timer.isRunning && projectTimer(timer, now).isOver;
}

/** Between segments only the position in the cycle is worth keeping, for a day. */
function resumeCycle(saved: TimerSnapshot, now: number): void {
  const isSameDay =
    formatLocalDate(new Date(saved.savedAt)) === formatLocalDate(new Date(now));
  if (!isSameDay) return;
  const settings = useSettingsStore.getState().effectiveSettings();
  const durationSec = getPhaseDurationSec(
    saved.mode,
    saved.phase,
    settings.pomodorotimer,
    useTimerStore.getState().activeTask
  );
  useTimerStore.setState({
    phase: saved.phase,
    cycleCount: saved.cycleCount,
    durationSec,
    remainingSec: saved.mode === "stopwatch" ? 0 : durationSec,
  });
}

/** The parts of the state that a started block brings with it. */
function toState(timer: TimerSnapshot, elapsedSec: number) {
  const chosenMode = resolveEffectiveTimerMode(
    useSettingsStore.getState().effectiveSettings().pomodorotimer
  );
  return {
    mode: timer.mode,
    // The mode may have been changed elsewhere; this segment is finished first
    heldMode: chosenMode === timer.mode ? null : chosenMode,
    phase: timer.phase,
    cycleCount: timer.cycleCount,
    durationSec: timer.durationSec,
    elapsedSec,
    remainingSec:
      timer.mode === "stopwatch" ? 0 : timer.durationSec - elapsedSec,
    hasStartedSegment: true,
    activeStatId: timer.activeStatId,
    segmentStartedAt: timer.segmentStartedAt,
    creditedSecInSegment: timer.creditedSecInSegment,
    creditOffsetSec: timer.creditOffsetSec,
    changedAt: timer.changedAt,
  };
}

async function resumeSegment(saved: SavedTimer, now: number): Promise<void> {
  const view = projectTimer(saved, now);
  const elapsedSec = Math.floor(view.elapsedMs / 1000);
  useTimerStore.setState({
    ...toState(saved, elapsedSec),
    unconfirmed:
      saved.isRunning && saved.ownerId !== null ? getCertainTime(saved) : null,
  });

  const { completeCurrentSegment, flushPartialCredit, start } =
    useTimerStore.getState();
  if (view.isOver) {
    await completeCurrentSegment({ now: view.endedAt, silent: true });
    return;
  }
  await flushPartialCredit({ now });
  if (view.isRunning) start({ now, isAutomatic: true });
  if (view.isAbandoned) announceAbandonedStopwatch(elapsedSec);
}

/** Devices that show the same second, give or take, are not worth correcting. */
const IN_STEP_SEC = 2;

/**
 * Shows the timer as another device left it, in place of the one here. The screen changes
 * at once; the promise is about recording the focus time.
 */
export async function followTimer(
  timer: TimerSnapshot,
  now = Date.now()
): Promise<void> {
  const before = useTimerStore.getState();
  if (!timer.hasStartedSegment) {
    if (before.hasStartedSegment) before.resetSegment({ now });
    if (useTimerStore.getState().mode === timer.mode) resumeCycle(timer, now);
    useTimerStore.setState({ changedAt: timer.changedAt });
    return;
  }

  const view = projectTimer(timer, now);
  const elapsedSec = Math.floor(view.elapsedMs / 1000);
  const isSameBlock = before.activeStatId === timer.activeStatId;
  if (
    isSameBlock &&
    before.isRunning === view.isRunning &&
    Math.abs(before.elapsedSec - elapsedSec) <= IN_STEP_SEC
  ) {
    useTimerStore.setState({ changedAt: timer.changedAt });
    return;
  }

  useTimerStore.setState({
    ...toState(timer, elapsedSec),
    isRunning: view.isRunning,
    lastRoomAction: view.isRunning ? "resume" : "pause",
    ...(isSameBlock ? {} : { laps: [] }),
  });
  if (!isSameBlock) releaseTimerLockSafely();
  useAppStore.getState().setTimerRunning(view.isRunning);
  if (view.isRunning) primeAlertAudioOnNextTap();
  replaceClock({
    type: "sync",
    mode: view.isStopwatch ? "stopwatch" : "countdown",
    durationMs: timer.durationSec * 1000,
    elapsedMs: view.elapsedMs,
    running: view.isRunning && !view.isOver,
  });

  const { completeCurrentSegment, flushPartialCredit } = useTimerStore.getState();
  if (view.isOver && view.isRunning) {
    await completeCurrentSegment({ now: view.endedAt, silent: true });
    return;
  }
  await flushPartialCredit({ now });
}

/** The user may have started something while this tab was waiting for a lock. */
function isBusy(): boolean {
  const { hasStartedSegment, roomControlled } = useTimerStore.getState();
  return hasStartedSegment || roomControlled;
}

/** This tab's own timer as it is now, or `null` if another tab has finished it. */
async function findLatestVersion(own: SavedTimer): Promise<SavedTimer | null> {
  const shared = readSavedTimer();
  if (shared?.activeStatId === own.activeStatId) {
    return shared.savedAt > own.savedAt ? shared : own;
  }
  // While this tab was asleep, another one may have continued the timer to its end.
  // The focus time credited to it is then ahead of what this tab last knew.
  const { db } = useTimerStore.getState();
  const credited = own.activeStatId ? await db.getStat(own.activeStatId) : null;
  const knownSec = own.elapsedSec - own.creditOffsetSec;
  return (credited?.duration ?? 0) > knownSec ? null : own;
}

/**
 * After a reload: continues this tab's own timer, although another tab may have saved
 * a different one since. Resolves to false when there is none, or no longer.
 */
async function takeOverOwnTimer(now: number): Promise<boolean> {
  const own = readSavedTimer(ownStorage);
  const statId = own?.hasStartedSegment ? own.activeStatId : null;
  if (!own || !statId) return false;

  const releaseLock = await claimTimerLock(statId);
  if (!releaseLock) return false;

  const latest = await findLatestVersion(own);
  if (!latest || isBusy()) {
    releaseLock();
    return false;
  }
  savedStatId = statId;
  adoptTimerLock(statId, releaseLock);
  await resumeSegment(latest, now);
  return true;
}

async function takeOverSavedTimer(now: number): Promise<void> {
  const saved = readSavedTimer();
  if (!saved) return;

  const statId = saved.hasStartedSegment ? saved.activeStatId : null;
  if (!statId) {
    if (isBusy()) return;
    if (useTimerStore.getState().mode === saved.mode) resumeCycle(saved, now);
    useTimerStore.setState({ changedAt: saved.changedAt });
    return;
  }

  const releaseLock = await claimTimerLock(statId);
  if (!releaseLock) return; // still alive in another open tab

  // Its owner may have finished or reset it while this tab was waiting
  const current = readSavedTimer();
  if (!current?.hasStartedSegment || current.activeStatId !== statId) {
    releaseLock();
    return takeOverSavedTimer(now);
  }
  if (isBusy()) {
    releaseLock();
    return;
  }
  savedStatId = statId;
  adoptTimerLock(statId, releaseLock);
  await resumeSegment(current, now);
}

/** Picks up the timer of a reloaded, closed or discarded tab, once per page load. */
export function restoreTimer(now = Date.now()): Promise<void> {
  restoring ??= takeOverOwnTimer(now).then((isRestored) =>
    isRestored ? undefined : takeOverSavedTimer(now)
  );
  return restoring;
}

/** Keeps the timer across reloads and discarded tabs. Mount once, in the app shell. */
export function useTimerPersistence(): void {
  useEffect(() => {
    // Before restoring, so that a restored block is saved as soon as it changes
    const unsubscribe = useTimerStore.subscribe((state, previous) => {
      if (WATCHED_FIELDS.some((field) => state[field] !== previous[field])) {
        persistTimer();
      }
    });
    const saveIfStarted = () => {
      if (useTimerStore.getState().hasStartedSegment) persistTimer();
    };
    window.addEventListener("pagehide", saveIfStarted);

    // Not earlier: a block that ended while the app was closed belongs to its session
    void restoreTimer().then(() => {
      // With an account, the session may have gone on elsewhere: the cloud sync checks
      if (readDataOwner() === null) {
        void useSessionStore.getState().checkIdleTimeout();
      }
    });
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", saveIfStarted);
    };
  }, []);
}

/** Forgets what this "page load" knew, so tests can simulate a reload. */
export function resetTimerPersistenceForTest(): void {
  savedStatId = null;
  restoring = null;
}
