"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  Loader2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { useTasksCloudSync, useTasksStore } from "./useTasksStore";
import {
  formatFullSyncStamp,
  formatRelativeSyncTime,
} from "./taskSelectors";

const BREAK_LENGTH_OPTIONS = [
  { seconds: 300, label: "5 min break" },
  { seconds: 600, label: "10 min break" },
  { seconds: 900, label: "15 min break" },
  { seconds: 1200, label: "20 min break" },
] as const;

interface SettingsSwitchRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

function SettingsSwitchRow({
  id,
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: SettingsSwitchRowProps) {
  return (
    <label
      htmlFor={id}
      className={`flex items-start gap-3.5 ${
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
      }`}
    >
      <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center">
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="h-6 w-11 rounded-full bg-white/18 transition-colors peer-checked:bg-[var(--jf-accent)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--jf-accent)]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5"
        />
      </span>
      <span className="flex flex-col">
        <span className="text-sm font-medium leading-snug text-white">
          {label}
        </span>
        <span className="mt-0.5 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
          {description}
        </span>
      </span>
    </label>
  );
}

export function SettingsTasksPanel() {
  useTasksCloudSync();

  const dialogTitleId = useId();
  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const auth = useAppStore((s) => s.auth);
  const setSettingsTab = useAppStore((s) => s.setSettingsTab);
  const effectiveSettings = useEffectiveSettings();
  const setSetting = useSettingsStore((s) => s.setSetting);

  const tasks = useTasksStore((s) => s.tasks);
  const syncState = useTasksStore((s) => s.syncState);
  const lastSyncedAt = useTasksStore((s) => s.lastSyncedAt);
  const syncTasksNow = useTasksStore((s) => s.syncTasksNow);
  const clearAllTasks = useTasksStore((s) => s.clearAllTasks);

  const pomo = effectiveSettings.pomodorotimer;
  const taskCount = tasks.length;
  const isSignedIn = auth.cloudEnabled && auth.status === "authenticated";

  // Refresh relative sync label every 15s
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(interval);
  }, []);

  const openConfirmDialog = () => {
    if (taskCount === 0) return;
    setConfirmOpen(true);
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else {
      dialog.setAttribute("open", "");
    }
  };

  const closeConfirmDialog = () => {
    const dialog = confirmDialogRef.current;
    if (dialog) {
      if (typeof dialog.close === "function" && dialog.open) {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
      dialog.returnValue = "";
    }
    setConfirmOpen(false);
  };

  const handleConfirmClearAll = () => {
    clearAllTasks();
    closeConfirmDialog();
  };

  const handleDialogClose = () => {
    const dialog = confirmDialogRef.current;
    if (dialog) {
      if (dialog.returnValue === "confirm") {
        clearAllTasks();
      }
      dialog.returnValue = "";
    }
    setConfirmOpen(false);
  };

  return (
    <div
      data-testid="settings-tasks-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      {/* Pane header */}
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">Tasks</h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Your task list, breaks and sync.
        </p>
      </header>

      {/* Display Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-white">Display</h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Choose what your task list shows.
          </p>
        </div>

        <div className="space-y-4">
          <SettingsSwitchRow
            id="tasks-show-current"
            label="Show current task above the timer"
            description="Shows the top task from your list. Turn off to hide it."
            checked={!pomo.hideTasks}
            onChange={(checked) =>
              setSetting("pomodorotimer", "hideTasks", !checked)
            }
          />

          <SettingsSwitchRow
            id="tasks-pin-list"
            label="Pin task list"
            description="Keeps your list open in Focus mode."
            checked={pomo.pinTasks}
            onChange={(checked) =>
              setSetting("pomodorotimer", "pinTasks", checked)
            }
          />

          <SettingsSwitchRow
            id="tasks-show-progress"
            label="Show progress bar"
            description="Shows how many tasks are done, at the top of your list."
            checked={pomo.taskProgress}
            onChange={(checked) =>
              setSetting("pomodorotimer", "taskProgress", checked)
            }
          />

          <SettingsSwitchRow
            id="tasks-show-count"
            label="Show task count"
            description="Shows how many tasks are left on the Tasks button."
            checked={pomo.showTaskCount}
            onChange={(checked) =>
              setSetting("pomodorotimer", "showTaskCount", checked)
            }
          />
        </div>

        <p className="mt-5 border-t border-[var(--jf-border)] pt-3.5 text-xs text-[var(--jf-fg-muted)]">
          Task ETA mode is in{" "}
          <button
            type="button"
            onClick={() => setSettingsTab("timer")}
            className="font-medium text-[#a78bfa] underline decoration-[#a78bfa]/50 underline-offset-2 transition-colors hover:text-white"
          >
            Timer settings
          </button>
          .
        </p>
      </section>

      {/* Breaks Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-white">Breaks</h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Short rests between tasks in Task ETA mode.
          </p>
        </div>

        <div className="space-y-4">
          <SettingsSwitchRow
            id="tasks-breaks-enabled"
            label="Breaks between tasks"
            description="Starts a break after you complete a task."
            checked={pomo.taskBreak}
            onChange={(checked) =>
              setSetting("pomodorotimer", "taskBreak", checked)
            }
          />

          <div className="pl-14">
            <select
              aria-label="Break length"
              value={pomo.taskBreakLength}
              disabled={!pomo.taskBreak}
              onChange={(e) =>
                setSetting(
                  "pomodorotimer",
                  "taskBreakLength",
                  Number(e.target.value)
                )
              }
              className="w-44 rounded-lg border border-[var(--jf-border-hover)] bg-[var(--jf-bg-card-elevated)] px-3 py-2 text-xs font-medium text-white transition-colors hover:border-white/30 focus:border-[var(--jf-accent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-45"
            >
              {BREAK_LENGTH_OPTIONS.map((opt) => (
                <option
                  key={opt.seconds}
                  value={opt.seconds}
                  className="bg-[#141426] text-white"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <SettingsSwitchRow
            id="tasks-auto-break"
            label="Auto-start breaks"
            description="Starts breaks automatically."
            checked={pomo.taskAutoBreak}
            disabled={!pomo.taskBreak}
            onChange={(checked) =>
              setSetting("pomodorotimer", "taskAutoBreak", checked)
            }
          />
        </div>
      </section>

      {/* Sync Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-white">Sync</h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Syncs your tasks across your devices.
          </p>
        </div>

        <div
          data-testid="tasks-sync-status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-3.5 py-3"
        >
          {!isSignedIn ? (
            <>
              <div className="flex items-center gap-2.5">
                <CloudOff
                  className="size-4 shrink-0 text-[var(--jf-fg-subtle)]"
                  aria-hidden="true"
                />
                <div>
                  <div className="text-xs font-semibold text-white">
                    Saved on this device
                  </div>
                  <div className="text-[11px] text-[var(--jf-fg-muted)]">
                    {auth.cloudEnabled
                      ? "Sign in to sync your tasks across devices."
                      : "Stored locally in your browser."}
                  </div>
                </div>
              </div>
              {auth.cloudEnabled && (
                <button
                  type="button"
                  onClick={() => setSettingsTab("account")}
                  className="rounded-lg border border-[var(--jf-border-hover)] bg-white/6 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/12"
                >
                  Sign in
                </button>
              )}
            </>
          ) : syncState === "syncing" ? (
            <div className="flex items-center gap-2.5">
              <Loader2
                className="size-4 shrink-0 animate-spin text-[#a78bfa]"
                aria-hidden="true"
              />
              <span className="text-xs font-semibold text-white">Syncing…</span>
            </div>
          ) : syncState === "error" ? (
            <>
              <div className="flex items-center gap-2.5">
                <AlertCircle
                  className="size-4 shrink-0 text-red-400"
                  aria-hidden="true"
                />
                <div>
                  <div className="text-xs font-semibold text-red-300">
                    Couldn&apos;t sync
                  </div>
                  <div className="text-[11px] text-[var(--jf-fg-muted)]">
                    Changes haven&apos;t reached your other devices
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void syncTasksNow()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/35 bg-red-500/15 px-3 py-1.5 text-xs font-medium text-red-200 transition-colors hover:bg-red-500/25"
              >
                <RefreshCw className="size-3" aria-hidden="true" />
                <span>Try again</span>
              </button>
            </>
          ) : (
            <>
              <div
                className="flex items-center gap-2.5"
                title={lastSyncedAt ? formatFullSyncStamp(lastSyncedAt) : undefined}
              >
                <CheckCircle2
                  className="size-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <div className="text-xs">
                  <span className="font-semibold text-white">Synced</span>
                  {lastSyncedAt && (
                    <span className="text-[var(--jf-fg-muted)]">
                      {" "}
                      · {formatRelativeSyncTime(lastSyncedAt, nowMs)}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void syncTasksNow()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--jf-border-hover)] bg-white/6 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/12"
              >
                <RefreshCw className="size-3" aria-hidden="true" />
                <span>Sync now</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Clear All Tasks Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Clear all tasks</h3>
            <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
              Deletes every task.
            </p>
          </div>
          <button
            type="button"
            disabled={taskCount === 0}
            onClick={openConfirmDialog}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/12 px-3.5 py-2 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/22 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>Clear all…</span>
          </button>
        </div>
      </section>

      {/* Native <dialog> Confirmation Modal (Modern Web Guidance compliant) */}
      <dialog
        ref={confirmDialogRef}
        closedby="any"
        aria-labelledby={dialogTitleId}
        onClose={handleDialogClose}
        data-open={confirmOpen ? "true" : "false"}
        className="m-auto w-[min(92vw,400px)] overflow-hidden p-0"
      >
        <div className="p-6">
          <h1
            id={dialogTitleId}
            className="text-base font-semibold text-white"
          >
            {taskCount === 1
              ? "Delete all 1 task?"
              : `Delete all ${taskCount} tasks?`}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
            Every task and subtask across Today and Later will be permanently
            deleted. This action cannot be undone.
          </p>

          <form
            method="dialog"
            onSubmit={(e) => e.preventDefault()}
            className="mt-6 flex items-center justify-end gap-2.5"
          >
            <button
              type="button"
              value="cancel"
              autoFocus
              onClick={closeConfirmDialog}
              className="rounded-lg border border-[var(--jf-border-hover)] bg-white/6 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/12"
            >
              Cancel
            </button>
            <button
              type="button"
              value="confirm"
              onClick={handleConfirmClearAll}
              className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500"
            >
              Delete all tasks
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
