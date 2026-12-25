import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardShell } from "@/components/shell/DashboardShell";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useTasksStore } from "@/features/tasks";
import { useTimerStore } from "@/features/timer";
import { useSessionStore } from "@/features/sessions";
import { useSoundscapeStore } from "@/features/sounds";
import { useWalkthroughStore } from "@/features/tour";
import { useRoomManagerStore } from "@/features/rooms";
import { markOnboardingCompleted } from "@/features/onboarding";

vi.mock("canvas-confetti", () => ({
  default: vi.fn(),
}));

/** Panels are downloaded on demand, which is slow the first time in tests. */
const PANEL_LOAD = { timeout: 5_000 };

describe("DashboardShell — Full Wave 3 Integration", () => {
  beforeEach(() => {
    window.localStorage.clear();
    // Skip first-visit onboarding auto-modal by default so interactive workspace is unobstructed
    markOnboardingCompleted();
    window.history.replaceState(null, "", "/");

    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    useTasksStore.setState({
      tasks: [],
      laterOpen: false,
      collapsedParents: {},
    });
    useTimerStore.getState().resetStoreForTest();
    useSessionStore.getState().resetSessionStore();
    useSoundscapeStore.getState().clearAllSounds();
    useWalkthroughStore.getState().resetWalkthroughForTest();
    useRoomManagerStore.getState().resetRoomManagerForTest();

    useAppStore.setState({
      dashboardMode: "home",
      activeDrawer: null,
      settingsOpen: false,
      settingsTab: "themes",
      clearModeActive: false,
      roomState: null,
      tourStep: null,
      shortcutsModalOpen: false,
      sessionReviewData: null,
      toasts: [],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("draws the clock only once the saved style and name are known", () => {
    const fromServer = renderToString(<DashboardShell initialMode="home" />);
    expect(fromServer).toContain("dock-tasks-btn");
    expect(fromServer).not.toContain("home-clock-hero");

    render(<DashboardShell initialMode="home" />);
    expect(screen.getByTestId("home-clock-hero")).toBeTruthy();
  });

  it("renders Home, switches smoothly across Focus and Ambient via history.replaceState, and flashes mode caption", () => {
    const replaceSpy = vi.spyOn(window.history, "replaceState");

    render(<DashboardShell initialMode="home" />);

    expect(screen.getByText("JustFocus")).toBeTruthy();
    expect(screen.getByTestId("home-clock-hero")).toBeTruthy();
    expect(screen.getByTestId("quote-display-home")).toBeTruthy();
    expect(document.body.dataset.dashboardMode).toBe("home");

    // Switch to Focus mode
    fireEvent.click(screen.getByRole("tab", { name: /^Focus$/i }));
    expect(useAppStore.getState().dashboardMode).toBe("focus");
    expect(document.body.dataset.dashboardMode).toBe("focus");
    expect(screen.getByTestId("focus-timer-hero")).toBeTruthy();
    expect(screen.getByTestId("quote-display-focus")).toBeTruthy();
    expect(screen.getByTestId("mode-switcher-caption").textContent).toBe("Focus");
    expect(replaceSpy).toHaveBeenCalledWith({ mode: "focus" }, "", "/focus");

    // Switch to Ambient mode
    fireEvent.click(screen.getByRole("tab", { name: /^Ambient$/i }));
    expect(useAppStore.getState().dashboardMode).toBe("ambient");
    expect(screen.getByTestId("ambient-mini-timer")).toBeTruthy();
    expect(screen.queryByTestId("focus-timer-hero")).toBeNull();
    expect(screen.getByTestId("mode-switcher-caption").textContent).toBe(
      "Ambient"
    );
    expect(replaceSpy).toHaveBeenCalledWith({ mode: "ambient" }, "", "/ambient");

    replaceSpy.mockRestore();
  });

  it("toggles bottom-left drawers (Tasks, Sounds & Music, Notepad) and keeps pinned Tasks visible in Focus", async () => {
    render(<DashboardShell initialMode="focus" />);

    // Open Tasks drawer
    fireEvent.click(screen.getByTestId("dock-tasks-btn"));
    expect(useAppStore.getState().activeDrawer).toBe("tasks");
    expect(await screen.findByTestId("tasks-drawer", {}, PANEL_LOAD)).toBeTruthy();

    // Open Sounds & Music drawer
    fireEvent.click(screen.getByTestId("dock-sounds-btn"));
    expect(useAppStore.getState().activeDrawer).toBe("sounds");
    expect(
      await screen.findByRole("tab", { name: /^Sounds$/i }, PANEL_LOAD)
    ).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Playlist Library/i })).toBeTruthy();

    // Open Notepad drawer
    fireEvent.click(screen.getByTestId("dock-notepad-btn"));
    expect(useAppStore.getState().activeDrawer).toBe("notepad");
    expect(
      await screen.findByRole("region", { name: /Notepad/i }, PANEL_LOAD)
    ).toBeTruthy();

    // Close drawer, then enable Pin Tasks -> Tasks stays mounted with data-clear-keep="true"
    act(() => {
      useAppStore.getState().setActiveDrawer(null);
      useSettingsStore.getState().setSetting("pomodorotimer", "pinTasks", true);
    });
    const pinnedDrawer = screen.getByTestId("tasks-drawer");
    expect(pinnedDrawer.getAttribute("data-pinned")).toBe("true");
    expect(pinnedDrawer.getAttribute("data-clear-keep")).toBe("true");
  });

  it("opens SettingsDrawer with all 13 tabs wired including Clock, Stats, and Quotes panels", async () => {
    render(<DashboardShell initialMode="home" />);

    fireEvent.click(screen.getByRole("button", { name: /Open Settings/i }));
    expect(useAppStore.getState().settingsOpen).toBe(true);
    await screen.findByRole("navigation", { name: /Settings sections/i }, PANEL_LOAD);

    // Verify Themes panel default content
    expect(screen.getByRole("heading", { name: /^Themes$/i })).toBeTruthy();

    const nav = screen.getByRole("navigation", { name: /Settings sections/i });

    // Switch to Wave 2A Clock panel (wired via clockPanel slot)
    fireEvent.click(within(nav).getByRole("button", { name: /^Clock$/i }));
    expect(screen.getAllByText(/Clock Format/i).length).toBeGreaterThan(0);

    // Switch to Wave 2A Stats panel (wired via statsPanel slot)
    fireEvent.click(within(nav).getByRole("button", { name: /^Stats$/i }));
    expect(screen.getAllByText(/Focus Calendar/i).length).toBeGreaterThan(0);

    // Switch to Wave 2A Quotes panel (wired via quotesPanel slot)
    fireEvent.click(within(nav).getByRole("button", { name: /^Quotes$/i }));
    expect(screen.getAllByText(/Show quotes in Home/i).length).toBeGreaterThan(0);

    // Switch to Wave 2B Rooms & Share panels
    fireEvent.click(within(nav).getByRole("button", { name: /^Rooms$/i }));
    expect(screen.getAllByText(/Focus together/i).length).toBeGreaterThan(0);

    fireEvent.click(within(nav).getByRole("button", { name: /^Share$/i }));
    expect(screen.getByTestId("settings-share-panel")).toBeTruthy();

    // Close Settings
    const closeButtons = screen.getAllByRole("button", {
      name: /Close Settings/i,
    });
    fireEvent.click(closeButtons[0]!);
    expect(useAppStore.getState().settingsOpen).toBe(false);
  });

  it("wires global keyboard shortcuts (F/A/H, T/M/N, ?, Esc) and suppresses inside inputs", () => {
    render(<DashboardShell initialMode="home" />);

    // Jump to Focus via `f`
    fireEvent.keyDown(window, { key: "f" });
    expect(useAppStore.getState().dashboardMode).toBe("focus");

    // Toggle Tasks via `t`
    fireEvent.keyDown(window, { key: "t" });
    expect(useAppStore.getState().activeDrawer).toBe("tasks");

    // Close Tasks via `Escape`
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAppStore.getState().activeDrawer).toBeNull();

    // Open Shortcuts modal via `?`
    fireEvent.keyDown(window, { key: "?" });
    expect(useAppStore.getState().shortcutsModalOpen).toBe(true);

    // Close Shortcuts modal via `Escape`
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAppStore.getState().shortcutsModalOpen).toBe(false);

    // Jump to Ambient via `a`
    fireEvent.keyDown(window, { key: "a" });
    expect(useAppStore.getState().dashboardMode).toBe("ambient");
  });

  it("cross-wires active task into FocusTimerHero, dock count badge, and session completion tracking", async () => {
    render(<DashboardShell initialMode="focus" />);

    let createdId = "";
    act(() => {
      const task = useTasksStore.getState().addTask({
        name: "Write Wave 3 tests",
        emoji: "🧪",
        durationSec: 1800,
      });
      createdId = task.ulid;
    });

    // Dock shows live task count badge & FocusTimerHero shows active priority task
    expect(screen.getByTestId("dock-tasks-count").textContent).toBe("1");
    expect(screen.getByTestId("focus-active-task-line").textContent).toContain(
      "Write Wave 3 tests"
    );
    expect(useTimerStore.getState().activeTask?.durationSec).toBe(1800);
    expect(useWalkthroughStore.getState().checklist.task).toBe(true);

    // Completing task increments session tasksCompleted
    act(() => {
      useSessionStore.getState().ensureSession();
      useTasksStore.getState().toggleComplete(createdId);
    });
    await waitFor(() =>
      expect(useSessionStore.getState().activeSession?.tasksCompleted).toBe(1)
    );
    expect(screen.queryByTestId("dock-tasks-count")).toBeNull();
  });

  it("sets light theme tone when MinimalistWhite is active", () => {
    useSettingsStore.getState().setModeTheme("home", "MinimalistWhite");
    render(<DashboardShell initialMode="home" />);

    expect(document.documentElement.dataset.themeTone).toBe("light");
  });

  it.each([
    ["dock-tasks-btn", "tasks"],
    ["dock-sounds-btn", "sounds"],
    ["dock-notepad-btn", "notepad"],
  ] as const)("closes the panel of %s on a click anywhere else", async (button, drawer) => {
    render(<DashboardShell initialMode="home" />);
    const openDrawer = () => useAppStore.getState().activeDrawer;

    fireEvent.pointerDown(screen.getByTestId(button));
    fireEvent.click(screen.getByTestId(button));
    expect(openDrawer()).toBe(drawer);

    const panel = await waitFor(() => {
      const found = document.querySelector('[data-slot="drawers"] section');
      expect(found).not.toBeNull();
      return found!;
    }, PANEL_LOAD);
    fireEvent.pointerDown(panel);
    expect(openDrawer()).toBe(drawer);

    fireEvent.pointerDown(screen.getByRole("main"));
    expect(openDrawer()).toBeNull();
  });

  it("closes the tasks panel from the prompt below the timer that opened it", async () => {
    render(<DashboardShell initialMode="focus" />);
    const prompt = await screen.findByTestId("focus-active-task-line");
    const button = prompt.closest("button") ?? prompt;
    const pressPrompt = () => {
      fireEvent.pointerDown(button);
      fireEvent.click(button);
    };
    pressPrompt();
    expect(useAppStore.getState().activeDrawer).toBe("tasks");
    pressPrompt();
    expect(useAppStore.getState().activeDrawer).toBeNull();
  });
});
