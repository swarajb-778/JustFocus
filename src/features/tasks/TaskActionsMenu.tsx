"use client";

import { useEffect, useRef } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Ban,
  Copy,
  CornerDownRight,
  Trash2,
} from "lucide-react";
import type { TaskItem } from "@/types";
import { TASK_TAG_COLORS } from "@/data/tallies";

export interface TaskActionsMenuProps {
  task: TaskItem;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  onAddSubtask: () => void;
  onPromoteSubtask: () => void;
  onToggleLater: () => void;
  onDuplicate: () => void;
  onSelectTagColor: (colorHex: string | null) => void;
  onDelete: () => void;
}

export function TaskActionsMenu({
  task,
  anchorRef,
  onClose,
  onAddSubtask,
  onPromoteSubtask,
  onToggleLater,
  onDuplicate,
  onSelectTagColor,
  onDelete,
}: TaskActionsMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isSubtask = task.parentUlid !== null;
  const isEmpty = task.name.trim().length === 0;

  useEffect(() => {
    menuRef.current?.scrollIntoView?.({ block: "nearest" });

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        anchorRef.current?.focus();
        return;
      }

      if (
        !menuRef.current ||
        !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)
      ) {
        return;
      }

      const items = Array.from(
        menuRef.current.querySelectorAll<HTMLButtonElement>(
          'button[role="menuitem"]:not(:disabled)'
        )
      );
      if (items.length === 0) return;

      const currentIdx = items.indexOf(
        document.activeElement as HTMLButtonElement
      );
      let nextIdx = 0;

      if (event.key === "Home") {
        nextIdx = 0;
      } else if (event.key === "End") {
        nextIdx = items.length - 1;
      } else if (event.key === "ArrowDown") {
        nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
      } else if (event.key === "ArrowUp") {
        nextIdx =
          currentIdx < 0
            ? items.length - 1
            : (currentIdx - 1 + items.length) % items.length;
      }

      event.preventDefault();
      items[nextIdx]?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [anchorRef, onClose]);

  const runAndClose = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Task actions"
      onClick={(e) => e.stopPropagation()}
      className="absolute right-0 top-full z-50 mt-1 w-52 overflow-hidden rounded-xl border border-[var(--jf-border-hover)] bg-[#141426]/98 p-1.5 text-xs text-[var(--jf-fg)] shadow-[var(--jf-shadow-popover)] backdrop-blur-xl"
    >
      {/* Add subtask / Move to main list */}
      {isSubtask ? (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAndClose(onPromoteSubtask)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[var(--jf-fg)] transition-colors hover:bg-white/10"
        >
          <ArrowUpFromLine
            className="size-3.5 shrink-0 text-[var(--jf-fg-muted)]"
            aria-hidden="true"
          />
          <span>Move to main list</span>
        </button>
      ) : (
        <button
          type="button"
          role="menuitem"
          disabled={isEmpty}
          onClick={() => runAndClose(onAddSubtask)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[var(--jf-fg)] transition-colors hover:bg-white/10 disabled:opacity-40"
        >
          <CornerDownRight
            className="size-3.5 shrink-0 text-[var(--jf-fg-muted)]"
            aria-hidden="true"
          />
          <span>Add subtask</span>
        </button>
      )}

      {/* Move to Later / Move to Today (top-level tasks only) */}
      {!isSubtask && (
        <button
          type="button"
          role="menuitem"
          disabled={isEmpty}
          onClick={() => runAndClose(onToggleLater)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[var(--jf-fg)] transition-colors hover:bg-white/10 disabled:opacity-40"
        >
          {task.later ? (
            <>
              <ArrowUpFromLine
                className="size-3.5 shrink-0 text-[var(--jf-fg-muted)]"
                aria-hidden="true"
              />
              <span>Move to Today</span>
            </>
          ) : (
            <>
              <ArrowDownToLine
                className="size-3.5 shrink-0 text-[var(--jf-fg-muted)]"
                aria-hidden="true"
              />
              <span>Move to Later</span>
            </>
          )}
        </button>
      )}

      {/* Duplicate */}
      <button
        type="button"
        role="menuitem"
        onClick={() => runAndClose(onDuplicate)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[var(--jf-fg)] transition-colors hover:bg-white/10"
      >
        <Copy
          className="size-3.5 shrink-0 text-[var(--jf-fg-muted)]"
          aria-hidden="true"
        />
        <span>Duplicate</span>
      </button>

      {/* Color Tag Swatches */}
      <hr aria-hidden="true" className="my-1.5 border-[var(--jf-border)]" />
      <div className="px-2 py-1">
        <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--jf-fg-subtle)]">
          Color tag
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {TASK_TAG_COLORS.map((swatch) => {
            const active = task.tagColor === swatch.hex;
            return (
              <button
                key={swatch.id}
                type="button"
                aria-label={`Tag color ${swatch.name}`}
                aria-pressed={active}
                title={swatch.name}
                onClick={() => onSelectTagColor(active ? null : swatch.hex)}
                className={`size-4 rounded-full transition-transform hover:scale-115 ${
                  active ? "ring-2 ring-white ring-offset-1 ring-offset-[#141426]" : ""
                }`}
                style={{ backgroundColor: swatch.hex }}
              />
            );
          })}
          <button
            type="button"
            aria-label="Clear tag color"
            title="Clear color"
            onClick={() => onSelectTagColor(null)}
            className={`flex size-4 items-center justify-center rounded-full border border-white/25 text-[var(--jf-fg-muted)] transition-colors hover:border-white/50 hover:text-white ${
              task.tagColor === null ? "bg-white/15" : ""
            }`}
          >
            <Ban className="size-2.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <hr aria-hidden="true" className="my-1.5 border-[var(--jf-border)]" />

      {/* Delete task */}
      <button
        type="button"
        role="menuitem"
        onClick={() => runAndClose(onDelete)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-red-400 transition-colors hover:bg-red-500/15 hover:text-red-300"
      >
        <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
        <span>Delete task</span>
      </button>
    </div>
  );
}
