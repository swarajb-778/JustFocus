"use client";

import { useCallback, useEffect, useRef } from "react";
import { create } from "zustand";
import type { DashboardMode, DrawerId } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { usePipStore } from "@/features/pip/usePictureInPicture";

export const CLEAR_MODE_CHECK_INTERVAL_MS = 500;
export const CLEAR_MODE_IDLE_THRESHOLD_MS = 3000;
export const CLEAR_MODE_HINT_DURATION_MS = 7000;
export const CLEAR_MODE_ANNOUNCEMENT_DURATION_MS = 2800;
export const CLEAR_MODE_HINT_STORAGE_KEY = "justfocus-clear-hint";
export const CLEAR_MODE_HINT_MESSAGE =
  "Move the mouse or press any key to bring everything back. Press C to turn it off.";
export const CLEAR_MODE_TOUCH_HINT_MESSAGE =
  "Tap anywhere to bring everything back. Turn it off in Settings, under Extras.";

export const CLEAR_MODE_ACTIVITY_EVENTS = [
  "pointermove",
  "pointerdown",
  "keydown",
  "wheel",
  "touchstart",
] as const;

export interface ClearModeEvalContext {
  enabled: boolean;
  dashboardMode: DashboardMode;
  isRunning: boolean;
  pipActive: boolean;
  viewMenuOpen: boolean;
  activeDrawer: DrawerId | null;
  pinTasks: boolean;
  settingsOpen: boolean;
  modalOpen: boolean;
  lastActivityAt: number;
  now: number;
}

/**
 * Pure Flocus v2.6 Clear Mode 2.0 activation evaluator.
 *
 * Returns `true` ONLY when:
 * - `enabled` (`settings.extras.autoClear`, default `true`)
 * - `dashboardMode === "focus"` and `isRunning === true`
 * - No blocking overlay is open: PiP, View menu, Sounds drawer, Notepad drawer,
 *   Settings drawer, any Modal/Tour, or Tasks drawer (UNLESS `pinTasks === true`!)
 * - Idle duration >= 3,000 ms since last user activity.
 */
export function shouldActivateClearMode(ctx: ClearModeEvalContext): boolean {
  if (!ctx.enabled) return false;
  if (ctx.dashboardMode !== "focus") return false;
  if (!ctx.isRunning) return false;
  if (ctx.pipActive) return false;
  if (ctx.viewMenuOpen) return false;
  if (ctx.settingsOpen) return false;
  if (ctx.modalOpen) return false;

  // Blocker matrix for drawers:
  // - Sounds & Notepad always block
  // - Tasks blocks ONLY when NOT pinned (`pinTasks === false`)
  if (ctx.activeDrawer === "sounds" || ctx.activeDrawer === "notepad") {
    return false;
  }
  if (ctx.activeDrawer === "tasks" && !ctx.pinTasks) {
    return false;
  }

  return ctx.now - ctx.lastActivityAt >= CLEAR_MODE_IDLE_THRESHOLD_MS;
}

export interface ClearModeUiState {
  viewMenuOpen: boolean;
  firstTimeHintVisible: boolean;
  announcement: string | null;

  setViewMenuOpen: (open: boolean) => void;
  showFirstTimeHint: () => void;
  dismissFirstTimeHint: () => void;
  showAnnouncement: (message: string) => void;
  clearAnnouncement: () => void;
  resetClearModeUi: () => void;
}

let hintTimeoutId: ReturnType<typeof setTimeout> | null = null;
let announceTimeoutId: ReturnType<typeof setTimeout> | null = null;

export const useClearModeUiStore = create<ClearModeUiState>()((set) => ({
  viewMenuOpen: false,
  firstTimeHintVisible: false,
  announcement: null,

  setViewMenuOpen: (viewMenuOpen) => set({ viewMenuOpen }),

  showFirstTimeHint: () => {
    if (hintTimeoutId !== null) {
      clearTimeout(hintTimeoutId);
    }
    set({ firstTimeHintVisible: true });
    hintTimeoutId = setTimeout(() => {
      hintTimeoutId = null;
      set({ firstTimeHintVisible: false });
    }, CLEAR_MODE_HINT_DURATION_MS);
  },

  dismissFirstTimeHint: () => {
    if (hintTimeoutId !== null) {
      clearTimeout(hintTimeoutId);
      hintTimeoutId = null;
    }
    set({ firstTimeHintVisible: false });
  },

  showAnnouncement: (message) => {
    if (announceTimeoutId !== null) {
      clearTimeout(announceTimeoutId);
    }
    set({ announcement: message });
    announceTimeoutId = setTimeout(() => {
      announceTimeoutId = null;
      set({ announcement: null });
    }, CLEAR_MODE_ANNOUNCEMENT_DURATION_MS);
  },

  clearAnnouncement: () => {
    if (announceTimeoutId !== null) {
      clearTimeout(announceTimeoutId);
      announceTimeoutId = null;
    }
    set({ announcement: null });
  },

  resetClearModeUi: () => {
    if (hintTimeoutId !== null) {
      clearTimeout(hintTimeoutId);
      hintTimeoutId = null;
    }
    if (announceTimeoutId !== null) {
      clearTimeout(announceTimeoutId);
      announceTimeoutId = null;
    }
    set({
      viewMenuOpen: false,
      firstTimeHintVisible: false,
      announcement: null,
    });
  },
}));

function hasSeenClearHint(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(CLEAR_MODE_HINT_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function markClearHintSeen(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CLEAR_MODE_HINT_STORAGE_KEY, "1");
  } catch {
    // Ignore storage quota errors
  }
}

function setBodyClearDataset(active: boolean): void {
  if (typeof document !== "undefined" && document.body) {
    document.body.dataset.clear = active ? "on" : "off";
  }
  useAppStore.getState().setClearModeActive(active);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("justfocus:clear-mode-changed", {
        detail: { active },
      })
    );
    window.dispatchEvent(
      new CustomEvent("FlocusClearModeChanged", {
        detail: { active },
      })
    );
  }
}

function hasOpenNativeDialog(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector("dialog[open]"));
}

/**
 * A finger can't hover to wake the screen first, so the tap that brings the
 * controls back would also press whichever one was hidden under it.
 */
function ignoreTapOnHiddenControls(): void {
  const tap = new AbortController();
  const options = { capture: true, signal: tap.signal };
  const finish = () => tap.abort();
  const ignore = (event: Event) => {
    if (event.type === "click") finish();
    if (!(event.target instanceof Element)) return;
    if (!event.target.closest("[data-clear-fade]")) return;
    event.preventDefault();
    event.stopPropagation();
  };
  // mousedown is what would focus a hidden text field and open the keyboard.
  window.addEventListener("mousedown", ignore, options);
  window.addEventListener("click", ignore, options);
  // A scroll ends without a click. Whatever comes next is deliberate.
  window.addEventListener("pointerdown", finish, options);
  window.addEventListener("keydown", finish, options);
}

/**
 * Toggles the user's Clear Mode preference (`settings.extras.autoClear`),
 * deactivates Clear Mode immediately if turned off, and posts a toggle
 * announcement toast.
 */
export function toggleClearModePreference(options?: {
  announce?: boolean;
}): boolean {
  const currentEnabled =
    useSettingsStore.getState().effectiveSettings().extras.autoClear;
  const nextEnabled = !currentEnabled;

  useSettingsStore.getState().setSetting("extras", "autoClear", nextEnabled);

  if (!nextEnabled) {
    setBodyClearDataset(false);
    useClearModeUiStore.getState().dismissFirstTimeHint();
  }

  if (options?.announce !== false) {
    const label = nextEnabled
      ? "Clear mode on — dims UI while timer runs"
      : "Clear mode off";
    useClearModeUiStore.getState().showAnnouncement(label);
  }

  return nextEnabled;
}

export interface UseClearModeOptions {
  /** Override whether the View menu popover is currently open */
  viewMenuOpen?: boolean;
  /** Disable hook listeners when a parent shell already manages Clear Mode */
  disabled?: boolean;
}

/**
 * Flocus v2.6 Clear Mode 2.0 hook.
 * Checks idle & blocker state every 500ms, activating `document.body.dataset.clear = "on"`
 * after 3,000 ms of inactivity during a running Focus timer with no open blockers.
 */
export function useClearMode(options?: UseClearModeOptions): {
  enabled: boolean;
  active: boolean;
  toggleEnabled: () => boolean;
  wake: () => void;
} {
  const effectiveSettings = useEffectiveSettings();
  const enabled = effectiveSettings.extras.autoClear;
  const active = useAppStore((s) => s.clearModeActive);
  const lastActivityRef = useRef<number>(Date.now());
  const activeRef = useRef<boolean>(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const applyClearState = useCallback((nextActive: boolean) => {
    if (activeRef.current === nextActive) return;
    activeRef.current = nextActive;
    setBodyClearDataset(nextActive);

    if (nextActive && !hasSeenClearHint()) {
      markClearHintSeen();
      useClearModeUiStore.getState().showFirstTimeHint();
    }
  }, []);

  const wake = useCallback(() => {
    lastActivityRef.current = Date.now();
    if (activeRef.current) {
      applyClearState(false);
    }
  }, [applyClearState]);

  const toggleEnabled = useCallback(() => {
    lastActivityRef.current = Date.now();
    return toggleClearModePreference({ announce: true });
  }, []);

  useEffect(() => {
    if (options?.disabled || typeof window === "undefined") return;

    lastActivityRef.current = Date.now();

    const onActivity = (event: Event) => {
      lastActivityRef.current = Date.now();
      if (!activeRef.current) return;
      applyClearState(false);
      if (event.type !== "pointerdown") return;
      // On a phone the hint would now lie on top of the buttons it talks about
      useClearModeUiStore.getState().dismissFirstTimeHint();
      ignoreTapOnHiddenControls();
    };

    for (const eventName of CLEAR_MODE_ACTIVITY_EVENTS) {
      window.addEventListener(eventName, onActivity, { passive: true });
    }

    const evaluate = () => {
      const app = useAppStore.getState();
      const settings = useSettingsStore.getState().effectiveSettings();
      const timerRunning =
        useTimerStore.getState().isRunning || app.isTimerRunning;
      const pipActive = usePipStore.getState().isPipActive;
      const uiViewMenuOpen =
        options?.viewMenuOpen ?? useClearModeUiStore.getState().viewMenuOpen;

      const modalOpen =
        app.shortcutsModalOpen ||
        app.sessionReviewData !== null ||
        app.tourStep !== null ||
        hasOpenNativeDialog();

      const shouldActivate = shouldActivateClearMode({
        enabled: settings.extras.autoClear,
        dashboardMode: app.dashboardMode,
        isRunning: timerRunning,
        pipActive,
        viewMenuOpen: uiViewMenuOpen,
        activeDrawer: app.activeDrawer,
        pinTasks: settings.pomodorotimer.pinTasks,
        settingsOpen: app.settingsOpen,
        modalOpen,
        lastActivityAt: lastActivityRef.current,
        now: Date.now(),
      });

      applyClearState(shouldActivate);
    };

    const intervalId = window.setInterval(
      evaluate,
      CLEAR_MODE_CHECK_INTERVAL_MS
    );

    return () => {
      window.clearInterval(intervalId);
      for (const eventName of CLEAR_MODE_ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, onActivity);
      }
      if (activeRef.current) {
        activeRef.current = false;
        setBodyClearDataset(false);
      }
    };
  }, [applyClearState, options?.disabled, options?.viewMenuOpen]);

  return {
    enabled,
    active,
    toggleEnabled,
    wake,
  };
}
