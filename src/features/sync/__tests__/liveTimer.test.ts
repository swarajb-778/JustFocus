import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RoomState } from "@/types";
import {
  about,
  advance,
  createDevice,
  createPair,
  endSession,
  focusMinutesOf,
  installDevices,
  minutes,
  pause,
  press,
  reviewOf,
  ringsOf,
  sessionOf,
  setTimer,
  slowDown,
  start,
  timerOf,
  uninstallDevices,
  type Tab,
  type TestDevice,
  USER,
} from "./devices";
import { FakeCloud } from "./fakeSupabase";

let cloud: FakeCloud;
let phone: TestDevice;
let laptop: TestDevice;

beforeEach(async () => {
  installDevices();
  cloud = new FakeCloud();
  ({ phone, laptop } = await createPair(cloud));
});

afterEach(uninstallDevices);

describe("one timer on all devices of an account", () => {
  it("shows a session that was started on the phone, with the same time left", async () => {
    await start(phone);
    expect(timerOf(laptop).isRunning).toBe(true);
    await advance(minutes(5));
    expect(timerOf(phone).remainingSec).toEqual(about(20 * 60));
    expect(timerOf(laptop)).toMatchObject({ isRunning: true, remainingSec: about(20 * 60) });
  });

  it("shows it on a device that is opened later", async () => {
    await start(phone);
    await advance(minutes(5) - 1_000);
    const tablet = await createDevice(cloud);
    expect(timerOf(tablet)).toMatchObject({ isRunning: true, remainingSec: about(20 * 60) });
  });

  it("can be paused and continued from either device", async () => {
    await start(phone);
    await advance(minutes(5));
    await pause(laptop);
    await advance(minutes(10));
    expect(timerOf(phone)).toMatchObject({ isRunning: false, remainingSec: about(20 * 60) });

    await start(phone);
    await advance(minutes(1));
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({ isRunning: true, remainingSec: about(19 * 60) });
    }
    expect(await focusMinutesOf(phone, laptop)).toEqual([9, 9]);
  });

  it("ends the session everywhere, but asks for a rating only where it was ended", async () => {
    await start(phone);
    await advance(minutes(10));
    await endSession(laptop);
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({ hasStartedSegment: false, elapsedSec: 0 });
      expect(sessionOf(device)).toBeNull();
    }
    expect(reviewOf(laptop)?.focusSeconds).toBe(600);
    expect(reviewOf(phone)).toBeNull();
    expect(await focusMinutesOf(phone, laptop)).toEqual([10, 10]);
    expect(cloud.table("focus_sessions").size).toBe(1);
  });

  it("finishes on both devices with a sound, and counts the block once", async () => {
    await start(phone);
    await advance(minutes(25) + 2_000);
    for (const device of [phone, laptop]) {
      expect(ringsOf(device)).toBe(1);
      expect(timerOf(device)).toMatchObject({
        phase: "shortBreak",
        isRunning: false,
        cycleCount: 1,
      });
      expect(sessionOf(device)).toMatchObject({ focusSeconds: 1500, timersCompleted: 1 });
    }
    expect(sessionOf(phone)?.id).toBe(sessionOf(laptop)?.id);
    expect(await focusMinutesOf(phone, laptop)).toEqual([25, 25]);
  });

  it("goes on by itself with the same next block on both", async () => {
    await setTimer(phone, { continuousTimer: true });
    await advance(minutes(2));
    await start(phone);
    await advance(minutes(25 + 5 + 10));
    for (const device of [phone, laptop]) {
      expect(ringsOf(device)).toBe(2);
      expect(timerOf(device)).toMatchObject({
        phase: "pomodoro",
        isRunning: true,
        cycleCount: 1,
      });
    }
    expect(timerOf(phone).activeStatId).toBe(timerOf(laptop).activeStatId);
    expect(timerOf(phone).remainingSec).toEqual(about(timerOf(laptop).remainingSec));
    await endSession(phone);
    expect(await focusMinutesOf(phone, laptop)).toEqual([35, 35]);
  });

  it("goes on by itself although the other device reported something just before", async () => {
    for (const device of [phone, laptop]) await setTimer(device, { continuousTimer: true });
    await advance(minutes(2));
    phone.use(slowDown(60));
    phone.use((m) => m.timer.getState().start());
    await advance(minutes(25) - 50);
    laptop.use((m) => m.sessions.getState().recordTaskCompleted(Date.now(), "task"));
    await advance(minutes(2));
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({ phase: "shortBreak", isRunning: true });
      expect(ringsOf(device)).toBe(1);
    }
  });

  it("stays in step however many devices join and report something", async () => {
    await start(phone);
    for (let i = 0; i < 6; i += 1) {
      const next = await createDevice(cloud);
      await advance(1_800);
      await press(next, (m) => m.sessions.getState().recordTaskCompleted(Date.now(), `${i}`));
    }
    const last = await createDevice(cloud);
    const exactly = (tab: Tab) => tab.use((m) => m.persistence.takeSnapshot().elapsedSec);
    expect(exactly(last)).toBeCloseTo(exactly(phone), 2);
    expect(sessionOf(last)?.tasksCompleted).toBe(6);
  });

  it("shares a skipped break and the chosen phase", async () => {
    await start(phone);
    await advance(minutes(26));
    await press(laptop, (m) => m.timer.getState().skipBreak());
    expect(timerOf(phone)).toMatchObject({ phase: "pomodoro", cycleCount: 1 });
    await press(phone, (m) => m.timer.getState().setPhase("longBreak"));
    expect(timerOf(laptop)).toMatchObject({ phase: "longBreak", isRunning: false });
  });

  it("counts tasks of both devices in the one session", async () => {
    await start(phone);
    for (const device of [phone, laptop]) {
      await press(device, (m) =>
        m.sessions.getState().recordTaskCompleted(Date.now(), `task-${ringsOf(device)}`)
      );
    }
    expect(sessionOf(phone)).toMatchObject({ tasksCompleted: 2 });
    expect(sessionOf(laptop)).toMatchObject({ tasksCompleted: 2 });
  });

  it("agrees on one of two buttons that are pressed at the same moment", async () => {
    await start(phone);
    await advance(minutes(5));
    phone.use((m) => m.timer.getState().pause());
    await advance(20);
    laptop.use((m) => m.timer.getState().resetSegment());
    await advance(1_000);
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({ hasStartedSegment: false, elapsedSec: 0 });
    }
  });

  it("syncs everything else until the table exists, and then the timer too", async () => {
    uninstallDevices();
    installDevices();
    cloud = new FakeCloud();
    cloud.missingTables.add("active_timers");
    phone = await createDevice(cloud);
    laptop = await createDevice(cloud);
    await start(phone);
    await advance(minutes(5));
    expect(timerOf(laptop).isRunning).toBe(false);
    expect(await focusMinutesOf(laptop)).toEqual([8]);
    const { status, error } = phone.use((m) => m.sync.useCloudSyncStore.getState());
    expect({ status, error }).toEqual({ status: "ok", error: null });

    cloud.missingTables.clear();
    await advance(minutes(2));
    expect(timerOf(laptop)).toMatchObject({
      isRunning: true,
      remainingSec: about(timerOf(phone).remainingSec),
    });
    await pause(laptop);
    expect(timerOf(phone).isRunning).toBe(false);
  });
});

it("shows the right time on a device whose clock is wrong", async () => {
  const tablet = await createDevice(cloud, { clockSkewMs: minutes(5) });
  const serverNow = new Date(Date.now()).toUTCString();
  tablet.use((m) => m.clock.noteServerTime(serverNow));
  await start(phone);
  await advance(minutes(5));
  expect(timerOf(tablet).remainingSec).toEqual(about(20 * 60));
  await pause(tablet);
  expect(timerOf(phone).remainingSec).toEqual(about(20 * 60));
  await start(tablet);
  await advance(minutes(1));
  expect(timerOf(phone).remainingSec).toEqual(about(19 * 60));
});

it("obeys a button pressed right after one on a device whose clock is a bit fast", async () => {
  const tablet = await createDevice(cloud, { clockSkewMs: 1_900 });
  await start(tablet);
  await pause(phone);
  await advance(minutes(1));
  for (const device of [tablet, phone, laptop]) {
    expect(timerOf(device).isRunning).toBe(false);
  }
});

describe("several tabs of one browser", () => {
  it("shows the timer in each of them, and counts it once", async () => {
    const secondTab = await laptop.openTab();
    await start(phone);
    await advance(minutes(5));
    for (const tab of [laptop, secondTab]) {
      expect(timerOf(tab)).toMatchObject({ isRunning: true, remainingSec: about(20 * 60) });
    }
    await advance(minutes(20) + 2_000);
    expect(sessionOf(secondTab)).toMatchObject({ focusSeconds: 1500, timersCompleted: 1 });
    expect(ringsOf(laptop) + ringsOf(secondTab)).toBe(1);
    expect(await focusMinutesOf(phone, laptop)).toEqual([25, 25]);
  });

  it("does not wait for another tab to show it again after a reload", async () => {
    await start(laptop);
    const secondTab = await laptop.openTab();
    await advance(minutes(5));
    expect(timerOf(secondTab).isRunning).toBe(true);
    await secondTab.reload();
    expect(timerOf(secondTab).isRunning).toBe(true);
  });

  it("replaces the timer of the other tab", async () => {
    const secondTab = await laptop.openTab();
    await start(laptop);
    await advance(minutes(5));
    await press(secondTab, (m) => m.timer.getState().resetSegment());
    expect(timerOf(laptop).hasStartedSegment).toBe(false);
    await start(secondTab);
    expect(timerOf(laptop)).toMatchObject({ isRunning: true, elapsedSec: 0 });
  });
});

describe("somebody signs in on a device that was used before", () => {
  const OTHER = { id: "user-2", email: "user-2@example.com" };

  it("shows them their own timer, whatever was pressed here before", async () => {
    // Their phone is counting down while the laptop still belongs to somebody else
    await start(phone);
    const row = cloud.table("active_timers").get(USER.id)!;
    cloud.table("active_timers").set(OTHER.id, { ...row, user_id: OTHER.id });
    await advance(minutes(5));
    await endSession(laptop);

    await laptop.signIn(null);
    await laptop.signIn(OTHER);
    expect(timerOf(laptop).isRunning).toBe(true);
    expect(Math.round(timerOf(laptop).remainingSec / 60)).toBe(20);
    expect(cloud.table("active_timers").get(OTHER.id)?.timer).toMatchObject({ isRunning: true });
  });

  it("does not stop their timer because of a button pressed before the first sign-in", async () => {
    await start(phone);
    await advance(minutes(5));
    const tablet = await createDevice(cloud, { isSignedIn: false });
    await start(tablet);
    await press(tablet, (m) => m.timer.getState().resetSegment());
    await tablet.signIn(USER);
    for (const device of [phone, laptop, tablet]) {
      expect(timerOf(device).isRunning).toBe(true);
      expect(Math.round(timerOf(device).remainingSec / 60)).toBe(20);
    }
  });

  it("goes on with a timer that was started before the first sign-in", async () => {
    const tablet = await createDevice(cloud, { isSignedIn: false });
    await start(tablet);
    await advance(minutes(5));
    await tablet.signIn(USER);
    expect(timerOf(phone)).toMatchObject({
      isRunning: true,
      activeStatId: timerOf(tablet).activeStatId,
      remainingSec: about(timerOf(tablet).remainingSec),
    });
  });
});

describe("in a shared room", () => {
  const room = (patch: Partial<RoomState> = {}): RoomState => ({
    action: "start",
    phase: "pomodoro",
    mode: "pomodoro",
    durationSec: 3000,
    remainingSec: 2400,
    isRunning: true,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    cycleCount: 0,
    ...patch,
  });
  const followRoom = (tab: Tab, patch?: Partial<RoomState>, isOwnRoom = false) =>
    press(tab, (m) =>
      m.timer
        .getState()
        .applyRemoteRoomState(room(patch), { isHost: false, isOwnRoom })
    );

  it("does not stop the own room when a second device looks at it", async () => {
    await start(laptop);
    await advance(minutes(5));
    await followRoom(phone, { durationSec: 1500, remainingSec: 1200 }, true);
    await advance(minutes(1));
    expect(timerOf(laptop)).toMatchObject({ isRunning: true, remainingSec: about(19 * 60) });

    await press(phone, (m) => m.timer.getState().clearRoomControl());
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({
        isRunning: true,
        roomControlled: false,
        remainingSec: about(19 * 60),
      });
    }
  });

  it("ends the own timer everywhere, and keeps the room to one device", async () => {
    await start(phone);
    await advance(minutes(5));
    await followRoom(laptop);
    expect(timerOf(laptop)).toMatchObject({ isRunning: true, durationSec: 3000 });
    expect(timerOf(phone)).toMatchObject({ hasStartedSegment: false, durationSec: 1500 });

    await start(phone);
    await advance(minutes(2));
    expect(timerOf(laptop)).toMatchObject({ isRunning: true, durationSec: 3000 });
    await followRoom(laptop, { isRunning: false, action: "pause" });
    expect(timerOf(phone).isRunning).toBe(true);

    await press(laptop, (m) => m.timer.getState().clearRoomControl());
    expect(timerOf(laptop)).toMatchObject({
      isRunning: true,
      durationSec: 1500,
      activeStatId: timerOf(phone).activeStatId,
    });
  });
});
