import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  ONBOARDING_STORAGE_KEY,
  OnboardingModal,
} from "@/features/onboarding";
import {
  SETTINGS_NAV_ITEMS,
  SettingsDrawer,
  SettingsExtrasPanel,
} from "@/features/settings";

describe("SettingsDrawer, Extras, and OnboardingModal", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    useAppStore.setState({
      dashboardMode: "focus",
      settingsOpen: true,
      settingsTab: "extras",
      wakeLockActive: false,
      wakeLockSupported: true,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders all 13 tabs in SettingsDrawer and mounts Wave 2A panel slots cleanly", () => {
    expect(SETTINGS_NAV_ITEMS).toHaveLength(13);

    render(
      <SettingsDrawer
        open
        clockPanel={<div data-testid="custom-clock-slot">Clock Slot</div>}
        statsPanel={<div data-testid="custom-stats-slot">Stats Slot</div>}
        quotesPanel={<div data-testid="custom-quotes-slot">Quotes Slot</div>}
      />
    );

    // Switch to Clock, Stats, Quotes, Rooms, Share, Support, What's New
    fireEvent.click(screen.getByRole("button", { name: "Clock" }));
    expect(screen.getByTestId("custom-clock-slot")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Stats" }));
    expect(screen.getByTestId("custom-stats-slot")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Quotes" }));
    expect(screen.getByTestId("custom-quotes-slot")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Rooms" }));
    expect(screen.getByTestId("settings-rooms-panel")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(screen.getByTestId("settings-share-panel")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Support" }));
    expect(screen.getByTestId("settings-support-panel")).toBeTruthy();
    expect(screen.getByText("Version: v2.6 (JustFocus)")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "What's New" }));
    expect(screen.getByTestId("settings-whats-new-panel")).toBeTruthy();
  });

  it("updates display name, wake lock badge, and randomizes theme in SettingsExtrasPanel", () => {
    render(<SettingsExtrasPanel />);

    const nameInput = screen.getByLabelText("Dashboard Display Name");
    fireEvent.change(nameInput, { target: { value: "Swaraj" } });
    expect(useSettingsStore.getState().settings.extras.dashboardName).toBe(
      "Swaraj"
    );

    expect(screen.getByTestId("wakelock-status-badge").textContent).toContain(
      "Inactive"
    );

    const beforeTheme = useSettingsStore.getState().settings.focusTheme.focusTheme;
    fireEvent.click(screen.getByRole("button", { name: "Randomize now" }));
    const afterTheme = useSettingsStore.getState().settings.focusTheme.focusTheme;
    expect(afterTheme).not.toBe(beforeTheme);
  });

  it("saves display name and sets justfocus_onboarding when staying logged out", () => {
    render(<OnboardingModal open />);

    expect(screen.getByText("Your dashboard is ready ✨")).toBeTruthy();
    const input = screen.getByLabelText("Your display name (optional)");
    fireEvent.change(input, { target: { value: "Taylor" } });

    fireEvent.click(screen.getByRole("button", { name: /Stay logged out/i }));

    expect(window.localStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe("1");
    expect(useSettingsStore.getState().settings.extras.dashboardName).toBe(
      "Taylor"
    );
  });
});
