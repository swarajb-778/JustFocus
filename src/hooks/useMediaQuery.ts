"use client";

import { useSyncExternalStore } from "react";

/** Below this width a pinned task list would cover the timer. */
export const PINNED_TASKS_QUERY = "(min-width: 1024px)";

/** `fallback` is used during SSR and where `matchMedia` doesn't exist. */
export function useMediaQuery(query: string, fallback = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia?.(query);
      media?.addEventListener?.("change", onChange);
      return () => media?.removeEventListener?.("change", onChange);
    },
    () => window.matchMedia?.(query)?.matches ?? fallback,
    () => fallback
  );
}
