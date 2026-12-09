import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DashboardShell } from "@/components/shell/DashboardShell";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";

describe("DashboardShell", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    useAppStore.setState({
      dashboardMode: "home",
      activeDrawer: null,
      settingsOpen: false,
      clearModeActive: false,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders initial mode and switches smoothly via history.replaceState", () => {
    const replaceSpy = vi.spyOn(window.history, "replaceState");

    render(<DashboardShell initialMode="home" />);

    expect(screen.getByText("JustFocus")).toBeTruthy();
    expect(document.body.dataset.dashboardMode).toBe("home");

    fireEvent.click(screen.getByRole("tab", { name: /Focus/i }));
    expect(useAppStore.getState().dashboardMode).toBe("focus");
    expect(document.body.dataset.dashboardMode).toBe("focus");
    expect(replaceSpy).toHaveBeenCalledWith(
      { mode: "focus" },
      "",
      "/focus"
    );

    fireEvent.click(screen.getByRole("tab", { name: /Ambient/i }));
    expect(useAppStore.getState().dashboardMode).toBe("ambient");
    expect(replaceSpy).toHaveBeenCalledWith(
      { mode: "ambient" },
      "",
      "/ambient"
    );

    replaceSpy.mockRestore();
  });

  it("toggles bottom-left drawers and settings drawer", () => {
    render(<DashboardShell initialMode="focus" />);

    const tasksBtn = screen.getByRole("button", { name: /^Tasks$/i });
    fireEvent.click(tasksBtn);
    expect(useAppStore.getState().activeDrawer).toBe("tasks");
    expect(screen.getByLabelText(/tasks panel/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Open Settings/i }));
    expect(useAppStore.getState().settingsOpen).toBe(true);
    expect(screen.getByLabelText("Settings")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Close Settings/i }));
    expect(useAppStore.getState().settingsOpen).toBe(false);
  });

  it("sets light theme tone when MinimalistWhite is active", () => {
    useSettingsStore.getState().setModeTheme("home", "MinimalistWhite");
    render(<DashboardShell initialMode="home" />);

    expect(document.documentElement.dataset.themeTone).toBe("light");
  });
});
