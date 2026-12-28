import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  about,
  advance,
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
  skipNight,
  start,
  timerOf,
  uninstallDevices,
  type TestDevice,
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

describe("a device that slept", () => {
  it("joins the break that has begun meanwhile, without a late sound", async () => {
    await start(phone);
    await advance(minutes(1));
    phone.sleep();
    await advance(minutes(26));
    await start(laptop);
    await advance(minutes(2));
    await phone.wake();
    expect(timerOf(phone)).toMatchObject({
      phase: "shortBreak",
      isRunning: true,
      remainingSec: about(timerOf(laptop).remainingSec),
    });
    expect(ringsOf(phone)).toBe(0);
    expect(await focusMinutesOf(phone, laptop)).toEqual([25, 25]);
    expect(sessionOf(phone)).toMatchObject({ focusSeconds: 1500, timersCompleted: 1 });
  });

  it("does not count time after the block was ended elsewhere", async () => {
    await start(phone);
    await advance(minutes(10));
    laptop.sleep();
    await advance(minutes(5));
    await endSession(phone);
    await advance(minutes(60));
    await laptop.wake();
    expect(timerOf(laptop)).toMatchObject({ hasStartedSegment: false, phase: "pomodoro" });
    expect(ringsOf(laptop)).toBe(0);
    expect(sessionOf(laptop)).toBeNull();
    expect(await focusMinutesOf(phone, laptop)).toEqual([15, 15]);
  });

  it("notices so even if it fell asleep a few seconds before the end", async () => {
    await start(phone);
    await advance(minutes(25) - 8_000);
    phone.sleep();
    await advance(3_000);
    await endSession(laptop);
    await advance(minutes(10));
    await phone.wake();
    expect(ringsOf(phone)).toBe(0);
    expect(timerOf(phone)).toMatchObject({ hasStartedSegment: false, phase: "pomodoro" });
  });

  it("does so as well when its connection comes back a little late", async () => {
    await start(phone);
    await advance(minutes(10));
    laptop.sleep();
    laptop.goOffline();
    await advance(minutes(5));
    await endSession(phone);
    await advance(minutes(60));
    await laptop.wake();
    await advance(2_000);
    await laptop.goOnline();
    await advance(1_000);
    expect(timerOf(laptop)).toMatchObject({ hasStartedSegment: false, phase: "pomodoro" });
    expect(ringsOf(laptop)).toBe(0);
    expect(await focusMinutesOf(phone, laptop)).toEqual([15, 15]);
  });

  it("corrects itself when it found out much later", async () => {
    await start(phone);
    await advance(minutes(10));
    laptop.sleep();
    laptop.goOffline();
    await advance(minutes(5));
    await endSession(phone);
    await advance(minutes(60));
    await laptop.wake();
    await advance(minutes(5));
    expect(ringsOf(laptop)).toBe(1); // nobody could tell it otherwise
    await laptop.goOnline();
    expect(timerOf(laptop).phase).toBe("pomodoro");
    expect(await focusMinutesOf(phone, laptop)).toEqual([15, 15]);
  });

  it("finishes the block itself if nobody else did", async () => {
    await start(phone);
    await advance(minutes(1));
    laptop.sleep();
    phone.sleep();
    await advance(minutes(30));
    await phone.wake();
    expect(ringsOf(phone)).toBe(1);
    expect(timerOf(phone).phase).toBe("shortBreak");
    await laptop.wake();
    expect(ringsOf(laptop)).toBe(0);
    expect(timerOf(laptop).phase).toBe("shortBreak");
    expect(await focusMinutesOf(phone, laptop)).toEqual([25, 25]);
  });

  it.each([
    ["online", 0],
    ["without a connection at first", minutes(3)],
  ])("does not end the session that went on without it, %s", async (_how, offlineMs) => {
    await start(phone);
    await advance(minutes(5));
    await pause(phone);
    laptop.sleep();
    if (offlineMs > 0) laptop.goOffline();
    await advance(minutes(1));
    await start(phone);
    await advance(minutes(19));
    await pause(phone);
    await advance(minutes(2));

    await laptop.wake();
    await advance(offlineMs);
    await laptop.goOnline();
    await advance(minutes(1));
    expect(reviewOf(laptop)).toBeNull();
    expect(sessionOf(laptop)?.id).toBe(sessionOf(phone)?.id);
    await endSession(phone);
    await advance(minutes(2));
    expect(Array.from(cloud.table("focus_sessions").values())).toMatchObject([
      { focus_seconds: about(24 * 60), end_reason: "manual" },
    ]);
  });

  it("does not stop a stopwatch that ran on elsewhere for hours", async () => {
    await setTimer(phone, { mode: "stopwatch" });
    await advance(minutes(2));
    await start(phone);
    await advance(minutes(5));
    laptop.sleep();
    await advance(minutes(4 * 60));
    await laptop.wake();
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({
        isRunning: true,
        elapsedSec: about((4 * 60 + 5) * 60),
      });
      expect(device.use((m) => m.app.getState().toasts)).toEqual([]);
    }
    await endSession(laptop);
    expect(await focusMinutesOf(phone, laptop)).toEqual([245, 245]);
  });

  it("stops a stopwatch that was forgotten on all devices where it was last seen", async () => {
    await setTimer(phone, { mode: "stopwatch" });
    await advance(minutes(2));
    await start(phone);
    await advance(minutes(5));
    phone.sleep();
    await advance(minutes(30));
    laptop.sleep();
    await skipNight(minutes(8 * 60));
    await phone.wake();
    await laptop.wake();
    for (const device of [phone, laptop]) {
      expect(timerOf(device).isRunning).toBe(false);
      expect(Math.round(timerOf(device).elapsedSec / 60)).toBe(35);
    }
    expect(await focusMinutesOf(phone, laptop)).toEqual([35, 35]);
  });
});

describe("a page that was closed or loaded again", () => {
  it("shows the shared timer again right away", async () => {
    await start(phone);
    await advance(minutes(5) - 1_000);
    await laptop.reload();
    expect(timerOf(laptop)).toMatchObject({ isRunning: true, remainingSec: about(20 * 60) });
    expect(ringsOf(laptop)).toBe(0);
    await advance(minutes(20) + 2_000);
    expect(await focusMinutesOf(phone, laptop)).toEqual([25, 25]);
  });

  it("does not count a block to its end that was ended earlier elsewhere", async () => {
    await start(laptop);
    await advance(minutes(10));
    laptop.close();
    await advance(minutes(5));
    await endSession(phone);
    await start(phone);
    await advance(minutes(5));
    await endSession(phone);
    await advance(minutes(6 * 60));

    await laptop.reload();
    expect(timerOf(laptop)).toMatchObject({
      hasStartedSegment: false,
      phase: "pomodoro",
      completionBanner: null,
    });
    expect(sessionOf(laptop)).toBeNull();
    expect(reviewOf(laptop)).toBeNull();
    expect(await focusMinutesOf(phone, laptop)).toEqual([20, 20]);
  });

  it("finishes a block once that ended while no device was open", async () => {
    await start(laptop);
    await advance(minutes(10));
    laptop.close();
    phone.close();
    await advance(minutes(20));
    await laptop.reload();
    await phone.reload();
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({ phase: "shortBreak", cycleCount: 1 });
      expect(sessionOf(device)).toMatchObject({ focusSeconds: 1500, timersCompleted: 1 });
    }
    expect(await focusMinutesOf(phone, laptop)).toEqual([25, 25]);
  });

  it("does not bring back a stopped timer when restoring it takes long", async () => {
    await start(laptop);
    await advance(minutes(10));
    laptop.close();
    laptop.keepTimerLocked(timerOf(phone).activeStatId!, 1_700);
    await endSession(phone);
    phone.sleep(); // so that nobody else could put it right
    await laptop.reload();
    await advance(5_000);
    expect(timerOf(laptop)).toMatchObject({ hasStartedSegment: false, isRunning: false });
  });

  it("shows the current timer even if saving the old one takes long", async () => {
    await start(laptop);
    await advance(minutes(10));
    laptop.close();
    await advance(minutes(20));
    await start(phone);
    await laptop.reload(slowDown(900));
    await advance(2_000);
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({ phase: "shortBreak", isRunning: true });
    }
    expect(await focusMinutesOf(phone, laptop)).toEqual([25, 25]);
  });

  it.each([
    ["pause", 20 * 60],
    ["resetSegment", 25 * 60],
  ] as const)("still sends a %s that was pressed without a connection", async (button, left) => {
    await start(phone);
    await advance(minutes(5));
    phone.goOffline();
    await press(phone, (m) => m.timer.getState()[button]());
    phone.close();
    await advance(minutes(1));
    expect(timerOf(laptop).isRunning).toBe(true);
    await phone.goOnline();
    phone.keepTimerLocked(timerOf(laptop).activeStatId!, 300);
    await phone.reload();
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({ isRunning: false, remainingSec: about(left) });
    }
  });

  it("ends a session that was forgotten on all devices, and asks once for a rating", async () => {
    await start(laptop);
    await advance(minutes(10));
    await pause(laptop);
    laptop.close();
    phone.close();
    await advance(minutes(60));
    await laptop.reload();
    await phone.reload();
    expect(sessionOf(laptop)).toBeNull();
    expect(sessionOf(phone)).toBeNull();
    expect(reviewOf(laptop)).toMatchObject({ focusSeconds: 600, endReason: "idle" });
    expect(reviewOf(phone)).toBeNull();
    expect(timerOf(phone)).toMatchObject({ isRunning: false, remainingSec: about(15 * 60) });
  });
});

describe("without a connection for a while", () => {
  it("lets the last button win once it is back", async () => {
    await start(laptop);
    await advance(minutes(5));
    phone.goOffline();
    await pause(phone);
    await advance(minutes(30));
    expect(timerOf(laptop).phase).toBe("shortBreak");
    await phone.goOnline();
    for (const device of [phone, laptop]) {
      expect(timerOf(device)).toMatchObject({
        phase: "pomodoro",
        isRunning: false,
        remainingSec: about(20 * 60),
      });
    }
  });

  it("sends a button again by itself after a request failed", async () => {
    await start(laptop);
    await advance(minutes(5));
    phone.goOffline();
    await pause(phone);
    await advance(4_000);
    phone.recoverSilently();
    await advance(10_000);
    expect(timerOf(laptop)).toMatchObject({
      isRunning: false,
      remainingSec: about(20 * 60),
    });
  });

  it("keeps the newer of two timers, and the focus time of both", async () => {
    phone.goOffline();
    await start(phone);
    await advance(minutes(10));
    await start(laptop);
    await advance(minutes(5) + 25_000);
    await phone.goOnline();
    expect(timerOf(phone).activeStatId).toBe(timerOf(laptop).activeStatId);
    expect(timerOf(phone)).toMatchObject({
      isRunning: true,
      remainingSec: about(19 * 60 + 34),
    });
    await endSession(phone);
    // 15:26 and 5:27; the last seconds before the change count as well
    expect(await focusMinutesOf(phone, laptop)).toEqual([21, 21]);
  });

  it("adds up what both devices counted for the session meanwhile", async () => {
    await start(phone);
    await advance(minutes(1));
    await pause(phone);
    phone.goOffline();
    await start(phone);
    await advance(minutes(10));
    await pause(phone);
    await press(laptop, (m) => m.timer.getState().resetSegment());
    await start(laptop);
    await advance(minutes(5));
    await phone.goOnline();
    await advance(5_000);
    for (const device of [phone, laptop]) {
      expect(Math.round(sessionOf(device)!.focusSeconds / 60)).toBe(16);
    }
    await endSession(laptop);
    expect(reviewOf(laptop)?.focusSeconds).toEqual(about(16 * 60 + 7));
    expect(await focusMinutesOf(phone, laptop)).toEqual([16, 16]);
  });

  it("counts the blocks once that both devices went on with", async () => {
    for (const device of [phone, laptop]) {
      await setTimer(device, { continuousTimer: true });
    }
    await advance(minutes(2));
    await start(phone);
    await advance(minutes(5));
    phone.goOffline();
    await advance(minutes(20 + 5 + 15));
    await phone.goOnline();
    await endSession(phone);
    expect(await focusMinutesOf(phone, laptop)).toEqual([40, 40]);
    expect(cloud.table("focus_sessions").size).toBe(1);
  });
});
