"use client";

import { useEffect, type CSSProperties } from "react";
import { Flame, Sparkles, X } from "lucide-react";
import type {
  ClockFontId,
  ClockScale,
  FlipThemeId,
  TallyId,
  TimerStyle,
} from "@/types";
import { fitClockText, getClockFont } from "@/data/fonts";
import { getTallyById, getTallySymbolsForCycle } from "@/data/tallies";
import {
  POMODORO_CYCLE_LENGTH,
  formatDurationSummary,
  formatTimerClock,
  splitTimeParts,
} from "@/features/timer/timerUtils";
import type { TimerCompletionBanner } from "@/features/timer/useTimerStore";
import { FlipClockDigits } from "@/features/timer/FlipClockDigits";

export interface TimerTallyRowProps {
  tallyId: TallyId;
  completedCount: number;
  cycleSize?: number;
  className?: string;
}

/**
 * 4-stage Static & Dynamic Pomodoro Tally indicator row.
 * Uses `getTallySymbolsForCycle` from `src/data/tallies.ts`.
 */
export function TimerTallyRow({
  tallyId,
  completedCount,
  cycleSize = POMODORO_CYCLE_LENGTH,
  className = "",
}: TimerTallyRowProps) {
  const tally = getTallyById(tallyId);
  const completedSymbols = getTallySymbolsForCycle(
    tallyId,
    completedCount,
    cycleSize
  );
  const clampedCompleted = completedSymbols.length;

  return (
    <div
      className={`inline-flex items-center gap-1.5 ${className}`}
      role="status"
      aria-label={`${clampedCompleted} of ${cycleSize} focus sessions completed`}
      data-testid="timer-tally-row"
      data-tally-id={tally.id}
    >
      {Array.from({ length: cycleSize }, (_, index) => {
        const isDone = index < clampedCompleted;
        const symbol =
          isDone
            ? completedSymbols[index]
            : tally.group === "dynamic"
              ? tally.stages[index % tally.stages.length]
              : tally.symbol;

        if (tally.group === "static" && tally.svgPath) {
          const isHeart = tally.id === "hearts";
          return (
            <svg
              key={index}
              viewBox={isHeart ? "0 0 11 10" : "0 0 8 8"}
              className={`transition-all duration-300 ${
                isHeart ? "size-3" : "size-2"
              } ${isDone ? "opacity-100 scale-105" : "opacity-35"}`}
              fill="currentColor"
              aria-hidden="true"
            >
              <path d={tally.svgPath} />
            </svg>
          );
        }

        return (
          <span
            key={index}
            aria-hidden="true"
            className={`text-sm leading-none transition-all duration-300 ${
              isDone ? "opacity-100 scale-105" : "opacity-30 grayscale"
            }`}
          >
            {symbol}
          </span>
        );
      })}
    </div>
  );
}

export interface TimerCompletionToastProps {
  banner: TimerCompletionBanner | null;
  onDismiss: () => void;
}

/**
 * Flocus v2.6 Today's Focus Total celebration banner shown when a focus timer completes.
 */
export function TimerCompletionToast({
  banner,
  onDismiss,
}: TimerCompletionToastProps) {
  useEffect(() => {
    if (!banner) return;
    const timeout = window.setTimeout(onDismiss, 6500);
    return () => window.clearTimeout(timeout);
  }, [banner, onDismiss]);

  if (!banner) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="timer-completion-banner"
      className="flex items-center gap-3 rounded-2xl border border-white/15 bg-[#111220]/90 px-4 py-2.5 text-xs text-white shadow-[var(--jf-shadow-popover)] backdrop-blur-xl"
    >
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#7432ff]/25 text-[#c4a7ff]">
        <Sparkles className="size-3.5" />
      </span>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-left">
        <span className="font-semibold text-white">Focus block complete!</span>
        <span className="text-white/75">
          Today&apos;s focus:{" "}
          <strong className="font-semibold text-white">
            {formatDurationSummary(banner.todayTotalSeconds)}
          </strong>
        </span>
        {banner.streakLength > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
            <Flame className="size-3" />
            {banner.streakLength}d
          </span>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss focus completion banner"
        onClick={onDismiss}
        className="ml-1 rounded-lg p-1 text-white/55 transition-colors hover:bg-white/10 hover:text-white"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

export interface TimerDisplayProps {
  /** Seconds to display (remainingSec for countdowns, elapsedSec for stopwatch) */
  displaySeconds: number;
  /** Progress ratio in `[0, 1]` (elapsed / duration) */
  progress: number;
  timerStyle: TimerStyle;
  clockFont: ClockFontId;
  clockScale: ClockScale;
  flipTheme: FlipThemeId;
  showNumericTimer: boolean;
  showProgress: boolean;
  isStopwatch?: boolean;
  className?: string;
}

const DOT_MATRIX_COLS = 12;
const DOT_MATRIX_ROWS = 5;
const DOT_MATRIX_TOTAL = DOT_MATRIX_COLS * DOT_MATRIX_ROWS; // 60 crisp LEDs

function computePiePath(progress: number, cx: number, cy: number, r: number): string {
  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped <= 0) return "";
  if (clamped >= 0.9999) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
  }
  const angleRad = clamped * Math.PI * 2 - Math.PI / 2;
  const x = cx + r * Math.cos(angleRad);
  const y = cy + r * Math.sin(angleRad);
  const largeArc = clamped > 0.5 ? 1 : 0;
  return `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${largeArc} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
}

/**
 * Renders all 6 visual timer styles (`default`, `flip`, `bar`, `gauge`, `dotmatrix`, `pie`)
 * plus the optional thin progress bar beneath the timer (`showProgress`).
 */
export function TimerDisplay({
  displaySeconds,
  progress,
  timerStyle,
  clockFont,
  clockScale,
  flipTheme,
  showNumericTimer,
  showProgress,
  isStopwatch = false,
  className = "",
}: TimerDisplayProps) {
  const fontConfig = getClockFont(clockFont);
  const formatted = formatTimerClock(displaySeconds);
  const parts = splitTimeParts(displaySeconds);
  const clampedProgress = isStopwatch
    ? (displaySeconds % 60) / 60
    : Math.max(0, Math.min(1, progress));
  const remainingFraction = isStopwatch ? clampedProgress : 1 - clampedProgress;

  const scaleMultiplier = Math.max(0.85, Math.min(1.9, clockScale));
  const defaultFontPx = Math.round(96 * (0.72 + scaleMultiplier * 0.28));

  const typographyStyle: CSSProperties = {
    fontFamily: fontConfig.fontFamily,
    fontWeight: fontConfig.fontWeight,
    letterSpacing: fontConfig.letterSpacing,
    lineHeight: fontConfig.lineHeight,
    fontVariantNumeric: fontConfig.tabularNums ? "tabular-nums" : "normal",
    color: "var(--jf-stage-fg)",
    textShadow: "var(--jf-stage-text-shadow)",
  };

  return (
    <div
      className={`flex w-full flex-col items-center justify-center gap-4 ${className}`}
      data-testid="timer-display"
      data-timer-style={timerStyle}
    >
      {/* Style 1: Default crisp scaled typography */}
      {timerStyle === "default" && (
        <div
          role="timer"
          aria-live="off"
          aria-label={`Timer ${formatted}`}
          style={{
            ...typographyStyle,
            fontSize: fitClockText(
              `clamp(${Math.round(defaultFontPx * 0.6)}px, ${Math.round(
                defaultFontPx * 0.12
              )}vw, ${defaultFontPx}px)`,
              formatted,
              fontConfig
            ),
          }}
          className="select-none tracking-tight"
        >
          {formatted}
        </div>
      )}

      {/* Style 2: Authentic split-card 3D Flip Clock */}
      {timerStyle === "flip" && (
        <FlipClockDigits
          groups={parts.groups}
          themeId={flipTheme}
          scale={clockScale}
          size="lg"
          ariaLabel={`Timer ${formatted}`}
        />
      )}

      {/* Style 3: Horizontal Animated Progress Bar */}
      {timerStyle === "bar" && (
        <div
          className="flex w-full max-w-[460px] flex-col items-center gap-3.5 px-2"
          role="timer"
          aria-label={`Timer ${formatted}`}
        >
          {showNumericTimer && (
            <div
              style={{
                ...typographyStyle,
                fontSize: `clamp(38px, 6vw, ${Math.round(52 * Math.min(1.4, 0.78 + scaleMultiplier * 0.22))}px)`,
              }}
              className="select-none"
            >
              {formatted}
            </div>
          )}
          <div className="relative h-5 w-full overflow-hidden rounded-full border border-[var(--jf-stage-border)] bg-white/15 p-0.5 backdrop-blur-md">
            <div
              className="h-full rounded-full transition-[width] duration-300 ease-out"
              style={{
                width: `${Math.max(2, Math.round(remainingFraction * 1000) / 10)}%`,
                background:
                  "linear-gradient(90deg, rgba(255,255,255,0.92), var(--jf-stage-fg))",
                boxShadow: "0 0 18px rgba(255,255,255,0.35)",
              }}
            />
          </div>
        </div>
      )}

      {/* Style 4: Smooth SVG Radial Gauge */}
      {timerStyle === "gauge" && (
        <div
          className="relative flex flex-col items-center justify-center"
          role="timer"
          aria-label={`Timer ${formatted}`}
        >
          {(() => {
            const size = Math.round(192 * Math.min(1.35, 0.8 + scaleMultiplier * 0.2));
            const stroke = 12;
            const radius = (size - stroke) / 2;
            const circumference = 2 * Math.PI * radius;
            const offset = circumference * (1 - remainingFraction);
            return (
              <div
                className="relative flex items-center justify-center"
                style={{ width: size, height: size }}
              >
                <svg
                  width={size}
                  height={size}
                  viewBox={`0 0 ${size} ${size}`}
                  className="-rotate-90 drop-shadow-[0_6px_22px_rgba(0,0,0,0.28)]"
                  aria-hidden="true"
                >
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={0.2}
                    strokeWidth={stroke}
                  />
                  <circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={offset}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                </svg>
                {showNumericTimer && (
                  <span
                    style={{
                      ...typographyStyle,
                      fontSize: `${Math.round(size * 0.22)}px`,
                    }}
                    className="absolute select-none"
                  >
                    {formatted}
                  </span>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Style 5: Crisp LED Dot Matrix Grid */}
      {timerStyle === "dotmatrix" && (
        <div
          className="flex flex-col items-center gap-4"
          role="timer"
          aria-label={`Timer ${formatted}`}
        >
          {(() => {
            const litCount = Math.round(remainingFraction * DOT_MATRIX_TOTAL);
            return (
              <div
                className="grid gap-2.5 rounded-2xl border border-[var(--jf-stage-border)] bg-black/20 p-5 backdrop-blur-md"
                style={{
                  gridTemplateColumns: `repeat(${DOT_MATRIX_COLS}, minmax(0, 1fr))`,
                }}
                aria-hidden="true"
              >
                {Array.from({ length: DOT_MATRIX_TOTAL }, (_, idx) => {
                  const isLit = idx < litCount;
                  return (
                    <span
                      key={idx}
                      className={`size-2.5 rounded-full transition-all duration-300 sm:size-3 ${
                        isLit
                          ? "bg-[var(--jf-stage-fg)] shadow-[0_0_10px_rgba(255,255,255,0.65)]"
                          : "bg-[var(--jf-stage-fg)]/18"
                      }`}
                    />
                  );
                })}
              </div>
            );
          })()}
          {showNumericTimer && (
            <div
              style={{
                ...typographyStyle,
                fontSize: `clamp(30px, 5vw, ${Math.round(42 * Math.min(1.35, 0.8 + scaleMultiplier * 0.2))}px)`,
              }}
              className="select-none"
            >
              {formatted}
            </div>
          )}
        </div>
      )}

      {/* Style 6: Smooth SVG Circular Pie Sweep */}
      {timerStyle === "pie" && (
        <div
          className="flex flex-col items-center gap-4"
          role="timer"
          aria-label={`Timer ${formatted}`}
        >
          {(() => {
            const size = Math.round(176 * Math.min(1.35, 0.8 + scaleMultiplier * 0.2));
            const r = size / 2 - 6;
            const piePath = computePiePath(remainingFraction, size / 2, size / 2, r);
            return (
              <svg
                width={size}
                height={size}
                viewBox={`0 0 ${size} ${size}`}
                className="drop-shadow-[0_8px_24px_rgba(0,0,0,0.3)]"
                aria-hidden="true"
              >
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="currentColor"
                  fillOpacity={0.18}
                  stroke="currentColor"
                  strokeOpacity={0.28}
                  strokeWidth={2}
                />
                {piePath && (
                  <path
                    d={piePath}
                    fill="currentColor"
                    fillOpacity={0.94}
                  />
                )}
              </svg>
            );
          })()}
          {showNumericTimer && (
            <div
              style={{
                ...typographyStyle,
                fontSize: `clamp(30px, 5vw, ${Math.round(42 * Math.min(1.35, 0.8 + scaleMultiplier * 0.2))}px)`,
              }}
              className="select-none"
            >
              {formatted}
            </div>
          )}
        </div>
      )}

      {/* Optional thin progress bar beneath timer (`showProgress`) */}
      {showProgress && timerStyle !== "bar" && (
        <div
          data-testid="timer-thin-progress"
          className="h-1.5 w-full max-w-[340px] overflow-hidden rounded-full bg-white/18 backdrop-blur-xs"
          role="progressbar"
          aria-valuenow={Math.round(clampedProgress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Timer progress"
        >
          <div
            className="h-full rounded-full bg-[var(--jf-stage-fg)] transition-[width] duration-300 ease-out"
            style={{ width: `${Math.round(clampedProgress * 1000) / 10}%` }}
          />
        </div>
      )}
    </div>
  );
}
