"use client";

import { useEffect } from "react";
import { create } from "zustand";
import {
  createJSONStorage,
  persist,
  type StateStorage,
} from "zustand/middleware";
import { ulid as generateUlid } from "ulid";
import confetti from "canvas-confetti";
import type { TaskItem } from "@/types";
import { getRandomTaskEmoji } from "@/data/tallies";
import { justFocusDb } from "@/db/indexedDb";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  DEFAULT_TASK_DURATION_SEC,
  TASK_MAX_LENGTH,
  getActiveFocusTask,
  getEffectiveTaskDurationSec,
  getParentSubtaskProgress,
  getRemainingTaskCount,
  getTaskEtaSummary,
  getTaskSubtasks,
  getTopLevelTasks,
  type SubtaskProgress,
  type TaskEtaSummary,
} from "./taskSelectors";

export {
  DEFAULT_TASK_DURATION_SEC,
  TASK_MAX_LENGTH,
  getActiveFocusTask,
  getEffectiveTaskDurationSec,
  getParentSubtaskProgress,
  getRemainingTaskCount,
  getTaskEtaSummary,
  getTaskSubtasks,
  getTopLevelTasks,
  type SubtaskProgress,
  type TaskEtaSummary,
};

export const TASKS_STORAGE_KEY = "justfocus_tasks_v1";
export const LATER_BAR_DROP_ID = "tasks-later-bar";
export const LATER_ZONE_DROP_ID = "later-dropzone";
export const TODAY_ZONE_DROP_ID = "today-dropzone";

export type TaskSyncState = "idle" | "syncing" | "ok" | "error";

export interface AddTaskInput {
  name?: string;
  emoji?: string;
  tagColor?: string | null;
  durationSec?: number;
  completed?: boolean;
  parentUlid?: string | null;
  later?: boolean;
}

export interface AddTaskAfterOptions {
  promoteIfEmpty?: boolean;
}

export interface ReorderTaskOptions {
  targetLater?: boolean;
  targetIndex?: number;
}

interface SupabaseTaskRow {
  ulid: string;
  user_id: string;
  name: string;
  emoji: string;
  tag_color: string | null;
  duration_sec: number;
  completed: boolean;
  sort_order: number;
  parent_ulid: string | null;
  later: boolean;
  updated_at: number;
}

const noopStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

function getSafeLocalStorage(): StateStorage {
  if (typeof window === "undefined") return noopStorage;
  try {
    const candidate = window.localStorage;
    if (
      candidate &&
      typeof candidate.getItem === "function" &&
      typeof candidate.setItem === "function" &&
      typeof candidate.removeItem === "function"
    ) {
      return candidate;
    }
  } catch {
    // Ignore storage access errors in restricted modes
  }
  return noopStorage;
}

function getLocalDateString(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA").format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function clampTaskName(name: string): string {
  return name.slice(0, TASK_MAX_LENGTH);
}

function clampDuration(durationSec?: number): number {
  if (durationSec === undefined || !Number.isFinite(durationSec)) {
    return DEFAULT_TASK_DURATION_SEC;
  }
  return Math.max(0, Math.min(86400, Math.round(durationSec)));
}

/**
 * Re-normalizes `order` values cleanly across Today top-level, Later top-level,
 * and every parent's subtasks, while enforcing that subtasks mirror their parent's `later`.
 */
function normalizeTaskList(rawTasks: readonly TaskItem[]): TaskItem[] {
  const byUlid = new Map<string, TaskItem>();
  for (const task of rawTasks) {
    byUlid.set(task.ulid, { ...task });
  }

  // Ensure subtasks point to an existing top-level parent; otherwise promote cleanly
  for (const task of byUlid.values()) {
    if (task.parentUlid !== null) {
      const parent = byUlid.get(task.parentUlid);
      if (!parent || parent.parentUlid !== null) {
        task.parentUlid = null;
      } else {
        task.later = Boolean(parent.later);
      }
    }
  }

  const all = Array.from(byUlid.values());
  const todayParents = getTopLevelTasks(all, false);
  const laterParents = getTopLevelTasks(all, true);

  todayParents.forEach((task, idx) => {
    task.order = idx;
    task.later = false;
  });

  laterParents.forEach((task, idx) => {
    task.order = idx;
    task.later = true;
  });

  const normalized: TaskItem[] = [];
  for (const parent of [...todayParents, ...laterParents]) {
    normalized.push(parent);
    const subs = getTaskSubtasks(all, parent.ulid);
    subs.forEach((sub, idx) => {
      sub.order = idx;
      sub.later = parent.later;
      normalized.push(sub);
    });
  }

  return normalized;
}

function fireAllDoneConfetti(): void {
  if (typeof window === "undefined") return;
  const shouldCelebrate =
    useSettingsStore.getState().effectiveSettings().pomodorotimer.celebrate;
  if (!shouldCelebrate) return;

  try {
    void confetti({
      particleCount: 72,
      spread: 68,
      origin: { y: 0.72 },
      disableForReducedMotion: true,
      zIndex: 2000,
    });
  } catch {
    // Gracefully ignore canvas errors in headless/test environments
  }
}

function recordTaskCompletionStat(nowMs: number): void {
  void justFocusDb
    .putStat({
      id: generateUlid(),
      date: getLocalDateString(new Date(nowMs)),
      timestamp: nowMs,
      duration: 1,
      type: "tasks",
    })
    .catch(() => {
      // Non-fatal in private browsing or restricted storage
    });
}

function arrayMoveImmutable<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved === undefined) return next;
  const clampedTo = Math.max(0, Math.min(next.length, to));
  next.splice(clampedTo, 0, moved);
  return next;
}

function toSupabaseRow(task: TaskItem, userId: string): SupabaseTaskRow {
  return {
    ulid: task.ulid,
    user_id: userId,
    name: task.name,
    emoji: task.emoji,
    tag_color: task.tagColor,
    duration_sec: task.durationSec,
    completed: task.completed,
    sort_order: task.order,
    parent_ulid: task.parentUlid,
    later: task.later,
    updated_at: task.updatedAt,
  };
}

function fromSupabaseRow(row: SupabaseTaskRow): TaskItem {
  return {
    ulid: row.ulid,
    name: clampTaskName(row.name ?? ""),
    emoji: row.emoji ?? "",
    tagColor: row.tag_color ?? null,
    durationSec: clampDuration(row.duration_sec),
    completed: Boolean(row.completed),
    order: Number.isFinite(row.sort_order) ? row.sort_order : 0,
    parentUlid: row.parent_ulid ?? null,
    later: Boolean(row.later),
    updatedAt: Number(row.updated_at) || Date.now(),
  };
}

export interface TasksStoreState {
  tasks: TaskItem[];
  laterOpen: boolean;
  collapsedParents: Record<string, boolean>;
  deletedUlids: string[];
  syncState: TaskSyncState;
  lastSyncedAt: number | null;
  syncError: string | null;
  hasHydrated: boolean;

  addTask: (input?: AddTaskInput) => TaskItem;
  addTaskAfter: (
    targetUlid: string,
    options?: AddTaskAfterOptions
  ) => TaskItem;
  addSubtask: (parentUlid: string, input?: AddTaskInput) => TaskItem | null;
  updateTask: (
    ulid: string,
    patch: Partial<
      Pick<TaskItem, "name" | "emoji" | "tagColor" | "durationSec" | "completed">
    >
  ) => void;
  toggleComplete: (ulid: string, forceCompleted?: boolean) => void;
  deleteTask: (ulid: string) => void;
  duplicateTask: (ulid: string) => TaskItem | null;
  indentToSubtask: (ulid: string) => boolean;
  promoteSubtask: (ulid: string) => boolean;
  toggleLater: (ulid: string, forceLater?: boolean) => boolean;
  reorderTasks: (
    activeUlid: string,
    overId: string,
    options?: ReorderTaskOptions
  ) => void;
  clearAllTasks: () => void;

  setLaterOpen: (open: boolean) => void;
  toggleLaterOpen: () => void;
  setParentCollapsed: (parentUlid: string, collapsed: boolean) => void;
  toggleParentCollapsed: (parentUlid: string) => void;
  setTasks: (tasks: TaskItem[]) => void;
  setHasHydrated: (hydrated: boolean) => void;

  syncTasksNow: () => Promise<void>;
}

export const useTasksStore = create<TasksStoreState>()(
  persist(
    (set, get) => ({
      tasks: [],
      laterOpen: false,
      collapsedParents: {},
      deletedUlids: [],
      syncState: "idle",
      lastSyncedAt: null,
      syncError: null,
      hasHydrated: false,

      addTask: (input) => {
        const now = Date.now();
        const existing = get().tasks;
        const lastTask = existing[existing.length - 1];

        let parentUlid: string | null = input?.parentUlid ?? null;
        let later = Boolean(input?.later);

        if (parentUlid !== null) {
          const parent = existing.find(
            (t) => t.ulid === parentUlid && t.parentUlid === null
          );
          if (!parent) {
            parentUlid = null;
          } else {
            later = Boolean(parent.later);
          }
        }

        const siblings =
          parentUlid !== null
            ? getTaskSubtasks(existing, parentUlid)
            : getTopLevelTasks(existing, later);

        const created: TaskItem = {
          ulid: generateUlid(),
          name: clampTaskName(input?.name ?? ""),
          emoji:
            input?.emoji !== undefined
              ? input.emoji
              : getRandomTaskEmoji(lastTask?.emoji),
          tagColor: input?.tagColor ?? null,
          durationSec: clampDuration(input?.durationSec),
          completed: Boolean(input?.completed),
          order: siblings.length,
          parentUlid,
          later,
          updatedAt: now,
        };

        set((state) => {
          let nextTasks = [...state.tasks, created];
          const nextCollapsed = { ...state.collapsedParents };

          if (parentUlid !== null) {
            nextCollapsed[parentUlid] = false;
            // If adding an uncompleted subtask to a completed parent, reopen parent
            if (!created.completed) {
              nextTasks = nextTasks.map((t) =>
                t.ulid === parentUlid && t.completed
                  ? { ...t, completed: false, updatedAt: now }
                  : t
              );
            }
          }

          return {
            tasks: normalizeTaskList(nextTasks),
            collapsedParents: nextCollapsed,
          };
        });

        if (created.name.trim().length > 0) {
          useAppStore.getState().completeChecklistItem("task");
        }

        return created;
      },

      addSubtask: (parentUlid, input) => {
        const parent = get().tasks.find(
          (t) => t.ulid === parentUlid && t.parentUlid === null
        );
        if (!parent) return null;
        return get().addTask({
          ...input,
          parentUlid: parent.ulid,
          later: parent.later,
        });
      },

      addTaskAfter: (targetUlid, options) => {
        const state = get();
        const target = state.tasks.find((t) => t.ulid === targetUlid);
        if (!target) {
          return state.addTask();
        }

        // Flocus v2.5.1 shortcut: Enter on an empty subtask promotes it to a regular task
        if (
          target.parentUlid !== null &&
          target.name.trim() === "" &&
          options?.promoteIfEmpty !== false
        ) {
          state.promoteSubtask(target.ulid);
          const promoted = get().tasks.find((t) => t.ulid === target.ulid);
          return promoted ?? { ...target, parentUlid: null };
        }

        const now = Date.now();
        const created: TaskItem = {
          ulid: generateUlid(),
          name: "",
          emoji: getRandomTaskEmoji(target.emoji),
          tagColor: null,
          durationSec: DEFAULT_TASK_DURATION_SEC,
          completed: false,
          order: target.order + 1,
          parentUlid: target.parentUlid,
          later: target.later,
          updatedAt: now,
        };

        set((curr) => {
          const updated = curr.tasks.map((t) => {
            if (
              t.parentUlid === target.parentUlid &&
              Boolean(t.later) === Boolean(target.later) &&
              t.order > target.order
            ) {
              return { ...t, order: t.order + 1, updatedAt: now };
            }
            if (target.parentUlid !== null && t.ulid === target.parentUlid && t.completed) {
              return { ...t, completed: false, updatedAt: now };
            }
            return t;
          });
          return {
            tasks: normalizeTaskList([...updated, created]),
          };
        });

        return created;
      },

      updateTask: (ulid, patch) => {
        const now = Date.now();
        let becameNamed = false;

        set((state) => {
          let changed = false;
          const nextTasks = state.tasks.map((task) => {
            if (task.ulid !== ulid) return task;
            changed = true;
            const nextName =
              patch.name !== undefined ? clampTaskName(patch.name) : task.name;
            if (task.name.trim().length === 0 && nextName.trim().length > 0) {
              becameNamed = true;
            }
            return {
              ...task,
              name: nextName,
              emoji: patch.emoji !== undefined ? patch.emoji : task.emoji,
              tagColor:
                patch.tagColor !== undefined ? patch.tagColor : task.tagColor,
              durationSec:
                patch.durationSec !== undefined
                  ? clampDuration(patch.durationSec)
                  : task.durationSec,
              completed:
                patch.completed !== undefined ? patch.completed : task.completed,
              updatedAt: now,
            };
          });
          if (!changed) return state;
          return { tasks: nextTasks };
        });

        if (becameNamed) {
          useAppStore.getState().completeChecklistItem("task");
        }
      },

      toggleComplete: (ulid, forceCompleted) => {
        const prevTasks = get().tasks;
        const target = prevTasks.find((t) => t.ulid === ulid);
        if (!target) return;

        const nextCompleted =
          forceCompleted !== undefined ? forceCompleted : !target.completed;
        if (nextCompleted === target.completed) return;

        const now = Date.now();
        const prevEta = getTaskEtaSummary(prevTasks, false, 0, now);

        let nextTasks = prevTasks.map((t) => ({ ...t }));

        if (target.parentUlid === null) {
          // Toggling a top-level task cascades to its subtasks
          nextTasks = nextTasks.map((t) => {
            if (t.ulid === target.ulid || t.parentUlid === target.ulid) {
              return { ...t, completed: nextCompleted, updatedAt: now };
            }
            return t;
          });
        } else {
          // Toggling a subtask updates parent completion state cleanly
          const parentUlid = target.parentUlid;
          nextTasks = nextTasks.map((t) =>
            t.ulid === target.ulid
              ? { ...t, completed: nextCompleted, updatedAt: now }
              : t
          );

          const siblingSubtasks = nextTasks.filter(
            (t) => t.parentUlid === parentUlid
          );
          const allSubsDone =
            siblingSubtasks.length > 0 &&
            siblingSubtasks.every((s) => s.completed);

          nextTasks = nextTasks.map((t) => {
            if (t.ulid !== parentUlid) return t;
            if (allSubsDone && !t.completed) {
              return { ...t, completed: true, updatedAt: now };
            }
            if (!nextCompleted && t.completed) {
              return { ...t, completed: false, updatedAt: now };
            }
            return t;
          });
        }

        set({ tasks: nextTasks });

        if (nextCompleted) {
          recordTaskCompletionStat(now);
          useAppStore.getState().completeChecklistItem("complete");

          const nextEta = getTaskEtaSummary(nextTasks, false, 0, now);
          if (!prevEta.allDone && nextEta.allDone) {
            fireAllDoneConfetti();
          }
        }
      },

      deleteTask: (ulid) => {
        set((state) => {
          const toDelete = new Set<string>();
          for (const task of state.tasks) {
            if (task.ulid === ulid || task.parentUlid === ulid) {
              toDelete.add(task.ulid);
            }
          }
          if (toDelete.size === 0) return state;

          const remaining = state.tasks.filter((t) => !toDelete.has(t.ulid));
          const nextCollapsed = { ...state.collapsedParents };
          for (const removedId of toDelete) {
            delete nextCollapsed[removedId];
          }

          return {
            tasks: normalizeTaskList(remaining),
            collapsedParents: nextCollapsed,
            deletedUlids: Array.from(
              new Set([...state.deletedUlids, ...toDelete])
            ),
          };
        });
      },

      duplicateTask: (ulid) => {
        const state = get();
        const target = state.tasks.find((t) => t.ulid === ulid);
        if (!target) return null;

        const now = Date.now();
        const clonedUlid = generateUlid();
        const cloned: TaskItem = {
          ...target,
          ulid: clonedUlid,
          completed: false,
          order: target.order + 1,
          updatedAt: now,
        };

        const originalSubtasks =
          target.parentUlid === null
            ? getTaskSubtasks(state.tasks, target.ulid)
            : [];

        const clonedSubtasks: TaskItem[] = originalSubtasks.map((sub, idx) => ({
          ...sub,
          ulid: generateUlid(),
          parentUlid: clonedUlid,
          completed: false,
          later: cloned.later,
          order: idx,
          updatedAt: now,
        }));

        set((curr) => {
          const shifted = curr.tasks.map((t) => {
            if (
              t.parentUlid === target.parentUlid &&
              Boolean(t.later) === Boolean(target.later) &&
              t.order > target.order
            ) {
              return { ...t, order: t.order + 1, updatedAt: now };
            }
            return t;
          });
          return {
            tasks: normalizeTaskList([...shifted, cloned, ...clonedSubtasks]),
          };
        });

        return cloned;
      },

      indentToSubtask: (ulid) => {
        const state = get();
        const target = state.tasks.find((t) => t.ulid === ulid);
        if (!target || target.parentUlid !== null) return false;

        // Prevent multi-level nesting if target already owns subtasks
        const ownSubtasks = getTaskSubtasks(state.tasks, target.ulid);
        if (ownSubtasks.length > 0) return false;

        const sectionParents = getTopLevelTasks(state.tasks, target.later);
        const targetIdx = sectionParents.findIndex((t) => t.ulid === target.ulid);
        if (targetIdx <= 0) return false;

        const prevParent = sectionParents[targetIdx - 1];
        const prevSubs = getTaskSubtasks(state.tasks, prevParent.ulid);
        const now = Date.now();

        set((curr) => {
          const updated = curr.tasks.map((t) => {
            if (t.ulid === target.ulid) {
              return {
                ...t,
                parentUlid: prevParent.ulid,
                later: prevParent.later,
                order: prevSubs.length,
                updatedAt: now,
              };
            }
            if (t.ulid === prevParent.ulid && t.completed && !target.completed) {
              return { ...t, completed: false, updatedAt: now };
            }
            return t;
          });

          return {
            tasks: normalizeTaskList(updated),
            collapsedParents: {
              ...curr.collapsedParents,
              [prevParent.ulid]: false,
            },
          };
        });

        return true;
      },

      promoteSubtask: (ulid) => {
        const state = get();
        const target = state.tasks.find((t) => t.ulid === ulid);
        if (!target || target.parentUlid === null) return false;

        const parent = state.tasks.find((t) => t.ulid === target.parentUlid);
        const destLater = parent ? Boolean(parent.later) : Boolean(target.later);
        const insertOrder = parent
          ? parent.order + 1
          : getTopLevelTasks(state.tasks, destLater).length;
        const now = Date.now();

        set((curr) => {
          const updated = curr.tasks.map((t) => {
            if (t.ulid === target.ulid) {
              return {
                ...t,
                parentUlid: null,
                later: destLater,
                order: insertOrder,
                updatedAt: now,
              };
            }
            if (
              t.parentUlid === null &&
              Boolean(t.later) === destLater &&
              parent &&
              t.order > parent.order
            ) {
              return { ...t, order: t.order + 1, updatedAt: now };
            }
            return t;
          });

          return {
            tasks: normalizeTaskList(updated),
          };
        });

        return true;
      },

      toggleLater: (ulid, forceLater) => {
        const state = get();
        const target = state.tasks.find((t) => t.ulid === ulid);
        if (!target || target.parentUlid !== null) return false;

        const nextLater =
          forceLater !== undefined ? forceLater : !Boolean(target.later);
        if (nextLater === Boolean(target.later)) return false;

        const destParents = getTopLevelTasks(state.tasks, nextLater);
        const now = Date.now();

        set((curr) => {
          const updated = curr.tasks.map((t) => {
            if (t.ulid === target.ulid) {
              return {
                ...t,
                later: nextLater,
                order: destParents.length,
                updatedAt: now,
              };
            }
            if (t.parentUlid === target.ulid) {
              return {
                ...t,
                later: nextLater,
                updatedAt: now,
              };
            }
            return t;
          });

          return {
            tasks: normalizeTaskList(updated),
          };
        });

        return true;
      },

      reorderTasks: (activeUlid, overId, options) => {
        if (!activeUlid || !overId || activeUlid === overId) return;

        const state = get();
        const activeTask = state.tasks.find((t) => t.ulid === activeUlid);
        if (!activeTask) return;

        const now = Date.now();

        // 1. Dropped onto Later bar or explicit section dropzones
        if (
          overId === LATER_BAR_DROP_ID ||
          overId === LATER_ZONE_DROP_ID ||
          overId === TODAY_ZONE_DROP_ID
        ) {
          const destLater =
            options?.targetLater !== undefined
              ? options.targetLater
              : overId === TODAY_ZONE_DROP_ID
                ? false
                : overId === LATER_ZONE_DROP_ID
                  ? true
                  : !activeTask.later;

          const activeParentUlid =
            activeTask.parentUlid === null ? activeTask.ulid : activeTask.ulid;
          const isSubtask = activeTask.parentUlid !== null;

          // Build new top-level order in destination section
          const destParents = getTopLevelTasks(state.tasks, destLater).filter(
            (t) => t.ulid !== activeParentUlid
          );

          const insertAt =
            options?.targetIndex !== undefined
              ? Math.max(0, Math.min(destParents.length, options.targetIndex))
              : destLater
                ? 0
                : destParents.length;

          const movedTopLevel: TaskItem = {
            ...activeTask,
            parentUlid: isSubtask ? null : activeTask.parentUlid,
            later: destLater,
            updatedAt: now,
          };

          const reorderedDest = [...destParents];
          reorderedDest.splice(insertAt, 0, movedTopLevel);
          const orderMap = new Map(reorderedDest.map((t, idx) => [t.ulid, idx]));

          set((curr) => {
            const nextTasks = curr.tasks.map((t) => {
              if (t.ulid === activeTask.ulid) {
                return {
                  ...movedTopLevel,
                  order: orderMap.get(t.ulid) ?? 0,
                };
              }
              if (!isSubtask && t.parentUlid === activeTask.ulid) {
                return { ...t, later: destLater, updatedAt: now };
              }
              if (orderMap.has(t.ulid)) {
                return { ...t, order: orderMap.get(t.ulid)!, updatedAt: now };
              }
              return t;
            });

            return {
              tasks: normalizeTaskList(nextTasks),
              laterOpen: destLater ? true : curr.laterOpen,
            };
          });
          return;
        }

        // 2. Dropped onto another task
        const overTask = state.tasks.find((t) => t.ulid === overId);
        if (!overTask) return;

        // 2A. Dragging a top-level task
        if (activeTask.parentUlid === null) {
          const targetTop =
            overTask.parentUlid !== null
              ? state.tasks.find((t) => t.ulid === overTask.parentUlid)
              : overTask;
          if (!targetTop || targetTop.ulid === activeTask.ulid) return;

          const destLater =
            options?.targetLater !== undefined
              ? options.targetLater
              : Boolean(targetTop.later);

          if (destLater === Boolean(activeTask.later)) {
            // Reorder within same section
            const sectionParents = getTopLevelTasks(state.tasks, destLater);
            const fromIndex = sectionParents.findIndex(
              (t) => t.ulid === activeTask.ulid
            );
            const toIndex = sectionParents.findIndex(
              (t) => t.ulid === targetTop.ulid
            );
            if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
              return;
            }

            const movedList = arrayMoveImmutable(sectionParents, fromIndex, toIndex);
            const orderMap = new Map(movedList.map((t, idx) => [t.ulid, idx]));

            set((curr) => ({
              tasks: normalizeTaskList(
                curr.tasks.map((t) =>
                  orderMap.has(t.ulid)
                    ? { ...t, order: orderMap.get(t.ulid)!, updatedAt: now }
                    : t
                )
              ),
            }));
          } else {
            // Move across Today <-> Later directly onto target position
            const destParents = getTopLevelTasks(state.tasks, destLater);
            const toIndex = destParents.findIndex(
              (t) => t.ulid === targetTop.ulid
            );
            const insertAt =
              options?.targetIndex !== undefined
                ? options.targetIndex
                : toIndex >= 0
                  ? toIndex
                  : destParents.length;

            const nextDest = [...destParents];
            nextDest.splice(insertAt, 0, {
              ...activeTask,
              later: destLater,
              updatedAt: now,
            });
            const orderMap = new Map(nextDest.map((t, idx) => [t.ulid, idx]));

            set((curr) => ({
              tasks: normalizeTaskList(
                curr.tasks.map((t) => {
                  if (t.ulid === activeTask.ulid) {
                    return {
                      ...t,
                      later: destLater,
                      order: orderMap.get(t.ulid) ?? insertAt,
                      updatedAt: now,
                    };
                  }
                  if (t.parentUlid === activeTask.ulid) {
                    return { ...t, later: destLater, updatedAt: now };
                  }
                  if (orderMap.has(t.ulid)) {
                    return { ...t, order: orderMap.get(t.ulid)!, updatedAt: now };
                  }
                  return t;
                })
              ),
              laterOpen: destLater ? true : curr.laterOpen,
            }));
          }
          return;
        }

        // 2B. Dragging a subtask
        const targetParentUlid =
          overTask.parentUlid !== null ? overTask.parentUlid : overTask.ulid;
        const targetParent = state.tasks.find(
          (t) => t.ulid === targetParentUlid && t.parentUlid === null
        );
        if (!targetParent) return;

        if (targetParentUlid === activeTask.parentUlid) {
          const siblings = getTaskSubtasks(state.tasks, targetParentUlid);
          const fromIndex = siblings.findIndex((s) => s.ulid === activeTask.ulid);
          const toIndex =
            overTask.parentUlid !== null
              ? siblings.findIndex((s) => s.ulid === overTask.ulid)
              : 0;
          if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
            return;
          }

          const movedSubs = arrayMoveImmutable(siblings, fromIndex, toIndex);
          const orderMap = new Map(movedSubs.map((s, idx) => [s.ulid, idx]));

          set((curr) => ({
            tasks: normalizeTaskList(
              curr.tasks.map((t) =>
                orderMap.has(t.ulid)
                  ? { ...t, order: orderMap.get(t.ulid)!, updatedAt: now }
                  : t
              )
            ),
          }));
        } else {
          // Move subtask to another parent
          const targetSiblings = getTaskSubtasks(state.tasks, targetParentUlid);
          const insertAt =
            overTask.parentUlid !== null
              ? Math.max(
                  0,
                  targetSiblings.findIndex((s) => s.ulid === overTask.ulid)
                )
              : targetSiblings.length;

          const movedSub: TaskItem = {
            ...activeTask,
            parentUlid: targetParentUlid,
            later: targetParent.later,
            updatedAt: now,
          };
          const nextSubs = [...targetSiblings];
          nextSubs.splice(insertAt, 0, movedSub);
          const orderMap = new Map(nextSubs.map((s, idx) => [s.ulid, idx]));

          set((curr) => ({
            tasks: normalizeTaskList(
              curr.tasks.map((t) => {
                if (t.ulid === activeTask.ulid) {
                  return {
                    ...movedSub,
                    order: orderMap.get(t.ulid) ?? insertAt,
                  };
                }
                if (orderMap.has(t.ulid)) {
                  return { ...t, order: orderMap.get(t.ulid)!, updatedAt: now };
                }
                if (
                  t.ulid === targetParentUlid &&
                  t.completed &&
                  !movedSub.completed
                ) {
                  return { ...t, completed: false, updatedAt: now };
                }
                return t;
              })
            ),
            collapsedParents: {
              ...curr.collapsedParents,
              [targetParentUlid]: false,
            },
          }));
        }
      },

      clearAllTasks: () => {
        set((state) => ({
          tasks: [],
          collapsedParents: {},
          deletedUlids: Array.from(
            new Set([
              ...state.deletedUlids,
              ...state.tasks.map((task) => task.ulid),
            ])
          ),
        }));
      },

      setLaterOpen: (open) => set({ laterOpen: Boolean(open) }),

      toggleLaterOpen: () =>
        set((state) => ({ laterOpen: !state.laterOpen })),

      setParentCollapsed: (parentUlid, collapsed) =>
        set((state) => ({
          collapsedParents: {
            ...state.collapsedParents,
            [parentUlid]: collapsed,
          },
        })),

      toggleParentCollapsed: (parentUlid) =>
        set((state) => ({
          collapsedParents: {
            ...state.collapsedParents,
            [parentUlid]: !state.collapsedParents[parentUlid],
          },
        })),

      setTasks: (tasks) => set({ tasks: normalizeTaskList(tasks) }),

      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),

      syncTasksNow: async () => {
        const supabase = getSupabaseBrowserClient();
        const auth = useAppStore.getState().auth;
        if (!supabase || auth.status !== "authenticated" || !auth.user) {
          set({ syncState: "idle", syncError: null });
          return;
        }

        if (get().syncState === "syncing") return;
        set({ syncState: "syncing", syncError: null });

        try {
          const userId = auth.user.id;
          const pendingDeletes = [...get().deletedUlids];

          if (pendingDeletes.length > 0) {
            const { error: deleteErr } = await supabase
              .from("tasks")
              .delete()
              .eq("user_id", userId)
              .in("ulid", pendingDeletes);
            if (deleteErr) throw deleteErr;
          }

          const { data, error: fetchErr } = await supabase
            .from("tasks")
            .select("*")
            .eq("user_id", userId);
          if (fetchErr) throw fetchErr;

          const remoteRows = (data ?? []) as SupabaseTaskRow[];
          const remoteMap = new Map<string, TaskItem>();
          for (const row of remoteRows) {
            remoteMap.set(row.ulid, fromSupabaseRow(row));
          }

          const localTasks = get().tasks;
          const deletedSet = new Set(pendingDeletes);
          const mergedMap = new Map<string, TaskItem>();

          // Last-write-wins merge by `updatedAt`
          for (const local of localTasks) {
            const remote = remoteMap.get(local.ulid);
            if (!remote || local.updatedAt >= remote.updatedAt) {
              mergedMap.set(local.ulid, local);
            } else {
              mergedMap.set(remote.ulid, remote);
            }
          }

          for (const [remoteUlid, remote] of remoteMap.entries()) {
            if (!mergedMap.has(remoteUlid) && !deletedSet.has(remoteUlid)) {
              mergedMap.set(remoteUlid, remote);
            }
          }

          const mergedNormalized = normalizeTaskList(
            Array.from(mergedMap.values())
          );

          // Upsert parents before subtasks to satisfy `parent_ulid` FK
          const parentsToPush = mergedNormalized
            .filter((t) => t.parentUlid === null)
            .map((t) => toSupabaseRow(t, userId));
          const subtasksToPush = mergedNormalized
            .filter((t) => t.parentUlid !== null)
            .map((t) => toSupabaseRow(t, userId));

          if (parentsToPush.length > 0) {
            const { error: upParentErr } = await supabase
              .from("tasks")
              .upsert(parentsToPush, { onConflict: "ulid" });
            if (upParentErr) throw upParentErr;
          }

          if (subtasksToPush.length > 0) {
            const { error: upSubErr } = await supabase
              .from("tasks")
              .upsert(subtasksToPush, { onConflict: "ulid" });
            if (upSubErr) throw upSubErr;
          }

          set({
            tasks: mergedNormalized,
            deletedUlids: [],
            syncState: "ok",
            lastSyncedAt: Date.now(),
            syncError: null,
          });
        } catch (err) {
          set({
            syncState: "error",
            syncError:
              err instanceof Error ? err.message : "Failed to sync tasks",
          });
        }
      },
    }),
    {
      name: TASKS_STORAGE_KEY,
      storage: createJSONStorage(() => getSafeLocalStorage()),
      partialize: (state) => ({
        tasks: state.tasks,
        laterOpen: state.laterOpen,
        collapsedParents: state.collapsedParents,
        deletedUlids: state.deletedUlids,
      }),
      merge: (persisted, current) => {
        const raw = persisted as
          | {
              tasks?: TaskItem[];
              laterOpen?: boolean;
              collapsedParents?: Record<string, boolean>;
              deletedUlids?: string[];
            }
          | undefined;
        return {
          ...current,
          tasks: Array.isArray(raw?.tasks)
            ? normalizeTaskList(raw.tasks)
            : current.tasks,
          laterOpen: Boolean(raw?.laterOpen),
          collapsedParents:
            raw?.collapsedParents && typeof raw.collapsedParents === "object"
              ? { ...raw.collapsedParents }
              : {},
          deletedUlids: Array.isArray(raw?.deletedUlids)
            ? [...raw.deletedUlids]
            : [],
        };
      },
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

const AUTO_SYNC_THROTTLE_MS = 5000;

/**
 * Automatically refreshes synced tasks on tab visibility return & window focus
 * (Flocus v2.6 cloud task sync behavior). Safely no-ops when offline/signed out.
 */
export function useTasksCloudSync(): void {
  const authStatus = useAppStore((s) => s.auth.status);
  const cloudEnabled = useAppStore((s) => s.auth.cloudEnabled);
  const syncTasksNow = useTasksStore((s) => s.syncTasksNow);

  useEffect(() => {
    if (!cloudEnabled || authStatus !== "authenticated") return;
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    let lastTriggered = 0;
    const triggerSync = () => {
      const now = Date.now();
      if (now - lastTriggered < AUTO_SYNC_THROTTLE_MS) return;
      lastTriggered = now;
      void syncTasksNow();
    };

    // Initial pull when signed in
    triggerSync();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerSync();
      }
    };

    const handleWindowFocus = () => {
      triggerSync();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [authStatus, cloudEnabled, syncTasksNow]);
}
