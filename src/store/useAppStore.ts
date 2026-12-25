"use client";

import { create } from "zustand";
import type {
  AuthState,
  ChecklistItemId,
  DashboardMode,
  DrawerId,
  RoomRecord,
  SessionReviewData,
  SettingsTabId,
  UserProfile,
} from "@/types";
import { isSupabaseConfigured } from "@/lib/supabase/client";

export const CHECKLIST_STORAGE_KEY = "justfocus_checklist_v1";

export type ChecklistProgress = Record<ChecklistItemId, boolean>;

export const DEFAULT_CHECKLIST: ChecklistProgress = {
  focusMode: false,
  task: false,
  timer: false,
  complete: false,
  sound: false,
  theme: false,
  ambient: false,
};

function readInitialChecklist(): ChecklistProgress {
  if (typeof window === "undefined") {
    return { ...DEFAULT_CHECKLIST };
  }
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CHECKLIST };
    const parsed = JSON.parse(raw) as Partial<ChecklistProgress>;
    return { ...DEFAULT_CHECKLIST, ...parsed };
  } catch {
    return { ...DEFAULT_CHECKLIST };
  }
}

function writeChecklist(next: ChecklistProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export interface ToastNotification {
  id: string;
  message: string;
  tone?: "info" | "success" | "warning" | "error";
  durationMs?: number;
  action?: { label: string; onSelect: () => void };
}

export interface AppStoreState {
  dashboardMode: DashboardMode;
  activeDrawer: DrawerId | null;
  settingsOpen: boolean;
  settingsTab: SettingsTabId;
  clearModeActive: boolean;
  roomState: RoomRecord | null;
  roomMutedSounds: boolean;
  tourStep: number | null;
  checklist: ChecklistProgress;
  shortcutsModalOpen: boolean;
  sessionReviewData: SessionReviewData | null;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  isTimerRunning: boolean;
  activeSessionId: string | null;
  auth: AuthState;
  toasts: ToastNotification[];

  setDashboardMode: (mode: DashboardMode) => void;
  setActiveDrawer: (drawer: DrawerId | null) => void;
  toggleDrawer: (drawer: DrawerId) => void;
  openSettings: (tab?: SettingsTabId) => void;
  closeSettings: () => void;
  setSettingsTab: (tab: SettingsTabId) => void;
  setClearModeActive: (active: boolean) => void;
  setRoomState: (room: RoomRecord | null) => void;
  setRoomMutedSounds: (muted: boolean) => void;
  startTour: () => void;
  setTourStep: (step: number | null) => void;
  endTour: () => void;
  completeChecklistItem: (item: ChecklistItemId) => void;
  hydrateChecklist: () => void;
  setShortcutsModalOpen: (open: boolean) => void;
  setSessionReviewData: (data: SessionReviewData | null) => void;
  setWakeLockStatus: (active: boolean, supported?: boolean) => void;
  setTimerRunning: (running: boolean) => void;
  setActiveSessionId: (sessionId: string | null) => void;
  setAuthUser: (user: UserProfile | null, status?: AuthState["status"]) => void;
  pushToast: (
    message: string,
    options?: Pick<ToastNotification, "tone" | "durationMs" | "action">
  ) => string;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppStoreState>()((set) => ({
  dashboardMode: "home",
  activeDrawer: null,
  settingsOpen: false,
  settingsTab: "themes",
  clearModeActive: false,
  roomState: null,
  roomMutedSounds: false,
  tourStep: null,
  checklist: { ...DEFAULT_CHECKLIST },
  shortcutsModalOpen: false,
  sessionReviewData: null,
  wakeLockActive: false,
  wakeLockSupported: false,
  isTimerRunning: false,
  activeSessionId: null,
  auth: {
    // "loading" until the saved session is read, so nothing asks a signed-in user to log in
    status: isSupabaseConfigured() ? "loading" : "anonymous",
    user: null,
    cloudEnabled: isSupabaseConfigured(),
  },
  toasts: [],

  setDashboardMode: (mode) =>
    set((state) => {
      const nextChecklist = { ...state.checklist };
      let changed = false;
      if (mode === "focus" && !nextChecklist.focusMode) {
        nextChecklist.focusMode = true;
        changed = true;
      } else if (mode === "ambient" && !nextChecklist.ambient) {
        nextChecklist.ambient = true;
        changed = true;
      }
      if (changed) writeChecklist(nextChecklist);
      return {
        dashboardMode: mode,
        checklist: changed ? nextChecklist : state.checklist,
      };
    }),

  setActiveDrawer: (drawer) => set({ activeDrawer: drawer }),

  toggleDrawer: (drawer) =>
    set((state) => ({
      activeDrawer: state.activeDrawer === drawer ? null : drawer,
    })),

  openSettings: (tab) =>
    set((state) => ({
      settingsOpen: true,
      settingsTab: tab ?? state.settingsTab,
    })),

  closeSettings: () => set({ settingsOpen: false }),

  setSettingsTab: (tab) => set({ settingsTab: tab }),

  setClearModeActive: (active) => set({ clearModeActive: active }),

  setRoomState: (room) => set({ roomState: room }),

  setRoomMutedSounds: (muted) => set({ roomMutedSounds: muted }),

  startTour: () => set({ tourStep: 0, settingsOpen: false }),

  setTourStep: (step) => set({ tourStep: step }),

  endTour: () => set({ tourStep: null }),

  completeChecklistItem: (item) =>
    set((state) => {
      if (state.checklist[item]) return state;
      const next = { ...state.checklist, [item]: true };
      writeChecklist(next);
      return { checklist: next };
    }),

  hydrateChecklist: () => set({ checklist: readInitialChecklist() }),

  setShortcutsModalOpen: (open) => set({ shortcutsModalOpen: open }),

  setSessionReviewData: (data) => set({ sessionReviewData: data }),

  setWakeLockStatus: (active, supported) =>
    set((state) => ({
      wakeLockActive: active,
      wakeLockSupported: supported ?? state.wakeLockSupported,
    })),

  setTimerRunning: (running) => set({ isTimerRunning: running }),

  setActiveSessionId: (sessionId) => set({ activeSessionId: sessionId }),

  setAuthUser: (user, status) =>
    set((state) => ({
      auth: {
        ...state.auth,
        user,
        status: status ?? (user ? "authenticated" : "anonymous"),
      },
    })),

  pushToast: (message, options) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [
        ...state.toasts.slice(-4),
        {
          id,
          message,
          tone: options?.tone ?? "info",
          durationMs: options?.durationMs ?? 4000,
          action: options?.action,
        },
      ],
    }));
    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),
}));
