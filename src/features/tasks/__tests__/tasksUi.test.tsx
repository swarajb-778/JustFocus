import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { TasksDrawer } from "../TasksDrawer";
import { SettingsTasksPanel } from "../SettingsTasksPanel";
import { useTasksStore } from "../useTasksStore";

vi.mock("canvas-confetti", () => ({
  default: vi.fn(),
}));

function resetState() {
  cleanup();
  window.localStorage.clear();
  useTasksStore.setState({
    tasks: [],
    laterOpen: false,
    collapsedParents: {},
    deletedUlids: [],
    syncState: "idle",
    lastSyncedAt: null,
    syncError: null,
  });
  useSettingsStore.getState().resetSettings();
  useAppStore.setState({
    dashboardMode: "focus",
    activeDrawer: "tasks",
    settingsOpen: false,
    settingsTab: "themes",
    auth: {
      status: "anonymous",
      user: null,
      cloudEnabled: false,
    },
  });
}

describe("TasksDrawer & SettingsTasksPanel UI", () => {
  beforeEach(() => {
    resetState();
  });

  it("toggles pinTasks from header, opens Settings to tasks tab, and nudges trailing empty task", () => {
    render(<TasksDrawer />);

    // Pin button updates pomodorotimer.pinTasks and switches drawer data-pinned in Focus mode
    const pinButton = screen.getByRole("button", { name: /pin task list/i });
    expect(pinButton.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(pinButton);
    expect(useSettingsStore.getState().settings.pomodorotimer.pinTasks).toBe(true);
    expect(screen.getByTestId("tasks-drawer").getAttribute("data-pinned")).toBe("true");

    // Settings gear opens Settings directly to `tasks` tab
    const settingsBtn = screen.getByRole("button", { name: /task settings/i });
    fireEvent.click(settingsBtn);
    expect(useAppStore.getState().settingsOpen).toBe(true);
    expect(useAppStore.getState().settingsTab).toBe("tasks");

    // + Add Task creates a blank task; clicking + Add Task again nudges instead of duplicating blanks
    const addBtn = screen.getByRole("button", { name: /add task/i });
    fireEvent.click(addBtn);
    expect(useTasksStore.getState().tasks).toHaveLength(1);

    fireEvent.click(addBtn);
    expect(useTasksStore.getState().tasks).toHaveLength(1);
  });

  it("handles keyboard shortcuts (Enter, Tab, Shift+Tab, Backspace) and Later accordion toggle", () => {
    const first = useTasksStore.getState().addTask({
      name: "Outline article",
      durationSec: 1800,
    });
    const second = useTasksStore.getState().addTask({
      name: "Research quotes",
      durationSec: 900,
    });
    useTasksStore.getState().addTask({
      name: "Someday backlog",
      durationSec: 1800,
      later: true,
    });

    render(<TasksDrawer />);

    // Later bar is visible with exact count pill and expands on click
    const laterBar = screen.getByTestId("tasks-later-bar");
    expect(laterBar.textContent).toContain("Later");
    expect(laterBar.textContent).toContain("1 task");
    expect(screen.queryByTestId("tasks-later-list")).toBeNull();
    fireEvent.click(laterBar);
    expect(screen.getByTestId("tasks-later-list")).not.toBeNull();
    expect(screen.getByDisplayValue("Someday backlog")).not.toBeNull();

    // Tab nests `second` under `first` -> parent shows 0/1 badge and summed ETA
    const secondInput = screen.getByDisplayValue("Research quotes");
    fireEvent.keyDown(secondInput, { key: "Tab" });
    expect(
      useTasksStore.getState().tasks.find((t) => t.ulid === second.ulid)?.parentUlid
    ).toBe(first.ulid);
    expect(screen.getByTestId("parent-summed-eta").textContent).toBe("15m");

    // Shift+Tab promotes `second` back to main list
    fireEvent.keyDown(screen.getByDisplayValue("Research quotes"), {
      key: "Tab",
      shiftKey: true,
    });
    expect(
      useTasksStore.getState().tasks.find((t) => t.ulid === second.ulid)?.parentUlid
    ).toBeNull();

    // Enter adds an empty row below, Backspace on empty deletes it
    fireEvent.keyDown(screen.getByDisplayValue("Research quotes"), {
      key: "Enter",
    });
    expect(useTasksStore.getState().tasks).toHaveLength(4);
    const emptyInputs = screen.getAllByPlaceholderText("Add a task");
    const newBlank = emptyInputs.find((el) => (el as HTMLInputElement).value === "")!;
    fireEvent.keyDown(newBlank, { key: "Backspace" });
    expect(useTasksStore.getState().tasks).toHaveLength(3);
  });

  it("opens Emoji Picker with Random and Remove actions", () => {
    const task = useTasksStore.getState().addTask({
      name: "Practice piano",
      emoji: "🎹",
    });

    render(<TasksDrawer />);

    const emojiTrigger = screen.getByRole("button", { name: /change task emoji/i });
    fireEvent.click(emojiTrigger);
    expect(screen.getByRole("dialog", { name: /choose task emoji/i })).not.toBeNull();

    // Random picks a different emoji
    fireEvent.click(screen.getByRole("button", { name: /^random$/i }));
    const afterRandom = useTasksStore.getState().tasks.find((t) => t.ulid === task.ulid)!.emoji;
    expect(afterRandom.length).toBeGreaterThan(0);
    expect(afterRandom).not.toBe("🎹");

    // Reopen and click Remove -> clears emoji
    fireEvent.click(screen.getByRole("button", { name: /change task emoji/i }));
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    expect(
      useTasksStore.getState().tasks.find((t) => t.ulid === task.ulid)!.emoji
    ).toBe("");
  });

  it("renders SettingsTasksPanel switches, breaks, sync status, and Clear All count confirmation", () => {
    useTasksStore.getState().addTask({ name: "Task 1" });
    useTasksStore.getState().addTask({ name: "Task 2" });
    useTasksStore.getState().addTask({ name: "Task 3", later: true });

    render(<SettingsTasksPanel />);

    // Display switch inversion: `Show current task above the timer` controls `!hideTasks`
    const showCurrentSwitch = screen.getByRole("switch", {
      name: /show current task above the timer/i,
    }) as HTMLInputElement;
    expect(showCurrentSwitch.checked).toBe(true);
    fireEvent.click(showCurrentSwitch);
    expect(useSettingsStore.getState().settings.pomodorotimer.hideTasks).toBe(true);

    // Timer settings link switches tab to `timer`
    fireEvent.click(screen.getByRole("button", { name: /timer settings/i }));
    expect(useAppStore.getState().settingsTab).toBe("timer");

    // Break length select updates `taskBreakLength`
    const breakSelect = screen.getByLabelText(/break length/i) as HTMLSelectElement;
    fireEvent.change(breakSelect, { target: { value: "900" } });
    expect(useSettingsStore.getState().settings.pomodorotimer.taskBreakLength).toBe(900);

    // Offline sync status says "Saved on this device"
    expect(screen.getByTestId("tasks-sync-status").textContent).toContain(
      "Saved on this device"
    );

    // Clear all tasks opens confirmation showing exact count (`Delete all 3 tasks?`)
    const clearBtn = screen.getByRole("button", { name: /clear all/i });
    fireEvent.click(clearBtn);
    expect(screen.getByText("Delete all 3 tasks?")).not.toBeNull();

    // Clicking Cancel preserves tasks
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(useTasksStore.getState().tasks).toHaveLength(3);

    // Reopen and confirm deletes all tasks
    fireEvent.click(clearBtn);
    fireEvent.click(screen.getByRole("button", { name: /delete all tasks/i }));
    expect(useTasksStore.getState().tasks).toHaveLength(0);
  });

  it("displays all-done celebration subtitle and 100% progress bar, plus TaskActionsMenu operations", () => {
    const task = useTasksStore.getState().addTask({
      name: "Finish thesis draft",
      durationSec: 1800,
    });

    render(<TasksDrawer />);

    expect(screen.getByTestId("tasks-eta-subtitle").textContent).toContain(
      "30m remaining"
    );

    // Open TaskActionsMenu and duplicate the task
    fireEvent.click(screen.getByRole("button", { name: /task actions/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /duplicate/i }));
    expect(useTasksStore.getState().tasks).toHaveLength(2);

    // Move duplicated task to Later via TaskActionsMenu
    const menuButtons = screen.getAllByRole("button", { name: /task actions/i });
    fireEvent.click(menuButtons[1]!);
    fireEvent.click(screen.getByRole("menuitem", { name: /move to later/i }));
    expect(screen.getByTestId("tasks-later-bar").textContent).toContain("1 task");

    // Complete the remaining Today task -> shows all-done subtitle & 100% progress
    const checkbox = screen.getByRole("checkbox", {
      name: /mark "finish thesis draft" as complete/i,
    });
    fireEvent.click(checkbox);
    expect(
      useTasksStore.getState().tasks.find((t) => t.ulid === task.ulid)?.completed
    ).toBe(true);
    expect(screen.getByTestId("tasks-eta-subtitle").textContent).toBe(
      "You're all done! Great work 🙌"
    );
    expect(screen.getByTestId("tasks-progress-percent").textContent).toBe(
      "100% 🥳"
    );
  });

  it("renders authenticated sync states (Synced, Syncing, Couldn't sync) in SettingsTasksPanel", () => {
    useAppStore.setState({
      auth: {
        status: "authenticated",
        user: { id: "user-1", email: "focus@example.com" },
        cloudEnabled: true,
      },
    });
    useTasksStore.setState({
      syncState: "ok",
      lastSyncedAt: Date.now(),
    });

    const { rerender } = render(<SettingsTasksPanel />);
    expect(screen.getByTestId("tasks-sync-status").textContent).toContain("Synced");
    expect(screen.getByTestId("tasks-sync-status").textContent).toContain("just now");
    expect(screen.getByRole("button", { name: /sync now/i })).not.toBeNull();

    act(() => {
      useTasksStore.setState({ syncState: "syncing" });
    });
    rerender(<SettingsTasksPanel />);
    expect(screen.getByTestId("tasks-sync-status").textContent).toContain("Syncing…");

    act(() => {
      useTasksStore.setState({ syncState: "error" });
    });
    rerender(<SettingsTasksPanel />);
    expect(screen.getByTestId("tasks-sync-status").textContent).toContain(
      "Couldn't sync"
    );
    expect(screen.getByRole("button", { name: /try again/i })).not.toBeNull();
  });
});
