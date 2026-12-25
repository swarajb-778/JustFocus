"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AnchoredPopover } from "@/components/AnchoredPopover";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  GripVertical,
  MoreHorizontal,
  SmilePlus,
} from "lucide-react";
import type { TaskItem } from "@/types";
import { TASK_DURATION_OPTIONS, TASK_TAG_COLORS } from "@/data/tallies";
import {
  TASK_MAX_LENGTH,
  formatDurationShort,
  type SubtaskProgress,
} from "./taskSelectors";
import { EmojiPickerPopover } from "./EmojiPickerPopover";
import { TaskActionsMenu } from "./TaskActionsMenu";

export interface TaskRowProps {
  task: TaskItem;
  isSubtask?: boolean;
  canIndent?: boolean;
  subtaskProgress?: SubtaskProgress;
  isCollapsed?: boolean;
  isNudged?: boolean;
  isDragOverlay?: boolean;
  registerInputRef?: (ulid: string, el: HTMLInputElement | null) => void;
  onToggleComplete: (ulid: string) => void;
  onChangeName: (ulid: string, name: string) => void;
  onChangeEmoji: (ulid: string, emoji: string) => void;
  onChangeTagColor: (ulid: string, tagColor: string | null) => void;
  onChangeDuration: (ulid: string, durationSec: number) => void;
  onToggleCollapse?: (ulid: string) => void;
  onAddSubtask: (ulid: string) => void;
  onPromoteSubtask: (ulid: string) => void;
  onToggleLater: (ulid: string) => void;
  onDuplicate: (ulid: string) => void;
  onDelete: (ulid: string) => void;
  onEnterPress: (ulid: string) => void;
  onTabIndent: (ulid: string) => void;
  onShiftTabPromote: (ulid: string) => void;
  onBackspaceEmpty: (ulid: string) => void;
}

export function TaskRow(props: TaskRowProps) {
  if (props.isDragOverlay) {
    return <TaskRowInner {...props} />;
  }
  return <SortableTaskRow {...props} />;
}

function SortableTaskRow(props: TaskRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: props.task.ulid,
    data: {
      task: props.task,
      isSubtask: Boolean(props.isSubtask),
    },
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={isDragging ? "opacity-35" : undefined}
    >
      <TaskRowInner
        {...props}
        dragHandleProps={{ ...attributes, ...listeners }}
      />
    </div>
  );
}

interface TaskRowInnerProps extends TaskRowProps {
  dragHandleProps?: Record<string, unknown>;
}

function TaskRowInner({
  task,
  isSubtask = false,
  canIndent = false,
  subtaskProgress,
  isCollapsed = false,
  isNudged = false,
  isDragOverlay = false,
  dragHandleProps,
  registerInputRef,
  onToggleComplete,
  onChangeName,
  onChangeEmoji,
  onChangeTagColor,
  onChangeDuration,
  onToggleCollapse,
  onAddSubtask,
  onPromoteSubtask,
  onToggleLater,
  onDuplicate,
  onDelete,
  onEnterPress,
  onTabIndent,
  onShiftTabPromote,
  onBackspaceEmpty,
}: TaskRowInnerProps) {
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const emojiBtnRef = useRef<HTMLButtonElement | null>(null);
  const tagBtnRef = useRef<HTMLButtonElement | null>(null);
  const tagPopoverRef = useRef<HTMLDivElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);

  const hasSubtasks = Boolean(subtaskProgress && subtaskProgress.total > 0);
  const tagMeta = task.tagColor
    ? TASK_TAG_COLORS.find((c) => c.hex === task.tagColor)
    : undefined;

  useEffect(() => {
    if (!tagOpen) return;
    const handleOutside = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (tagPopoverRef.current?.contains(target)) return;
      if (tagBtnRef.current?.contains(target)) return;
      setTagOpen(false);
    };
    const handleEsc = (event: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setTagOpen(false);
      }
    };
    document.addEventListener("pointerdown", handleOutside, true);
    document.addEventListener("keydown", handleEsc, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutside, true);
      document.removeEventListener("keydown", handleEsc, true);
    };
  }, [tagOpen]);

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter and Tab belong to the keyboard while it suggests words (Hindi, Japanese…)
    if (event.nativeEvent.isComposing) return;

    if (event.key === "Enter") {
      event.preventDefault();
      onEnterPress(task.ulid);
      return;
    }

    if (event.key === "Tab") {
      if (event.shiftKey) {
        if (isSubtask) {
          event.preventDefault();
          onShiftTabPromote(task.ulid);
        }
      } else if (!isSubtask && canIndent && !hasSubtasks) {
        event.preventDefault();
        onTabIndent(task.ulid);
      }
      return;
    }

    if (event.key === "Backspace" && task.name.length === 0) {
      event.preventDefault();
      // Holding the key to clear a name must not go on to delete whole tasks
      if (event.repeat || hasSubtasks) return;
      onBackspaceEmpty(task.ulid);
    }
  };

  return (
    <div
      data-task-ulid={task.ulid}
      data-subtask={isSubtask ? "true" : "false"}
      data-completed={task.completed ? "true" : "false"}
      className={`group relative flex items-center gap-1.5 rounded-xl border px-2 py-2 transition-all duration-150 ${
        isSubtask ? "ml-6 bg-white/[0.025]" : "bg-white/[0.035]"
      } ${
        isNudged
          ? "border-[var(--jf-accent)] ring-2 ring-[var(--jf-accent)]/40"
          : "border-[var(--jf-border)] hover:border-[var(--jf-border-hover)] hover:bg-white/[0.055]"
      } ${isDragOverlay ? "shadow-[var(--jf-shadow-popover)] ring-1 ring-[var(--jf-accent)]" : ""}`}
      style={
        tagMeta
          ? {
              borderColor: `${tagMeta.hex}44`,
              backgroundColor: task.completed ? undefined : tagMeta.softBg,
            }
          : undefined
      }
    >
      {/* Color tag vertical accent bar */}
      {task.tagColor && (
        <span
          aria-hidden="true"
          className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full"
          style={{ backgroundColor: task.tagColor }}
        />
      )}

      {/* Drag handle */}
      <button
        type="button"
        aria-label="Drag to reorder task"
        tabIndex={-1}
        {...dragHandleProps}
        className="flex size-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-[var(--jf-fg-subtle)] opacity-0 transition-opacity hover:text-white active:cursor-grabbing group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-60"
      >
        <GripVertical className="size-3.5" aria-hidden="true" />
      </button>

      {/* Checkbox */}
      <button
        type="button"
        role="checkbox"
        aria-checked={task.completed}
        aria-label={
          task.name.trim()
            ? `Mark "${task.name}" as ${task.completed ? "incomplete" : "complete"}`
            : "Toggle task complete"
        }
        onClick={() => onToggleComplete(task.ulid)}
        className={`flex size-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-all duration-150 ${
          task.completed
            ? "scale-100 border-[var(--jf-accent)] bg-[var(--jf-accent)] text-white shadow-sm shadow-[#7432ff]/40"
            : "border-white/30 bg-transparent hover:border-white/60"
        }`}
      >
        <Check
          className={`size-3 stroke-[3] transition-transform duration-150 ${
            task.completed ? "scale-100 opacity-100" : "scale-50 opacity-0"
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Emoji picker trigger */}
      <div className="relative shrink-0">
        <button
          ref={emojiBtnRef}
          type="button"
          aria-label="Change task emoji"
          aria-expanded={emojiOpen}
          onClick={() => {
            setMenuOpen(false);
            setTagOpen(false);
            setEmojiOpen((prev) => !prev);
          }}
          className={`flex size-6 items-center justify-center rounded-md text-sm transition-colors hover:bg-white/10 ${
            task.emoji
              ? "opacity-100"
              : "text-[var(--jf-fg-subtle)] opacity-45 group-hover:opacity-100"
          }`}
        >
          {task.emoji ? (
            <span className="leading-none">{task.emoji}</span>
          ) : (
            <SmilePlus className="size-3.5" aria-hidden="true" />
          )}
        </button>

        {emojiOpen && (
          <EmojiPickerPopover
            currentEmoji={task.emoji}
            anchorRef={emojiBtnRef}
            onSelect={(nextEmoji) => onChangeEmoji(task.ulid, nextEmoji)}
            onClose={() => setEmojiOpen(false)}
          />
        )}
      </div>

      {/* Inline text input */}
      <input
        ref={(el) => registerInputRef?.(task.ulid, el)}
        type="text"
        value={task.name}
        maxLength={TASK_MAX_LENGTH}
        placeholder={isSubtask ? "Add a subtask" : "Add a task"}
        aria-label={isSubtask ? "Subtask title" : "Task title"}
        onChange={(e) => onChangeName(task.ulid, e.target.value)}
        onKeyDown={handleInputKeyDown}
        className={`min-w-0 flex-1 bg-transparent text-[13px] leading-snug placeholder:text-[var(--jf-fg-subtle)] focus:outline-none ${
          task.completed
            ? "text-[var(--jf-fg-subtle)] line-through decoration-white/35"
            : "text-white"
        }`}
      />

      {/* Quick color tag dot */}
      <div className="relative shrink-0">
        <button
          ref={tagBtnRef}
          type="button"
          aria-label="Choose color tag"
          aria-expanded={tagOpen}
          title={tagMeta ? `Tag: ${tagMeta.name}` : "Add color tag"}
          onClick={() => {
            setEmojiOpen(false);
            setMenuOpen(false);
            setTagOpen((prev) => !prev);
          }}
          className={`flex size-5 items-center justify-center rounded-md transition-opacity hover:bg-white/10 ${
            task.tagColor
              ? "opacity-100"
              : "opacity-0 group-hover:opacity-75 group-focus-within:opacity-75 [@media(hover:none)]:opacity-75"
          }`}
        >
          <span
            className="size-2.5 rounded-full border border-white/25"
            style={{
              backgroundColor: task.tagColor ?? "transparent",
            }}
          />
        </button>

        {tagOpen && (
          <AnchoredPopover
            ref={tagPopoverRef}
            anchorRef={tagBtnRef}
            align="end"
            role="dialog"
            aria-label="Choose tag color"
            className="flex items-center gap-1.5 rounded-xl border border-[var(--jf-border-hover)] bg-[#141426]/98 px-2.5 py-2 shadow-[var(--jf-shadow-popover)] backdrop-blur-xl"
          >
            {TASK_TAG_COLORS.map((swatch) => {
              const active = task.tagColor === swatch.hex;
              return (
                <button
                  key={swatch.id}
                  type="button"
                  aria-label={`Color ${swatch.name}`}
                  aria-pressed={active}
                  title={swatch.name}
                  onClick={() => {
                    onChangeTagColor(task.ulid, active ? null : swatch.hex);
                    setTagOpen(false);
                  }}
                  className={`size-4 rounded-full transition-transform hover:scale-115 ${
                    active ? "ring-2 ring-white ring-offset-1 ring-offset-[#141426]" : ""
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                />
              );
            })}
            <button
              type="button"
              aria-label="Remove color tag"
              title="Clear color"
              onClick={() => {
                onChangeTagColor(task.ulid, null);
                setTagOpen(false);
              }}
              className="flex size-4 items-center justify-center rounded-full border border-white/25 text-[var(--jf-fg-muted)] hover:border-white/50 hover:text-white"
            >
              <Ban className="size-2.5" aria-hidden="true" />
            </button>
          </AnchoredPopover>
        )}
      </div>

      {/* Subtask collapse caret + done/total progress badge (when parent has subtasks) */}
      {hasSubtasks && subtaskProgress && (
        <button
          type="button"
          aria-expanded={!isCollapsed}
          aria-label={isCollapsed ? "Expand subtasks" : "Collapse subtasks"}
          onClick={() => onToggleCollapse?.(task.ulid)}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-white/8 px-1.5 py-0.5 text-[11px] font-medium text-[var(--jf-fg-muted)] transition-colors hover:bg-white/15 hover:text-white"
        >
          {isCollapsed ? (
            <ChevronRight className="size-3" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-3" aria-hidden="true" />
          )}
          <span className="tabular-nums">
            {subtaskProgress.done}/{subtaskProgress.total}
          </span>
        </button>
      )}

      {/* Duration badge (auto-summed on parent with subtasks) OR duration dropdown */}
      {hasSubtasks && subtaskProgress ? (
        <span
          title="Auto-summed from subtasks"
          data-testid="parent-summed-eta"
          className="shrink-0 rounded-md bg-white/6 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--jf-fg-muted)]"
        >
          {formatDurationShort(subtaskProgress.durationSec)}
        </span>
      ) : (
        <select
          aria-label="Task duration"
          value={task.durationSec}
          onChange={(e) => onChangeDuration(task.ulid, Number(e.target.value))}
          className="shrink-0 cursor-pointer rounded-md border border-transparent bg-white/6 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-[var(--jf-fg-muted)] transition-colors hover:border-white/15 hover:bg-white/10 hover:text-white focus:border-[var(--jf-accent)] focus:outline-none"
        >
          {TASK_DURATION_OPTIONS.map((opt) => (
            <option
              key={opt.seconds}
              value={opt.seconds}
              className="bg-[#141426] text-white"
            >
              {opt.label}
            </option>
          ))}
        </select>
      )}

      {/* Actions menu button */}
      <div className="relative shrink-0">
        <button
          ref={menuBtnRef}
          type="button"
          aria-label="Task actions"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => {
            setEmojiOpen(false);
            setTagOpen(false);
            setMenuOpen((prev) => !prev);
          }}
          className={`flex size-6 items-center justify-center rounded-md text-[var(--jf-fg-muted)] transition-all hover:bg-white/12 hover:text-white ${
            menuOpen
              ? "bg-white/12 text-white opacity-100"
              : "opacity-60 group-hover:opacity-100 group-focus-within:opacity-100"
          }`}
        >
          <MoreHorizontal className="size-3.5" aria-hidden="true" />
        </button>

        {menuOpen && (
          <TaskActionsMenu
            task={task}
            anchorRef={menuBtnRef}
            onClose={() => setMenuOpen(false)}
            onAddSubtask={() => onAddSubtask(task.ulid)}
            onPromoteSubtask={() => onPromoteSubtask(task.ulid)}
            onToggleLater={() => onToggleLater(task.ulid)}
            onDuplicate={() => onDuplicate(task.ulid)}
            onSelectTagColor={(color) => onChangeTagColor(task.ulid, color)}
            onDelete={() => onDelete(task.ulid)}
          />
        )}
      </div>
    </div>
  );
}
