import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DEFAULT_CHECKLIST, useAppStore } from "@/store/useAppStore";
import {
  GETTING_STARTED_ITEMS,
  SettingsGettingStartedPanel,
  TOUR_STEPS,
  VirtualTourOverlay,
  WALKTHROUGH_STORAGE_KEY,
  useWalkthroughStore,
} from "@/features/tour";

describe("Virtual Guided Tour & Getting Started Checklist", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useAppStore.setState({
      dashboardMode: "home",
      activeDrawer: null,
      settingsOpen: false,
      settingsTab: "getting-started",
      tourStep: null,
      checklist: { ...DEFAULT_CHECKLIST },
    });
    useWalkthroughStore.getState().resetWalkthroughForTest();
  });

  afterEach(() => {
    cleanup();
  });

  it("transitions across all 5 tour steps and supports skip and replay", () => {
    expect(TOUR_STEPS).toHaveLength(5);

    const store = useWalkthroughStore.getState();
    store.startTour();
    expect(useWalkthroughStore.getState().tourActive).toBe(true);
    expect(useWalkthroughStore.getState().tourIndex).toBe(0);
    expect(useAppStore.getState().tourStep).toBe(0);

    // Step through 0 -> 1 -> 2 -> 3 -> 4
    useWalkthroughStore.getState().nextStep();
    expect(useWalkthroughStore.getState().tourIndex).toBe(1);
    useWalkthroughStore.getState().nextStep();
    expect(useWalkthroughStore.getState().tourIndex).toBe(2);
    useWalkthroughStore.getState().nextStep();
    expect(useWalkthroughStore.getState().tourIndex).toBe(3);
    useWalkthroughStore.getState().nextStep();
    expect(useWalkthroughStore.getState().tourIndex).toBe(4);

    // Next on final step marks tour done
    useWalkthroughStore.getState().nextStep();
    expect(useWalkthroughStore.getState().tourStatus).toBe("done");
    expect(useWalkthroughStore.getState().tourActive).toBe(false);
    expect(useAppStore.getState().tourStep).toBeNull();

    // Replay resets to step 0 and reactivates tour
    useWalkthroughStore.getState().replayTour();
    expect(useWalkthroughStore.getState().tourActive).toBe(true);
    expect(useWalkthroughStore.getState().tourIndex).toBe(0);
    expect(useWalkthroughStore.getState().tourStatus).toBe("pending");

    // Skip marks tour skipped
    useWalkthroughStore.getState().skipTour();
    expect(useWalkthroughStore.getState().tourStatus).toBe("skipped");
    expect(useWalkthroughStore.getState().tourActive).toBe(false);

    // Verify persistence key in localStorage
    const persisted = window.localStorage.getItem(WALKTHROUGH_STORAGE_KEY);
    expect(persisted).toBeTruthy();
    expect(persisted).toContain('"tourStatus":"skipped"');
  });

  it("auto-checks all 7 Getting Started items via app store actions and renders progress", () => {
    expect(GETTING_STARTED_ITEMS).toHaveLength(7);

    // Switching modes auto-checks focusMode and ambient via useAppStore subscription
    useAppStore.getState().setDashboardMode("focus");
    expect(useWalkthroughStore.getState().checklist.focusMode).toBe(true);

    useAppStore.getState().setDashboardMode("ambient");
    expect(useWalkthroughStore.getState().checklist.ambient).toBe(true);

    // Completing remaining 5 items via app store / walkthrough store
    useAppStore.getState().completeChecklistItem("task");
    useAppStore.getState().completeChecklistItem("timer");
    useAppStore.getState().completeChecklistItem("complete");
    useWalkthroughStore.getState().markChecklistItem("sound");
    useWalkthroughStore.getState().markChecklistItem("theme");

    expect(useWalkthroughStore.getState().completedCount()).toBe(7);

    render(<SettingsGettingStartedPanel />);
    expect(screen.getByText("You're all set!")).toBeTruthy();
    expect(screen.getByText("100%")).toBeTruthy();

    // Clicking "Take the tour again" restarts the tour
    fireEvent.click(
      screen.getByRole("button", { name: "Take the tour again" })
    );
    expect(useWalkthroughStore.getState().tourActive).toBe(true);
    expect(useWalkthroughStore.getState().tourIndex).toBe(0);
  });

  it("renders VirtualTourOverlay spotlight steps and completes on Start focusing", () => {
    useWalkthroughStore.getState().startTour(0);
    render(<VirtualTourOverlay />);

    expect(screen.getByText("1 of 5")).toBeTruthy();
    expect(screen.getByText("Switch modes")).toBeTruthy();

    // Advance through all steps
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    }

    expect(screen.getByText("5 of 5")).toBeTruthy();
    expect(screen.getByText("Start your first focus block")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Start focusing" }));
    expect(useWalkthroughStore.getState().tourStatus).toBe("done");
    expect(useAppStore.getState().dashboardMode).toBe("focus");
  });
});
