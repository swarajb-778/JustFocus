"use client";

import { getThemeById } from "@/data/themes";
import { useEffectiveSettings } from "@/store/useSettingsStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import {
  formatTimerClock,
  getPhaseDisplayLabel,
  isBreakPhase,
} from "@/features/timer/timerUtils";

export const DOCUMENT_PIP_STYLES = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 100%; height: 100%; overflow: hidden; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  .jf-pip-root { width: 100%; height: 100%; display: flex; }
  .jf-pip-scrim {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 16px 20px;
    text-align: center;
  }
  .jf-pip-task {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
    opacity: 0.9;
  }
  .jf-pip-phase {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.14em;
    opacity: 0.78;
  }
  .jf-pip-time {
    font-size: 56px;
    font-weight: 800;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.03em;
  }
  .jf-pip-track {
    width: 100%;
    max-width: 260px;
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.22);
    overflow: hidden;
    margin: 2px 0 4px;
  }
  .jf-pip-fill {
    height: 100%;
    border-radius: 999px;
    transition: width 240ms ease;
  }
  .jf-pip-controls {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 2px;
  }
  .jf-pip-btn {
    border: 1px solid rgba(255,255,255,0.2);
    background: rgba(15, 16, 28, 0.45);
    color: inherit;
    border-radius: 10px;
    padding: 6px 14px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    backdrop-filter: blur(10px);
    transition: background-color 150ms ease, transform 120ms ease;
  }
  .jf-pip-btn:hover:not(:disabled) { background: rgba(15, 16, 28, 0.72); }
  .jf-pip-btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .jf-pip-btn-primary {
    background: #7432ff;
    border-color: rgba(255,255,255,0.22);
    color: #ffffff;
  }
  .jf-pip-btn-primary:hover:not(:disabled) { background: #864aff; }
`;

/**
 * Interactive React view rendered inside Chromium's Document Picture-in-Picture window.
 */
export function DocumentPipView() {
  const mode = useTimerStore((s) => s.mode);
  const phase = useTimerStore((s) => s.phase);
  const remainingSec = useTimerStore((s) => s.remainingSec);
  const elapsedSec = useTimerStore((s) => s.elapsedSec);
  const durationSec = useTimerStore((s) => s.durationSec);
  const isRunning = useTimerStore((s) => s.isRunning);
  const activeTask = useTimerStore((s) => s.activeTask);
  const roomControlled = useTimerStore((s) => s.roomControlled);
  const toggle = useTimerStore((s) => s.toggle);
  const resetSegment = useTimerStore((s) => s.resetSegment);
  const skipBreak = useTimerStore((s) => s.skipBreak);

  const settings = useEffectiveSettings();
  const theme = getThemeById(settings.focusTheme.focusTheme);
  const isLight = Boolean(theme?.isLight);
  const bg =
    theme?.gradient ??
    theme?.background ??
    theme?.fallbackGradient ??
    "linear-gradient(135deg, #16092c 0%, #6d28d9 50%, #ff6b4a 100%)";

  const displaySec =
    mode === "stopwatch" || phase === "stopwatch" ? elapsedSec : remainingSec;
  const progressPct =
    durationSec > 0
      ? Math.max(
          0,
          Math.min(100, ((durationSec - remainingSec) / durationSec) * 100)
        )
      : 0;
  const phaseLabel = getPhaseDisplayLabel(mode, phase);
  const onBreak = isBreakPhase(phase);

  return (
    <div
      className="jf-pip-root"
      style={{
        background: bg,
        color: isLight ? "#111118" : "#ffffff",
      }}
    >
      <div
        className="jf-pip-scrim"
        style={{
          background: isLight
            ? "rgba(255,255,255,0.28)"
            : "rgba(9,9,20,0.42)",
        }}
      >
        {settings.pomodorotimer.showPipTask && activeTask && (
          <div className="jf-pip-task" title={activeTask.name}>
            {activeTask.emoji ? `${activeTask.emoji} ` : ""}
            {activeTask.name}
          </div>
        )}

        <div className="jf-pip-phase">{phaseLabel}</div>
        <div className="jf-pip-time">{formatTimerClock(displaySec)}</div>

        {durationSec > 0 && (
          <div className="jf-pip-track">
            <div
              className="jf-pip-fill"
              style={{
                width: `${progressPct}%`,
                background: isLight ? "#7432ff" : "#ffffff",
              }}
            />
          </div>
        )}

        <div className="jf-pip-controls">
          <button
            type="button"
            className="jf-pip-btn jf-pip-btn-primary"
            disabled={roomControlled}
            onClick={() => toggle()}
            aria-label={isRunning ? "Pause timer" : "Start timer"}
          >
            {isRunning ? "Pause" : "Start"}
          </button>

          <button
            type="button"
            className="jf-pip-btn"
            disabled={roomControlled}
            onClick={() => resetSegment()}
            aria-label="Reset timer"
          >
            Reset
          </button>

          {onBreak && (
            <button
              type="button"
              className="jf-pip-btn"
              disabled={roomControlled}
              onClick={() => skipBreak()}
              aria-label="Skip break"
            >
              Skip
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
