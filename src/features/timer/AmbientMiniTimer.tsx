"use client";

import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import {
  useTimerRuntime,
  useTimerStore,
} from "@/features/timer/useTimerStore";
import {
  formatTimerClock,
  getPhaseDisplayLabel,
  isBreakPhase,
} from "@/features/timer/timerUtils";

export interface AmbientMiniTimerProps {
  className?: string;
}

/**
 * Compact frosted top-right timer card for Ambient Mode matching Flocus v2.6
 * (`22-ambient-view.png`): phase label (`FOCUS`), tabular time (`25:00`), and
 * compact Play/Pause button (with subtle Reset & Skip Break controls).
 */
export function AmbientMiniTimer({ className = "" }: AmbientMiniTimerProps) {
  useTimerRuntime();

  const mode = useTimerStore((s) => s.mode);
  const phase = useTimerStore((s) => s.phase);
  const remainingSec = useTimerStore((s) => s.remainingSec);
  const elapsedSec = useTimerStore((s) => s.elapsedSec);
  const isRunning = useTimerStore((s) => s.isRunning);
  const hasStartedSegment = useTimerStore((s) => s.hasStartedSegment);
  const roomControlled = useTimerStore((s) => s.roomControlled);
  const toggle = useTimerStore((s) => s.toggle);
  const resetSegment = useTimerStore((s) => s.resetSegment);
  const skipBreak = useTimerStore((s) => s.skipBreak);

  const isStopwatch = mode === "stopwatch" || phase === "stopwatch";
  const displaySec = isStopwatch ? elapsedSec : remainingSec;
  const phaseLabel = getPhaseDisplayLabel(mode, phase);
  const onBreak = isBreakPhase(phase);

  return (
    <aside
      aria-label="Ambient mini timer"
      data-testid="ambient-mini-timer"
      className={`group flex min-w-[176px] flex-col items-center gap-2 rounded-2xl border border-white/12 bg-[#0b0d17]/58 px-6 py-4 text-center text-white shadow-[var(--jf-shadow-card)] backdrop-blur-xl transition-colors hover:bg-[#0b0d17]/72 ${className}`}
    >
      <span className="text-[11px] font-semibold tracking-[0.16em] text-white/80 uppercase">
        {phaseLabel}
      </span>

      <div
        role="timer"
        aria-label={`${phaseLabel} ${formatTimerClock(displaySec)}`}
        className="select-none text-4xl font-light tracking-tight tabular-nums text-white"
        style={{ fontFamily: "var(--jf-clock-font-default)" }}
      >
        {formatTimerClock(displaySec)}
      </div>

      <div className="mt-0.5 flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={roomControlled}
          aria-label={isRunning ? "Pause timer" : "Start timer"}
          data-testid="ambient-mini-play-pause"
          className="inline-flex size-9 items-center justify-center rounded-lg border border-white/14 bg-white/10 text-white transition-all hover:bg-white/20 active:scale-95 disabled:opacity-50"
        >
          {isRunning ? (
            <Pause className="size-4 fill-current" />
          ) : (
            <Play className="size-4 translate-x-[0.5px] fill-current" />
          )}
        </button>

        {hasStartedSegment && (
          <button
            type="button"
            onClick={() => resetSegment()}
            disabled={roomControlled}
            aria-label="Reset timer"
            title="Reset segment"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-white/12 bg-white/6 text-white/80 transition-all hover:bg-white/18 hover:text-white active:scale-95 disabled:opacity-50"
          >
            <RotateCcw className="size-3.5" />
          </button>
        )}

        {onBreak && (
          <button
            type="button"
            onClick={() => skipBreak()}
            disabled={roomControlled}
            aria-label="Skip break"
            title="Skip break"
            className="inline-flex size-9 items-center justify-center rounded-lg border border-white/12 bg-white/6 text-white/80 transition-all hover:bg-white/18 hover:text-white active:scale-95 disabled:opacity-50"
          >
            <SkipForward className="size-3.5" />
          </button>
        )}
      </div>
    </aside>
  );
}
