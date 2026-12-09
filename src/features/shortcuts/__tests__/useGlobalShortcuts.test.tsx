import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { useRoomManagerStore } from "@/features/rooms";
import { useGlobalShortcuts } from "@/features/shortcuts";

function ShortcutHarness({
  onTogglePip,
}: {
  onTogglePip?: () => void;
}) {
  useGlobalShortcuts({ onTogglePip });
  return (
    <div>
      <input data-testid="text-input" type="text" />
      <textarea data-testid="textarea-input" />
      <select data-testid="select-input">
        <option value="a">A</option>
      </select>
      <div
        data-testid="editable-div"
        contentEditable
        suppressContentEditableWarning
      >
        notes
      </div>
      <dialog data-testid="native-dialog">Modal</dialog>
    </div>
  );
}

describe("useGlobalShortcuts", () => {
  beforeEach(() => {
    useAppStore.setState({
      dashboardMode: "focus",
      activeDrawer: null,
      settingsOpen: false,
      shortcutsModalOpen: false,
      sessionReviewData: null,
      tourStep: null,
    });
    useSettingsStore.getState().resetSettings();
    useTimerStore.getState().resetStoreForTest();
    useRoomManagerStore.getState().resetRoomManagerForTest();
  });

  afterEach(() => {
    useTimerStore.getState().resetStoreForTest();
    cleanup();
  });

  it("handles timer, mode, drawer, PiP, Clear mode, ?, and Esc shortcuts", () => {
    const onTogglePip = vi.fn();
    render(<ShortcutHarness onTogglePip={onTogglePip} />);

    // Space starts/pauses timer in Focus mode
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(useTimerStore.getState().isRunning).toBe(true);

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(useTimerStore.getState().isRunning).toBe(false);

    // R resets timer in Focus mode
    useTimerStore.setState({ remainingSec: 400, elapsedSec: 1100 });
    fireEvent.keyDown(window, { key: "r" });
    expect(useTimerStore.getState().elapsedSec).toBe(0);

    // S skips break during a break phase
    useTimerStore.getState().setPhase("shortBreak");
    expect(useTimerStore.getState().phase).toBe("shortBreak");
    fireEvent.keyDown(window, { key: "s" });
    expect(useTimerStore.getState().phase).toBe("pomodoro");

    // P triggers PiP callback
    fireEvent.keyDown(window, { key: "p" });
    expect(onTogglePip).toHaveBeenCalledTimes(1);

    // C toggles Clear mode preference anywhere
    expect(useSettingsStore.getState().settings.extras.autoClear).toBe(true);
    fireEvent.keyDown(window, { key: "c" });
    expect(useSettingsStore.getState().settings.extras.autoClear).toBe(false);

    // H / A / F switch dashboard modes
    fireEvent.keyDown(window, { key: "h" });
    expect(useAppStore.getState().dashboardMode).toBe("home");

    // Space in Home mode must NOT start timer
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(useTimerStore.getState().isRunning).toBe(false);

    fireEvent.keyDown(window, { key: "a" });
    expect(useAppStore.getState().dashboardMode).toBe("ambient");

    // Space in Ambient mode DOES toggle timer
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(useTimerStore.getState().isRunning).toBe(true);
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(useTimerStore.getState().isRunning).toBe(false);

    fireEvent.keyDown(window, { key: "f" });
    expect(useAppStore.getState().dashboardMode).toBe("focus");

    // T / N / M toggle drawers
    fireEvent.keyDown(window, { key: "t" });
    expect(useAppStore.getState().activeDrawer).toBe("tasks");
    fireEvent.keyDown(window, { key: "n" });
    expect(useAppStore.getState().activeDrawer).toBe("notepad");
    fireEvent.keyDown(window, { key: "m" });
    expect(useAppStore.getState().activeDrawer).toBe("sounds");

    // Esc closes active drawer
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAppStore.getState().activeDrawer).toBeNull();

    // ? opens Shortcuts modal, Esc closes it
    fireEvent.keyDown(window, { key: "?", shiftKey: true });
    expect(useAppStore.getState().shortcutsModalOpen).toBe(true);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAppStore.getState().shortcutsModalOpen).toBe(false);
  });

  it("suppresses shortcuts inside inputs, textareas, selects, contenteditable, and open dialogs", () => {
    render(<ShortcutHarness />);

    const textInput = screen.getByTestId("text-input");
    const textarea = screen.getByTestId("textarea-input");
    const select = screen.getByTestId("select-input");
    const editable = screen.getByTestId("editable-div");

    fireEvent.keyDown(textInput, { key: "h" });
    fireEvent.keyDown(textarea, { key: "t" });
    fireEvent.keyDown(select, { key: "a" });
    fireEvent.keyDown(editable, { key: " ", code: "Space" });

    expect(useAppStore.getState().dashboardMode).toBe("focus");
    expect(useAppStore.getState().activeDrawer).toBeNull();
    expect(useTimerStore.getState().isRunning).toBe(false);

    // Open native <dialog open> suppresses non-Esc shortcuts
    const dialog = screen.getByTestId("native-dialog");
    dialog.setAttribute("open", "");

    fireEvent.keyDown(window, { key: "t" });
    fireEvent.keyDown(window, { key: "h" });
    expect(useAppStore.getState().activeDrawer).toBeNull();
    expect(useAppStore.getState().dashboardMode).toBe("focus");

    // Esc still closes open settings drawer even when dialog is open
    useAppStore.getState().openSettings("extras");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAppStore.getState().settingsOpen).toBe(false);
  });
});
