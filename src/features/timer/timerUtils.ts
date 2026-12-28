import type {
  FocusStatType,
  PomodoroTimerSettings,
  TimerMode,
  TimerPhase,
} from "@/types";

export const POMODORO_CYCLE_LENGTH = 4;
export const FIFTYTWO_FOCUS_SECONDS = 52 * 60; // 3120s
export const FIFTYTWO_BREAK_SECONDS = 17 * 60; // 1020s
export const ANIMEDORO_DEFAULT_FOCUS_SECONDS = 40 * 60; // 2400s
export const ANIMEDORO_DEFAULT_WATCH_SECONDS = 20 * 60; // 1200s
export const PARTIAL_CREDIT_CHECKPOINT_SEC = 30;
/**
 * A stopwatch keeps counting while a phone is locked or a tab is closed, but after a
 * longer gap than this it was simply forgotten.
 */
export const STOPWATCH_AWAY_LIMIT_SEC = 3 * 60 * 60;

export const VALID_TIMER_MODES: ReadonlySet<TimerMode> = new Set([
  "pomodoro",
  "countdown",
  "stopwatch",
  "animedoro",
  "fiftytwo",
  "task",
]);

export const VALID_TIMER_PHASES: ReadonlySet<TimerPhase> = new Set([
  "pomodoro",
  "shortBreak",
  "longBreak",
  "countdown",
  "stopwatch",
  "task",
]);

export interface ActiveFocusTask {
  ulid: string;
  name: string;
  emoji?: string;
  durationSec: number;
}

export interface TimeParts {
  hours: string;
  minutes: string;
  seconds: string;
  hasHours: boolean;
  groups: string[];
}

/**
 * Formats a Date into local YYYY-MM-DD (matching `FocusStatRecord.date`).
 */
export function formatLocalDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Splits a non-negative second count into zero-padded time parts.
 */
export function splitTimeParts(totalSeconds: number): TimeParts {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const hasHours = hrs > 0;
  const hours = String(hrs).padStart(2, "0");
  const minutes = String(mins).padStart(2, "0");
  const seconds = String(secs).padStart(2, "0");

  return {
    hours,
    minutes,
    seconds,
    hasHours,
    groups: hasHours ? [hours, minutes, seconds] : [minutes, seconds],
  };
}

/**
 * Formats seconds as `MM:SS` or `H:MM:SS` when >= 1 hour.
 */
export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  if (hrs > 0) {
    return `${hrs}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/**
 * Formats human-readable duration summary (e.g. `25m`, `1h 15m`, `< 1m`).
 */
export function formatDurationSummary(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe === 0) return "0m";
  if (safe < 60) return `${safe}s`;
  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

/**
 * Resolves the active effective TimerMode from settings (`taskMode` overrides base mode).
 */
export function resolveEffectiveTimerMode(
  settings: PomodoroTimerSettings
): TimerMode {
  return settings.taskMode ? "task" : settings.mode;
}

/**
 * Returns the initial focus phase for a given TimerMode.
 */
export function getInitialPhaseForMode(mode: TimerMode): TimerPhase {
  switch (mode) {
    case "countdown":
      return "countdown";
    case "stopwatch":
      return "stopwatch";
    case "task":
      return "task";
    case "pomodoro":
    case "animedoro":
    case "fiftytwo":
    default:
      return "pomodoro";
  }
}

export function isBreakPhase(phase: TimerPhase): boolean {
  return phase === "shortBreak" || phase === "longBreak";
}

export function isFocusPhase(phase: TimerPhase): boolean {
  return !isBreakPhase(phase);
}

/**
 * Computes the expected duration (in seconds) for a mode + phase combination.
 */
export function getPhaseDurationSec(
  mode: TimerMode,
  phase: TimerPhase,
  settings: PomodoroTimerSettings,
  activeTask?: ActiveFocusTask | null
): number {
  if (mode === "stopwatch" || phase === "stopwatch") {
    return 0;
  }

  if (mode === "fiftytwo") {
    return isBreakPhase(phase) ? FIFTYTWO_BREAK_SECONDS : FIFTYTWO_FOCUS_SECONDS;
  }

  if (mode === "countdown" || phase === "countdown") {
    return Math.max(60, settings.countdownDuration);
  }

  if (mode === "task") {
    if (isBreakPhase(phase)) {
      return Math.max(60, settings.taskBreakLength);
    }
    if (activeTask && activeTask.durationSec > 0) {
      return activeTask.durationSec;
    }
    return Math.max(60, settings.pomodoroDuration);
  }

  if (mode === "animedoro") {
    if (phase === "longBreak" || phase === "shortBreak") {
      return Math.max(60, settings.longBreakDuration);
    }
    return Math.max(60, settings.pomodoroDuration);
  }

  // Classic Pomodoro
  switch (phase) {
    case "shortBreak":
      return Math.max(60, settings.shortBreakDuration);
    case "longBreak":
      return Math.max(60, settings.longBreakDuration);
    case "pomodoro":
    default:
      return Math.max(60, settings.pomodoroDuration);
  }
}

export interface PhaseTabDescriptor {
  phase: TimerPhase;
  label: string;
}

/**
 * Returns the selectable phase tabs shown above the timer for the active mode.
 */
export function getPhaseTabsForMode(
  mode: TimerMode,
  settings: PomodoroTimerSettings
): PhaseTabDescriptor[] {
  switch (mode) {
    case "pomodoro":
      return [
        { phase: "pomodoro", label: "FOCUS" },
        { phase: "shortBreak", label: "SHORT BREAK" },
        { phase: "longBreak", label: "LONG BREAK" },
      ];
    case "animedoro":
      return [
        { phase: "pomodoro", label: "FOCUS" },
        { phase: "longBreak", label: "WATCH" },
      ];
    case "fiftytwo":
      return [
        { phase: "pomodoro", label: "FOCUS" },
        { phase: "shortBreak", label: "BREAK" },
      ];
    case "task":
      return settings.taskBreak
        ? [
            { phase: "task", label: "FOCUS" },
            { phase: "shortBreak", label: "BREAK" },
          ]
        : [{ phase: "task", label: "FOCUS" }];
    case "countdown":
      return [{ phase: "countdown", label: "COUNTDOWN" }];
    case "stopwatch":
      return [{ phase: "stopwatch", label: "STOPWATCH" }];
  }
}

/**
 * Human-readable phase label (uppercase for hero / mini timer / PiP).
 */
export function getPhaseDisplayLabel(
  mode: TimerMode,
  phase: TimerPhase
): string {
  if (mode === "animedoro" && isBreakPhase(phase)) return "WATCH";
  if ((mode === "fiftytwo" || mode === "task") && isBreakPhase(phase)) {
    return "BREAK";
  }
  switch (phase) {
    case "shortBreak":
      return "SHORT BREAK";
    case "longBreak":
      return "LONG BREAK";
    case "countdown":
      return "COUNTDOWN";
    case "stopwatch":
      return "STOPWATCH";
    case "task":
    case "pomodoro":
    default:
      return "FOCUS";
  }
}

/**
 * Maps active timer mode & phase into the IndexedDB `FocusStatType`.
 */
export function mapPhaseToStatType(
  mode: TimerMode,
  phase: TimerPhase
): FocusStatType {
  if (phase === "shortBreak") return "shortBreak";
  if (phase === "longBreak") return "longBreak";
  if (mode === "countdown" || phase === "countdown") return "countdown";
  if (mode === "stopwatch" || phase === "stopwatch") return "stopwatch";
  if (mode === "task" || phase === "task") return "taskEta";
  return "pomodoro";
}

/**
 * Every device showing a timer starts the block that follows it automatically. They all
 * have to give it the same ID, or its time would be counted once per device.
 */
export function getFollowingBlockId(blockId: string): string {
  const [first, count = "0"] = blockId.split("-");
  return `${first}-${Number(count) + 1}`;
}

export interface SegmentTransitionInput {
  mode: TimerMode;
  phase: TimerPhase;
  cycleCount: number;
  settings: PomodoroTimerSettings;
  activeTask?: ActiveFocusTask | null;
}

export interface SegmentTransitionResult {
  nextPhase: TimerPhase;
  nextCycleCount: number;
  nextDurationSec: number;
  shouldAutoStart: boolean;
  completedFocusBlock: boolean;
  completedBreakBlock: boolean;
}

/**
 * Pure state-machine transition when a timer segment completes naturally.
 */
export function getNextSegmentTransition(
  input: SegmentTransitionInput
): SegmentTransitionResult {
  const { mode, phase, cycleCount, settings, activeTask } = input;

  switch (mode) {
    case "pomodoro": {
      if (phase === "pomodoro") {
        const incrementedCycle = cycleCount + 1;
        const reachedLongBreak = incrementedCycle >= POMODORO_CYCLE_LENGTH;
        const nextPhase: TimerPhase = reachedLongBreak
          ? "longBreak"
          : "shortBreak";
        return {
          nextPhase,
          nextCycleCount: reachedLongBreak
            ? POMODORO_CYCLE_LENGTH
            : incrementedCycle,
          nextDurationSec: getPhaseDurationSec(
            mode,
            nextPhase,
            settings,
            activeTask
          ),
          shouldAutoStart: settings.continuousTimer,
          completedFocusBlock: true,
          completedBreakBlock: false,
        };
      }

      // Finishing shortBreak or longBreak -> back to pomodoro focus
      const nextCycleCount = phase === "longBreak" ? 0 : cycleCount;
      return {
        nextPhase: "pomodoro",
        nextCycleCount,
        nextDurationSec: getPhaseDurationSec(
          mode,
          "pomodoro",
          settings,
          activeTask
        ),
        shouldAutoStart: settings.continuousTimer,
        completedFocusBlock: false,
        completedBreakBlock: true,
      };
    }

    case "animedoro": {
      if (phase === "pomodoro") {
        return {
          nextPhase: "longBreak",
          nextCycleCount: cycleCount + 1,
          nextDurationSec: getPhaseDurationSec(
            mode,
            "longBreak",
            settings,
            activeTask
          ),
          shouldAutoStart: settings.continuousTimer,
          completedFocusBlock: true,
          completedBreakBlock: false,
        };
      }
      return {
        nextPhase: "pomodoro",
        nextCycleCount: cycleCount,
        nextDurationSec: getPhaseDurationSec(
          mode,
          "pomodoro",
          settings,
          activeTask
        ),
        shouldAutoStart: settings.continuousTimer,
        completedFocusBlock: false,
        completedBreakBlock: true,
      };
    }

    case "fiftytwo": {
      if (phase === "pomodoro") {
        return {
          nextPhase: "shortBreak",
          nextCycleCount: cycleCount + 1,
          nextDurationSec: FIFTYTWO_BREAK_SECONDS,
          shouldAutoStart: settings.continuousTimer,
          completedFocusBlock: true,
          completedBreakBlock: false,
        };
      }
      return {
        nextPhase: "pomodoro",
        nextCycleCount: cycleCount,
        nextDurationSec: FIFTYTWO_FOCUS_SECONDS,
        shouldAutoStart: settings.continuousTimer,
        completedFocusBlock: false,
        completedBreakBlock: true,
      };
    }

    case "countdown": {
      return {
        nextPhase: "countdown",
        nextCycleCount: cycleCount + 1,
        nextDurationSec: getPhaseDurationSec(
          mode,
          "countdown",
          settings,
          activeTask
        ),
        shouldAutoStart: settings.continuousTimer,
        completedFocusBlock: true,
        completedBreakBlock: false,
      };
    }

    case "task": {
      if (phase === "task") {
        if (settings.taskBreak) {
          return {
            nextPhase: "shortBreak",
            nextCycleCount: cycleCount + 1,
            nextDurationSec: getPhaseDurationSec(
              mode,
              "shortBreak",
              settings,
              activeTask
            ),
            shouldAutoStart: settings.taskAutoBreak || settings.continuousTimer,
            completedFocusBlock: true,
            completedBreakBlock: false,
          };
        }
        return {
          nextPhase: "task",
          nextCycleCount: cycleCount + 1,
          nextDurationSec: getPhaseDurationSec(
            mode,
            "task",
            settings,
            activeTask
          ),
          shouldAutoStart: settings.continuousTimer,
          completedFocusBlock: true,
          completedBreakBlock: false,
        };
      }

      // Inter-task break finished -> back to task focus
      return {
        nextPhase: "task",
        nextCycleCount: cycleCount,
        nextDurationSec: getPhaseDurationSec(
          mode,
          "task",
          settings,
          activeTask
        ),
        shouldAutoStart: settings.continuousTimer,
        completedFocusBlock: false,
        completedBreakBlock: true,
      };
    }

    case "stopwatch":
    default: {
      return {
        nextPhase: "stopwatch",
        nextCycleCount: cycleCount,
        nextDurationSec: 0,
        shouldAutoStart: false,
        completedFocusBlock: true,
        completedBreakBlock: false,
      };
    }
  }
}

/**
 * Computes browser tab title matching Flocus v2.6 format:
 * `⚡ 24:59 · Focus` / `☕ 04:59 · Break` (or `JustFocus` when idle).
 */
export function formatBrowserTabTitle(params: {
  mode: TimerMode;
  phase: TimerPhase;
  remainingSec: number;
  elapsedSec: number;
  isRunning: boolean;
  hasStartedSegment: boolean;
}): string {
  const { mode, phase, remainingSec, elapsedSec, isRunning, hasStartedSegment } =
    params;

  if (!isRunning && !hasStartedSegment) {
    return "JustFocus";
  }

  if (mode === "stopwatch" || phase === "stopwatch") {
    return `⚡ ${formatTimerClock(elapsedSec)} · Focus`;
  }

  const clock = formatTimerClock(remainingSec);
  if (isBreakPhase(phase)) {
    return `☕ ${clock} · Break`;
  }
  return `⚡ ${clock} · Focus`;
}
