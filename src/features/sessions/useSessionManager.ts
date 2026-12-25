"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { ulid } from "ulid";
import type {
  FocusSessionRecord,
  FocusStatRecord,
  SessionReviewData,
} from "@/types";
import { justFocusDb, type JustFocusDb } from "@/db/indexedDb";
import { useAppStore } from "@/store/useAppStore";
import { formatLocalDate } from "@/features/timer/timerUtils";

export const SESSION_IDLE_TIMEOUT_MS = 20 * 60 * 1000; // 1,200,000 ms (20 minutes)
export const SESSION_IDLE_CHECK_INTERVAL_MS = 30_000;
export const ACTIVE_SESSION_STORAGE_KEY = "justfocus_active_session_v1";

export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100] as const;
export type StreakMilestone = (typeof STREAK_MILESTONES)[number];

const FOCUS_STAT_TYPES = new Set([
  "pomodoro",
  "countdown",
  "stopwatch",
  "taskEta",
]);

export interface ActiveSessionState {
  id: string;
  startedAt: number;
  lastActivityAt: number;
  focusSeconds: number;
  breakSeconds: number;
  timersCompleted: number;
  tasksCompleted: number;
  /** The tasks among those that can still be taken back, by unticking them. */
  countedTasks?: string[];
}

function addLocalDays(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return formatLocalDate(date);
}

/**
 * Pure helper computing current daily focus streak and today's total focus seconds
 * from historical `FocusStatRecord` entries.
 */
export function calculateFocusStreak(
  stats: readonly FocusStatRecord[],
  options?: {
    todayDate?: string;
    extraTodayFocusSeconds?: number;
  }
): {
  streakLength: number;
  todayFocusSeconds: number;
  activeDates: string[];
} {
  const todayDate = options?.todayDate ?? formatLocalDate(new Date());
  const extraToday = Math.max(0, Math.floor(options?.extraTodayFocusSeconds ?? 0));

  const dailyFocusTotals = new Map<string, number>();
  for (const record of stats) {
    if (!FOCUS_STAT_TYPES.has(record.type)) continue;
    if (record.duration <= 0) continue;
    dailyFocusTotals.set(
      record.date,
      (dailyFocusTotals.get(record.date) ?? 0) + record.duration
    );
  }

  if (extraToday > 0) {
    dailyFocusTotals.set(
      todayDate,
      (dailyFocusTotals.get(todayDate) ?? 0) + extraToday
    );
  }

  const todayFocusSeconds = Math.floor(dailyFocusTotals.get(todayDate) ?? 0);
  const activeDateSet = new Set(
    Array.from(dailyFocusTotals.entries())
      .filter(([, total]) => total > 0)
      .map(([date]) => date)
  );

  // Start counting backwards from today if active today, else from yesterday
  let cursor = activeDateSet.has(todayDate)
    ? todayDate
    : addLocalDays(todayDate, -1);

  let streakLength = 0;
  while (activeDateSet.has(cursor)) {
    streakLength += 1;
    cursor = addLocalDays(cursor, -1);
  }

  return {
    streakLength,
    todayFocusSeconds,
    activeDates: Array.from(activeDateSet).sort(),
  };
}

/**
 * Returns the milestone number if `streakLength` matches one of the Flocus v2.6
 * milestone badges (`3, 7, 14, 30, 50, 100`), otherwise `null`.
 */
export function getStreakMilestone(streakLength: number): StreakMilestone | null {
  for (const milestone of STREAK_MILESTONES) {
    if (streakLength === milestone) return milestone;
  }
  return null;
}

/**
 * Returns the highest unlocked milestone at or below `streakLength`.
 */
export function getUnlockedMilestones(streakLength: number): StreakMilestone[] {
  return STREAK_MILESTONES.filter((m) => streakLength >= m);
}

function readPersistedSession(): ActiveSessionState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveSessionState>;
    if (
      typeof parsed.id === "string" &&
      typeof parsed.startedAt === "number" &&
      typeof parsed.lastActivityAt === "number"
    ) {
      return {
        id: parsed.id,
        startedAt: parsed.startedAt,
        lastActivityAt: parsed.lastActivityAt,
        focusSeconds: Number(parsed.focusSeconds) || 0,
        breakSeconds: Number(parsed.breakSeconds) || 0,
        timersCompleted: Number(parsed.timersCompleted) || 0,
        tasksCompleted: Number(parsed.tasksCompleted) || 0,
        countedTasks: Array.isArray(parsed.countedTasks) ? parsed.countedTasks : [],
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

/** False while web storage is blocked or full; then only memory can be trusted. */
let isSessionStored = true;

function writePersistedSession(session: ActiveSessionState | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!session) {
      window.localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        ACTIVE_SESSION_STORAGE_KEY,
        JSON.stringify(session)
      );
    }
    isSessionStored = true;
  } catch {
    isSessionStored = false;
  }
}

/**
 * All tabs share one session through storage, so this tab's copy may be outdated:
 * another tab can have added to it, ended it, or already started the next one.
 */
function refreshSession(): ActiveSessionState | null {
  const memory = useSessionStore.getState().activeSession;
  if (!isSessionStored) return memory;
  const stored = readPersistedSession();
  if (
    stored?.id !== memory?.id ||
    stored?.lastActivityAt !== memory?.lastActivityAt
  ) {
    useSessionStore.setState({ activeSession: stored });
    useAppStore.getState().setActiveSessionId(stored?.id ?? null);
  }
  return stored;
}

export interface SessionStoreState {
  activeSession: ActiveSessionState | null;
  lastSavedSession: FocusSessionRecord | null;
  db: JustFocusDb;

  setDbAdapter: (db: JustFocusDb) => void;
  hydrateSession: () => void;
  ensureSession: (now?: number) => ActiveSessionState;
  recordFocusProgress: (deltaSeconds: number, now?: number) => void;
  recordBreakProgress: (deltaSeconds: number, now?: number) => void;
  recordTimerCompleted: (now?: number) => void;
  recordTaskCompleted: (now?: number, taskUlid?: string) => void;
  /** Takes a task back out, unless it was ticked elsewhere or before this session. */
  recordTaskReopened: (taskUlid: string) => void;
  touchActivity: (now?: number) => void;
  endSession: (
    reason?: "manual" | "idle",
    options?: {
      db?: JustFocusDb;
      now?: number;
      showReview?: boolean;
    }
  ) => Promise<SessionReviewData | null>;
  rateSession: (
    sessionId: string,
    rating: number,
    db?: JustFocusDb
  ) => Promise<FocusSessionRecord | null>;
  checkIdleTimeout: (options?: {
    now?: number;
    isTimerRunning?: boolean;
    db?: JustFocusDb;
    showReview?: boolean;
  }) => Promise<SessionReviewData | null>;
  resetSessionStore: () => void;
}

export const useSessionStore = create<SessionStoreState>()((set, get) => ({
  activeSession: null,
  lastSavedSession: null,
  db: justFocusDb,

  setDbAdapter: (db) => set({ db }),

  hydrateSession: () => {
    refreshSession();
  },

  ensureSession: (now = Date.now()) => {
    const existing = refreshSession();
    if (existing) {
      return existing;
    }
    const created: ActiveSessionState = {
      id: ulid(),
      startedAt: now,
      lastActivityAt: now,
      focusSeconds: 0,
      breakSeconds: 0,
      timersCompleted: 0,
      tasksCompleted: 0,
    };
    writePersistedSession(created);
    set({ activeSession: created });
    useAppStore.getState().setActiveSessionId(created.id);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("justfocus:session-changed", { detail: created })
      );
    }
    return created;
  },

  recordFocusProgress: (deltaSeconds, now = Date.now()) => {
    const delta = Math.max(0, Math.floor(deltaSeconds));
    const current = get().ensureSession(now);
    const updated: ActiveSessionState = {
      ...current,
      focusSeconds: current.focusSeconds + delta,
      lastActivityAt: now,
    };
    writePersistedSession(updated);
    set({ activeSession: updated });
  },

  recordBreakProgress: (deltaSeconds, now = Date.now()) => {
    const delta = Math.max(0, Math.floor(deltaSeconds));
    const current = get().ensureSession(now);
    const updated: ActiveSessionState = {
      ...current,
      breakSeconds: current.breakSeconds + delta,
      lastActivityAt: now,
    };
    writePersistedSession(updated);
    set({ activeSession: updated });
  },

  recordTimerCompleted: (now = Date.now()) => {
    const current = get().ensureSession(now);
    const updated: ActiveSessionState = {
      ...current,
      timersCompleted: current.timersCompleted + 1,
      lastActivityAt: now,
    };
    writePersistedSession(updated);
    set({ activeSession: updated });
  },

  recordTaskCompleted: (now = Date.now(), taskUlid) => {
    const current = refreshSession();
    if (!current) return;
    const updated: ActiveSessionState = {
      ...current,
      tasksCompleted: current.tasksCompleted + 1,
      countedTasks: [...(current.countedTasks ?? []), ...(taskUlid ? [taskUlid] : [])],
      lastActivityAt: now,
    };
    writePersistedSession(updated);
    set({ activeSession: updated });
  },

  recordTaskReopened: (taskUlid) => {
    const current = refreshSession();
    if (!current?.countedTasks?.includes(taskUlid)) return;
    const updated: ActiveSessionState = {
      ...current,
      tasksCompleted: current.tasksCompleted - 1,
      countedTasks: current.countedTasks.filter((ulid) => ulid !== taskUlid),
    };
    writePersistedSession(updated);
    set({ activeSession: updated });
  },

  touchActivity: (now = Date.now()) => {
    const current = refreshSession();
    if (!current) return;
    const updated: ActiveSessionState = {
      ...current,
      lastActivityAt: now,
    };
    writePersistedSession(updated);
    set({ activeSession: updated });
  },

  endSession: async (reason = "manual", options) => {
    const current = refreshSession();
    if (!current) return null;

    // An abandoned session ended at its last activity, not when it was noticed
    const now =
      reason === "idle"
        ? current.lastActivityAt
        : (options?.now ?? Date.now());
    const targetDb = options?.db ?? get().db;
    const showReview = options?.showReview ?? true;

    const record: FocusSessionRecord = {
      id: current.id,
      startedAt: current.startedAt,
      endedAt: Math.max(current.startedAt, now),
      focusSeconds: Math.max(0, Math.floor(current.focusSeconds)),
      breakSeconds: Math.max(0, Math.floor(current.breakSeconds)),
      timersCompleted: current.timersCompleted,
      tasksCompleted: current.tasksCompleted,
      endReason: reason,
    };

    // Clear active session immediately to avoid duplicate end calls
    writePersistedSession(null);
    set({ activeSession: null, lastSavedSession: record });
    useAppStore.getState().setActiveSessionId(null);

    await targetDb.putSession(record);

    const allStats = await targetDb.getAllStats();
    const todayDate = formatLocalDate(new Date(now));
    const hasTodayStatInDb = allStats.some(
      (s) => s.date === todayDate && FOCUS_STAT_TYPES.has(s.type) && s.duration > 0
    );

    const { streakLength, todayFocusSeconds } = calculateFocusStreak(allStats, {
      todayDate,
      // If stats haven't been flushed separately yet, ensure session focus counts
      extraTodayFocusSeconds: hasTodayStatInDb ? 0 : record.focusSeconds,
    });

    const milestoneReached = getStreakMilestone(streakLength);
    const reviewData: SessionReviewData = {
      session: record,
      streakLength,
      milestoneReached,
      todayFocusSeconds: Math.max(todayFocusSeconds, record.focusSeconds),
    };

    if (showReview) {
      useAppStore.getState().setSessionReviewData(reviewData);
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("justfocus:session-ended", { detail: reviewData })
      );
    }

    return reviewData;
  },

  rateSession: async (sessionId, rating, db) => {
    const clamped = Math.max(1, Math.min(5, Math.round(rating)));
    const targetDb = db ?? get().db;
    const updated = await targetDb.updateSession(sessionId, {
      rating: clamped,
    });

    if (updated) {
      set((state) => ({
        lastSavedSession:
          state.lastSavedSession?.id === sessionId
            ? updated
            : state.lastSavedSession,
      }));

      const currentReview = useAppStore.getState().sessionReviewData;
      if (currentReview && currentReview.session.id === sessionId) {
        useAppStore.getState().setSessionReviewData({
          ...currentReview,
          session: updated,
        });
      }
    }

    return updated;
  },

  checkIdleTimeout: async (options) => {
    const current = refreshSession();
    if (!current) return null;

    const isTimerRunning =
      options?.isTimerRunning ?? useAppStore.getState().isTimerRunning;
    if (isTimerRunning) return null;

    const now = options?.now ?? Date.now();
    const idleDuration = now - current.lastActivityAt;
    if (idleDuration < SESSION_IDLE_TIMEOUT_MS) {
      return null;
    }

    return get().endSession("idle", {
      db: options?.db,
      now,
      showReview: options?.showReview ?? true,
    });
  },

  resetSessionStore: () => {
    writePersistedSession(null);
    set({ activeSession: null, lastSavedSession: null, db: justFocusDb });
    useAppStore.getState().setActiveSessionId(null);
  },
}));

/**
 * React hook managing the automatic 20-minute idle end of focus sessions.
 */
export function useSessionManager(): {
  activeSession: ActiveSessionState | null;
  hasActiveSession: boolean;
  endSession: SessionStoreState["endSession"];
  rateSession: SessionStoreState["rateSession"];
  checkIdleTimeout: SessionStoreState["checkIdleTimeout"];
} {
  const activeSession = useSessionStore((s) => s.activeSession);
  const endSession = useSessionStore((s) => s.endSession);
  const rateSession = useSessionStore((s) => s.rateSession);
  const checkIdleTimeout = useSessionStore((s) => s.checkIdleTimeout);
  const hydrateSession = useSessionStore((s) => s.hydrateSession);

  useEffect(() => {
    hydrateSession();

    const interval = window.setInterval(() => {
      void checkIdleTimeout();
    }, SESSION_IDLE_CHECK_INTERVAL_MS);

    const handleStorage = (event: StorageEvent) => {
      if (event.key === ACTIVE_SESSION_STORAGE_KEY) hydrateSession();
    };
    window.addEventListener("storage", handleStorage);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("storage", handleStorage);
    };
  }, [hydrateSession, checkIdleTimeout]);

  return {
    activeSession,
    hasActiveSession: activeSession !== null,
    endSession,
    rateSession,
    checkIdleTimeout,
  };
}
