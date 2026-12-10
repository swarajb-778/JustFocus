import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createJustFocusDb } from "@/db/indexedDb";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useAppStore } from "@/store/useAppStore";
import {
  computeWallClockSnapshot,
  createResilientWorkerController,
  createTimerEngineCore,
  type TimerWorkerEvent,
  type WorkerLike,
} from "@/workers/time-worker";
import {
  FIFTYTWO_BREAK_SECONDS,
  FIFTYTWO_FOCUS_SECONDS,
  formatBrowserTabTitle,
  getNextSegmentTransition,
  getPhaseDurationSec,
} from "@/features/timer/timerUtils";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { useSessionStore } from "@/features/sessions/useSessionManager";
import {
  disposeAlertAudioContext,
  playAlertSound,
  previewAlertSound,
} from "@/features/timer/alertPlayer";
import { ALERT_SOUNDS } from "@/data/sounds";

describe("JustFocus Timer Engine, Modes, Partial Credit & Room Sync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T10:00:00.000Z"));
    window.localStorage.clear();
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    useAppStore.setState({
      dashboardMode: "focus",
      activeDrawer: null,
      settingsOpen: false,
      clearModeActive: false,
      isTimerRunning: false,
      activeSessionId: null,
      sessionReviewData: null,
      shortcutsModalOpen: false,
      tourStep: null,
    });
    useSessionStore.getState().resetSessionStore();
    useTimerStore.getState().resetStoreForTest();
  });

  afterEach(() => {
    useTimerStore.getState().resetStoreForTest();
    useSessionStore.getState().resetSessionStore();
    disposeAlertAudioContext();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("Wall-clock Worker Core (Zero Drift)", () => {
    it("computes exact wall-clock delta even when background tabs throttle interval callbacks", () => {
      let currentNow = 1_000_000;
      const events: TimerWorkerEvent[] = [];
      const core = createTimerEngineCore((ev) => events.push(ev), {
        now: () => currentNow,
        tickIntervalMs: 200,
      });

      core.send({
        type: "start",
        mode: "countdown",
        durationMs: 60_000,
        startEpochMs: currentNow,
      });

      // Simulate browser throttling: 45 real seconds elapse before a single interval fires
      currentNow += 45_000;
      vi.advanceTimersByTime(200);

      const lastTick = events[events.length - 1];
      expect(lastTick.type).toBe("tick");
      if (lastTick.type === "tick") {
        expect(lastTick.elapsedMs).toBe(45_000);
        expect(lastTick.remainingMs).toBe(15_000);
      }

      // Advance past completion
      currentNow += 16_000;
      vi.advanceTimersByTime(200);

      expect(events.some((ev) => ev.type === "complete")).toBe(true);
      core.dispose();
    });

    it("counts up accurately in stopwatch mode via computeWallClockSnapshot", () => {
      const snap = computeWallClockSnapshot(
        {
          mode: "stopwatch",
          durationMs: 0,
          baseElapsedMs: 12_000,
          startedAtMs: 50_000,
          running: true,
        },
        75_000
      );
      expect(snap.elapsedMs).toBe(37_000);
      expect(snap.remainingMs).toBe(0);
      expect(snap.completed).toBe(false);
    });
  });

  describe("All 6 Timer Mode Transitions", () => {
    it("executes complete Pomodoro 4-cycle (3 short breaks + 1 long break -> reset to 0)", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      useTimerStore.getState().setDbAdapter(db);
      useSessionStore.getState().setDbAdapter(db);
      useSettingsStore
        .getState()
        .updateGroup("pomodorotimer", {
          mode: "pomodoro",
          continuousTimer: false,
          pomodoroDuration: 1500,
          shortBreakDuration: 300,
          longBreakDuration: 600,
        });
      useTimerStore
        .getState()
        .syncFromSettings(
          useSettingsStore.getState().effectiveSettings().pomodorotimer
        );

      // Cycle 1..3: Focus -> Short Break -> Focus
      for (let i = 1; i <= 3; i += 1) {
        expect(useTimerStore.getState().phase).toBe("pomodoro");
        expect(useTimerStore.getState().cycleCount).toBe(i - 1);
        await useTimerStore.getState().completeCurrentSegment({ db });
        expect(useTimerStore.getState().phase).toBe("shortBreak");
        expect(useTimerStore.getState().durationSec).toBe(300);
        expect(useTimerStore.getState().cycleCount).toBe(i);

        await useTimerStore.getState().completeCurrentSegment({ db });
        expect(useTimerStore.getState().phase).toBe("pomodoro");
        expect(useTimerStore.getState().cycleCount).toBe(i);
      }

      // Cycle 4: Focus -> Long Break -> Focus (cycleCount resets to 0)
      await useTimerStore.getState().completeCurrentSegment({ db });
      expect(useTimerStore.getState().phase).toBe("longBreak");
      expect(useTimerStore.getState().durationSec).toBe(600);
      expect(useTimerStore.getState().cycleCount).toBe(4);

      await useTimerStore.getState().completeCurrentSegment({ db });
      expect(useTimerStore.getState().phase).toBe("pomodoro");
      expect(useTimerStore.getState().cycleCount).toBe(0);
      expect(useTimerStore.getState().totalCompletedFocusTimers).toBe(4);
    });

    it("supports Animedoro (Focus <-> Watch longBreak)", () => {
      const settings = {
        ...useSettingsStore.getState().effectiveSettings().pomodorotimer,
        mode: "animedoro" as const,
        pomodoroDuration: 2400,
        longBreakDuration: 1200,
        continuousTimer: true,
      };

      const t1 = getNextSegmentTransition({
        mode: "animedoro",
        phase: "pomodoro",
        cycleCount: 0,
        settings,
      });
      expect(t1.nextPhase).toBe("longBreak");
      expect(t1.nextDurationSec).toBe(1200);
      expect(t1.shouldAutoStart).toBe(true);

      const t2 = getNextSegmentTransition({
        mode: "animedoro",
        phase: "longBreak",
        cycleCount: 1,
        settings,
      });
      expect(t2.nextPhase).toBe("pomodoro");
      expect(t2.nextDurationSec).toBe(2400);
    });

    it("supports 52/17 mode with exact 52m Focus (3120s) and 17m Break (1020s)", () => {
      const settings = {
        ...useSettingsStore.getState().effectiveSettings().pomodorotimer,
        mode: "fiftytwo" as const,
      };

      expect(getPhaseDurationSec("fiftytwo", "pomodoro", settings)).toBe(
        FIFTYTWO_FOCUS_SECONDS
      );
      expect(getPhaseDurationSec("fiftytwo", "shortBreak", settings)).toBe(
        FIFTYTWO_BREAK_SECONDS
      );

      const toBreak = getNextSegmentTransition({
        mode: "fiftytwo",
        phase: "pomodoro",
        cycleCount: 0,
        settings,
      });
      expect(toBreak.nextPhase).toBe("shortBreak");
      expect(toBreak.nextDurationSec).toBe(1020);

      const toFocus = getNextSegmentTransition({
        mode: "fiftytwo",
        phase: "shortBreak",
        cycleCount: 1,
        settings,
      });
      expect(toFocus.nextPhase).toBe("pomodoro");
      expect(toFocus.nextDurationSec).toBe(3120);
    });

    it("supports Countdown mode with auto-restart when continuousTimer is true", () => {
      const base = useSettingsStore.getState().effectiveSettings().pomodorotimer;
      const auto = getNextSegmentTransition({
        mode: "countdown",
        phase: "countdown",
        cycleCount: 0,
        settings: { ...base, mode: "countdown", countdownDuration: 900, continuousTimer: true },
      });
      expect(auto.nextPhase).toBe("countdown");
      expect(auto.nextDurationSec).toBe(900);
      expect(auto.shouldAutoStart).toBe(true);

      const single = getNextSegmentTransition({
        mode: "countdown",
        phase: "countdown",
        cycleCount: 0,
        settings: { ...base, mode: "countdown", countdownDuration: 900, continuousTimer: false },
      });
      expect(single.shouldAutoStart).toBe(false);
    });

    it("supports Stopwatch count-up, laps, and reset", () => {
      const db = createJustFocusDb({ forceMemory: true });
      useTimerStore.getState().setDbAdapter(db);
      useSessionStore.getState().setDbAdapter(db);
      useSettingsStore.getState().setSetting("pomodorotimer", "mode", "stopwatch");
      useTimerStore
        .getState()
        .syncFromSettings(
          useSettingsStore.getState().effectiveSettings().pomodorotimer
        );

      useTimerStore.getState().start();
      vi.advanceTimersByTime(10_200);
      expect(useTimerStore.getState().elapsedSec).toBe(10);

      const lap1 = useTimerStore.getState().recordLap();
      expect(lap1?.lapNumber).toBe(1);
      expect(lap1?.lapSec).toBe(10);
      expect(lap1?.totalSec).toBe(10);

      vi.advanceTimersByTime(15_000);
      const lap2 = useTimerStore.getState().recordLap();
      expect(lap2?.lapNumber).toBe(2);
      expect(lap2?.lapSec).toBe(15);
      expect(lap2?.totalSec).toBe(25);

      useTimerStore.getState().resetSegment();
      expect(useTimerStore.getState().elapsedSec).toBe(0);
      expect(useTimerStore.getState().laps).toHaveLength(0);
    });

    it("supports Task ETA Mode driven by active task duration and optional inter-task break", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      useTimerStore.getState().setDbAdapter(db);
      useSessionStore.getState().setDbAdapter(db);

      useSettingsStore.getState().updateGroup("pomodorotimer", {
        taskMode: true,
        taskBreak: true,
        taskBreakLength: 480,
        taskAutoBreak: true,
        continuousTimer: false,
      });
      useTimerStore
        .getState()
        .syncFromSettings(
          useSettingsStore.getState().effectiveSettings().pomodorotimer
        );

      useTimerStore.getState().setActiveTask({
        ulid: "task-1",
        name: "Write architecture doc",
        emoji: "📝",
        durationSec: 1800,
      });

      expect(useTimerStore.getState().mode).toBe("task");
      expect(useTimerStore.getState().phase).toBe("task");
      expect(useTimerStore.getState().durationSec).toBe(1800);
      expect(useTimerStore.getState().remainingSec).toBe(1800);

      await useTimerStore.getState().completeCurrentSegment({ db });
      expect(useTimerStore.getState().phase).toBe("shortBreak");
      expect(useTimerStore.getState().durationSec).toBe(480);
      // taskAutoBreak === true auto-started the inter-task break!
      expect(useTimerStore.getState().isRunning).toBe(true);
    });
  });

  describe("Segment-Only Reset, Skip Break & Partial Timer Credit", () => {
    it("resets active focus segment WITHOUT wiping Pomodoro cycleCount", () => {
      useTimerStore.setState({ cycleCount: 2 });
      useTimerStore.getState().start();
      vi.advanceTimersByTime(20_000);
      expect(useTimerStore.getState().elapsedSec).toBe(20);

      useTimerStore.getState().resetSegment();
      expect(useTimerStore.getState().elapsedSec).toBe(0);
      expect(useTimerStore.getState().remainingSec).toBe(1500);
      expect(useTimerStore.getState().isRunning).toBe(false);
      // Cycle count MUST remain intact
      expect(useTimerStore.getState().cycleCount).toBe(2);
    });

    it("skips shortBreak preserving cycleCount and skips longBreak resetting cycleCount to 0", () => {
      useTimerStore.setState({ phase: "shortBreak", cycleCount: 2, durationSec: 300, remainingSec: 300 });
      useTimerStore.getState().skipBreak();
      expect(useTimerStore.getState().phase).toBe("pomodoro");
      expect(useTimerStore.getState().cycleCount).toBe(2);

      useTimerStore.setState({ phase: "longBreak", cycleCount: 4, durationSec: 600, remainingSec: 600 });
      useTimerStore.getState().skipBreak();
      expect(useTimerStore.getState().phase).toBe("pomodoro");
      expect(useTimerStore.getState().cycleCount).toBe(0);
    });

    it("checkpoints partial credit every 30s and upserts exact elapsed credit on early reset without double-counting", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      useTimerStore.getState().setDbAdapter(db);
      useSessionStore.getState().setDbAdapter(db);

      useTimerStore.getState().start();
      // Advance 31 seconds -> triggers automatic 30s checkpoint
      vi.advanceTimersByTime(31_000);
      await Promise.resolve();

      const statsAfterCheckpoint = await db.getAllStats();
      expect(statsAfterCheckpoint).toHaveLength(1);
      expect(statsAfterCheckpoint[0].duration).toBeGreaterThanOrEqual(30);
      expect(statsAfterCheckpoint[0].type).toBe("pomodoro");

      // Advance another 14 seconds (total 45s) and reset early
      vi.advanceTimersByTime(14_000);
      useTimerStore.getState().resetSegment();
      await Promise.resolve();

      const statsAfterReset = await db.getAllStats();
      // Upserted same stat ID — still 1 record with full 45s partial credit!
      expect(statsAfterReset).toHaveLength(1);
      expect(statsAfterReset[0].duration).toBe(45);

      // Session focusSeconds matches 45s with ZERO double-counting
      expect(useSessionStore.getState().activeSession?.focusSeconds).toBe(45);
    });

    it("flushes partial credit cleanly on beforeunload without resetting the running timer", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      useTimerStore.getState().setDbAdapter(db);
      useSessionStore.getState().setDbAdapter(db);

      useTimerStore.getState().start();
      vi.advanceTimersByTime(12_000);
      expect(useTimerStore.getState().elapsedSec).toBe(12);

      // Simulate unload flush call (as wired by useTimerRuntime's beforeunload listener)
      const record = await useTimerStore.getState().flushPartialCredit({ db });
      expect(record?.duration).toBe(12);
      expect((await db.getAllStats())[0].duration).toBe(12);
    });
  });

  describe("Browser Tab Title & Shared Room Sync", () => {
    it("formats browser tab title accurately for focus, break, and idle states", () => {
      expect(
        formatBrowserTabTitle({
          mode: "pomodoro",
          phase: "pomodoro",
          remainingSec: 1500,
          elapsedSec: 0,
          isRunning: false,
          hasStartedSegment: false,
        })
      ).toBe("JustFocus");

      expect(
        formatBrowserTabTitle({
          mode: "pomodoro",
          phase: "pomodoro",
          remainingSec: 1499,
          elapsedSec: 1,
          isRunning: true,
          hasStartedSegment: true,
        })
      ).toBe("⚡ 24:59 · Focus");

      expect(
        formatBrowserTabTitle({
          mode: "pomodoro",
          phase: "shortBreak",
          remainingSec: 299,
          elapsedSec: 1,
          isRunning: true,
          hasStartedSegment: true,
        })
      ).toBe("☕ 04:59 · Break");
    });

    it("exports RoomState payload and drift-compensates incoming remote RoomState", () => {
      useTimerStore.getState().start({ now: 1_000_000 });
      const payload = useTimerStore.getState().getRoomSegmentPayload("start", 1_000_000);
      expect(payload.action).toBe("start");
      expect(payload.phase).toBe("pomodoro");
      expect(payload.durationSec).toBe(1500);
      expect(payload.isRunning).toBe(true);

      // Follower receives host state 12 seconds after host's updatedAt
      useTimerStore.getState().resetStoreForTest();
      useTimerStore.getState().applyRemoteRoomState(
        {
          ...payload,
          remainingSec: 1400,
          updatedAt: 1_000_000,
        },
        { isHost: false, now: 1_012_000 }
      );

      expect(useTimerStore.getState().roomControlled).toBe(true);
      expect(useTimerStore.getState().isRunning).toBe(true);
      expect(useTimerStore.getState().remainingSec).toBe(1388);

      useTimerStore.getState().clearRoomControl();
      expect(useTimerStore.getState().roomControlled).toBe(false);
    });
  });

  describe("Web Audio Alert Synthesizer", () => {
    it("synthesizes all 11 audible ALERT_SOUNDS and skips 'none' or zero volume", async () => {
      const startSpy = vi.fn();
      const stopSpy = vi.fn();

      class MockAudioContext {
        state = "running";
        currentTime = 1;
        sampleRate = 44100;
        destination = {};
        resume = vi.fn().mockResolvedValue(undefined);
        close = vi.fn().mockResolvedValue(undefined);
        createGain = () => ({
          gain: {
            value: 1,
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
            cancelScheduledValues: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(),
        });
        createOscillator = () => ({
          type: "sine",
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: startSpy,
          stop: stopSpy,
          onended: null,
        });
        createBiquadFilter = () => ({
          type: "lowpass",
          frequency: { setValueAtTime: vi.fn() },
          Q: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn(),
        });
        createBuffer = (_ch: number, len: number) => ({
          getChannelData: () => new Float32Array(len),
        });
        createBufferSource = () => ({
          buffer: null,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: startSpy,
          stop: stopSpy,
          onended: null,
        });
      }

      vi.stubGlobal("AudioContext", MockAudioContext);

      for (const alert of ALERT_SOUNDS) {
        const played = await previewAlertSound(alert.id, 0.7);
        if (alert.id === "none") {
          expect(played).toBe(false);
        } else {
          expect(played).toBe(true);
        }
      }

      expect(await playAlertSound("sparkle", 0)).toBe(false);
      expect(startSpy).toHaveBeenCalled();
      expect(stopSpy).toHaveBeenCalled();
    });
  });

  describe("Resilient Web Worker Controller (Silent/Error Fallback)", () => {
    it("falls back automatically to wall-clock engine if a Web Worker never responds (empty/dead bundle)", () => {
      let currentNow = 2_000_000;
      const events: TimerWorkerEvent[] = [];
      const terminate = vi.fn();
      const postMessage = vi.fn();

      const deadWorker: WorkerLike = {
        postMessage,
        terminate,
        onmessage: null,
        onerror: null,
        onmessageerror: null,
      };

      const controller = createResilientWorkerController(
        (ev) => events.push(ev),
        () => deadWorker,
        { watchdogMs: 600, now: () => currentNow, tickIntervalMs: 200 }
      );

      controller.send({
        type: "start",
        mode: "countdown",
        durationMs: 10_000,
        startEpochMs: currentNow,
      });

      expect(postMessage).toHaveBeenCalledTimes(1);
      expect(events).toHaveLength(0);

      // Watchdog triggers at 600ms -> terminates dead worker & replays exact startEpochMs
      currentNow += 1_000;
      vi.advanceTimersByTime(600);

      expect(terminate).toHaveBeenCalledTimes(1);
      expect(events.length).toBeGreaterThanOrEqual(1);
      const tick = events[events.length - 1];
      expect(tick.type).toBe("tick");
      if (tick.type === "tick") {
        expect(tick.elapsedMs).toBe(1_000);
        expect(tick.remainingMs).toBe(9_000);
      }

      // Continues ticking to completion on fallback
      currentNow += 9_500;
      vi.advanceTimersByTime(200);
      expect(events.some((ev) => ev.type === "complete")).toBe(true);
      controller.dispose();
    });

    it("falls back immediately when a Web Worker emits onerror and preserves elapsed time", () => {
      let currentNow = 3_000_000;
      const events: TimerWorkerEvent[] = [];
      const terminate = vi.fn();

      const brokenWorker: WorkerLike = {
        postMessage: vi.fn(),
        terminate,
        onmessage: null,
        onerror: null,
        onmessageerror: null,
      };

      const controller = createResilientWorkerController(
        (ev) => events.push(ev),
        () => brokenWorker,
        { watchdogMs: 600, now: () => currentNow, tickIntervalMs: 200 }
      );

      controller.send({
        type: "start",
        mode: "stopwatch",
        durationMs: 0,
        elapsedMs: 5_000,
        startEpochMs: currentNow,
      });

      currentNow += 2_000;
      brokenWorker.onerror?.(new Event("error") as ErrorEvent);

      expect(terminate).toHaveBeenCalledTimes(1);
      const tick = events[events.length - 1];
      expect(tick.type).toBe("tick");
      if (tick.type === "tick") {
        expect(tick.elapsedMs).toBe(7_000);
      }
      controller.dispose();
    });

    it("stays on the Web Worker without fallback when the worker emits healthy ticks", () => {
      let currentNow = 4_000_000;
      const events: TimerWorkerEvent[] = [];
      const terminate = vi.fn();

      const healthyWorker: WorkerLike = {
        postMessage: vi.fn((cmd) => {
          if (cmd.type === "start") {
            healthyWorker.onmessage?.({
              data: {
                type: "tick",
                remainingMs: cmd.durationMs,
                elapsedMs: 0,
                durationMs: cmd.durationMs,
                timestamp: currentNow,
              },
            } as MessageEvent<TimerWorkerEvent>);
          }
        }),
        terminate,
        onmessage: null,
        onerror: null,
        onmessageerror: null,
      };

      const controller = createResilientWorkerController(
        (ev) => events.push(ev),
        () => healthyWorker,
        { watchdogMs: 600, now: () => currentNow, tickIntervalMs: 200 }
      );

      controller.send({
        type: "start",
        mode: "countdown",
        durationMs: 60_000,
        startEpochMs: currentNow,
      });

      currentNow += 2_000;
      vi.advanceTimersByTime(1_000);

      expect(terminate).not.toHaveBeenCalled();
      expect(events).toHaveLength(1);
      controller.dispose();
      expect(terminate).toHaveBeenCalledTimes(1);
    });
  });
});
