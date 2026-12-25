"use client";

import { useEffect } from "react";
import type { DashboardMode } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { toggleClearModePreference } from "@/features/clear-mode";
import { isBreakPhase, useTimerStore } from "@/features/timer";
import { useRoomManagerStore } from "@/features/rooms";

const MODE_PATHS: Record<DashboardMode, string> = {
  home: "/",
  focus: "/focus",
  ambient: "/ambient",
};

/**
 * Returns `true` when the keyboard event originated inside a text-entry or
 * rich-text editing element, where single-key shortcuts must be suppressed.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) {
    return false;
  }

  const tag = target.tagName.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }

  if (
    target.isContentEditable ||
    target.getAttribute("contenteditable") === "" ||
    target.getAttribute("contenteditable") === "true" ||
    target.getAttribute("role") === "textbox"
  ) {
    return true;
  }

  if (
    target.closest(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], .ProseMirror, [role="textbox"]'
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Returns `true` if a native `<dialog open>` or modal overlay is currently open.
 */
export function hasBlockingDialogOpen(): boolean {
  if (typeof document !== "undefined") {
    if (document.querySelector("dialog[open]")) {
      return true;
    }
  }
  const app = useAppStore.getState();
  const room = useRoomManagerStore.getState();
  return Boolean(
    app.settingsOpen ||
      app.shortcutsModalOpen ||
      app.sessionReviewData !== null ||
      room.pendingJoinRoom !== null
  );
}

export interface UseGlobalShortcutsOptions {
  /** Optional PiP toggle callback (defaults to dispatching `justfocus:toggle-pip`). */
  onTogglePip?: () => void;
  /** Optional mode-switch callback (defaults to `useAppStore.setDashboardMode` + History sync). */
  onSwitchMode?: (mode: DashboardMode) => void;
  /** Disable all global keyboard listeners when true. */
  disabled?: boolean;
}

function defaultSwitchMode(nextMode: DashboardMode): void {
  useAppStore.getState().setDashboardMode(nextMode);
  if (typeof window !== "undefined") {
    const currentPath = window.location.pathname;
    if (!currentPath.startsWith("/p/") && !currentPath.startsWith("/r/")) {
      const targetPath = MODE_PATHS[nextMode];
      if (currentPath !== targetPath) {
        window.history.replaceState(
          { mode: nextMode },
          "",
          `${targetPath}${window.location.search}${window.location.hash}`
        );
      }
    }
  }
}

/**
 * Handles all Flocus v2.5.4 / v2.6 global keyboard shortcuts:
 * `Space` (Start/Pause in Focus/Ambient), `R` (Reset in Focus), `S` (Skip break),
 * `P` (PiP), `C` (Clear mode), `H`/`F`/`A` (Home/Focus/Ambient),
 * `T`/`N`/`M` (Tasks/Notepad/Sounds), `?` (Shortcuts modal), `Esc` (Close).
 *
 * Automatically suppresses non-`Esc` shortcuts when typing inside inputs/editors
 * or while any `<dialog>` is open.
 */
export function useGlobalShortcuts(options?: UseGlobalShortcutsOptions): void {
  const onTogglePip = options?.onTogglePip;
  const onSwitchMode = options?.onSwitchMode;
  const disabled = options?.disabled ?? false;

  useEffect(() => {
    if (disabled || typeof window === "undefined") return;

    const handleKeyDown = (event: KeyboardEvent) => {
      // Ignore composed IME input or OS/browser chorded shortcuts
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }

      const key = event.key;

      // Esc always closes the topmost active overlay / drawer
      if (key === "Escape") {
        const app = useAppStore.getState();
        if (app.shortcutsModalOpen) {
          event.preventDefault();
          app.setShortcutsModalOpen(false);
          return;
        }
        if (app.settingsOpen) {
          event.preventDefault();
          app.closeSettings();
          return;
        }
        if (app.sessionReviewData !== null) {
          event.preventDefault();
          app.setSessionReviewData(null);
          return;
        }
        const roomState = useRoomManagerStore.getState();
        if (roomState.pendingJoinRoom !== null) {
          event.preventDefault();
          roomState.dismissJoinPrompt();
          return;
        }
        if (app.activeDrawer !== null) {
          event.preventDefault();
          app.setActiveDrawer(null);
          return;
        }
        return;
      }

      // Suppress all other shortcuts while editing text or while a modal dialog is open
      if (isEditableTarget(event.target) || hasBlockingDialogOpen()) {
        return;
      }

      const app = useAppStore.getState();
      const timer = useTimerStore.getState();
      const room = useRoomManagerStore.getState();
      const isRoomGuest = Boolean(room.activeRoom && !room.isHost);
      const isRoomHost = Boolean(room.activeRoom && room.isHost);

      // `?` — Open Shortcuts modal
      if (key === "?" || (key === "/" && event.shiftKey)) {
        event.preventDefault();
        app.setShortcutsModalOpen(true);
        return;
      }

      // Ignore repeated keydown events while key is held down
      if (event.repeat) return;

      // `Space` — Start / Pause timer in Focus or Ambient mode
      if (key === " " || event.code === "Space") {
        if (
          event.target instanceof HTMLElement &&
          event.target.closest('button, a, summary, [role="button"]') &&
          // A button that merely kept focus after a click must not swallow Space
          event.target.matches(":focus-visible")
        ) {
          return;
        }
        if (app.dashboardMode === "focus" || app.dashboardMode === "ambient") {
          event.preventDefault();
          if (isRoomGuest) return;
          if (isRoomHost) {
            void room.hostAction(timer.isRunning ? "pause" : "start");
          } else {
            timer.toggle();
          }
        }
        return;
      }

      // Ignore Shift+Letter combos so only plain letter shortcuts match
      if (event.shiftKey) return;

      const lower = key.toLowerCase();

      switch (lower) {
        case "r": {
          if (app.dashboardMode === "focus") {
            event.preventDefault();
            if (isRoomGuest) return;
            if (isRoomHost) {
              void room.hostAction("reset");
            } else {
              timer.resetSegment();
            }
          }
          break;
        }
        case "s": {
          if (isBreakPhase(timer.phase)) {
            event.preventDefault();
            if (isRoomGuest) return;
            if (isRoomHost) {
              void room.hostAction("skip");
            } else {
              timer.skipBreak();
            }
          }
          break;
        }
        case "p": {
          event.preventDefault();
          if (onTogglePip) {
            onTogglePip();
          } else {
            window.dispatchEvent(new CustomEvent("justfocus:toggle-pip"));
          }
          break;
        }
        case "c": {
          event.preventDefault();
          toggleClearModePreference({ announce: true });
          break;
        }
        case "h": {
          event.preventDefault();
          (onSwitchMode ?? defaultSwitchMode)("home");
          break;
        }
        case "f": {
          event.preventDefault();
          (onSwitchMode ?? defaultSwitchMode)("focus");
          break;
        }
        case "a": {
          event.preventDefault();
          (onSwitchMode ?? defaultSwitchMode)("ambient");
          break;
        }
        case "t": {
          event.preventDefault();
          app.toggleDrawer("tasks");
          break;
        }
        case "n": {
          event.preventDefault();
          app.toggleDrawer("notepad");
          break;
        }
        case "m": {
          event.preventDefault();
          app.toggleDrawer("sounds");
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [disabled, onTogglePip, onSwitchMode]);
}
