"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { FocusStatRecord } from "@/types";
import { justFocusDb } from "@/db/indexedDb";

export const STATS_UPDATED_EVENT = "justfocus:stats-updated";

export interface StatsStoreState {
  records: FocusStatRecord[];
  isLoading: boolean;
  hasLoaded: boolean;
  lastCalculatedAt: number | null;
  error: string | null;

  refreshStats: () => Promise<FocusStatRecord[]>;
  setRecords: (records: FocusStatRecord[]) => void;
  resetStore: () => void;
}

export const useStatsStore = create<StatsStoreState>()((set) => ({
  records: [],
  isLoading: false,
  hasLoaded: false,
  lastCalculatedAt: null,
  error: null,

  refreshStats: async () => {
    set({ isLoading: true, error: null });
    try {
      const records = await justFocusDb.getAllStats();
      set({
        records,
        isLoading: false,
        hasLoaded: true,
        lastCalculatedAt: Date.now(),
        error: null,
      });
      return records;
    } catch (err) {
      set({
        isLoading: false,
        hasLoaded: true,
        error: err instanceof Error ? err.message : "Failed to load stats",
      });
      return [];
    }
  },

  setRecords: (records) =>
    set({
      records: [...records],
      hasLoaded: true,
      isLoading: false,
      lastCalculatedAt: Date.now(),
      error: null,
    }),

  resetStore: () =>
    set({
      records: [],
      isLoading: false,
      hasLoaded: false,
      lastCalculatedAt: null,
      error: null,
    }),
}));

/**
 * Dispatches a browser notification so mounted Stats views refresh immediately
 * when timers or tasks record new entries into `justFocusDb`.
 */
export function notifyStatsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STATS_UPDATED_EVENT));
  }
}

/**
 * Ensures stats are hydrated from IndexedDB and stay synced with timer/task events.
 */
export function useStatsSync(enabled = true): void {
  const refreshStats = useStatsStore((s) => s.refreshStats);

  useEffect(() => {
    if (!enabled) return;

    void refreshStats();

    const handleRefresh = () => {
      void refreshStats();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshStats();
      }
    };

    window.addEventListener(STATS_UPDATED_EVENT, handleRefresh);
    window.addEventListener("statsDataReady", handleRefresh);
    window.addEventListener("timerDone", handleRefresh);
    window.addEventListener("FlocusTaskCompleted", handleRefresh);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener(STATS_UPDATED_EVENT, handleRefresh);
      window.removeEventListener("statsDataReady", handleRefresh);
      window.removeEventListener("timerDone", handleRefresh);
      window.removeEventListener("FlocusTaskCompleted", handleRefresh);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enabled, refreshStats]);
}
