"use client";

import { Eye, Sparkles, X } from "lucide-react";
import {
  CLEAR_MODE_HINT_MESSAGE,
  CLEAR_MODE_TOUCH_HINT_MESSAGE,
  useClearModeUiStore,
} from "@/features/clear-mode/useClearMode";
import { useMediaQuery } from "@/hooks/useMediaQuery";

export interface ClearModeHintProps {
  className?: string;
}

/**
 * Floating Clear Mode 2.0 toast renderer:
 * - First-time 7-second onboarding hint (`justfocus-clear-hint`)
 * - Toggle announcement toast when user toggles Clear Mode via `C` or View menu
 *
 * Uses `data-clear-keep="true"` so the hint stays visible even while Clear Mode
 * dims the rest of the dashboard HUD.
 */
export function ClearModeHint({ className = "" }: ClearModeHintProps) {
  const firstTimeHintVisible = useClearModeUiStore(
    (s) => s.firstTimeHintVisible
  );
  const announcement = useClearModeUiStore((s) => s.announcement);
  const dismissFirstTimeHint = useClearModeUiStore(
    (s) => s.dismissFirstTimeHint
  );
  const clearAnnouncement = useClearModeUiStore((s) => s.clearAnnouncement);
  const isTouch = useMediaQuery("(pointer: coarse)");

  if (!firstTimeHintVisible && !announcement) {
    return null;
  }

  return (
    <div
      data-clear-keep="true"
      className={`pointer-events-none fixed inset-x-0 bottom-[calc(var(--jf-bottom-bar-height,3.5rem)+1.5rem)] z-[var(--jf-z-toast)] flex flex-col items-center gap-2 px-4 ${className}`}
    >
      {firstTimeHintVisible && (
        <div
          role="status"
          aria-live="polite"
          data-testid="clear-mode-first-hint"
          className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-white/15 bg-[#111220]/95 px-4 py-3 text-xs text-white shadow-[var(--jf-shadow-popover)] backdrop-blur-xl"
        >
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#7432ff]/25 text-[#c4a7ff]">
            <Sparkles className="size-3.5" />
          </span>
          <p className="leading-relaxed text-white/90">
            {isTouch ? CLEAR_MODE_TOUCH_HINT_MESSAGE : CLEAR_MODE_HINT_MESSAGE}
          </p>
          <button
            type="button"
            aria-label="Dismiss Clear mode hint"
            onClick={dismissFirstTimeHint}
            className="shrink-0 rounded-lg p-1 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {announcement && (
        <div
          role="status"
          aria-live="polite"
          data-testid="clear-mode-announcement"
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-[#111220]/95 px-4 py-2 text-xs font-medium text-white shadow-[var(--jf-shadow-popover)] backdrop-blur-xl"
        >
          <Eye className="size-3.5 text-[#a78bfa]" />
          <span>{announcement}</span>
          <button
            type="button"
            aria-label="Dismiss announcement"
            onClick={clearAnnouncement}
            className="ml-1 rounded-full p-0.5 text-white/50 hover:bg-white/10 hover:text-white"
          >
            <X className="size-3" />
          </button>
        </div>
      )}
    </div>
  );
}
