import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createJustFocusDb } from "@/db/indexedDb";
import { useAppStore } from "@/store/useAppStore";
import {
  ACTIVE_SESSION_STORAGE_KEY,
  SESSION_IDLE_TIMEOUT_MS,
  STREAK_MILESTONES,
  calculateFocusStreak,
  getStreakMilestone,
  useSessionStore,
} from "@/features/sessions/useSessionManager";
import { SessionReviewModal } from "@/features/sessions/SessionReviewModal";

describe("JustFocus Sessions, 20-Min Idle Auto-End, Milestones & Review Modal", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.setState({
      isTimerRunning: false,
      activeSessionId: null,
      sessionReviewData: null,
    });
    useSessionStore.getState().resetSessionStore();
  });

  afterEach(() => {
    cleanup();
    useSessionStore.getState().resetSessionStore();
    vi.restoreAllMocks();
  });

  describe("Session Grouping & 20-Minute Idle Auto-End", () => {
    it("groups consecutive focus blocks, breaks, and tasks into one Session and persists on manual end", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      useSessionStore.getState().setDbAdapter(db);

      const t0 = 1_765_000_000_000;
      useSessionStore.getState().recordFocusProgress(1500, t0);
      useSessionStore.getState().recordTimerCompleted(t0 + 1500_000);
      useSessionStore.getState().recordBreakProgress(300, t0 + 1800_000);
      useSessionStore.getState().recordTaskCompleted(t0 + 1850_000);
      useSessionStore.getState().recordFocusProgress(900, t0 + 2750_000);
      useSessionStore.getState().recordTimerCompleted(t0 + 2750_000);

      expect(useSessionStore.getState().activeSession?.focusSeconds).toBe(2400);
      expect(useSessionStore.getState().activeSession?.breakSeconds).toBe(300);
      expect(useSessionStore.getState().activeSession?.timersCompleted).toBe(2);
      expect(useSessionStore.getState().activeSession?.tasksCompleted).toBe(1);

      const review = await useSessionStore.getState().endSession("manual", {
        db,
        now: t0 + 2800_000,
      });

      expect(review).not.toBeNull();
      expect(review?.session.endReason).toBe("manual");
      expect(review?.session.focusSeconds).toBe(2400);
      expect(review?.session.timersCompleted).toBe(2);
      expect(review?.session.tasksCompleted).toBe(1);
      expect(useSessionStore.getState().activeSession).toBeNull();
      expect(useAppStore.getState().sessionReviewData).not.toBeNull();

      const saved = await db.getAllSessions();
      expect(saved).toHaveLength(1);
      expect(saved[0].focusSeconds).toBe(2400);
    });

    it("automatically ends session after 20 minutes (1,200,000 ms) idle between timers, never while running", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      useSessionStore.getState().setDbAdapter(db);

      const startAt = 1_765_000_000_000;
      useSessionStore.getState().recordFocusProgress(1500, startAt);
      useSessionStore.getState().recordTimerCompleted(startAt);

      // 19m 59s idle -> NOT ended
      const beforeLimit = await useSessionStore.getState().checkIdleTimeout({
        now: startAt + SESSION_IDLE_TIMEOUT_MS - 1_000,
        isTimerRunning: false,
        db,
      });
      expect(beforeLimit).toBeNull();
      expect(useSessionStore.getState().activeSession).not.toBeNull();

      // 25m elapsed while timer IS running -> NEVER auto-ended!
      const whileRunning = await useSessionStore.getState().checkIdleTimeout({
        now: startAt + SESSION_IDLE_TIMEOUT_MS + 300_000,
        isTimerRunning: true,
        db,
      });
      expect(whileRunning).toBeNull();
      expect(useSessionStore.getState().activeSession).not.toBeNull();

      // Exactly 20 minutes idle while paused -> auto-ends with reason "idle"
      const ended = await useSessionStore.getState().checkIdleTimeout({
        now: startAt + SESSION_IDLE_TIMEOUT_MS,
        isTimerRunning: false,
        db,
      });
      expect(ended).not.toBeNull();
      expect(ended?.session.endReason).toBe("idle");
      expect(useSessionStore.getState().activeSession).toBeNull();
      expect((await db.getAllSessions())[0].endReason).toBe("idle");
    });
  });

  describe("One session shared by several tabs", () => {
    const start = 1_765_000_000_000;
    const afterIdle = start + SESSION_IDLE_TIMEOUT_MS + 60_000;

    /** What another tab saved; this tab's memory knows nothing about it. */
    const saveFromOtherTab = (session: object | null) =>
      session
        ? window.localStorage.setItem(
            ACTIVE_SESSION_STORAGE_KEY,
            JSON.stringify(session)
          )
        : window.localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);

    it("never replaces a session that another tab already ended", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      const store = useSessionStore.getState();
      store.setDbAdapter(db);
      const { id } = store.ensureSession(start);
      await db.putSession({
        id, startedAt: start, endedAt: start + 1500_000, focusSeconds: 1500,
        breakSeconds: 0, timersCompleted: 1, tasksCompleted: 0, endReason: "manual",
      });
      const next = { id: "next", startedAt: afterIdle, lastActivityAt: afterIdle };
      saveFromOtherTab(next);

      expect(await store.checkIdleTimeout({ now: afterIdle, db })).toBeNull();
      expect((await db.getSession(id))?.focusSeconds).toBe(1500);
      expect(useSessionStore.getState().activeSession?.id).toBe("next");
    });

    it("adds to the progress of another tab instead of overwriting it", () => {
      const store = useSessionStore.getState();
      const session = store.ensureSession(start);
      saveFromOtherTab({ ...session, focusSeconds: 1500, lastActivityAt: start + 1 });
      store.recordTaskCompleted(start + 2);
      store.recordFocusProgress(30, start + 3);
      expect(useSessionStore.getState().activeSession).toMatchObject({
        focusSeconds: 1530,
        tasksCompleted: 1,
      });
    });

    it("takes back only tasks that this session has counted itself", () => {
      const store = useSessionStore.getState();
      const doneTasks = () =>
        useSessionStore.getState().activeSession?.tasksCompleted;
      store.ensureSession(start);
      store.recordTaskCompleted(start + 1, "report");
      store.recordTaskCompleted(start + 2, "mail");
      store.recordTaskReopened("ticked-on-the-phone");
      expect(doneTasks()).toBe(2);

      useSessionStore.setState({ activeSession: null }); // e.g. after a reload
      store.recordTaskReopened("mail");
      store.recordTaskReopened("mail");
      expect(doneTasks()).toBe(1);
    });

    it("keeps working from memory while storage is full", () => {
      const store = useSessionStore.getState();
      vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
      store.recordFocusProgress(30, start);
      store.recordFocusProgress(30, start + 1);
      expect(useSessionStore.getState().activeSession?.focusSeconds).toBe(60);
    });
  });

  describe("Streak & Milestone Calculations (3, 7, 14, 30, 50, 100)", () => {
    it("computes consecutive focus day streaks and detects exact milestones", () => {
      const stats = [
        { id: "1", date: "2026-12-07", timestamp: 1, duration: 1500, type: "pomodoro" as const },
        { id: "2", date: "2026-12-08", timestamp: 2, duration: 1500, type: "pomodoro" as const },
        { id: "3", date: "2026-12-09", timestamp: 3, duration: 1200, type: "countdown" as const },
        // Break records alone must not inflate focus seconds
        { id: "4", date: "2026-12-09", timestamp: 4, duration: 300, type: "shortBreak" as const },
      ];

      const { streakLength, todayFocusSeconds } = calculateFocusStreak(stats, {
        todayDate: "2026-12-09",
      });
      expect(streakLength).toBe(3);
      expect(todayFocusSeconds).toBe(1200);
      expect(getStreakMilestone(streakLength)).toBe(3);

      for (const m of STREAK_MILESTONES) {
        expect(getStreakMilestone(m)).toBe(m);
      }
      expect(getStreakMilestone(2)).toBeNull();
      expect(getStreakMilestone(5)).toBeNull();
    });
  });

  describe("SessionReviewModal (Native <dialog closedby='any'> & Rating Persistence)", () => {
    it("renders native <dialog closedby='any'>, milestone badge, and persists 1-5 rating to IndexedDB", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      useSessionStore.getState().setDbAdapter(db);

      const session = await db.putSession({
        id: "sess-review-1",
        startedAt: 1000,
        endedAt: 3700_000,
        focusSeconds: 3000, // 50 mins
        breakSeconds: 600,
        timersCompleted: 2,
        tasksCompleted: 3,
        endReason: "manual",
      });

      useAppStore.getState().setSessionReviewData({
        session,
        streakLength: 7,
        milestoneReached: 7,
        todayFocusSeconds: 3000,
      });

      render(<SessionReviewModal />);

      const dialog = document.getElementById("sessionReviewModal");
      expect(dialog?.tagName).toBe("DIALOG");
      expect(dialog?.getAttribute("closedby")).toBe("any");
      expect(screen.getByTestId("session-milestone-badge").textContent).toContain(
        "7d"
      );

      // Rate session 5 out of 5 -> persisted to IndexedDB
      const fiveStarBtn = screen.getByRole("button", { name: /5 out of 5/i });
      fireEvent.click(fiveStarBtn);

      await waitFor(async () => {
        const updated = await db.getSession("sess-review-1");
        expect(updated?.rating).toBe(5);
      });

      // Click Done -> closes review modal
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
      expect(useAppStore.getState().sessionReviewData).toBeNull();
    });
  });
});
