"use client";

import { useState } from "react";
import { Volume2 } from "lucide-react";
import type { AlertSoundId, TimerMode, TimerStyle } from "@/types";
import { ALERT_SOUNDS } from "@/data/sounds";
import {
  DYNAMIC_TALLIES,
  FLIP_CLOCK_THEMES,
  STATIC_TALLIES,
} from "@/data/tallies";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { useAppStore } from "@/store/useAppStore";
import {
  previewAlertSound,
  requestNotificationPermission,
} from "@/features/timer/alertPlayer";

interface SwitchRowProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function SwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
}: SwitchRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <div className="flex flex-col gap-0.5 text-left">
        <label
          htmlFor={id}
          className="cursor-pointer text-sm font-medium text-white"
        >
          {label}
        </label>
        {description && (
          <p className="text-xs text-[var(--jf-fg-muted)]">{description}</p>
        )}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          checked ? "bg-[var(--jf-accent)]" : "bg-white/20"
        }`}
      >
        <span
          className={`size-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

interface MinutesInputProps {
  id: string;
  label: string;
  seconds: number;
  onChangeSeconds: (nextSec: number) => void;
  disabled?: boolean;
}

function MinutesInput({
  id,
  label,
  seconds,
  onChangeSeconds,
  disabled = false,
}: MinutesInputProps) {
  const minutes = Math.max(1, Math.round(seconds / 60));

  return (
    <div className="flex flex-col gap-1.5 text-left">
      <label htmlFor={id} className="text-xs font-medium text-white/85">
        {label}
      </label>
      <div className="flex items-center rounded-xl border border-white/12 bg-white/[0.04] px-3 py-2 focus-within:border-[var(--jf-accent)]">
        <input
          id={id}
          type="number"
          min={1}
          max={240}
          disabled={disabled}
          value={minutes}
          onChange={(e) => {
            const parsed = Number.parseInt(e.target.value, 10);
            if (!Number.isNaN(parsed)) {
              const clamped = Math.max(1, Math.min(240, parsed));
              onChangeSeconds(clamped * 60);
            }
          }}
          className="w-14 bg-transparent text-sm font-semibold tabular-nums text-white outline-none disabled:opacity-50"
        />
        <span className="ml-auto text-xs text-[var(--jf-fg-subtle)]">mins</span>
      </div>
    </div>
  );
}

const TIMER_MODE_OPTIONS: ReadonlyArray<{
  value: Exclude<TimerMode, "task">;
  label: string;
  helper: string;
}> = [
  {
    value: "pomodoro",
    label: "Pomodoro",
    helper: "Classic 4-session focus blocks with short and long breaks.",
  },
  {
    value: "countdown",
    label: "Countdown",
    helper: "Single customizable countdown block.",
  },
  {
    value: "stopwatch",
    label: "Stopwatch (Count-Up)",
    helper: "Track open-ended deep work sessions with lap markers.",
  },
  {
    value: "animedoro",
    label: "Animedoro",
    helper: "Extended focus blocks paired with an episode Watch break.",
  },
  {
    value: "fiftytwo",
    label: "52/17",
    helper: "Fixed 52-minute deep work followed by a 17-minute recharge.",
  },
];

const TIMER_STYLE_CARDS: ReadonlyArray<{
  id: TimerStyle;
  label: string;
}> = [
  { id: "default", label: "Default" },
  { id: "flip", label: "Flip Clock" },
  { id: "bar", label: "Progress Bar" },
  { id: "gauge", label: "Gauge" },
  { id: "dotmatrix", label: "Dot Matrix" },
  { id: "pie", label: "Pie" },
];

function TimerStyleCardPreview({ styleId }: { styleId: TimerStyle }) {
  switch (styleId) {
    case "default":
      return (
        <span className="text-xl font-bold tracking-tight tabular-nums text-white">
          25:00
        </span>
      );
    case "flip":
      return (
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {["25", "00"].map((pair) => (
            <span
              key={pair}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#222332] text-sm font-bold text-white shadow-inner"
            >
              {pair}
              <span className="absolute inset-x-0 top-1/2 h-px bg-black/60" />
            </span>
          ))}
        </div>
      );
    case "bar":
      return (
        <div
          className="flex w-full max-w-[104px] flex-col items-center gap-1.5"
          aria-hidden="true"
        >
          <span className="text-[11px] font-medium tabular-nums text-white/80">
            25:00
          </span>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/18">
            <div className="h-full w-3/5 rounded-full bg-white" />
          </div>
        </div>
      );
    case "gauge":
      return (
        <div className="flex flex-col items-center gap-1" aria-hidden="true">
          <svg viewBox="0 0 36 36" className="size-9 -rotate-90">
            <circle
              cx="18"
              cy="18"
              r="14"
              fill="none"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="4"
            />
            <circle
              cx="18"
              cy="18"
              r="14"
              fill="none"
              stroke="#ffffff"
              strokeWidth="4"
              strokeDasharray="88"
              strokeDashoffset="24"
              strokeLinecap="round"
            />
          </svg>
          <span className="text-[10px] tabular-nums text-white/75">25:00</span>
        </div>
      );
    case "dotmatrix":
      return (
        <div className="flex flex-col items-center gap-1.5" aria-hidden="true">
          <div className="grid grid-cols-6 gap-1">
            {Array.from({ length: 18 }, (_, i) => (
              <span
                key={i}
                className={`size-1.5 rounded-full ${
                  i < 12 ? "bg-white" : "bg-white/22"
                }`}
              />
            ))}
          </div>
          <span className="text-[10px] tabular-nums text-white/75">25:00</span>
        </div>
      );
    case "pie":
      return (
        <div className="flex flex-col items-center gap-1" aria-hidden="true">
          <svg viewBox="0 0 36 36" className="size-9">
            <circle cx="18" cy="18" r="15" fill="rgba(255,255,255,0.16)" />
            <path d="M 18 18 L 18 3 A 15 15 0 1 1 6 27 Z" fill="#ffffff" />
          </svg>
          <span className="text-[10px] tabular-nums text-white/75">25:00</span>
        </div>
      );
  }
}

export interface SettingsTimerPanelProps {
  className?: string;
}

/**
 * Complete `Settings → Focus Timer` panel matching Flocus v2.6
 * (`26-settings-timer-view.png`) with all Free + Plus features unlocked.
 */
export function SettingsTimerPanel({
  className = "",
}: SettingsTimerPanelProps) {
  const effectiveSettings = useEffectiveSettings();
  const timer = effectiveSettings.pomodorotimer;
  const setSetting = useSettingsStore((s) => s.setSetting);
  const updateGroup = useSettingsStore((s) => s.updateGroup);
  const setSettingsTab = useAppStore((s) => s.setSettingsTab);

  const [notifStatus, setNotifStatus] = useState<string | null>(null);

  const selectedDropdownMode: Exclude<TimerMode, "task"> =
    timer.mode === "task" ? "pomodoro" : timer.mode;

  const handleModeChange = (nextMode: Exclude<TimerMode, "task">) => {
    const patch: Partial<typeof timer> = {
      mode: nextMode,
      taskMode: false,
    };
    if (nextMode === "animedoro" && timer.pomodoroDuration === 1500) {
      patch.pomodoroDuration = 40 * 60;
      patch.longBreakDuration = 20 * 60;
    }
    updateGroup("pomodorotimer", patch);
  };

  const handleTimerStyleChange = (nextStyle: TimerStyle) => {
    updateGroup("pomodorotimer", {
      timerStyle: nextStyle,
      useFlip: nextStyle === "flip",
    });
  };

  const handleToggleNotification = async (next: boolean) => {
    if (next) {
      const perm = await requestNotificationPermission();
      if (perm === "denied") {
        setNotifStatus(
          "Browser notifications are blocked in site permissions."
        );
      } else if (perm === "unsupported") {
        setNotifStatus("This browser does not support Web Notifications.");
      } else {
        setNotifStatus(null);
      }
    } else {
      setNotifStatus(null);
    }
    setSetting("pomodorotimer", "showNotification", next);
  };

  const handleAlertSoundSelect = (soundId: AlertSoundId) => {
    updateGroup("pomodorotimer", {
      alertSound: soundId,
      playSound: soundId !== "none",
    });
    if (soundId !== "none") {
      void previewAlertSound(soundId, timer.alertVolume);
    }
  };

  const handleStreakToggle = (next: boolean) => {
    setSetting("pomodorotimer", "showStreaks", next);
    setSetting("stats", "showStreaks", next);
  };

  const volumePercent = Math.round(timer.alertVolume * 100);

  return (
    <div
      className={`flex flex-col gap-6 pb-8 text-left ${className}`}
      data-testid="settings-timer-panel"
    >
      {/* Panel Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Focus Timer
        </h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Timer lengths, style, alerts and tallies.
        </p>
      </div>

      {/* Section 1: Mode, Task ETA & Timer Lengths */}
      <section className="flex flex-col gap-5 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="flex flex-col gap-2">
          <label
            htmlFor="jf-timer-mode-select"
            className="text-sm font-semibold text-white"
          >
            Timer mode
          </label>
          <select
            id="jf-timer-mode-select"
            value={selectedDropdownMode}
            onChange={(e) =>
              handleModeChange(e.target.value as Exclude<TimerMode, "task">)
            }
            className="w-full max-w-xs rounded-xl border border-white/12 bg-[#141522] px-3.5 py-2.5 text-sm font-medium text-white outline-none focus:border-[var(--jf-accent)]"
          >
            {TIMER_MODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#141522]">
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-xs text-[var(--jf-fg-muted)]">
            {
              TIMER_MODE_OPTIONS.find((o) => o.value === selectedDropdownMode)
                ?.helper
            }
          </p>
        </div>

        <SwitchRow
          id="jf-task-eta-mode"
          label="Use Task ETA Mode timer"
          description="Runs your timer according to your active task's estimated duration."
          checked={timer.taskMode}
          onChange={(next) => setSetting("pomodorotimer", "taskMode", next)}
        />

        {/* Context-Sensitive Timer Lengths */}
        <div className="flex flex-col gap-2.5 border-t border-white/6 pt-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Timer Lengths</h3>
            <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
              For Task ETA Mode, adjust task durations directly in the tasks list.
            </p>
          </div>

          {selectedDropdownMode === "pomodoro" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <MinutesInput
                id="jf-len-focus"
                label="Focus"
                seconds={timer.pomodoroDuration}
                onChangeSeconds={(sec) =>
                  setSetting("pomodorotimer", "pomodoroDuration", sec)
                }
              />
              <MinutesInput
                id="jf-len-short-break"
                label="Short Break"
                seconds={timer.shortBreakDuration}
                onChangeSeconds={(sec) =>
                  setSetting("pomodorotimer", "shortBreakDuration", sec)
                }
              />
              <MinutesInput
                id="jf-len-long-break"
                label="Long Break"
                seconds={timer.longBreakDuration}
                onChangeSeconds={(sec) =>
                  setSetting("pomodorotimer", "longBreakDuration", sec)
                }
              />
            </div>
          )}

          {selectedDropdownMode === "countdown" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <MinutesInput
                id="jf-len-countdown"
                label="Countdown"
                seconds={timer.countdownDuration}
                onChangeSeconds={(sec) =>
                  setSetting("pomodorotimer", "countdownDuration", sec)
                }
              />
            </div>
          )}

          {selectedDropdownMode === "animedoro" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <MinutesInput
                id="jf-len-animedoro-focus"
                label="Focus"
                seconds={timer.pomodoroDuration}
                onChangeSeconds={(sec) =>
                  setSetting("pomodorotimer", "pomodoroDuration", sec)
                }
              />
              <MinutesInput
                id="jf-len-animedoro-watch"
                label="Watch Break"
                seconds={timer.longBreakDuration}
                onChangeSeconds={(sec) =>
                  setSetting("pomodorotimer", "longBreakDuration", sec)
                }
              />
            </div>
          )}

          {selectedDropdownMode === "fiftytwo" && (
            <div className="grid grid-cols-2 gap-3 sm:max-w-xs">
              <MinutesInput
                id="jf-len-52"
                label="Focus (fixed)"
                seconds={52 * 60}
                onChangeSeconds={() => {}}
                disabled
              />
              <MinutesInput
                id="jf-len-17"
                label="Break (fixed)"
                seconds={17 * 60}
                onChangeSeconds={() => {}}
                disabled
              />
            </div>
          )}

          {selectedDropdownMode === "stopwatch" && (
            <p className="rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5 text-xs text-[var(--jf-fg-muted)]">
              Stopwatch counts up freely with lap tracking and logs elapsed focus
              time automatically.
            </p>
          )}
        </div>
      </section>

      {/* Section 2: Custom Font Link, Timer Style (3x2), Flip Clock Themes, Progress */}
      <section className="flex flex-col gap-5 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div>
          <h3 className="text-sm font-semibold text-white">Custom Timer Font</h3>
          <p className="mt-1 text-xs text-[var(--jf-fg-muted)]">
            Go to{" "}
            <button
              type="button"
              onClick={() => setSettingsTab("clock")}
              className="font-medium text-white underline decoration-white/40 underline-offset-2 hover:text-[#c4a7ff]"
            >
              Clock settings
            </button>{" "}
            to customize your timer and clock font &amp; size.
          </p>
        </div>

        {/* 3x2 Visual Timer Style Cards */}
        <div className="flex flex-col gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Timer Style</h3>
            <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
              Choose how the time remaining is displayed.
            </p>
          </div>

          <div
            className="grid grid-cols-2 gap-3 sm:grid-cols-3"
            role="radiogroup"
            aria-label="Timer Style"
          >
            {TIMER_STYLE_CARDS.map((card) => {
              const selected = timer.timerStyle === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`settings-timer-style-${card.id}`}
                  onClick={() => handleTimerStyleChange(card.id)}
                  className="group flex flex-col items-center gap-2 text-center"
                >
                  <div
                    className={`flex h-24 w-full items-center justify-center rounded-2xl border px-3 transition-all ${
                      selected
                        ? "border-white bg-[#171825] shadow-[0_0_0_1px_rgba(255,255,255,0.65)]"
                        : "border-white/10 bg-[#141520] hover:border-white/25 hover:bg-[#191a28]"
                    }`}
                  >
                    <TimerStyleCardPreview styleId={card.id} />
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      selected ? "text-white" : "text-[var(--jf-fg-muted)]"
                    }`}
                  >
                    {card.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Show timer numbers */}
        <SwitchRow
          id="jf-show-numeric-timer"
          label="Show timer numbers"
          description="Display numeric readout alongside Progress Bar, Gauge, Dot Matrix, and Pie styles."
          checked={timer.showNumericTimer}
          onChange={(next) =>
            setSetting("pomodorotimer", "showNumericTimer", next)
          }
        />

        {/* 9 Flip Clock Theme Swatches */}
        <div className="flex flex-col gap-2.5 border-t border-white/6 pt-4">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Flip Clock Theme
            </h3>
            <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
              Choose the split-card palette used when Flip Clock style is active.
            </p>
          </div>

          <div
            className="grid grid-cols-3 gap-2 sm:grid-cols-5"
            role="radiogroup"
            aria-label="Flip Clock Theme"
          >
            {FLIP_CLOCK_THEMES.map((theme) => {
              const selected = timer.flipTimerTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`settings-flip-theme-${theme.id}`}
                  onClick={() =>
                    setSetting("pomodorotimer", "flipTimerTheme", theme.id)
                  }
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all ${
                    selected
                      ? "border-[var(--jf-accent)] bg-[#7432ff]/18 text-white"
                      : "border-white/10 bg-white/[0.03] text-[var(--jf-fg-muted)] hover:border-white/25 hover:text-white"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="relative inline-flex size-6 shrink-0 flex-col overflow-hidden rounded-md border border-black/15"
                    style={{ backgroundColor: theme.cardBg }}
                  >
                    <span
                      className="h-1/2 w-full"
                      style={{ backgroundColor: theme.cardBg }}
                    />
                    <span
                      className="h-px w-full"
                      style={{ backgroundColor: theme.divider }}
                    />
                    <span
                      className="h-1/2 w-full"
                      style={{ backgroundColor: theme.cardBottomBg }}
                    />
                  </span>
                  <span className="truncate text-xs font-medium">
                    {theme.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <SwitchRow
          id="jf-show-progress-bar"
          label="Show timer progress bar"
          description="Show a subtle progress line underneath your active timer."
          checked={timer.showProgress}
          onChange={(next) => setSetting("pomodorotimer", "showProgress", next)}
        />
      </section>

      {/* Section 3: Behavior & Integrations */}
      <section className="flex flex-col gap-2 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <h3 className="mb-1 text-sm font-semibold text-white">
          Timer Behavior
        </h3>

        <SwitchRow
          id="jf-show-notification"
          label="Show notification"
          description="Send a browser desktop notification when a focus or break block ends."
          checked={timer.showNotification}
          onChange={(next) => void handleToggleNotification(next)}
        />
        {notifStatus && (
          <p className="text-xs text-amber-300">{notifStatus}</p>
        )}

        <SwitchRow
          id="jf-continuous-timer"
          label="Auto start timer on segment end"
          description="Automatically start the next focus or break segment without pausing."
          checked={timer.continuousTimer}
          onChange={(next) =>
            setSetting("pomodorotimer", "continuousTimer", next)
          }
        />

        <SwitchRow
          id="jf-celebrate-timers"
          label="Celebrate finished timers"
          description="Launch a confetti burst and Today's Focus Total toast when you complete a focus block."
          checked={timer.celebrate}
          onChange={(next) => setSetting("pomodorotimer", "celebrate", next)}
        />

        <SwitchRow
          id="jf-show-streaks"
          label="Show in-dashboard streak counter"
          description="Display your daily focus streak badge on the dashboard."
          checked={timer.showStreaks}
          onChange={handleStreakToggle}
        />

        <SwitchRow
          id="jf-show-pip-task"
          label="Show task in picture-in-picture"
          description="Include your current active task inside the floating mini timer."
          checked={timer.showPipTask}
          onChange={(next) => setSetting("pomodorotimer", "showPipTask", next)}
        />
      </section>

      {/* Section 4: 12 Previewable Alert Sounds + Alert Volume */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Alert Sound</h3>
            <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
              Click any chime to select and preview it instantly.
            </p>
          </div>
          <button
            type="button"
            disabled={timer.alertSound === "none"}
            onClick={() =>
              void previewAlertSound(timer.alertSound, timer.alertVolume)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/12 disabled:opacity-45"
          >
            <Volume2 className="size-3.5" />
            Preview
          </button>
        </div>

        <div
          className="grid grid-cols-2 gap-2 sm:grid-cols-3"
          role="radiogroup"
          aria-label="Alert Sound"
        >
          {ALERT_SOUNDS.map((sound) => {
            const selected = timer.alertSound === sound.id;
            return (
              <button
                key={sound.id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`settings-alert-${sound.id}`}
                onClick={() => handleAlertSoundSelect(sound.id)}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                  selected
                    ? "border-[var(--jf-accent)] bg-[#7432ff]/20 text-white"
                    : "border-white/8 bg-white/[0.03] text-[var(--jf-fg-muted)] hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <span className="text-base leading-none" aria-hidden="true">
                  {sound.emoji}
                </span>
                <span className="truncate text-xs font-medium">
                  {sound.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Alert Volume Slider */}
        <div className="flex flex-col gap-2 border-t border-white/6 pt-4">
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="jf-alert-volume"
              className="font-semibold text-white"
            >
              Alert Volume
            </label>
            <span className="font-medium tabular-nums text-[var(--jf-fg-muted)]">
              {volumePercent}%
            </span>
          </div>
          <input
            id="jf-alert-volume"
            type="range"
            min={0}
            max={100}
            step={1}
            value={volumePercent}
            onChange={(e) => {
              const nextVol = Number(e.target.value) / 100;
              setSetting("pomodorotimer", "alertVolume", nextVol);
            }}
            onMouseUp={() => {
              if (timer.alertSound !== "none") {
                void previewAlertSound(timer.alertSound, timer.alertVolume);
              }
            }}
            className="w-full cursor-pointer accent-[var(--jf-accent)]"
          />
        </div>
      </section>

      {/* Section 5: Timer Tallies (9 Static + 15 Dynamic Story Cards) */}
      <section className="flex flex-col gap-5 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div>
          <h3 className="text-sm font-semibold text-white">Timer Tallies</h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Track your 4-part Pomodoro cycle with classic symbols or evolving
            4-stage stories.
          </p>
        </div>

        {/* Static Tallies (9) */}
        <div className="flex flex-col gap-2.5">
          <h4 className="text-xs font-semibold tracking-wider text-[var(--jf-fg-subtle)] uppercase">
            Static ({STATIC_TALLIES.length})
          </h4>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            role="radiogroup"
            aria-label="Static timer tallies"
          >
            {STATIC_TALLIES.map((tally) => {
              const selected = timer.pomodoroIndicators === tally.id;
              return (
                <button
                  key={tally.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`settings-tally-${tally.id}`}
                  onClick={() =>
                    setSetting("pomodorotimer", "pomodoroIndicators", tally.id)
                  }
                  className={`flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all ${
                    selected
                      ? "border-[var(--jf-accent)] bg-[#7432ff]/20 text-white"
                      : "border-white/8 bg-white/[0.03] text-[var(--jf-fg-muted)] hover:border-white/20 hover:text-white"
                  }`}
                >
                  <span className="text-sm tracking-widest" aria-hidden="true">
                    {tally.preview}
                  </span>
                  <span className="text-xs font-medium">{tally.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Dynamic Story Tallies (15) */}
        <div className="flex flex-col gap-2.5 border-t border-white/6 pt-4">
          <h4 className="text-xs font-semibold tracking-wider text-[var(--jf-fg-subtle)] uppercase">
            Dynamic Stories ({DYNAMIC_TALLIES.length})
          </h4>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            role="radiogroup"
            aria-label="Dynamic story timer tallies"
          >
            {DYNAMIC_TALLIES.map((tally) => {
              const selected = timer.pomodoroIndicators === tally.id;
              return (
                <button
                  key={tally.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`settings-tally-${tally.id}`}
                  onClick={() =>
                    setSetting("pomodorotimer", "pomodoroIndicators", tally.id)
                  }
                  className={`flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition-all ${
                    selected
                      ? "border-[var(--jf-accent)] bg-[#7432ff]/20 text-white"
                      : "border-white/8 bg-white/[0.03] text-[var(--jf-fg-muted)] hover:border-white/20 hover:text-white"
                  }`}
                >
                  <span className="text-sm tracking-wide" aria-hidden="true">
                    {tally.preview}
                  </span>
                  <span className="text-xs font-medium">{tally.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
