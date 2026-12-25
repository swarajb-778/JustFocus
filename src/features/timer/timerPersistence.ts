"use client";

import { useEffect } from "react";
import { useSessionStore } from "@/features/sessions/useSessionManager";
import { claimTimerLock } from "@/hooks/useTabHeartbeat";
import { readJson } from "@/lib/storage";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  STOPWATCH_AWAY_LIMIT_SEC,
  formatLocalDate,
  getPhaseDurationSec,
} from "./timerUtils";
import {
  adoptTimerLock,
  announceAbandonedStopwatch,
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
  "roomControlled",
] as const satisfies ReadonlyArray<keyof TimerStoreState>;

/** Everything needed to pick a timer up again after a reload or tab discard. */
type SavedTimer = Pick<
  TimerStoreState,
  Exclude<(typeof WATCHED_FIELDS)[number], "roomControlled"> | "elapsedSec"
> & { savedAt: number };

/** The segment this tab last saved or took over; any other belongs to another tab. */
let savedStatId: string | null = null;
let restoring: Promise<void> | null = null;

export function readSavedTimer(): SavedTimer | null {
  const saved = readJson<Partial<SavedTimer>>(TIMER_STORAGE_KEY);
  return saved &&
    Number.isFinite(saved.durationSec) &&
    Number.isFinite(saved.elapsedSec) &&
    Number.isFinite(saved.savedAt)
    ? (saved as SavedTimer)
    : null;
}

function writeSavedTimer(timer: SavedTimer | null): void {
  try {
    if (timer) {
      window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(timer));
    } else {
      window.localStorage.removeItem(TIMER_STORAGE_KEY);
    }
  } catch {
    // Storage full or blocked: the timer still runs, it just won't survive a reload
  }
}

export function persistTimer(now = Date.now()): void {
  const state = useTimerStore.getState();
  const isActive = state.hasStartedSegment && !state.roomControlled;
  const saved = readSavedTimer();
  // ponytail: one saved timer per browser. If two tabs run different timers, only
  // the one saved last survives a reload; key the entry by stat ID if that matters.
  const belongsToOtherTab =
    saved?.hasStartedSegment && saved.activeStatId !== savedStatId;
  if (!isActive && belongsToOtherTab) return;

  savedStatId = isActive ? state.activeStatId : null;
  writeSavedTimer(
    state.roomControlled
      ? null
      : {
          mode: state.mode,
          phase: state.phase,
          durationSec: state.durationSec,
          elapsedSec: state.elapsedSec,
          isRunning: state.isRunning,
          hasStartedSegment: state.hasStartedSegment,
          cycleCount: state.cycleCount,
          activeStatId: state.activeStatId,
          segmentStartedAt: state.segmentStartedAt,
          creditedSecInSegment: state.creditedSecInSegment,
          creditOffsetSec: state.creditOffsetSec,
          savedAt: now,
        }
  );
}

/** Between segments only the position in the cycle is worth keeping, for a day. */
function resumeCycle(saved: SavedTimer, now: number): void {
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

async function resumeSegment(saved: SavedTimer, now: number): Promise<void> {
  const isStopwatch = saved.mode === "stopwatch";
  const awaySec = saved.isRunning
    ? Math.max(0, Math.floor((now - saved.savedAt) / 1000))
    : 0;
  const isAbandoned = isStopwatch && awaySec > STOPWATCH_AWAY_LIMIT_SEC;
  const keepsRunning = saved.isRunning && !isAbandoned;
  const wallElapsedSec = saved.elapsedSec + (keepsRunning ? awaySec : 0);
  const elapsedSec = isStopwatch
    ? wallElapsedSec
    : Math.min(wallElapsedSec, saved.durationSec);

  const { mode: chosenMode } = useTimerStore.getState();
  useTimerStore.setState({
    mode: saved.mode,
    // The mode may have been changed elsewhere; this segment is finished first
    heldMode: chosenMode === saved.mode ? null : chosenMode,
    phase: saved.phase,
    cycleCount: saved.cycleCount,
    durationSec: saved.durationSec,
    elapsedSec,
    remainingSec: isStopwatch ? 0 : saved.durationSec - elapsedSec,
    hasStartedSegment: true,
    activeStatId: saved.activeStatId,
    segmentStartedAt: saved.segmentStartedAt,
    creditedSecInSegment: saved.creditedSecInSegment,
    creditOffsetSec: saved.creditOffsetSec,
  });

  const { completeCurrentSegment, flushPartialCredit, start } =
    useTimerStore.getState();
  if (!isStopwatch && elapsedSec >= saved.durationSec) {
    const endedAt =
      saved.savedAt + (saved.durationSec - saved.elapsedSec) * 1000;
    await completeCurrentSegment({ now: endedAt, silent: true });
    return;
  }
  await flushPartialCredit({ now });
  if (keepsRunning) start({ now });
  if (isAbandoned) announceAbandonedStopwatch(elapsedSec);
}

async function takeOverSavedTimer(now: number): Promise<void> {
  const saved = readSavedTimer();
  if (!saved) return;

  const isBusy = () => {
    const { hasStartedSegment, roomControlled } = useTimerStore.getState();
    return hasStartedSegment || roomControlled;
  };
  const statId = saved.hasStartedSegment ? saved.activeStatId : null;
  if (!statId) {
    const { mode } = useTimerStore.getState();
    if (!isBusy() && mode === saved.mode) resumeCycle(saved, now);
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
  restoring ??= takeOverSavedTimer(now);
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
    void restoreTimer().then(() =>
      useSessionStore.getState().checkIdleTimeout()
    );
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
