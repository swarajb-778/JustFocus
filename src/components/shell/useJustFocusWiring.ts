"use client";

import { useEffect, useMemo } from "react";
import type { ActiveFocusTask } from "@/features/timer";
import { useTimerStore } from "@/features/timer";
import {
  getActiveFocusTask,
  getEffectiveTaskDurationSec,
  useTasksStore,
} from "@/features/tasks";
import { useSessionStore } from "@/features/sessions";
import { notifyStatsUpdated } from "@/features/stats";
import { useSoundscapeStore } from "@/features/sounds";
import { useWalkthroughStore } from "@/features/tour";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { useAppStore } from "@/store/useAppStore";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { markOnboardingCompleted } from "@/features/onboarding";

export interface UseJustFocusWiringOptions {
  onTogglePip?: () => void;
}

/**
 * Central cross-store wiring hub for JustFocus Wave 3:
 * - Feeds active top Today task/subtask (with rolled-up ETA) into `useTimerStore`
 *   for Task ETA Mode, Focus hero prompt, and Picture-in-Picture.
 * - Bridges task completions to `useSessionStore.recordTaskCompleted()` + `notifyStatsUpdated()`.
 * - Bridges timer partial credit / completions to `notifyStatsUpdated()`.
 * - Auto-checks all 7 Getting Started walkthrough items (`focusMode`, `task`,
 *   `timer`, `complete`, `sound`, `theme`, `ambient`) across stores.
 * - Syncs non-destructive preset/room soundscapes into `useSoundscapeStore`.
 * - Bridges `justfocus:toggle-pip` window events to the active PiP toggle callback.
 */
export function useJustFocusWiring(
  options?: UseJustFocusWiringOptions
): { activeFocusTask: ActiveFocusTask | null } {
  const onTogglePip = options?.onTogglePip;

  const tasks = useTasksStore((s) => s.tasks);
  const setActiveTask = useTimerStore((s) => s.setActiveTask);
  const effectiveSettings = useEffectiveSettings();

  // 1. Derive active top task/subtask with rolled-up effective ETA duration
  const activeFocusTask = useMemo<ActiveFocusTask | null>(() => {
    const active = getActiveFocusTask(tasks);
    if (!active) return null;
    return {
      ulid: active.ulid,
      name: active.name,
      emoji: active.emoji,
      tagColor: active.tagColor,
      durationSec: getEffectiveTaskDurationSec(active, tasks),
    };
  }, [tasks]);

  // Keep timer store synchronized with the active priority task
  useEffect(() => {
    setActiveTask(activeFocusTask);
  }, [activeFocusTask, setActiveTask]);

  // 2. Task completions -> Session tracker + Stats reactivity + Walkthrough checklist
  useEffect(() => {
    const unsubscribe = useTasksStore.subscribe((state, prevState) => {
      if (state.tasks === prevState.tasks) return;

      const prevById = new Map(prevState.tasks.map((t) => [t.ulid, t]));
      let newlyCompleted = 0;
      let hasNamedTask = false;

      for (const task of state.tasks) {
        if (task.name.trim().length > 0) {
          hasNamedTask = true;
        }
        const prev = prevById.get(task.ulid);
        if (task.completed && (!prev || !prev.completed)) {
          newlyCompleted += 1;
        }
      }

      if (hasNamedTask && state.tasks.length > prevState.tasks.length) {
        useWalkthroughStore.getState().markChecklistItem("task");
      }

      if (newlyCompleted > 0) {
        const sessionStore = useSessionStore.getState();
        for (let i = 0; i < newlyCompleted; i += 1) {
          sessionStore.recordTaskCompleted();
        }
        notifyStatsUpdated();
      }
    });

    return unsubscribe;
  }, []);

  // 3. Timer completions & partial-credit checkpoints -> Stats reactivity + Walkthrough
  useEffect(() => {
    const unsubscribe = useTimerStore.subscribe((state, prevState) => {
      if (state.isRunning && !prevState.isRunning) {
        useWalkthroughStore.getState().markChecklistItem("timer");
      }

      if (state.totalCompletedFocusTimers > prevState.totalCompletedFocusTimers) {
        useWalkthroughStore.getState().markChecklistItem("complete");
        notifyStatsUpdated();
        return;
      }

      if (
        state.creditedSecInSegment !== prevState.creditedSecInSegment ||
        state.lastCheckpointAt !== prevState.lastCheckpointAt
      ) {
        notifyStatsUpdated();
      }
    });

    return unsubscribe;
  }, []);

  // 4. Soundscapes -> Walkthrough checklist (`sound`)
  useEffect(() => {
    const unsubscribe = useSoundscapeStore.subscribe((state, prevState) => {
      if (
        state.isPlaying &&
        state.activeSounds.length > 0 &&
        (!prevState.isPlaying || prevState.activeSounds.length === 0)
      ) {
        useWalkthroughStore.getState().markChecklistItem("sound");
      }
    });

    return unsubscribe;
  }, []);

  // 5. Themes -> Walkthrough checklist (`theme`) on any user theme change
  useEffect(() => {
    const unsubscribe = useSettingsStore.subscribe((state, prevState) => {
      const themeChanged =
        state.settings.homeTheme.homeTheme !==
          prevState.settings.homeTheme.homeTheme ||
        state.settings.focusTheme.focusTheme !==
          prevState.settings.focusTheme.focusTheme ||
        state.settings.ambientTheme.ambientTheme !==
          prevState.settings.ambientTheme.ambientTheme;
      if (themeChanged) {
        useWalkthroughStore.getState().markChecklistItem("theme");
      }
    });

    return unsubscribe;
  }, []);

  // 6. Dashboard mode -> Walkthrough checklist (`focusMode`, `ambient`)
  useEffect(() => {
    const syncMode = (mode: string) => {
      if (mode === "focus") {
        useWalkthroughStore.getState().markChecklistItem("focusMode");
      } else if (mode === "ambient") {
        useWalkthroughStore.getState().markChecklistItem("ambient");
      }
    };

    syncMode(useAppStore.getState().dashboardMode);
    return useAppStore.subscribe((state, prevState) => {
      if (state.dashboardMode !== prevState.dashboardMode) {
        syncMode(state.dashboardMode);
      }
    });
  }, []);

  // 7. Sync effective soundscape overlay changes (e.g., `/p/:id` preset load)
  useEffect(() => {
    useSoundscapeStore.getState().syncFromSettings();
  }, [effectiveSettings.sounds.active]);

  // 8. Bridge `justfocus:toggle-pip` event to active PiP controller
  useEffect(() => {
    if (typeof window === "undefined" || !onTogglePip) return;
    const handler = () => {
      onTogglePip();
    };
    window.addEventListener("justfocus:toggle-pip", handler);
    return () => {
      window.removeEventListener("justfocus:toggle-pip", handler);
    };
  }, [onTogglePip]);

  // 9. Global Supabase Auth hydration, listener, and callback query-param toast
  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const authStatusParam = params.get("auth");
    const authErrorParam = params.get("auth_error");
    if (authStatusParam || authErrorParam) {
      if (authStatusParam === "confirmed") {
        markOnboardingCompleted();
        useAppStore
          .getState()
          .pushToast("Email verified — you're signed in!", { tone: "success" });
      } else if (authErrorParam) {
        useAppStore
          .getState()
          .pushToast(`Sign-in failed: ${authErrorParam}`, { tone: "error" });
      }
      params.delete("auth");
      params.delete("auth_error");
      const nextSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", cleanUrl);
    }

    if (!isSupabaseConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;
    const applyUser = (
      user: {
        id: string;
        email?: string | null;
        user_metadata?: Record<string, unknown>;
      } | null
    ) => {
      if (!active) return;
      if (user) {
        markOnboardingCompleted();
        useAppStore.getState().setAuthUser({
          id: user.id,
          email: user.email ?? "",
          firstName:
            (user.user_metadata?.first_name as string | undefined) ?? null,
          lastName:
            (user.user_metadata?.last_name as string | undefined) ?? null,
          dashboardName:
            (user.user_metadata?.dashboard_name as string | undefined) ?? null,
        });
      } else {
        useAppStore.getState().setAuthUser(null, "anonymous");
      }
    };

    void supabase.auth.getUser().then(({ data }) => {
      applyUser(data.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      applyUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return { activeFocusTask };
}
