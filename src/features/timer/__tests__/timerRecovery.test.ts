import { beforeEach, describe, expect, it } from "vitest";
import { createJustFocusDb, type JustFocusDb } from "@/db/indexedDb";
import { useSettingsStore } from "@/store/useSettingsStore";
import type { RoomState } from "@/types";
import {
  TIMER_STORAGE_KEY,
  followTimer,
  parseTimer,
  persistTimer,
  resetTimerPersistenceForTest,
  restoreTimer,
  type TimerSnapshot,
} from "../timerPersistence";
import { useTimerStore, whenCompleted } from "../useTimerStore";

const timer = () => useTimerStore.getState();
const minutes = (count: number) => count * 60_000;
let db: JustFocusDb;

/** Simulates a page reload: memory is lost, storage and IndexedDB survive. */
function reload() {
  const saved = window.localStorage.getItem(TIMER_STORAGE_KEY);
  timer().resetStoreForTest();
  resetTimerPersistenceForTest();
  timer().setDbAdapter(db);
  if (saved) window.localStorage.setItem(TIMER_STORAGE_KEY, saved);
}

const room = (patch: Partial<RoomState> = {}): RoomState => ({
  action: "start",
  phase: "pomodoro",
  mode: "pomodoro",
  durationSec: 1500,
  remainingSec: 300,
  isRunning: true,
  startedAt: Date.now(),
  updatedAt: Date.now(),
  cycleCount: 0,
  ...patch,
});

beforeEach(() => {
  window.localStorage.clear();
  useSettingsStore.getState().resetSettings();
  db = createJustFocusDb({ forceMemory: true });
  reload();
});

describe("surviving a reload", () => {
  it("resumes a running timer from the wall clock", async () => {
    const now = Date.now();
    timer().start({ now });
    useTimerStore.setState({ elapsedSec: 600, remainingSec: 900 });
    persistTimer(now);
    reload();
    await restoreTimer(now + minutes(2));
    expect(timer().isRunning).toBe(true);
    expect(timer().elapsedSec).toBe(720);
  });

  it("keeps a paused timer paused at the same point", async () => {
    const now = Date.now();
    timer().start({ now: now - minutes(10) });
    timer().pause({ now });
    persistTimer(now);
    reload();
    await restoreTimer(now + minutes(30));
    expect(timer()).toMatchObject({ isRunning: false, elapsedSec: 600 });
  });

  it("records a block that finished while the app was closed, without auto-starting", async () => {
    const now = Date.now();
    timer().start({ now });
    persistTimer(now);
    reload();
    await restoreTimer(now + minutes(60));
    expect(timer()).toMatchObject({ isRunning: false, phase: "shortBreak" });
    expect((await db.getAllStats()).map((s) => s.duration)).toEqual([1500]);
  });
});

describe("a stopwatch on a sleeping device", () => {
  const startStopwatch = () => {
    useTimerStore.setState({ mode: "stopwatch", phase: "stopwatch" });
    timer().start();
    useTimerStore.setState({ elapsedSec: 600 });
  };
  const tickAt = (elapsedSec: number) =>
    timer().handleWorkerEvent({
      type: "tick",
      elapsedMs: elapsedSec * 1000,
      remainingMs: 0,
      durationMs: 0,
      timestamp: Date.now(),
    });

  it("keeps counting through a locked phone", () => {
    startStopwatch();
    tickAt(600 + 45 * 60);
    expect(timer()).toMatchObject({ isRunning: true, elapsedSec: 3300 });
  });

  it("does not count a whole night as focus time", async () => {
    startStopwatch();
    tickAt(600 + 8 * 3600);
    expect(timer()).toMatchObject({ isRunning: false, elapsedSec: 600 });
    expect((await db.getAllStats()).map((s) => s.duration)).toEqual([600]);
  });

  it.each([
    [45, true, 600 + 45 * 60],
    [8 * 60, false, 600],
  ])("after the tab was closed for %i minutes: running=%s", async (away, isRunning, elapsedSec) => {
    const now = Date.now();
    startStopwatch();
    persistTimer(now);
    reload();
    useTimerStore.setState({ mode: "stopwatch", phase: "stopwatch" });
    await restoreTimer(now + minutes(away));
    expect(timer()).toMatchObject({ isRunning, elapsedSec });
  });
});

describe("focus credit", () => {
  it("does not move yesterday's focus time to today", async () => {
    const monday = new Date(2026, 11, 21, 18, 0).getTime();
    const tuesday = new Date(2026, 11, 22, 9, 0).getTime();
    timer().start({ now: monday });
    useTimerStore.setState({ elapsedSec: 1200, remainingSec: 300 });
    timer().pause({ now: monday + minutes(20) });
    await timer().flushPartialCredit({ now: tuesday });
    timer().start({ now: tuesday });
    useTimerStore.setState({ elapsedSec: 1500, remainingSec: 0 });
    await timer().flushPartialCredit({ now: tuesday + minutes(5) });
    const byDate = Object.fromEntries(
      (await db.getAllStats()).map((s) => [s.date, s.duration])
    );
    expect(byDate).toEqual({ "2026-12-21": 1200, "2026-12-22": 300 });
  });

  it("ignores a click on the phase tab that is already active", () => {
    timer().start();
    useTimerStore.setState({ elapsedSec: 600, remainingSec: 900 });
    timer().setPhase("pomodoro");
    expect(timer()).toMatchObject({ isRunning: true, elapsedSec: 600 });
  });
});

describe("taking over the timer of another device", () => {
  const other = (patch: Partial<TimerSnapshot> = {}): TimerSnapshot => ({
    mode: "pomodoro",
    phase: "pomodoro",
    durationSec: 1500,
    elapsedSec: 60,
    isRunning: true,
    hasStartedSegment: true,
    cycleCount: 2,
    activeStatId: "other",
    segmentStartedAt: Date.now(),
    creditedSecInSegment: 60,
    creditOffsetSec: 0,
    changedAt: Date.now(),
    savedAt: Date.now(),
    ...patch,
  });

  it("keeps the time of the block it replaces, and counts none of it twice", async () => {
    timer().start({ now: Date.now() - minutes(10) });
    await followTimer(other());
    expect(timer()).toMatchObject({ activeStatId: "other", elapsedSec: 60, cycleCount: 2 });
    expect((await db.getStat("other"))?.duration).toBe(60);
  });

  it("ignores the end of a block that was stopped a moment before", async () => {
    timer().start({ now: Date.now() - minutes(10) });
    timer().resetSegment();
    timer().handleWorkerEvent({
      type: "complete",
      elapsedMs: 1_500_000,
      durationMs: 1_500_000,
      timestamp: Date.now(),
    });
    await whenCompleted();
    expect(timer()).toMatchObject({ phase: "pomodoro", cycleCount: 0 });
  });

  it("leaves its own clock alone when both show the same second", async () => {
    await followTimer(other());
    const seen: number[] = [];
    const stop = useTimerStore.subscribe((state) => seen.push(state.elapsedSec));
    await followTimer(other({ elapsedSec: 61, changedAt: 7 }));
    stop();
    expect(seen).toEqual([60]);
    expect(timer().changedAt).toBe(7);
  });

  it.each([
    ["an unknown mode", { mode: "nap" }],
    ["no duration", { durationSec: undefined }],
    ["a started block without a name", { activeStatId: null }],
    ["unreadable focus time", { creditedSecInSegment: "?" }],
    ["nothing at all", null],
  ])("rejects a timer with %s", (_what, patch) => {
    expect(parseTimer(patch && { ...other(), ...patch })).toBeNull();
  });
});

describe("following a shared room", () => {
  it("credits a late joiner only for the time spent in the room", async () => {
    timer().applyRemoteRoomState(room(), { isHost: false });
    expect(timer().elapsedSec).toBe(1200);
    useTimerStore.setState({ elapsedSec: 1260, remainingSec: 240 });
    await timer().flushPartialCredit();
    expect((await db.getAllStats()).map((s) => s.duration)).toEqual([60]);
  });

  it("does not complete a block that ended before the guest arrived", async () => {
    const now = Date.now();
    timer().applyRemoteRoomState(room({ updatedAt: now - minutes(60) }), {
      isHost: false,
      now,
    });
    expect(timer().isRunning).toBe(false);
    expect(await db.getAllStats()).toEqual([]);
  });

  it("keeps the guest's own earlier focus record when joining and leaving", async () => {
    timer().start({ now: Date.now() - minutes(10) });
    timer().pause();
    timer().applyRemoteRoomState(room(), { isHost: false });
    useTimerStore.setState({ elapsedSec: 1230, remainingSec: 270 });
    timer().clearRoomControl();
    await Promise.resolve();
    expect((await db.getAllStats()).map((s) => s.duration).sort()).toEqual([30, 600]);
    expect(timer()).toMatchObject({ isRunning: false, elapsedSec: 0, durationSec: 1500 });
  });

  it("shows the host's elapsed stopwatch time", () => {
    useTimerStore.setState({ mode: "stopwatch", phase: "stopwatch", elapsedSec: 300 });
    const payload = timer().getRoomSegmentPayload("pause");
    reload();
    timer().applyRemoteRoomState({ ...payload, isRunning: false }, { isHost: false });
    expect(timer().elapsedSec).toBe(300);
  });
});
