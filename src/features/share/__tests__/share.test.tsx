import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  LAST_PRESET_STORAGE_KEY,
  PresetBanner,
  SettingsSharePanel,
} from "@/features/share";

describe("Share Your Setup (SettingsSharePanel & PresetBanner)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("creates, updates, and deletes a shareable setup link in SettingsSharePanel", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "preset42",
            name: "Deep work 50/10",
            groups: ["theme", "timer", "clock", "sounds", "music", "quotes"],
            url: "/p/preset42",
            updatedAt: "2026-12-09T00:00:00.000Z",
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "preset42",
            name: "Deep work 50/10 v2",
            groups: ["theme", "timer", "clock", "sounds", "music", "quotes"],
            url: "/p/preset42",
            updatedAt: "2026-12-09T00:01:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, id: "preset42" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

    render(<SettingsSharePanel />);

    const nameInput = screen.getByLabelText("Name this setup");
    fireEvent.change(nameInput, { target: { value: "Deep work 50/10" } });

    fireEvent.click(screen.getByRole("button", { name: "Create share link" }));

    await waitFor(() => {
      expect(screen.getByTestId("active-share-link-box")).toBeTruthy();
    });
    expect(window.localStorage.getItem(LAST_PRESET_STORAGE_KEY)).toContain(
      "preset42"
    );

    // Update link
    fireEvent.change(nameInput, { target: { value: "Deep work 50/10 v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Update link" }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    // Delete link
    fireEvent.click(screen.getByRole("button", { name: "Delete link" }));
    await waitFor(() => {
      expect(screen.queryByTestId("active-share-link-box")).toBeNull();
    });
    expect(window.localStorage.getItem(LAST_PRESET_STORAGE_KEY)).toBeNull();
  });

  it("renders PresetBanner and supports Apply to my setup & Return to my setup", () => {
    useSettingsStore.getState().setModeTheme("focus", "Thermal");
    useSettingsStore.getState().applyPresetOverlay(
      { focusTheme: { focusTheme: "LofiClouds" } },
      { id: "abc", name: "Cozy Study", source: "preset" }
    );

    render(<PresetBanner />);
    expect(screen.getByText("Cozy Study")).toBeTruthy();

    // Return to my setup clears overlay without mutating saved settings
    fireEvent.click(screen.getByRole("button", { name: "Return to my setup" }));
    expect(useSettingsStore.getState().presetOverlay).toBeNull();
    expect(useSettingsStore.getState().settings.focusTheme.focusTheme).toBe(
      "Thermal"
    );

    // Re-apply overlay and commit via "Apply to my setup"
    act(() => {
      useSettingsStore.getState().applyPresetOverlay(
        { focusTheme: { focusTheme: "LofiClouds" } },
        { id: "abc", name: "Cozy Study", source: "preset" }
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply to my setup" }));
    expect(useSettingsStore.getState().presetOverlay).toBeNull();
    expect(useSettingsStore.getState().settings.focusTheme.focusTheme).toBe(
      "LofiClouds"
    );
  });
});
