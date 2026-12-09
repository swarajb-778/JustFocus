"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { useAppStore } from "@/store/useAppStore";
import { useEffectiveSettings } from "@/store/useSettingsStore";
import { computeStreaks } from "./focusScore";
import { useStatsStore, useStatsSync } from "./useStatsStore";

export interface StreakBadgeProps {
  /** Optional override for current streak count (falls back to live IndexedDB stats). */
  currentStreak?: number;
  /** Optional override for longest streak count (falls back to live IndexedDB stats). */
  longestStreak?: number;
  /** Render even outside Focus mode (still respects `pomodorotimer.showStreaks`). */
  alwaysShow?: boolean;
  /** Optional click handler; defaults to opening Settings → Stats. */
  onClick?: () => void;
  className?: string;
}

function pluralizeDays(count: number): string {
  return count === 1 ? "1 day" : `${count} days`;
}

export function StreakBadge({
  currentStreak: currentOverride,
  longestStreak: longestOverride,
  alwaysShow = false,
  onClick,
  className = "",
}: StreakBadgeProps) {
  const tooltipId = useId();
  const [tooltipVisible, setTooltipVisible] = useState(false);

  const dashboardMode = useAppStore((s) => s.dashboardMode);
  const openSettings = useAppStore((s) => s.openSettings);
  const effectiveSettings = useEffectiveSettings();

  const showStreaks = effectiveSettings.pomodorotimer.showStreaks;
  const shouldRender = showStreaks && (alwaysShow || dashboardMode === "focus");

  const useLive =
    currentOverride === undefined || longestOverride === undefined;
  useStatsSync(shouldRender && useLive);

  const records = useStatsStore((s) => s.records);

  const computed = useMemo(() => {
    if (!useLive) {
      return {
        currentStreak: currentOverride ?? 0,
        longestStreak: longestOverride ?? 0,
      };
    }
    const { currentStreak, longestStreak } = computeStreaks(records);
    return {
      currentStreak: currentOverride ?? currentStreak,
      longestStreak: longestOverride ?? longestStreak,
    };
  }, [useLive, records, currentOverride, longestOverride]);

  if (!shouldRender) {
    return null;
  }

  const { currentStreak, longestStreak } = computed;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape" && tooltipVisible) {
      event.stopPropagation();
      setTooltipVisible(false);
    }
  };

  const handleClick = () => {
    if (onClick) {
      onClick();
    } else {
      openSettings("stats");
    }
  };

  return (
    <div
      className="relative inline-flex items-center"
      onMouseEnter={() => setTooltipVisible(true)}
      onMouseLeave={() => setTooltipVisible(false)}
    >
      <button
        type="button"
        data-testid="streak-badge"
        aria-label={`Current focus streak: ${pluralizeDays(currentStreak)}. Longest streak: ${pluralizeDays(longestStreak)}.`}
        aria-describedby={tooltipId}
        onFocus={() => setTooltipVisible(true)}
        onBlur={() => setTooltipVisible(false)}
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        className={`jf-glass-pill h-9 px-3 text-xs font-semibold tabular-nums transition-transform active:scale-95 ${className}`}
      >
        <span aria-hidden="true" className="text-sm leading-none">
          🔥
        </span>
        <span data-testid="streak-badge-count">{currentStreak}</span>
      </button>

      <div
        id={tooltipId}
        role="tooltip"
        aria-hidden={!tooltipVisible}
        className={`pointer-events-auto absolute bottom-full right-0 z-50 mb-2.5 w-max max-w-[240px] rounded-xl border border-white/15 bg-[#151424]/95 px-3 py-2 text-left text-xs text-white shadow-xl backdrop-blur-xl transition-all duration-150 ${
          tooltipVisible
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-1 opacity-0"
        }`}
      >
        <p className="font-semibold text-white">
          {currentStreak > 0
            ? `${pluralizeDays(currentStreak)} streak`
            : "Start the timer to get your streak going!"}
        </p>
        <p className="mt-0.5 text-[11px] text-white/65">
          Longest streak: {pluralizeDays(longestStreak)}
        </p>
      </div>
    </div>
  );
}
