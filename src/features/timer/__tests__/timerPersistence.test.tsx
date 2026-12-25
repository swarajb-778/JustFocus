import { StrictMode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJustFocusDb, type JustFocusDb } from "@/db/indexedDb";
import { useSessionStore } from "@/features/sessions/useSessionManager";
import { HEARTBEAT_LOCK_NAME, TIMER_LOCK_PREFIX } from "@/hooks/useTabHeartbeat";
import { SYNC_META_KEY } from "@/lib/storage";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  TIMER_STORAGE_KEY,
  readSavedTimer,
  resetTimerPersistenceForTest,
  useTimerPersistence,
} from "../timerPersistence";
import { useTimerStore } from "../useTimerStore";
import { FakeLocks } from "./fakeLocks";

const timer = () => useTimerStore.getState();
const minutes = (count: number) => count * 60_000;
let db: JustFocusDb;
let locks: FakeLocks;

/** Opens the app in a fresh tab; whatever all tabs share survives. */
async function openTab() {
  window.sessionStorage.clear();
  await reloadTab();
}

/** Loads the page again in the same tab, which also keeps what is only its own. */
async function reloadTab() {
  cleanup();
  const saved = window.localStorage.getItem(TIMER_STORAGE_KEY);
  timer().resetStoreForTest();
  resetTimerPersistenceForTest();
  timer().setDbAdapter(db);
  if (saved) window.localStorage.setItem(TIMER_STORAGE_KEY, saved);
  renderHook(() => useTimerPersistence(), { wrapper: StrictMode });
  await act(() => vi.advanceTimersByTimeAsync(50));
}

function savedRunningTimer(startedMinutesAgo: number, statId = "stat-1") {
  const startedAt = Date.now() - minutes(startedMinutesAgo);
  window.localStorage.setItem(
    TIMER_STORAGE_KEY,
    JSON.stringify({
      mode: "pomodoro",
      phase: "pomodoro",
      durationSec: 1500,
      elapsedSec: 0,
      isRunning: true,
      hasStartedSegment: true,
      cycleCount: 0,
      activeStatId: statId,
      segmentStartedAt: startedAt,
      creditedSecInSegment: 0,
      creditOffsetSec: 0,
      savedAt: startedAt,
    })
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  window.sessionStorage.clear();
  useSettingsStore.getState().resetSettings();
  useSessionStore.getState().resetSessionStore();
  db = createJustFocusDb({ forceMemory: true });
  useSessionStore.getState().setDbAdapter(db);
  locks = new FakeLocks();
  Object.defineProperty(navigator, "locks", {
    value: locks,
    configurable: true,
  });
});

afterEach(() => {
  cleanup();
  timer().resetStoreForTest();
  resetTimerPersistenceForTest();
  Reflect.deleteProperty(navigator, "locks");
  vi.useRealTimers();
});

describe("useTimerPersistence", () => {
  it("restores even though a tab always holds the heartbeat leader lock", async () => {
    locks.holdFromAnotherTab(HEARTBEAT_LOCK_NAME);
    savedRunningTimer(10);
    await openTab();
    expect(timer()).toMatchObject({ isRunning: true, elapsedSec: 600 });
  });

  it("saves a timer that is started after the page loaded", async () => {
    locks.holdFromAnotherTab(HEARTBEAT_LOCK_NAME);
    await openTab();
    act(() => timer().start());
    expect(readSavedTimer()).toMatchObject({ isRunning: true });
  });

  it("credits a block that ended while closed only once, however often the page reloads", async () => {
    savedRunningTimer(30);
    await openTab();
    await openTab();
    await openTab();
    expect(useSessionStore.getState().activeSession).toMatchObject({
      focusSeconds: 1500,
      timersCompleted: 1,
    });
    expect((await db.getAllStats()).map((s) => s.duration)).toEqual([1500]);
  });

  it("closes a long abandoned session with the block that ended meanwhile", async () => {
    savedRunningTimer(60);
    await openTab();
    await openTab();
    expect(useSessionStore.getState().activeSession).toBeNull();
    expect(await db.getAllSessions()).toMatchObject([
      { focusSeconds: 1500, timersCompleted: 1, endReason: "idle" },
    ]);
  });

  it("leaves a timer alone that is still alive in another tab", async () => {
    locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}stat-1`);
    savedRunningTimer(10);
    await openTab();
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(timer().hasStartedSegment).toBe(false);
  });

  it("waits for a reloading page to let go of its timer", async () => {
    const release = locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}stat-1`);
    savedRunningTimer(10);
    await openTab();
    release();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(timer().isRunning).toBe(true);
  });

  it("does not repeat a block the other tab finished while this one was waiting", async () => {
    const release = locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}stat-1`);
    savedRunningTimer(24.9);
    await openTab();
    window.localStorage.setItem(
      TIMER_STORAGE_KEY,
      JSON.stringify({
        ...readSavedTimer(),
        phase: "shortBreak",
        isRunning: false,
        hasStartedSegment: false,
        activeStatId: null,
        cycleCount: 1,
      })
    );
    release();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(timer()).toMatchObject({
      hasStartedSegment: false,
      phase: "shortBreak",
      cycleCount: 1,
    });
    expect(await db.getAllStats()).toEqual([]);
  });

  it("keeps the lock until the finished block is saved", async () => {
    await openTab();
    act(() => timer().start());
    const statId = timer().activeStatId!;
    const seenByNextOwner = new Promise((resolve) => {
      void locks.request(`${TIMER_LOCK_PREFIX}${statId}`, () =>
        resolve(readSavedTimer()?.activeStatId)
      );
    });
    const putStat = db.putStat.bind(db);
    vi.spyOn(db, "putStat").mockImplementation(async (record) => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      return putStat(record);
    });
    act(() => void timer().completeCurrentSegment({ silent: true }));
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(await seenByNextOwner).toBeNull();
  });

  it("restores a timer whose mode was meanwhile changed on another device", async () => {
    savedRunningTimer(10);
    const { settings, updateGroup } = useSettingsStore.getState();
    updateGroup("pomodorotimer", { mode: "stopwatch" });
    const incoming = { ...settings.pomodorotimer, mode: "stopwatch" as const };
    cleanup();
    timer().resetStoreForTest();
    resetTimerPersistenceForTest();
    timer().setDbAdapter(db);
    timer().syncFromSettings(incoming);
    renderHook(() => useTimerPersistence());
    await act(() => vi.advanceTimersByTimeAsync(50));

    timer().syncFromSettings(incoming);
    expect(timer()).toMatchObject({
      mode: "pomodoro",
      isRunning: true,
      elapsedSec: 600,
    });
    timer().resetSegment();
    timer().syncFromSettings(incoming);
    expect(timer().mode).toBe("stopwatch");
  });

  it("never lets an idle tab overwrite the timer running in another tab", async () => {
    locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}stat-1`);
    savedRunningTimer(10);
    await openTab();
    await act(() => vi.advanceTimersByTimeAsync(3000));
    act(() => timer().setPhase("shortBreak"));
    expect(readSavedTimer()).toMatchObject({
      activeStatId: "stat-1",
      isRunning: true,
    });
  });

  describe("two tabs with different timers", () => {
    /** Starts a timer here, lets it run, and has another tab save its own after that. */
    async function runTimersInTwoTabs() {
      await openTab();
      act(() => timer().start());
      useTimerStore.setState({ elapsedSec: 300, remainingSec: 1200 });
      window.dispatchEvent(new Event("pagehide"));
      const mine = timer().activeStatId!;
      savedRunningTimer(10, "other");
      return mine;
    }

    it("gives a reloaded tab its own timer back", async () => {
      const mine = await runTimersInTwoTabs();
      locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}other`);
      await reloadTab();
      expect(timer()).toMatchObject({
        activeStatId: mine,
        isRunning: true,
        elapsedSec: 300,
      });
    });

    it("keeps its own timer when both tabs reload at the same moment", async () => {
      await openTab();
      act(() => timer().start());
      window.dispatchEvent(new Event("pagehide"));
      const mine = timer().activeStatId!;
      cleanup();
      timer().resetStoreForTest(); // the old page lets go of its lock...
      const release = locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}${mine}`); // ...a little late
      await reloadTab();
      locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}other`);
      savedRunningTimer(10, "other");
      release();
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(timer()).toMatchObject({ activeStatId: mine, isRunning: true });
    });

    it("lets a new tab continue the one that was saved last", async () => {
      await runTimersInTwoTabs();
      await openTab();
      expect(timer()).toMatchObject({ activeStatId: "other", isRunning: true });
    });

    it("picks up its timer where another tab has left it meanwhile", async () => {
      await openTab();
      act(() => timer().start());
      window.dispatchEvent(new Event("pagehide"));
      const continued = {
        ...readSavedTimer(),
        elapsedSec: 1200,
        isRunning: false,
        savedAt: Date.now() + minutes(20),
      };
      window.localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify(continued));
      await reloadTab();
      expect(timer()).toMatchObject({ elapsedSec: 1200, isRunning: false });
    });

    it("does not repeat a timer that another tab has carried on since", async () => {
      const mine = await runTimersInTwoTabs();
      locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}other`);
      await db.putStat({
        id: mine, date: "2026-12-25", timestamp: Date.now(),
        duration: 1500, expected: 1500, type: "pomodoro",
      });
      await reloadTab();
      await act(() => vi.advanceTimersByTimeAsync(3000));
      expect(timer().hasStartedSegment).toBe(false);
    });
  });

  describe("a tab that slept while somebody signed in", () => {
    const signIn = (ownerId: string) =>
      window.localStorage.setItem(SYNC_META_KEY, JSON.stringify({ ownerId }));

    async function focusAndSleep() {
      await openTab();
      act(() => timer().start());
      useTimerStore.setState({ elapsedSec: 300, remainingSec: 1200 });
      window.dispatchEvent(new Event("pagehide"));
    }

    it.each([
      ["reloaded", reloadTab],
      ["closed and replaced by a new one", openTab],
    ])("never credits the previous person's timer to them when %s", async (_how, load) => {
      signIn("anna");
      await focusAndSleep();
      signIn("ben");
      await load();
      expect(timer().hasStartedSegment).toBe(false);
      expect(await db.getAllStats()).toEqual([]);
    });

    it("keeps a timer that was started before the first sign-in", async () => {
      await focusAndSleep();
      signIn("anna");
      await reloadTab();
      expect(timer()).toMatchObject({ isRunning: true, elapsedSec: 300 });
    });
  });

  it("forgets its own finished timer", async () => {
    await openTab();
    act(() => timer().start());
    act(() => timer().resetSegment());
    expect(readSavedTimer()?.hasStartedSegment).toBe(false);
  });
});

describe("a mode change that arrives from another device", () => {
  const settingsWithMode = (mode: "countdown" | "stopwatch") => ({
    ...useSettingsStore.getState().settings.pomodorotimer,
    mode,
  });

  it("waits until the running segment is over", () => {
    act(() => timer().start());
    const incoming = settingsWithMode("countdown");
    timer().holdMode(incoming);
    timer().syncFromSettings(incoming);
    expect(timer()).toMatchObject({ mode: "pomodoro", isRunning: true });

    timer().resetSegment();
    timer().syncFromSettings(incoming);
    expect(timer().mode).toBe("countdown");
  });

  it("does not block the mode the user picks here meanwhile", () => {
    act(() => timer().start());
    timer().holdMode(settingsWithMode("countdown"));
    timer().syncFromSettings(settingsWithMode("stopwatch"));
    expect(timer().mode).toBe("stopwatch");
  });
});
