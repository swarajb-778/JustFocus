import type { ClockFormat, TaskItem } from "@/types";

export const TASK_MAX_LENGTH = 40;
export const DEFAULT_TASK_DURATION_SEC = 900; // 15m

export interface SubtaskProgress {
  done: number;
  total: number;
  durationSec: number;
  remainingSec: number;
}

export interface TaskEtaSummary {
  /** Total estimated work duration across countable Today tasks (subtasks rolled up). */
  totalSeconds: number;
  /** Remaining work duration excluding inter-task breaks. */
  remainingWorkSeconds: number;
  /** Additional inter-task break seconds for remaining tasks when breaks are enabled. */
  breakSeconds: number;
  /** Total remaining seconds (remainingWorkSeconds + breakSeconds). */
  remainingSeconds: number;
  /** Estimated finish epoch timestamp in milliseconds, or null when nothing remains. */
  estimatedFinishAt: number | null;
  /** Completion percentage from 0 to 100 based on work duration (falls back to count if 0s). */
  completionPercent: number;
  /** Count of countable work units (leaves) in Today. */
  totalCount: number;
  /** Count of completed work units (leaves) in Today. */
  completedCount: number;
  /** True when Today has at least one named task and zero remaining uncompleted tasks. */
  allDone: boolean;
}

function compareByOrder(a: TaskItem, b: TaskItem): number {
  const orderA = Number.isFinite(a.order) ? a.order : Number.MAX_SAFE_INTEGER;
  const orderB = Number.isFinite(b.order) ? b.order : Number.MAX_SAFE_INTEGER;
  if (orderA !== orderB) return orderA - orderB;
  return a.ulid.localeCompare(b.ulid);
}

/**
 * Returns subtasks belonging to `parentUlid`, sorted by `order` ascending.
 */
export function getTaskSubtasks(
  tasks: readonly TaskItem[],
  parentUlid: string
): TaskItem[] {
  return tasks
    .filter((task) => task.parentUlid === parentUlid)
    .sort(compareByOrder);
}

/**
 * Returns top-level tasks for either Today (`later = false`) or Later (`later = true`),
 * sorted by `order` ascending.
 */
export function getTopLevelTasks(
  tasks: readonly TaskItem[],
  later: boolean
): TaskItem[] {
  return tasks
    .filter((task) => task.parentUlid === null && Boolean(task.later) === later)
    .sort(compareByOrder);
}

/**
 * Returns subtask counts and summed durations for a parent task.
 */
export function getParentSubtaskProgress(
  parentUlid: string,
  tasks: readonly TaskItem[]
): SubtaskProgress {
  const subtasks = getTaskSubtasks(tasks, parentUlid);
  let done = 0;
  let durationSec = 0;
  let remainingSec = 0;

  for (const sub of subtasks) {
    const dur = Math.max(0, sub.durationSec || 0);
    durationSec += dur;
    if (sub.completed) {
      done += 1;
    } else {
      remainingSec += dur;
    }
  }

  return {
    done,
    total: subtasks.length,
    durationSec,
    remainingSec,
  };
}

/**
 * Effective duration for a task: when a top-level parent has subtasks,
 * automatically sums its subtasks' durations; otherwise returns `task.durationSec`.
 */
export function getEffectiveTaskDurationSec(
  task: TaskItem,
  allTasks: readonly TaskItem[]
): number {
  if (task.parentUlid === null) {
    const subtasks = getTaskSubtasks(allTasks, task.ulid);
    if (subtasks.length > 0) {
      return subtasks.reduce(
        (sum, sub) => sum + Math.max(0, sub.durationSec || 0),
        0
      );
    }
  }
  return Math.max(0, task.durationSec || 0);
}

/**
 * Returns the first uncompleted non-Later task (or its first uncompleted subtask).
 * Strictly ignores `later: true` tasks and untitled empty rows.
 */
export function getActiveFocusTask(tasks: readonly TaskItem[]): TaskItem | null {
  const todayParents = getTopLevelTasks(tasks, false);

  for (const parent of todayParents) {
    if (parent.completed) continue;

    const subtasks = getTaskSubtasks(tasks, parent.ulid);
    if (subtasks.length > 0) {
      const nextSubtask = subtasks.find(
        (sub) => !sub.completed && sub.name.trim().length > 0
      );
      if (nextSubtask) return nextSubtask;

      const anyUncompletedSubtask = subtasks.find((sub) => !sub.completed);
      if (anyUncompletedSubtask && parent.name.trim().length > 0) {
        return parent;
      }

      if (parent.name.trim().length > 0) {
        return parent;
      }
      continue;
    }

    if (parent.name.trim().length > 0) {
      return parent;
    }
  }

  return null;
}

/**
 * Count of uncompleted non-Later top-level tasks (used for dock badge count).
 * Strictly ignores `later: true` tasks and empty placeholder rows.
 */
export function getRemainingTaskCount(tasks: readonly TaskItem[]): number {
  const todayParents = getTopLevelTasks(tasks, false);
  let count = 0;

  for (const parent of todayParents) {
    if (parent.completed) continue;
    const subtasks = getTaskSubtasks(tasks, parent.ulid);
    const hasNamedSubtask = subtasks.some((s) => s.name.trim().length > 0);
    if (parent.name.trim().length > 0 || hasNamedSubtask) {
      count += 1;
    }
  }

  return count;
}

/**
 * Computes total ETA seconds, remaining seconds (auto-summing subtask ETAs when a parent
 * has subtasks), estimated finish clock timestamp, and completion percentage (0..100).
 * Strictly excludes `later: true` tasks.
 */
export function getTaskEtaSummary(
  tasks: readonly TaskItem[],
  taskBreak = false,
  taskBreakLength = 600,
  nowMs: number = Date.now()
): TaskEtaSummary {
  const todayParents = getTopLevelTasks(tasks, false);
  const safeBreakLength = Math.max(0, Number.isFinite(taskBreakLength) ? taskBreakLength : 0);

  let totalWorkSeconds = 0;
  let remainingWorkSeconds = 0;
  let breakSeconds = 0;
  let uncompletedLeaves = 0;
  let totalCount = 0;
  let completedCount = 0;

  for (const parent of todayParents) {
    const subtasks = getTaskSubtasks(tasks, parent.ulid);
    const namedSubtasks = subtasks.filter((s) => s.name.trim().length > 0);

    // If parent has subtasks, roll up subtasks instead of parent's own duration
    const leaves =
      namedSubtasks.length > 0
        ? namedSubtasks
        : subtasks.length > 0 && parent.name.trim().length === 0
          ? []
          : parent.name.trim().length > 0
            ? [parent]
            : [];

    for (const leaf of leaves) {
      const dur = Math.max(0, leaf.durationSec || 0);
      totalCount += 1;
      totalWorkSeconds += dur;

      if (leaf.completed) {
        completedCount += 1;
      } else {
        remainingWorkSeconds += dur;
        if (taskBreak && uncompletedLeaves > 0) {
          breakSeconds += safeBreakLength;
        }
        uncompletedLeaves += 1;
      }
    }
  }

  const remainingSeconds = remainingWorkSeconds + breakSeconds;
  const completionPercent =
    totalWorkSeconds > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(((totalWorkSeconds - remainingWorkSeconds) / totalWorkSeconds) * 100)
          )
        )
      : totalCount > 0
        ? Math.round((completedCount / totalCount) * 100)
        : 0;

  return {
    totalSeconds: totalWorkSeconds,
    remainingWorkSeconds,
    breakSeconds,
    remainingSeconds,
    estimatedFinishAt: remainingSeconds > 0 ? nowMs + remainingSeconds * 1000 : null,
    completionPercent,
    totalCount,
    completedCount,
    allDone: totalCount > 0 && uncompletedLeaves === 0,
  };
}

/**
 * Formats seconds compactly for badges (e.g., `5m`, `45m`, `1h`, `1h 30m`).
 */
export function formatDurationShort(seconds: number): string {
  const totalMinutes = Math.max(0, Math.round(seconds / 60));
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/**
 * Formats remaining ETA cleanly for header subtitle (e.g., `45m`, `1h 20m`).
 */
export function formatRemainingEta(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) {
    return `${totalMinutes}m`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/**
 * Formats an estimated finish timestamp according to the user's 12h / 24h clock format.
 */
export function formatClockFinishTime(
  timestampMs: number,
  clockStyle: ClockFormat = "12h"
): string {
  const date = new Date(timestampMs);
  const is24h = clockStyle === "24h";
  return new Intl.DateTimeFormat(undefined, {
    hour: is24h ? "2-digit" : "numeric",
    minute: "2-digit",
    hour12: !is24h,
  }).format(date);
}

/**
 * Formats a relative sync timestamp matching Flocus v2.6 wording.
 */
export function formatRelativeSyncTime(
  timestampMs: number,
  nowMs: number = Date.now()
): string {
  const diffSec = Math.max(0, Math.round((nowMs - timestampMs) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${Math.floor(diffSec / 10) * 10} secs ago`;

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return diffMin === 1 ? "1 min ago" : `${diffMin} mins ago`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return diffHr === 1 ? "1 hr ago" : `${diffHr} hrs ago`;

  const diffDays = Math.floor(diffHr / 24);
  return diffDays === 1 ? "yesterday" : `${diffDays} days ago`;
}

/**
 * Formats a detailed sync tooltip stamp.
 */
export function formatFullSyncStamp(timestampMs: number): string {
  const date = new Date(timestampMs);
  const datePart = date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const timePart = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
  return `Last synced ${datePart} at ${timePart}`;
}
