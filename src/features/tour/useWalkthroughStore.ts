"use client";

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type { ChecklistItemId } from "@/types";
import { DEFAULT_CHECKLIST, useAppStore } from "@/store/useAppStore";

export const WALKTHROUGH_STORAGE_KEY = "justfocus_walkthrough_v1";

export type TourStatus = "pending" | "done" | "skipped";

export interface TourStepDefinition {
  id: string;
  index: number;
  title: string;
  description: string;
  target: string;
  placement?: "top" | "bottom" | "left" | "right";
}

export const TOUR_STEPS: readonly TourStepDefinition[] = [
  {
    id: "switch-modes",
    index: 0,
    title: "Switch modes",
    description:
      "Home greets you with a clock, Focus has your tasks and timer, and Ambient shows just your scene. Switch to Focus to continue.",
    target: "mode-switcher",
    placement: "top",
  },
  {
    id: "plan-tasks",
    index: 1,
    title: "Plan with tasks",
    description:
      "Add your focus priorities, break them into subtasks, pin your list open, or tuck items away in Later.",
    target: "tasks-button",
    placement: "top",
  },
  {
    id: "set-mood",
    index: 2,
    title: "Set the mood",
    description:
      "Layer up to 5 ambient soundscapes, save custom mixes, or stream curated study playlists.",
    target: "sounds-button",
    placement: "top",
  },
  {
    id: "customize-workspace",
    index: 3,
    title: "Customize your workspace",
    description:
      "Pick from 96 curated themes, 6 timer styles, 12 fonts, shared focus rooms, and Clear Mode.",
    target: "settings-button",
    placement: "top",
  },
  {
    id: "start-focus-block",
    index: 4,
    title: "Start your first focus block",
    description:
      "Hit Start (or press Space anytime) to kick off a focus session and begin building your daily streak.",
    target: "timer-start",
    placement: "bottom",
  },
] as const;

export interface GettingStartedItemMeta {
  id: ChecklistItemId;
  title: string;
  description: string;
  actionLabel: string;
}

export const GETTING_STARTED_ITEMS: readonly GettingStartedItemMeta[] = [
  {
    id: "focusMode",
    title: "Switch to Focus mode",
    description: "Open your Pomodoro timer and priority stage.",
    actionLabel: "Show me",
  },
  {
    id: "task",
    title: "Add your first task",
    description: "Write down what you want to finish today.",
    actionLabel: "Show me",
  },
  {
    id: "timer",
    title: "Start a focus timer",
    description: "Begin a focus block or press Space.",
    actionLabel: "Show me",
  },
  {
    id: "complete",
    title: "Complete a focus block",
    description: "Finish your first timer to earn streak progress.",
    actionLabel: "Show me",
  },
  {
    id: "sound",
    title: "Play an ambient sound",
    description: "Layer rain, café chatter, or binaural beats.",
    actionLabel: "Show me",
  },
  {
    id: "theme",
    title: "Try a new theme",
    description: "Explore 96 gradients, scenes, and animated worlds.",
    actionLabel: "Show me",
  },
  {
    id: "ambient",
    title: "Explore Ambient mode",
    description: "Enjoy a full-bleed calming scene with a mini timer.",
    actionLabel: "Show me",
  },
] as const;

export type WalkthroughChecklist = Record<ChecklistItemId, boolean>;

export interface WalkthroughStoreState {
  tourStatus: TourStatus;
  tourIndex: number;
  tourActive: boolean;
  checklist: WalkthroughChecklist;
  hasHydrated: boolean;

  startTour: (startIndex?: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  goToStep: (index: number) => void;
  skipTour: () => void;
  completeTour: () => void;
  replayTour: () => void;
  markChecklistItem: (item: ChecklistItemId) => void;
  syncChecklistFromAppStore: () => void;
  completedCount: () => number;
  setHasHydrated: (hydrated: boolean) => void;
  resetWalkthroughForTest: () => void;
}

const noopStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

function getSafeLocalStorage(): StateStorage {
  if (typeof window === "undefined") return noopStorage;
  try {
    const candidate = window.localStorage;
    if (
      candidate &&
      typeof candidate.getItem === "function" &&
      typeof candidate.setItem === "function" &&
      typeof candidate.removeItem === "function"
    ) {
      return candidate;
    }
  } catch {
    // Ignore storage access errors
  }
  return noopStorage;
}

export const useWalkthroughStore = create<WalkthroughStoreState>()(
  persist(
    (set, get) => ({
      tourStatus: "pending",
      tourIndex: 0,
      tourActive: false,
      checklist: { ...DEFAULT_CHECKLIST },
      hasHydrated: false,

      startTour: (startIndex = 0) => {
        const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, startIndex));
        set({
          tourActive: true,
          tourIndex: clamped,
        });
        useAppStore.getState().closeSettings();
        useAppStore.getState().setTourStep(clamped);
      },

      nextStep: () => {
        const state = get();
        if (state.tourIndex >= TOUR_STEPS.length - 1) {
          get().completeTour();
          return;
        }
        const nextIdx = state.tourIndex + 1;
        set({
          tourIndex: nextIdx,
          tourActive: true,
        });
        useAppStore.getState().setTourStep(nextIdx);
      },

      prevStep: () => {
        const state = get();
        const prevIdx = Math.max(0, state.tourIndex - 1);
        set({ tourIndex: prevIdx });
        useAppStore.getState().setTourStep(prevIdx);
      },

      goToStep: (index) => {
        const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, index));
        set({ tourIndex: clamped, tourActive: true });
        useAppStore.getState().setTourStep(clamped);
      },

      skipTour: () => {
        set({
          tourActive: false,
          tourStatus: "skipped",
        });
        useAppStore.getState().endTour();
      },

      completeTour: () => {
        set({
          tourActive: false,
          tourStatus: "done",
          tourIndex: TOUR_STEPS.length - 1,
        });
        useAppStore.getState().endTour();
      },

      replayTour: () => {
        set({
          tourStatus: "pending",
          tourIndex: 0,
          tourActive: true,
        });
        useAppStore.getState().startTour();
      },

      markChecklistItem: (item) => {
        set((state) => {
          if (state.checklist[item]) return state;
          return {
            checklist: { ...state.checklist, [item]: true },
          };
        });
        useAppStore.getState().completeChecklistItem(item);
      },

      syncChecklistFromAppStore: () => {
        const appChecklist = useAppStore.getState().checklist;
        set((state) => {
          const merged: WalkthroughChecklist = {
            focusMode: state.checklist.focusMode || appChecklist.focusMode,
            task: state.checklist.task || appChecklist.task,
            timer: state.checklist.timer || appChecklist.timer,
            complete: state.checklist.complete || appChecklist.complete,
            sound: state.checklist.sound || appChecklist.sound,
            theme: state.checklist.theme || appChecklist.theme,
            ambient: state.checklist.ambient || appChecklist.ambient,
          };
          const changed = (
            Object.keys(merged) as ChecklistItemId[]
          ).some((k) => merged[k] !== state.checklist[k]);
          return changed ? { checklist: merged } : state;
        });
      },

      completedCount: () => {
        const c = get().checklist;
        return (Object.keys(c) as ChecklistItemId[]).reduce(
          (sum, key) => sum + (c[key] ? 1 : 0),
          0
        );
      },

      setHasHydrated: (hasHydrated) => set({ hasHydrated }),

      resetWalkthroughForTest: () =>
        set({
          tourStatus: "pending",
          tourIndex: 0,
          tourActive: false,
          checklist: { ...DEFAULT_CHECKLIST },
          hasHydrated: true,
        }),
    }),
    {
      name: WALKTHROUGH_STORAGE_KEY,
      storage: createJSONStorage(() => getSafeLocalStorage()),
      partialize: (state) => ({
        tourStatus: state.tourStatus,
        tourIndex: state.tourIndex,
        checklist: state.checklist,
      }),
      merge: (persisted, current) => {
        const raw = persisted as
          | Partial<Pick<WalkthroughStoreState, "tourStatus" | "tourIndex" | "checklist">>
          | undefined;
        return {
          ...current,
          tourStatus: raw?.tourStatus ?? current.tourStatus,
          tourIndex:
            typeof raw?.tourIndex === "number"
              ? Math.max(0, Math.min(TOUR_STEPS.length - 1, raw.tourIndex))
              : current.tourIndex,
          checklist: {
            ...DEFAULT_CHECKLIST,
            ...(raw?.checklist ?? {}),
          },
        };
      },
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
        state?.syncChecklistFromAppStore();
      },
    }
  )
);

// Auto-sync any checklist item completed anywhere in the app (`useAppStore.checklist`)
// AND mirror `useAppStore.startTour()` calls into `useWalkthroughStore`.
useAppStore.subscribe((appState, prevAppState) => {
  if (appState.checklist !== prevAppState.checklist) {
    useWalkthroughStore.getState().syncChecklistFromAppStore();
  }
  if (appState.tourStep !== prevAppState.tourStep) {
    const wt = useWalkthroughStore.getState();
    if (appState.tourStep === null && wt.tourActive) {
      useWalkthroughStore.setState({ tourActive: false });
    } else if (
      typeof appState.tourStep === "number" &&
      (!wt.tourActive || wt.tourIndex !== appState.tourStep)
    ) {
      useWalkthroughStore.setState({
        tourActive: true,
        tourIndex: Math.max(
          0,
          Math.min(TOUR_STEPS.length - 1, appState.tourStep)
        ),
      });
    }
  }
});
