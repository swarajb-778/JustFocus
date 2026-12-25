import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useAppStore } from "@/store/useAppStore";
import { SettingsPanel } from "../panels";

afterEach(cleanup);

it("downloads the settings again when they are reopened after a failed attempt", async () => {
  vi.doMock("../AppSettings", () => {
    throw new Error("Loading chunk failed");
  });
  const { rerender } = render(<SettingsPanel isOpen />);
  await waitFor(() =>
    expect(useAppStore.getState().toasts.at(-1)?.message).toContain("Couldn't load")
  );
  rerender(<SettingsPanel isOpen={false} />);

  vi.doMock("../AppSettings", () => ({
    AppSettings: () => <p>Settings content</p>,
  }));
  rerender(<SettingsPanel isOpen />);
  expect(await screen.findByText("Settings content")).toBeTruthy();

  // Once loaded they stay, so that the closing animation has something to show
  rerender(<SettingsPanel isOpen={false} />);
  expect(screen.getByText("Settings content")).toBeTruthy();
});
