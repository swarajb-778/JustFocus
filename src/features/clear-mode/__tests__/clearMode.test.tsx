import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { usePipStore } from "@/features/pip/usePictureInPicture";
import {
  CLEAR_MODE_HINT_DURATION_MS,
  CLEAR_MODE_HINT_MESSAGE,
  CLEAR_MODE_HINT_STORAGE_KEY,
  CLEAR_MODE_IDLE_THRESHOLD_MS,
  CLEAR_MODE_TOUCH_HINT_MESSAGE,
  shouldActivateClearMode,
  toggleClearModePreference,
  useClearMode,
  useClearModeUiStore,
} from "@/features/clear-mode/useClearMode";
import { ClearModeHint } from "@/features/clear-mode/ClearModeHint";

function ClearModeHarness() {
  useClearMode();
  return <ClearModeHint />;
}

describe("JustFocus Clear Mode 2.0 (3,000ms Idle & Blocker Matrix)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T12:00:00.000Z"));
    window.localStorage.clear();
    document.body.dataset.clear = "off";
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    usePipStore.getState().setPipState(false, null);
    useClearModeUiStore.getState().resetClearModeUi();
    useTimerStore.getState().resetStoreForTest();
    useAppStore.setState({
      dashboardMode: "focus",
      activeDrawer: null,
      settingsOpen: false,
      clearModeActive: false,
      isTimerRunning: true,
      shortcutsModalOpen: false,
      sessionReviewData: null,
      tourStep: null,
    });
    useTimerStore.setState({ isRunning: true });
  });

  afterEach(() => {
    cleanup();
    useClearModeUiStore.getState().resetClearModeUi();
    useTimerStore.getState().resetStoreForTest();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe("Pure Blocker Matrix (shouldActivateClearMode)", () => {
    const baseCtx = {
      enabled: true,
      dashboardMode: "focus" as const,
      isRunning: true,
      pipActive: false,
      viewMenuOpen: false,
      activeDrawer: null,
      pinTasks: false,
      settingsOpen: false,
      modalOpen: false,
      lastActivityAt: 1_000,
      now: 1_000 + CLEAR_MODE_IDLE_THRESHOLD_MS,
    };

    it("activates at >= 3,000ms idle in focus mode while running with no blockers", () => {
      expect(shouldActivateClearMode({ ...baseCtx, now: 3_999 })).toBe(false);
      expect(shouldActivateClearMode(baseCtx)).toBe(true);
    });

    it("blocks when disabled, not in focus mode, or timer paused", () => {
      expect(shouldActivateClearMode({ ...baseCtx, enabled: false })).toBe(false);
      expect(shouldActivateClearMode({ ...baseCtx, dashboardMode: "home" })).toBe(
        false
      );
      expect(
        shouldActivateClearMode({ ...baseCtx, dashboardMode: "ambient" })
      ).toBe(false);
      expect(shouldActivateClearMode({ ...baseCtx, isRunning: false })).toBe(
        false
      );
    });

    it("blocks when PiP, View menu, Sounds, Notepad, Settings, or Modal is open", () => {
      expect(shouldActivateClearMode({ ...baseCtx, pipActive: true })).toBe(false);
      expect(shouldActivateClearMode({ ...baseCtx, viewMenuOpen: true })).toBe(
        false
      );
      expect(
        shouldActivateClearMode({ ...baseCtx, activeDrawer: "sounds" })
      ).toBe(false);
      expect(
        shouldActivateClearMode({ ...baseCtx, activeDrawer: "notepad" })
      ).toBe(false);
      expect(shouldActivateClearMode({ ...baseCtx, settingsOpen: true })).toBe(
        false
      );
      expect(shouldActivateClearMode({ ...baseCtx, modalOpen: true })).toBe(false);
    });

    it("blocks when Tasks drawer is open & unpinned, but ALLOWS Clear Mode when pinTasks === true", () => {
      expect(
        shouldActivateClearMode({
          ...baseCtx,
          activeDrawer: "tasks",
          pinTasks: false,
        })
      ).toBe(false);

      expect(
        shouldActivateClearMode({
          ...baseCtx,
          activeDrawer: "tasks",
          pinTasks: true,
        })
      ).toBe(true);
    });
  });

  describe("Live Hook Behavior, Activity Wake & First-Time 7s Hint", () => {
    it("sets body[data-clear='on'] at 3,000ms, shows 7s first-time hint once, and wakes immediately on pointer/key activity", () => {
      render(<ClearModeHarness />);

      // After 2,500ms: still off
      act(() => {
        vi.advanceTimersByTime(2500);
      });
      expect(document.body.dataset.clear).toBe("off");
      expect(useAppStore.getState().clearModeActive).toBe(false);

      // At 3,000ms (next 500ms check): activates + shows first-time hint
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(document.body.dataset.clear).toBe("on");
      expect(useAppStore.getState().clearModeActive).toBe(true);
      expect(window.localStorage.getItem(CLEAR_MODE_HINT_STORAGE_KEY)).toBe("1");
      expect(screen.getByTestId("clear-mode-first-hint").textContent).toContain(
        CLEAR_MODE_HINT_MESSAGE
      );

      // First-time hint auto-dismisses after 7,000ms
      act(() => {
        vi.advanceTimersByTime(CLEAR_MODE_HINT_DURATION_MS);
      });
      expect(screen.queryByTestId("clear-mode-first-hint")).toBeNull();

      // Pointer movement immediately wakes Clear Mode
      act(() => {
        window.dispatchEvent(new Event("pointermove"));
      });
      expect(document.body.dataset.clear).toBe("off");
      expect(useAppStore.getState().clearModeActive).toBe(false);

      // Second idle activation works, but does NOT show first-time hint again
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(document.body.dataset.clear).toBe("on");
      expect(screen.queryByTestId("clear-mode-first-hint")).toBeNull();

      // Keydown also immediately wakes
      act(() => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" }));
      });
      expect(document.body.dataset.clear).toBe("off");
    });

    it("doesn't let the tap that brings the controls back press the one hidden under it", () => {
      const onHidden = vi.fn();
      const onKept = vi.fn();
      render(
        <>
          <ClearModeHarness />
          <div data-clear-fade="">
            <button onClick={onHidden}>End Session</button>
          </div>
          <div data-clear-keep="true">
            <button onClick={onKept}>Pinned task</button>
          </div>
        </>
      );
      const hidden = screen.getByText("End Session");
      const kept = screen.getByText("Pinned task");
      const goIdle = () => {
        act(() => {
          vi.advanceTimersByTime(CLEAR_MODE_IDLE_THRESHOLD_MS);
        });
        expect(document.body.dataset.clear).toBe("on");
      };

      // The touch lands behind the hidden button, but the click that follows finds it.
      goIdle();
      fireEvent.pointerDown(document.body);
      expect(fireEvent.mouseDown(hidden)).toBe(false); // no focus, no keyboard
      fireEvent.click(hidden);
      expect(document.body.dataset.clear).toBe("off");
      expect(onHidden).not.toHaveBeenCalled();

      fireEvent.pointerDown(hidden);
      fireEvent.click(hidden);
      expect(onHidden).toHaveBeenCalledTimes(1);

      // What stays on screen answers the first tap.
      goIdle();
      fireEvent.pointerDown(kept);
      fireEvent.click(kept);
      expect(onKept).toHaveBeenCalledTimes(1);

      // A scroll brings the controls back without a click, so the next tap counts.
      goIdle();
      fireEvent.pointerDown(document.body);
      fireEvent.pointerDown(hidden);
      fireEvent.click(hidden);
      expect(onHidden).toHaveBeenCalledTimes(2);
    });

    it("puts the hint away once a tap has brought the controls back", () => {
      render(<ClearModeHarness />);
      act(() => {
        vi.advanceTimersByTime(CLEAR_MODE_IDLE_THRESHOLD_MS);
      });
      expect(screen.queryByTestId("clear-mode-first-hint")).not.toBeNull();

      fireEvent.pointerDown(document.body);
      expect(screen.queryByTestId("clear-mode-first-hint")).toBeNull();
    });

    it("tells touch users to tap instead of using a mouse or keyboard", () => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === "(pointer: coarse)",
      }));
      render(<ClearModeHarness />);
      act(() => {
        vi.advanceTimersByTime(CLEAR_MODE_IDLE_THRESHOLD_MS);
      });
      expect(screen.getByTestId("clear-mode-first-hint").textContent).toContain(
        CLEAR_MODE_TOUCH_HINT_MESSAGE
      );
    });

    it("honors pinned tasks live in the hook (blocks unpinned, allows pinned)", () => {
      useAppStore.setState({ activeDrawer: "tasks" });
      useSettingsStore.getState().setSetting("pomodorotimer", "pinTasks", false);

      render(<ClearModeHarness />);

      act(() => {
        vi.advanceTimersByTime(3500);
      });
      expect(document.body.dataset.clear).toBe("off");

      // Pin tasks -> next 500ms check activates Clear Mode!
      act(() => {
        useSettingsStore.getState().setSetting("pomodorotimer", "pinTasks", true);
        vi.advanceTimersByTime(500);
      });
      expect(document.body.dataset.clear).toBe("on");
    });

    it("announces toggle toast when toggling Clear Mode preference (C shortcut)", () => {
      render(<ClearModeHarness />);

      act(() => {
        const next = toggleClearModePreference();
        expect(next).toBe(false);
      });
      expect(screen.getByTestId("clear-mode-announcement").textContent).toContain(
        "Clear mode off"
      );

      act(() => {
        const next = toggleClearModePreference();
        expect(next).toBe(true);
      });
      expect(screen.getByTestId("clear-mode-announcement").textContent).toContain(
        "Clear mode on"
      );
    });
  });
});
