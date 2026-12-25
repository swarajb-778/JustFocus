"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
  ChevronRight,
  ListChecks,
  Pin,
  Plus,
  Settings,
  X,
} from "lucide-react";
import type { TaskItem } from "@/types";
import { PINNED_TASKS_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { useAppStore } from "@/store/useAppStore";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import {
  LATER_BAR_DROP_ID,
  LATER_ZONE_DROP_ID,
  TODAY_ZONE_DROP_ID,
  getParentSubtaskProgress,
  getTaskEtaSummary,
  getTaskSubtasks,
  getTopLevelTasks,
  useTasksStore,
} from "./useTasksStore";
import {
  formatClockFinishTime,
  formatRemainingEta,
} from "./taskSelectors";
import { TaskRow } from "./TaskRow";

export interface TasksDrawerProps {
  className?: string;
}

interface LaterBarProps {
  count: number;
  isOpen: boolean;
  isDraggingTask: boolean;
  draggingFromLater: boolean;
  onToggle: () => void;
}

function LaterBar({
  count,
  isOpen,
  isDraggingTask,
  draggingFromLater,
  onToggle,
}: LaterBarProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: LATER_BAR_DROP_ID,
  });

  const label = count === 1 ? "1 task" : `${count} tasks`;

  return (
    <button
      ref={setNodeRef}
      type="button"
      data-testid="tasks-later-bar"
      aria-expanded={isOpen}
      onClick={onToggle}
      className={`tasks-later-bar mt-2 flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-all ${
        isOver
          ? "border-[var(--jf-accent)] bg-[var(--jf-accent)]/20 text-white shadow-sm shadow-[#7432ff]/30"
          : isDraggingTask
            ? "border-dashed border-white/25 bg-white/[0.04] text-[var(--jf-fg-muted)]"
            : "border-[var(--jf-border)] bg-white/[0.03] text-[var(--jf-fg-muted)] hover:border-[var(--jf-border-hover)] hover:bg-white/[0.06] hover:text-white"
      }`}
    >
      <ChevronRight
        className={`size-3.5 shrink-0 transition-transform duration-150 ${
          isOpen ? "rotate-90" : ""
        }`}
        aria-hidden="true"
      />
      <span className="font-semibold text-white">Later</span>
      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] tabular-nums text-[var(--jf-fg-muted)]">
        {label}
      </span>
      {isOver && (
        <span className="ml-auto text-[11px] text-[#c4b5fd]">
          {draggingFromLater ? "Move to Today" : "Move to Later"}
        </span>
      )}
    </button>
  );
}

export function TasksDrawer({ className = "" }: TasksDrawerProps) {

  const dashboardMode = useAppStore((s) => s.dashboardMode);
  const openSettings = useAppStore((s) => s.openSettings);
  const effectiveSettings = useEffectiveSettings();
  const setSetting = useSettingsStore((s) => s.setSetting);

  const tasks = useTasksStore((s) => s.tasks);
  const laterOpen = useTasksStore((s) => s.laterOpen);
  const collapsedParents = useTasksStore((s) => s.collapsedParents);
  const addTask = useTasksStore((s) => s.addTask);
  const addTaskAfter = useTasksStore((s) => s.addTaskAfter);
  const addSubtask = useTasksStore((s) => s.addSubtask);
  const updateTask = useTasksStore((s) => s.updateTask);
  const toggleComplete = useTasksStore((s) => s.toggleComplete);
  const deleteTask = useTasksStore((s) => s.deleteTask);
  const duplicateTask = useTasksStore((s) => s.duplicateTask);
  const indentToSubtask = useTasksStore((s) => s.indentToSubtask);
  const promoteSubtask = useTasksStore((s) => s.promoteSubtask);
  const toggleLater = useTasksStore((s) => s.toggleLater);
  const reorderTasks = useTasksStore((s) => s.reorderTasks);
  const toggleLaterOpen = useTasksStore((s) => s.toggleLaterOpen);
  const toggleParentCollapsed = useTasksStore((s) => s.toggleParentCollapsed);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [nudgedUlid, setNudgedUlid] = useState<string | null>(null);
  const [focusTargetUlid, setFocusTargetUlid] = useState<string | null>(null);

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const nudgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Refresh estimated finish clock every 30s
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // Cleanup nudge timeout on unmount
  useEffect(() => {
    return () => {
      if (nudgeTimerRef.current) clearTimeout(nudgeTimerRef.current);
    };
  }, []);

  // Apply queued focus cleanly after React commits new/moved rows
  useEffect(() => {
    if (!focusTargetUlid) return;
    const input = inputRefs.current.get(focusTargetUlid);
    if (input) {
      input.focus();
      const len = input.value.length;
      try {
        input.setSelectionRange(len, len);
      } catch {
        // Ignore selection errors on unsupported environments
      }
      setFocusTargetUlid(null);
    }
  }, [focusTargetUlid, tasks]);

  const registerInputRef = useCallback(
    (ulid: string, el: HTMLInputElement | null) => {
      if (el) {
        inputRefs.current.set(ulid, el);
      } else {
        inputRefs.current.delete(ulid);
      }
    },
    []
  );

  const todayParents = useMemo(() => getTopLevelTasks(tasks, false), [tasks]);
  const laterParents = useMemo(() => getTopLevelTasks(tasks, true), [tasks]);

  const etaSummary = useMemo(
    () =>
      getTaskEtaSummary(
        tasks,
        effectiveSettings.pomodorotimer.taskBreak,
        effectiveSettings.pomodorotimer.taskBreakLength,
        nowMs
      ),
    [
      tasks,
      effectiveSettings.pomodorotimer.taskBreak,
      effectiveSettings.pomodorotimer.taskBreakLength,
      nowMs,
    ]
  );

  // Build flat visible order for Backspace previous-row focus navigation
  const visibleRowOrder = useMemo(() => {
    const order: string[] = [];
    const appendGroup = (parents: TaskItem[]) => {
      for (const parent of parents) {
        order.push(parent.ulid);
        if (!collapsedParents[parent.ulid]) {
          for (const sub of getTaskSubtasks(tasks, parent.ulid)) {
            order.push(sub.ulid);
          }
        }
      }
    };
    appendGroup(todayParents);
    if (laterOpen) {
      appendGroup(laterParents);
    }
    return order;
  }, [todayParents, laterParents, laterOpen, collapsedParents, tasks]);

  const activeDragTask = useMemo(
    () => (activeDragId ? tasks.find((t) => t.ulid === activeDragId) ?? null : null),
    [activeDragId, tasks]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const { setNodeRef: setTodayZoneRef } = useDroppable({
    id: TODAY_ZONE_DROP_ID,
  });
  const { setNodeRef: setLaterZoneRef } = useDroppable({
    id: LATER_ZONE_DROP_ID,
  });

  const pinTasks = effectiveSettings.pomodorotimer.pinTasks;
  const canPin = useMediaQuery(PINNED_TASKS_QUERY, true);
  const isPinnedLayout = canPin && pinTasks && dashboardMode === "focus";

  const triggerNudge = useCallback((ulid: string) => {
    setNudgedUlid(ulid);
    if (nudgeTimerRef.current) clearTimeout(nudgeTimerRef.current);
    nudgeTimerRef.current = setTimeout(() => {
      setNudgedUlid((curr) => (curr === ulid ? null : curr));
    }, 550);

    const input = inputRefs.current.get(ulid);
    if (input) {
      input.focus();
      input.scrollIntoView?.({ block: "nearest" });
    }
  }, []);

  const handleAddTaskClick = useCallback(() => {
    const trailing = todayParents[todayParents.length - 1];
    if (
      trailing &&
      trailing.name.trim().length === 0 &&
      getTaskSubtasks(tasks, trailing.ulid).length === 0
    ) {
      triggerNudge(trailing.ulid);
      return;
    }

    const created = addTask({ later: false });
    setFocusTargetUlid(created.ulid);
  }, [todayParents, tasks, triggerNudge, addTask]);

  const handleClose = () => {
    if (isPinnedLayout) setSetting("pomodorotimer", "pinTasks", false);
    useAppStore.getState().setActiveDrawer(null);
  };

  const handleStarterType = useCallback(
    (initialValue: string) => {
      const created = addTask({ name: initialValue, later: false });
      setFocusTargetUlid(created.ulid);
    },
    [addTask]
  );

  const handleEnterPress = useCallback(
    (ulid: string) => {
      const next = addTaskAfter(ulid);
      setFocusTargetUlid(next.ulid);
    },
    [addTaskAfter]
  );

  const handleTabIndent = useCallback(
    (ulid: string) => {
      if (indentToSubtask(ulid)) {
        setFocusTargetUlid(ulid);
      }
    },
    [indentToSubtask]
  );

  const handleShiftTabPromote = useCallback(
    (ulid: string) => {
      if (promoteSubtask(ulid)) {
        setFocusTargetUlid(ulid);
      }
    },
    [promoteSubtask]
  );

  const handleBackspaceEmpty = useCallback(
    (ulid: string) => {
      const idx = visibleRowOrder.indexOf(ulid);
      const prevUlid =
        idx > 0
          ? visibleRowOrder[idx - 1]
          : idx === 0 && visibleRowOrder.length > 1
            ? visibleRowOrder[1]
            : null;
      deleteTask(ulid);
      if (prevUlid) {
        setFocusTargetUlid(prevUlid);
      }
    },
    [visibleRowOrder, deleteTask]
  );

  const handleAddSubtask = useCallback(
    (parentUlid: string) => {
      const created = addSubtask(parentUlid);
      if (created) {
        setFocusTargetUlid(created.ulid);
      }
    },
    [addSubtask]
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;
    reorderTasks(activeId, overId);
  };

  const etaSubtitle = useMemo(() => {
    if (etaSummary.allDone) {
      return "You're all done! Great work 🙌";
    }
    if (etaSummary.remainingSeconds > 0 && etaSummary.estimatedFinishAt) {
      const remainingText = formatRemainingEta(etaSummary.remainingSeconds);
      const finishClock = formatClockFinishTime(
        etaSummary.estimatedFinishAt,
        effectiveSettings.clock.clockStyle
      );
      return `${remainingText} remaining · Est. finish ${finishClock}`;
    }
    return "Focus priorities for today";
  }, [etaSummary, effectiveSettings.clock.clockStyle]);

  const renderParentGroup = (parent: TaskItem, indexInSection: number) => {
    const subtasks = getTaskSubtasks(tasks, parent.ulid);
    const progress = getParentSubtaskProgress(parent.ulid, tasks);
    const isCollapsed = Boolean(collapsedParents[parent.ulid]);
    const canIndent = indexInSection > 0 && subtasks.length === 0;

    return (
      <div key={parent.ulid} className="space-y-1.5">
        <TaskRow
          task={parent}
          isSubtask={false}
          canIndent={canIndent}
          subtaskProgress={progress}
          isCollapsed={isCollapsed}
          isNudged={nudgedUlid === parent.ulid}
          registerInputRef={registerInputRef}
          onToggleComplete={(id) => toggleComplete(id)}
          onChangeName={(id, name) => updateTask(id, { name })}
          onChangeEmoji={(id, emoji) => updateTask(id, { emoji })}
          onChangeTagColor={(id, tagColor) => updateTask(id, { tagColor })}
          onChangeDuration={(id, durationSec) =>
            updateTask(id, { durationSec })
          }
          onToggleCollapse={toggleParentCollapsed}
          onAddSubtask={handleAddSubtask}
          onPromoteSubtask={(id) => promoteSubtask(id)}
          onToggleLater={(id) => toggleLater(id)}
          onDuplicate={(id) => duplicateTask(id)}
          onDelete={(id) => deleteTask(id)}
          onEnterPress={handleEnterPress}
          onTabIndent={handleTabIndent}
          onShiftTabPromote={handleShiftTabPromote}
          onBackspaceEmpty={handleBackspaceEmpty}
        />

        {subtasks.length > 0 && !isCollapsed && (
          <SortableContext
            items={subtasks.map((s) => s.ulid)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-1.5">
              {subtasks.map((sub) => (
                <TaskRow
                  key={sub.ulid}
                  task={sub}
                  isSubtask
                  isNudged={nudgedUlid === sub.ulid}
                  registerInputRef={registerInputRef}
                  onToggleComplete={(id) => toggleComplete(id)}
                  onChangeName={(id, name) => updateTask(id, { name })}
                  onChangeEmoji={(id, emoji) => updateTask(id, { emoji })}
                  onChangeTagColor={(id, tagColor) =>
                    updateTask(id, { tagColor })
                  }
                  onChangeDuration={(id, durationSec) =>
                    updateTask(id, { durationSec })
                  }
                  onAddSubtask={handleAddSubtask}
                  onPromoteSubtask={(id) => promoteSubtask(id)}
                  onToggleLater={(id) => toggleLater(id)}
                  onDuplicate={(id) => duplicateTask(id)}
                  onDelete={(id) => deleteTask(id)}
                  onEnterPress={handleEnterPress}
                  onTabIndent={handleTabIndent}
                  onShiftTabPromote={handleShiftTabPromote}
                  onBackspaceEmpty={handleBackspaceEmpty}
                />
              ))}
            </div>
          </SortableContext>
        )}
      </div>
    );
  };

  const showLaterBar =
    laterParents.length > 0 ||
    (activeDragTask !== null && activeDragTask.parentUlid === null);

  return (
    <section
      aria-label="Tasks"
      data-testid="tasks-drawer"
      data-pinned={isPinnedLayout ? "true" : "false"}
      data-clear-keep={isPinnedLayout ? "true" : undefined}
      className={`jf-glass-panel flex flex-col overflow-hidden text-left transition-all duration-300 ${
        isPinnedLayout
          ? "w-[min(92vw,372px)] max-h-[min(68vh,540px)] lg:fixed lg:bottom-20 lg:left-4 lg:top-20 lg:z-[var(--jf-z-drawer)] lg:max-h-none lg:w-[356px]"
          : "w-[min(92vw,372px)] max-h-[min(68dvh,540px)] max-sm:max-h-[calc(100dvh-11rem)]"
      } ${className}`}
    >
      {/* Header */}
      <header className="flex items-start justify-between gap-3 border-b border-[var(--jf-border)] px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--jf-accent)]/20 text-[#a78bfa]">
            <ListChecks className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold leading-tight text-white">
              Tasks
            </h2>
            <p
              data-testid="tasks-eta-subtitle"
              className="mt-0.5 truncate text-[11px] text-[var(--jf-fg-muted)]"
            >
              {etaSubtitle}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label={pinTasks ? "Unpin task list" : "Pin task list"}
            aria-pressed={pinTasks}
            title={
              pinTasks
                ? "Unpin task list"
                : "Pin task list in Focus mode"
            }
            onClick={() => setSetting("pomodorotimer", "pinTasks", !pinTasks)}
            className={`flex size-8 items-center justify-center rounded-lg border transition-colors max-lg:hidden ${
              pinTasks
                ? "border-[var(--jf-accent)]/60 bg-[var(--jf-accent)]/25 text-[#c4b5fd] shadow-sm shadow-[#7432ff]/25"
                : "border-[var(--jf-border)] bg-white/[0.04] text-[var(--jf-fg-muted)] hover:border-[var(--jf-border-hover)] hover:bg-white/10 hover:text-white"
            }`}
          >
            <Pin className="size-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label="Task settings"
            title="Task settings"
            onClick={() => openSettings("tasks")}
            className="flex size-8 items-center justify-center rounded-lg border border-[var(--jf-border)] bg-white/[0.04] text-[var(--jf-fg-muted)] transition-colors hover:border-[var(--jf-border-hover)] hover:bg-white/10 hover:text-white"
          >
            <Settings className="size-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label="Close tasks"
            title="Close"
            onClick={handleClose}
            className="flex size-8 items-center justify-center rounded-lg text-[var(--jf-fg-muted)] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Optional Task Progress Bar */}
      {effectiveSettings.pomodorotimer.taskProgress &&
        etaSummary.totalCount > 0 && (
          <div className="border-b border-[var(--jf-border)] bg-white/[0.015] px-4 py-2">
            <div className="flex items-center gap-2.5">
              <div
                role="progressbar"
                aria-label="Task completion progress"
                aria-valuenow={etaSummary.completionPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7432ff] to-[#a855f7] transition-[width] duration-300 ease-out"
                  style={{ width: `${etaSummary.completionPercent}%` }}
                />
              </div>
              <span
                data-testid="tasks-progress-percent"
                className="shrink-0 text-[11px] font-semibold tabular-nums text-[var(--jf-fg-muted)]"
              >
                {etaSummary.completionPercent}%
                {etaSummary.allDone ? " 🥳" : ""}
              </span>
            </div>
          </div>
        )}

      {/* Scrollable Task Lists + Drag & Drop */}
      <div className="jf-scroll flex-1 overflow-y-auto px-3 py-3">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveDragId(null)}
        >
          {/* Today Section */}
          <div ref={setTodayZoneRef} className="space-y-1.5">
            {todayParents.length === 0 ? (
              <div className="space-y-1.5" data-testid="tasks-empty-starters">
                {[0, 1, 2].map((slotIdx) => (
                  <div
                    key={slotIdx}
                    className="flex items-center gap-2.5 rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-3 py-2.5 transition-colors focus-within:border-[var(--jf-accent)]/60 hover:border-[var(--jf-border-hover)]"
                  >
                    <span
                      aria-hidden="true"
                      className="size-[18px] shrink-0 rounded-[5px] border border-white/25"
                    />
                    <input
                      type="text"
                      placeholder="Add a task"
                      aria-label={`Add a task slot ${slotIdx + 1}`}
                      onChange={(e) => {
                        const { isComposing } = e.nativeEvent as InputEvent;
                        if (e.target.value.length > 0 && !isComposing) {
                          handleStarterType(e.target.value);
                        }
                      }}
                      onCompositionEnd={(e) => {
                        if (e.currentTarget.value.length > 0) {
                          handleStarterType(e.currentTarget.value);
                        }
                      }}
                      className="min-w-0 flex-1 bg-transparent text-[13px] text-white placeholder:text-[var(--jf-fg-subtle)] focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <SortableContext
                items={todayParents.map((t) => t.ulid)}
                strategy={verticalListSortingStrategy}
              >
                {todayParents.map((parent, idx) =>
                  renderParentGroup(parent, idx)
                )}
              </SortableContext>
            )}
          </div>

          {/* v2.6 Collapsible Later Section */}
          {showLaterBar && (
            <div ref={setLaterZoneRef} className="mt-2">
              <LaterBar
                count={laterParents.length}
                isOpen={laterOpen}
                isDraggingTask={activeDragTask !== null}
                draggingFromLater={Boolean(activeDragTask?.later)}
                onToggle={toggleLaterOpen}
              />

              {laterOpen && laterParents.length > 0 && (
                <div
                  data-testid="tasks-later-list"
                  className="mt-2 space-y-1.5 opacity-90"
                >
                  <SortableContext
                    items={laterParents.map((t) => t.ulid)}
                    strategy={verticalListSortingStrategy}
                  >
                    {laterParents.map((parent, idx) =>
                      renderParentGroup(parent, idx)
                    )}
                  </SortableContext>
                </div>
              )}
            </div>
          )}

          <DragOverlay>
            {activeDragTask ? (
              <TaskRow
                task={activeDragTask}
                isSubtask={activeDragTask.parentUlid !== null}
                subtaskProgress={
                  activeDragTask.parentUlid === null
                    ? getParentSubtaskProgress(activeDragTask.ulid, tasks)
                    : undefined
                }
                isDragOverlay
                onToggleComplete={() => {}}
                onChangeName={() => {}}
                onChangeEmoji={() => {}}
                onChangeTagColor={() => {}}
                onChangeDuration={() => {}}
                onAddSubtask={() => {}}
                onPromoteSubtask={() => {}}
                onToggleLater={() => {}}
                onDuplicate={() => {}}
                onDelete={() => {}}
                onEnterPress={() => {}}
                onTabIndent={() => {}}
                onShiftTabPromote={() => {}}
                onBackspaceEmpty={() => {}}
              />
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>

      {/* Footer: + Add Task */}
      <footer className="border-t border-[var(--jf-border)] px-3 py-2.5">
        <button
          type="button"
          onClick={handleAddTaskClick}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.08]"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Add Task</span>
        </button>
      </footer>
    </section>
  );
}
