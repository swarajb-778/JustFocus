"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  Flag,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Scan,
  SkipForward,
  Square,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useEffectiveSettings } from "@/store/useSettingsStore";
import {
  useTimerRuntime,
  useTimerStore,
} from "@/features/timer/useTimerStore";
import {
  formatTimerClock,
  getPhaseTabsForMode,
  isBreakPhase,
  type ActiveFocusTask,
} from "@/features/timer/timerUtils";
import {
  TimerCompletionToast,
  TimerDisplay,
  TimerTallyRow,
} from "@/features/timer/TimerDisplay";
import {
  toggleClearModePreference,
  useClearMode,
  useClearModeUiStore,
} from "@/features/clear-mode/useClearMode";
import { usePictureInPicture } from "@/features/pip/usePictureInPicture";
import { useSessionManager } from "@/features/sessions/useSessionManager";

export interface FocusTimerHeroProps {
  /** Optional active focus task (overrides or syncs into timer store for Task ETA Mode & PiP) */
  activeTask?: ActiveFocusTask | null;
  /** Optional callback when clicking the current task prompt (defaults to toggling Tasks drawer) */
  onTaskClick?: () => void;
  /** Optional external PiP toggle override */
  onTogglePip?: () => void;
  /** Optional external Clear Mode toggle override */
  onToggleClearMode?: () => void;
  /** Set true if a parent shell already mounts `useClearMode()` */
  disableInternalClearModeHook?: boolean;
  className?: string;
}

/**
 * Primary Focus Mode hero matching Flocus v2.6 (`07-focus-clean-view.png` &
 * `09-view-menu-view.png`):
 * - Current Task prompt (`"What do you want to focus on?"` or active task)
 * - Mode-aware Phase Tabs (`FOCUS | SHORT BREAK | LONG BREAK`, `WATCH`, `BREAK`, etc.)
 * - 4-stage Static/Dynamic Tally indicators under Focus
 * - `TimerDisplay` supporting all 6 visual timer styles + thin progress bar
 * - Frosted glass control bar (`Play/Pause`, `Reset`, `Skip Break`, `Lap`, `End Session`,
 *   and v2.6 View Button opening native `[popover="auto"]` menu with PiP `[P]` & Clear Mode `[C]`)
 * - v2.6 Today's Focus Total completion banner
 */
export function FocusTimerHero({
  activeTask: propActiveTask,
  onTaskClick,
  onTogglePip,
  onToggleClearMode,
  disableInternalClearModeHook = false,
  className = "",
}: FocusTimerHeroProps) {
  useTimerRuntime();

  const popoverId = useId().replace(/:/g, "");
  const viewPopoverId = `jf-view-menu-${popoverId}`;
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const viewBtnRef = useRef<HTMLButtonElement | null>(null);
  const [fallbackPopoverOpen, setFallbackPopoverOpen] = useState(false);

  const effectiveSettings = useEffectiveSettings();
  const timerSettings = effectiveSettings.pomodorotimer;
  const clockSettings = effectiveSettings.clock;
  const toggleDrawer = useAppStore((s) => s.toggleDrawer);

  const mode = useTimerStore((s) => s.mode);
  const phase = useTimerStore((s) => s.phase);
  const durationSec = useTimerStore((s) => s.durationSec);
  const remainingSec = useTimerStore((s) => s.remainingSec);
  const elapsedSec = useTimerStore((s) => s.elapsedSec);
  const isRunning = useTimerStore((s) => s.isRunning);
  const cycleCount = useTimerStore((s) => s.cycleCount);
  const laps = useTimerStore((s) => s.laps);
  const storeActiveTask = useTimerStore((s) => s.activeTask);
  const completionBanner = useTimerStore((s) => s.completionBanner);
  const roomControlled = useTimerStore((s) => s.roomControlled);

  const toggle = useTimerStore((s) => s.toggle);
  const resetSegment = useTimerStore((s) => s.resetSegment);
  const setPhase = useTimerStore((s) => s.setPhase);
  const skipBreak = useTimerStore((s) => s.skipBreak);
  const recordLap = useTimerStore((s) => s.recordLap);
  const setActiveTask = useTimerStore((s) => s.setActiveTask);
  const dismissCompletionBanner = useTimerStore(
    (s) => s.dismissCompletionBanner
  );

  const setViewMenuOpen = useClearModeUiStore((s) => s.setViewMenuOpen);
  const viewMenuOpen = useClearModeUiStore((s) => s.viewMenuOpen);

  const { isPipActive, isPipSupported, togglePip } = usePictureInPicture();
  const { hasActiveSession, endSession } = useSessionManager();

  const handleEndSession = () => {
    const { flushPartialCredit, resetCycle } = useTimerStore.getState();
    // Both credit the time so far first. Only the host may stop a room's timer.
    if (roomControlled) void flushPartialCredit();
    else resetCycle();
    void endSession("manual");
  };

  useClearMode({ disabled: disableInternalClearModeHook });

  // Sync prop activeTask into timer store whenever provided
  useEffect(() => {
    if (propActiveTask !== undefined) {
      setActiveTask(propActiveTask);
    }
  }, [propActiveTask, setActiveTask]);

  // Listen to native popover `toggle` event so Clear Mode knows when View Menu is open
  useEffect(() => {
    const el = popoverRef.current;
    if (!el) return;

    const handleToggle = (event: Event) => {
      const toggleEvent = event as Event & { newState?: string };
      const isOpen =
        toggleEvent.newState !== undefined
          ? toggleEvent.newState === "open"
          : el.matches(":popover-open");
      setViewMenuOpen(isOpen);
    };

    el.addEventListener("toggle", handleToggle);
    return () => {
      el.removeEventListener("toggle", handleToggle);
      setViewMenuOpen(false);
    };
  }, [setViewMenuOpen]);

  // Close fallback popover on outside click / Escape when native Popover API is unavailable (e.g. jsdom)
  useEffect(() => {
    if (!fallbackPopoverOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        target &&
        !popoverRef.current?.contains(target) &&
        !viewBtnRef.current?.contains(target)
      ) {
        setFallbackPopoverOpen(false);
        setViewMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setFallbackPopoverOpen(false);
        setViewMenuOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [fallbackPopoverOpen, setViewMenuOpen]);

  const closeViewPopover = useCallback(() => {
    const el = popoverRef.current as (HTMLDivElement & {
      hidePopover?: () => void;
    }) | null;
    if (el && typeof el.hidePopover === "function") {
      try {
        el.hidePopover();
      } catch {
        // Already closed
      }
    }
    setFallbackPopoverOpen(false);
    setViewMenuOpen(false);
  }, [setViewMenuOpen]);

  const handleViewButtonClick = () => {
    const el = popoverRef.current as (HTMLDivElement & {
      togglePopover?: () => void;
    }) | null;
    // Native browsers handle `popoverTarget` automatically; fall back only if unsupported (e.g. jsdom)
    if (!el || typeof el.togglePopover !== "function") {
      const next = !fallbackPopoverOpen;
      setFallbackPopoverOpen(next);
      setViewMenuOpen(next);
    }
  };

  const handlePipAction = async () => {
    closeViewPopover();
    if (onTogglePip) {
      onTogglePip();
      return;
    }
    await togglePip();
  };

  const handleClearModeToggle = () => {
    if (onToggleClearMode) {
      onToggleClearMode();
      return;
    }
    toggleClearModePreference({ announce: true });
  };

  const handleTaskPromptClick = () => {
    if (onTaskClick) {
      onTaskClick();
    } else {
      toggleDrawer("tasks");
    }
  };

  const activeTask =
    propActiveTask !== undefined ? propActiveTask : storeActiveTask;
  const tabs = getPhaseTabsForMode(mode, timerSettings);
  const onBreak = isBreakPhase(phase);
  const isStopwatch = mode === "stopwatch" || phase === "stopwatch";
  const displaySeconds = isStopwatch ? elapsedSec : remainingSec;
  const progress =
    durationSec > 0
      ? Math.max(0, Math.min(1, (durationSec - remainingSec) / durationSec))
      : 0;
  const clearModeEnabled = effectiveSettings.extras.autoClear;
  const resolvedStyle =
    timerSettings.useFlip && timerSettings.timerStyle === "default"
      ? "flip"
      : timerSettings.timerStyle;

  const anchorNameStyle = {
    anchorName: `--${viewPopoverId}`,
  } as CSSProperties;

  const popoverAnchorStyle = {
    positionAnchor: `--${viewPopoverId}`,
  } as CSSProperties;

  return (
    <section
      aria-label="Focus Timer"
      className={`relative flex w-full max-w-2xl flex-col items-center gap-5 text-center ${className}`}
      data-testid="focus-timer-hero"
    >
      {/* v2.6 Today's Focus Total completion banner */}
      {completionBanner && (
        <div className="mb-1" data-clear-keep="true">
          <TimerCompletionToast
            banner={completionBanner}
            onDismiss={dismissCompletionBanner}
          />
        </div>
      )}

      {/* Current Focus Task Prompt */}
      {!timerSettings.hideTasks && (
        <div data-clear-fade="">
          <button
            type="button"
            onClick={handleTaskPromptClick}
            data-drawer-toggle=""
            className="group inline-flex max-w-[min(90vw,460px)] items-center gap-2 rounded-full px-3.5 py-1.5 text-base font-medium transition-colors hover:bg-white/10 sm:text-lg"
            style={{
              color: "var(--jf-stage-fg)",
              textShadow: "var(--jf-stage-text-shadow)",
            }}
            data-testid="focus-active-task-line"
          >
            {activeTask && activeTask.name.trim() ? (
              <>
                {activeTask.emoji && (
                  <span aria-hidden="true" className="text-lg leading-none">
                    {activeTask.emoji}
                  </span>
                )}
                <span className="truncate">{activeTask.name}</span>
              </>
            ) : (
              <span className="opacity-92 transition-opacity group-hover:opacity-100">
                What do you want to focus on?
              </span>
            )}
          </button>
        </div>
      )}

      {/* Phase Tabs + Tally Dots beneath FOCUS */}
      <div
        data-clear-fade=""
        className="flex flex-col items-center gap-2"
      >
        <div
          role="tablist"
          aria-label="Timer phases"
          className="inline-flex items-start gap-5 sm:gap-7"
        >
          {tabs.map((tab) => {
            const active = phase === tab.phase;
            const showTallyHere =
              mode === "pomodoro" && tab.phase === "pomodoro";

            return (
              <div
                key={tab.phase}
                className="flex flex-col items-center gap-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={roomControlled}
                  onClick={() => setPhase(tab.phase)}
                  className={`text-xs font-bold tracking-[0.14em] uppercase transition-opacity sm:text-[13px] ${
                    active
                      ? "opacity-100"
                      : "opacity-55 hover:opacity-85"
                  } ${roomControlled ? "cursor-not-allowed" : ""}`}
                  style={{
                    color: "var(--jf-stage-fg)",
                    textShadow: "var(--jf-stage-text-shadow)",
                  }}
                >
                  {tab.label}
                </button>

                {showTallyHere && (
                  <TimerTallyRow
                    tallyId={timerSettings.pomodoroIndicators}
                    completedCount={cycleCount}
                    className="text-[var(--jf-stage-fg)]"
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Visual Timer Display — stays visible during Clear Mode 2.0 */}
      <div className="my-1 w-full">
        <TimerDisplay
          displaySeconds={displaySeconds}
          progress={progress}
          timerStyle={resolvedStyle}
          clockFont={clockSettings.clockFont}
          clockScale={clockSettings.clockScale}
          flipTheme={timerSettings.flipTimerTheme}
          showNumericTimer={timerSettings.showNumericTimer}
          showProgress={timerSettings.showProgress}
          isStopwatch={isStopwatch}
        />
      </div>

      {/* Action Buttons Row */}
      <div
        data-clear-fade=""
        className="relative flex flex-wrap items-center justify-center gap-3"
      >
        {/* Play / Pause */}
        <button
          type="button"
          onClick={toggle}
          disabled={roomControlled}
          aria-label={isRunning ? "Pause timer" : "Start timer"}
          title={
            roomControlled
              ? "Synced to room host"
              : isRunning
                ? "Pause (Space)"
                : "Start (Space)"
          }
          data-testid="timer-play-pause-btn"
          data-tour-target="timer-start"
          className="inline-flex size-12 items-center justify-center rounded-xl border border-[var(--jf-stage-border)] bg-[var(--jf-stage-glass)] text-[var(--jf-stage-fg)] shadow-[var(--jf-shadow-card)] backdrop-blur-md transition-all hover:bg-[var(--jf-stage-glass-hover)] active:scale-95 disabled:opacity-50"
        >
          {isRunning ? (
            <Pause className="size-5 fill-current" />
          ) : (
            <Play className="size-5 translate-x-[1px] fill-current" />
          )}
        </button>

        {/* Segment-Only Reset */}
        <button
          type="button"
          onClick={() => resetSegment()}
          disabled={roomControlled}
          aria-label="Reset timer"
          title={roomControlled ? "Synced to room host" : "Reset segment (R)"}
          data-testid="timer-reset-btn"
          className="inline-flex size-12 items-center justify-center rounded-xl border border-[var(--jf-stage-border)] bg-[var(--jf-stage-glass)] text-[var(--jf-stage-fg)] shadow-[var(--jf-shadow-card)] backdrop-blur-md transition-all hover:bg-[var(--jf-stage-glass-hover)] active:scale-95 disabled:opacity-50"
        >
          <RotateCcw className="size-5" />
        </button>

        {/* Stopwatch Lap button */}
        {isStopwatch && isRunning && (
          <button
            type="button"
            onClick={() => recordLap()}
            aria-label="Record lap"
            title="Record lap"
            data-testid="timer-lap-btn"
            className="inline-flex size-12 items-center justify-center rounded-xl border border-[var(--jf-stage-border)] bg-[var(--jf-stage-glass)] text-[var(--jf-stage-fg)] shadow-[var(--jf-shadow-card)] backdrop-blur-md transition-all hover:bg-[var(--jf-stage-glass-hover)] active:scale-95"
          >
            <Flag className="size-4" />
          </button>
        )}

        {/* Skip Break button (shown during Short Break / Long Break / Watch) */}
        {onBreak && (
          <button
            type="button"
            onClick={() => skipBreak()}
            disabled={roomControlled}
            aria-label="Skip break"
            title="Skip break (S)"
            data-testid="timer-skip-break-btn"
            className="inline-flex h-12 items-center gap-1.5 rounded-xl border border-[var(--jf-stage-border)] bg-[var(--jf-stage-glass)] px-3.5 text-xs font-semibold text-[var(--jf-stage-fg)] shadow-[var(--jf-shadow-card)] backdrop-blur-md transition-all hover:bg-[var(--jf-stage-glass-hover)] active:scale-95 disabled:opacity-50"
          >
            <SkipForward className="size-4" />
            <span>Skip Break</span>
          </button>
        )}

        {/* v2.6 View Button -> Native [popover="auto"] menu */}
        <button
          ref={viewBtnRef}
          type="button"
          popoverTarget={viewPopoverId}
          onClick={handleViewButtonClick}
          aria-label="View options"
          aria-haspopup="menu"
          aria-expanded={viewMenuOpen || fallbackPopoverOpen}
          title="View options"
          data-testid="timer-view-menu-btn"
          style={anchorNameStyle}
          className={`inline-flex size-12 items-center justify-center rounded-xl border text-[var(--jf-stage-fg)] shadow-[var(--jf-shadow-card)] backdrop-blur-md transition-all active:scale-95 ${
            viewMenuOpen || fallbackPopoverOpen || isPipActive
              ? "border-white/30 bg-white/20"
              : "border-[var(--jf-stage-border)] bg-[var(--jf-stage-glass)] hover:bg-[var(--jf-stage-glass-hover)]"
          }`}
        >
          <PictureInPicture2 className="size-5" />
        </button>

        {/* Native `[popover="auto"]` View Menu matching 09-view-menu-view.png */}
        <div
          ref={popoverRef}
          id={viewPopoverId}
          popover="auto"
          data-jf-popover=""
          data-testid="timer-view-popover"
          style={popoverAnchorStyle}
          className={`${
            fallbackPopoverOpen
              ? ":popover-open block"
              : ""
          } m-0 w-[308px] rounded-2xl border border-white/10 bg-[#121221]/96 p-2 text-left text-white shadow-[var(--jf-shadow-popover)] backdrop-blur-2xl`}
        >
          <div className="flex flex-col gap-1">
            {/* Option 1: Picture in picture [P] */}
            <button
              type="button"
              onClick={() => void handlePipAction()}
              disabled={!isPipSupported && !onTogglePip}
              data-testid="view-menu-pip-btn"
              className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-white/8 disabled:opacity-50"
            >
              <span
                className={`inline-flex size-9 shrink-0 items-center justify-center rounded-xl ${
                  isPipActive
                    ? "bg-[#7432ff] text-white"
                    : "bg-[#7432ff]/20 text-[#c4a7ff]"
                }`}
              >
                <PictureInPicture2 className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13px] font-semibold text-white">
                  {isPipActive ? "Exit picture in picture" : "Picture in picture"}
                </span>
                <span className="text-[11px] text-white/55">
                  Float it over your other windows
                </span>
              </span>
              <kbd className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-white/12 bg-white/6 font-sans text-[11px] font-medium text-white/70">
                P
              </kbd>
            </button>

            {/* Option 2: Clear mode [C] */}
            <div className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-white/6">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#7432ff]/20 text-[#c4a7ff]">
                <Scan className="size-4" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13px] font-semibold text-white">
                  Clear mode
                </span>
                <span className="text-[11px] text-white/55">
                  Only the timer while it runs
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={clearModeEnabled}
                aria-label="Toggle Clear mode"
                data-testid="view-menu-clear-switch"
                onClick={handleClearModeToggle}
                className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                  clearModeEnabled ? "bg-[var(--jf-accent)]" : "bg-white/20"
                }`}
              >
                <span
                  className={`size-5 rounded-full bg-white shadow-sm transition-transform ${
                    clearModeEnabled ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>

              <kbd className="inline-flex size-6 shrink-0 items-center justify-center rounded-md border border-white/12 bg-white/6 font-sans text-[11px] font-medium text-white/70">
                C
              </kbd>
            </div>
          </div>
        </div>
      </div>

      {/* End Session pill when an active session is open */}
      {hasActiveSession && (
        <div data-clear-fade="">
          <button
            type="button"
            onClick={handleEndSession}
            data-testid="timer-end-session-btn"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--jf-stage-border)] bg-[var(--jf-stage-glass)] px-3.5 py-1.5 text-xs font-medium text-[var(--jf-stage-fg-muted)] backdrop-blur-md transition-colors hover:bg-[var(--jf-stage-glass-hover)] hover:text-[var(--jf-stage-fg)]"
          >
            <Square className="size-3 fill-current" />
            <span>End Session</span>
          </button>
        </div>
      )}

      {/* Stopwatch Laps List */}
      {isStopwatch && laps.length > 0 && (
        <div
          data-clear-fade=""
          className="mt-1 max-h-32 w-full max-w-xs overflow-y-auto rounded-2xl border border-white/10 bg-[#111220]/65 px-3 py-2 text-xs text-white backdrop-blur-xl jf-scroll"
          aria-label="Stopwatch laps"
        >
          {laps.map((lap) => (
            <div
              key={lap.id}
              className="flex items-center justify-between border-b border-white/6 py-1 last:border-b-0 tabular-nums"
            >
              <span className="text-white/60">Lap {lap.lapNumber}</span>
              <span className="font-medium text-white/85">
                +{formatTimerClock(lap.lapSec)}
              </span>
              <span className="font-semibold text-white">
                {formatTimerClock(lap.totalSec)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
