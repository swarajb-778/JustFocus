import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { TimerStyle } from "@/types";
import { FLIP_CLOCK_THEMES, STATIC_TALLIES, DYNAMIC_TALLIES } from "@/data/tallies";
import { ALERT_SOUNDS } from "@/data/sounds";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useAppStore } from "@/store/useAppStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { useSessionStore } from "@/features/sessions/useSessionManager";
import { useClearModeUiStore } from "@/features/clear-mode/useClearMode";
import { FlipClockDigits } from "@/features/timer/FlipClockDigits";
import { TimerDisplay, TimerTallyRow } from "@/features/timer/TimerDisplay";
import { FocusTimerHero } from "@/features/timer/FocusTimerHero";
import { AmbientMiniTimer } from "@/features/timer/AmbientMiniTimer";
import { SettingsTimerPanel } from "@/features/timer/SettingsTimerPanel";

describe("JustFocus Timer Visual Styles, Hero, Ambient Mini & Settings Panel", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    useAppStore.setState({
      dashboardMode: "focus",
      activeDrawer: null,
      settingsOpen: false,
      settingsTab: "timer",
      clearModeActive: false,
      isTimerRunning: false,
      activeSessionId: null,
      sessionReviewData: null,
    });
    useClearModeUiStore.getState().resetClearModeUi();
    useSessionStore.getState().resetSessionStore();
    useTimerStore.getState().resetStoreForTest();
  });

  afterEach(() => {
    cleanup();
    useTimerStore.getState().resetStoreForTest();
    useSessionStore.getState().resetSessionStore();
  });

  describe("All 6 Visual Timer Styles & 9 Flip Clock Themes", () => {
    const ALL_STYLES: TimerStyle[] = [
      "default",
      "flip",
      "bar",
      "gauge",
      "dotmatrix",
      "pie",
    ];

    it.each(ALL_STYLES)("renders %s timer style cleanly with progress bar support", (style) => {
      render(
        <TimerDisplay
          displaySeconds={1234}
          progress={0.4}
          timerStyle={style}
          clockFont="Default"
          clockScale={1.35}
          flipTheme="sakura"
          showNumericTimer={true}
          showProgress={true}
        />
      );

      const container = screen.getByTestId("timer-display");
      expect(container.dataset.timerStyle).toBe(style);
      expect(screen.getByRole("timer")).toBeTruthy();

      if (style !== "bar") {
        expect(screen.getByTestId("timer-thin-progress")).toBeTruthy();
      }
    });

    it("renders FlipClockDigits across all 9 FLIP_CLOCK_THEMES and supports AM/PM meridiem", () => {
      for (const theme of FLIP_CLOCK_THEMES) {
        const { unmount } = render(
          <FlipClockDigits
            groups={["09", "45"]}
            meridiem="AM"
            themeId={theme.id}
            scale={1}
          />
        );
        const timerEl = screen.getByRole("timer");
        expect(timerEl.getAttribute("data-flip-theme")).toBe(theme.id);
        expect(screen.getByText("AM")).toBeTruthy();
        unmount();
      }
    });

    it("limits the timer by the width of its row, so that hours fit on a phone", () => {
      for (const timerStyle of ["default", "flip"] as const) {
        const { unmount } = render(
          <TimerDisplay
            displaySeconds={5400}
            progress={0}
            timerStyle={timerStyle}
            clockFont="Default"
            clockScale={1.8}
            flipTheme="black"
            showNumericTimer
            showProgress={false}
          />
        );
        expect(screen.getByRole("timer").getAttribute("style")).toContain("cqi");
        unmount();
      }
    });

    it("renders both static and dynamic 4-stage TimerTallyRow indicators", () => {
      const { rerender } = render(
        <TimerTallyRow tallyId="dots" completedCount={2} />
      );
      expect(screen.getByTestId("timer-tally-row").getAttribute("aria-label")).toContain(
        "2 of 4"
      );

      rerender(<TimerTallyRow tallyId="growingTree" completedCount={3} />);
      expect(screen.getByTestId("timer-tally-row").dataset.tallyId).toBe("growingTree");
      expect(screen.getByText("🌰")).toBeTruthy();
      expect(screen.getByText("🌱")).toBeTruthy();
      expect(screen.getByText("🌿")).toBeTruthy();
    });
  });

  describe("FocusTimerHero & Native [popover='auto'] View Menu", () => {
    it("displays active task prompt, phase tabs, View menu popover with PiP & Clear mode toggle, and Skip Break", () => {
      render(<FocusTimerHero />);

      expect(screen.getByText("What do you want to focus on?")).toBeTruthy();
      expect(screen.getByRole("tab", { name: "FOCUS" })).toBeTruthy();
      expect(screen.getByRole("tab", { name: "SHORT BREAK" })).toBeTruthy();
      expect(screen.getByRole("tab", { name: "LONG BREAK" })).toBeTruthy();

      // View menu popover has native popover="auto" attribute
      const viewPopover = screen.getByTestId("timer-view-popover");
      expect(viewPopover.getAttribute("popover")).toBe("auto");

      // Toggle Clear mode switch inside View menu
      fireEvent.click(screen.getByTestId("timer-view-menu-btn"));
      const clearSwitch = screen.getByTestId("view-menu-clear-switch");
      expect(clearSwitch.getAttribute("aria-checked")).toBe("true");
      fireEvent.click(clearSwitch);
      expect(
        useSettingsStore.getState().effectiveSettings().extras.autoClear
      ).toBe(false);

      // Switch to Short Break -> Skip Break button appears
      fireEvent.click(screen.getByRole("tab", { name: "SHORT BREAK" }));
      expect(screen.getByTestId("timer-skip-break-btn")).toBeTruthy();
      fireEvent.click(screen.getByTestId("timer-skip-break-btn"));
      expect(useTimerStore.getState().phase).toBe("pomodoro");
    });

    it("renders active task emoji + name and Today's Focus Total completion banner", () => {
      useTimerStore.setState({
        completionBanner: {
          id: "banner-1",
          completedPhase: "pomodoro",
          segmentSeconds: 1500,
          todayTotalSeconds: 3000,
          streakLength: 4,
          createdAt: Date.now(),
        },
      });

      render(
        <FocusTimerHero
          activeTask={{
            ulid: "t1",
            name: "Ship Wave 1B",
            emoji: "🚀",
            durationSec: 1500,
          }}
        />
      );

      expect(screen.getByText("Ship Wave 1B")).toBeTruthy();
      expect(screen.getByTestId("timer-completion-banner").textContent).toContain(
        "50m"
      );
    });
  });

  describe("End Session", () => {
    const startTenMinutesAgo = () =>
      act(() =>
        useTimerStore.getState().start({ now: Date.now() - 10 * 60_000 })
      );

    it("stops the timer, saves its time and starts over with a fresh cycle", async () => {
      useTimerStore.setState({ cycleCount: 2 });
      render(<FocusTimerHero />);
      startTenMinutesAgo();
      fireEvent.click(screen.getByTestId("timer-end-session-btn"));

      expect(useTimerStore.getState()).toMatchObject({
        isRunning: false,
        hasStartedSegment: false,
        elapsedSec: 0,
        remainingSec: 1500,
        cycleCount: 0,
      });
      await waitFor(() =>
        expect(
          useAppStore.getState().sessionReviewData?.session.focusSeconds
        ).toBe(600)
      );
    });

    it("leaves a room's timer to the host", async () => {
      render(<FocusTimerHero />);
      startTenMinutesAgo();
      act(() => useTimerStore.setState({ roomControlled: true }));
      fireEvent.click(screen.getByTestId("timer-end-session-btn"));
      expect(useTimerStore.getState().isRunning).toBe(true);
      await waitFor(() =>
        expect(useAppStore.getState().sessionReviewData).not.toBeNull()
      );
    });
  });

  describe("AmbientMiniTimer", () => {
    it("displays compact FOCUS timer card and toggles Play/Pause", () => {
      render(<AmbientMiniTimer />);
      expect(screen.getByTestId("ambient-mini-timer")).toBeTruthy();
      expect(screen.getByText("FOCUS")).toBeTruthy();
      expect(screen.getByText("25:00")).toBeTruthy();

      const btn = screen.getByTestId("ambient-mini-play-pause");
      fireEvent.click(btn);
      expect(useTimerStore.getState().isRunning).toBe(true);
      fireEvent.click(btn);
      expect(useTimerStore.getState().isRunning).toBe(false);
    });
  });

  describe("SettingsTimerPanel", () => {
    it("renders all 6 timer styles, 9 flip themes, 12 alert sounds, and 24 tallies and updates settings store", () => {
      render(<SettingsTimerPanel />);

      // Verify exact catalog counts rendered
      for (const theme of FLIP_CLOCK_THEMES) {
        expect(screen.getByTestId(`settings-flip-theme-${theme.id}`)).toBeTruthy();
      }
      for (const alert of ALERT_SOUNDS) {
        expect(screen.getByTestId(`settings-alert-${alert.id}`)).toBeTruthy();
      }
      for (const tally of [...STATIC_TALLIES, ...DYNAMIC_TALLIES]) {
        expect(screen.getByTestId(`settings-tally-${tally.id}`)).toBeTruthy();
      }

      // Select Flip Clock timer style
      fireEvent.click(screen.getByTestId("settings-timer-style-flip"));
      expect(useSettingsStore.getState().settings.pomodorotimer.timerStyle).toBe("flip");
      expect(useSettingsStore.getState().settings.pomodorotimer.useFlip).toBe(true);

      // Select Sakura flip theme
      fireEvent.click(screen.getByTestId("settings-flip-theme-sakura"));
      expect(useSettingsStore.getState().settings.pomodorotimer.flipTimerTheme).toBe(
        "sakura"
      );

      // Select Growing Tree tally
      fireEvent.click(screen.getByTestId("settings-tally-growingTree"));
      expect(
        useSettingsStore.getState().settings.pomodorotimer.pomodoroIndicators
      ).toBe("growingTree");

      // Select Chime alert sound
      fireEvent.click(screen.getByTestId("settings-alert-chime"));
      expect(useSettingsStore.getState().settings.pomodorotimer.alertSound).toBe("chime");

      // Navigate to Clock settings via inline link
      fireEvent.click(screen.getByRole("button", { name: "Clock settings" }));
      expect(useAppStore.getState().settingsTab).toBe("clock");
    });
  });
});
