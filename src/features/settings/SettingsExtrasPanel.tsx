"use client";

import { Shuffle } from "lucide-react";
import type { RandomThemeScope, SettingsTabId } from "@/types";
import { THEME_CATEGORIES } from "@/data/themes";
import { useAppStore } from "@/store/useAppStore";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { toggleClearModePreference } from "@/features/clear-mode";
import {
  getModeRawThemeId,
  pickSessionRandomTheme,
  resetRandomThemeSessionCache,
} from "@/features/themes";

const DEFAULT_TAB_OPTIONS: ReadonlyArray<{
  value: "none" | SettingsTabId;
  label: string;
}> = [
  { value: "none", label: "Last opened tab" },
  { value: "themes", label: "Themes" },
  { value: "clock", label: "Clock" },
  { value: "timer", label: "Focus Timer" },
  { value: "tasks", label: "Tasks" },
  { value: "stats", label: "Stats" },
  { value: "quotes", label: "Quotes" },
  { value: "extras", label: "Extras" },
  { value: "rooms", label: "Rooms" },
  { value: "share", label: "Share" },
  { value: "account", label: "Account" },
  { value: "support", label: "Support" },
  { value: "whats-new", label: "What's New" },
  { value: "getting-started", label: "Getting Started" },
];

interface ExtrasSwitchRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  badge?: React.ReactNode;
  onChange: (checked: boolean) => void;
}

function ExtrasSwitchRow({
  id,
  label,
  description,
  checked,
  badge,
  onChange,
}: ExtrasSwitchRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <div className="min-w-0 flex-1 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor={id}
            className="cursor-pointer text-sm font-medium text-white"
          >
            {label}
          </label>
          {badge}
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
          {description}
        </p>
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

export function SettingsExtrasPanel() {
  const effectiveSettings = useEffectiveSettings();
  const extras = effectiveSettings.extras;
  const setSetting = useSettingsStore((s) => s.setSetting);
  const setModeTheme = useSettingsStore((s) => s.setModeTheme);

  const dashboardMode = useAppStore((s) => s.dashboardMode);
  const wakeLockActive = useAppStore((s) => s.wakeLockActive);
  const wakeLockSupported = useAppStore((s) => s.wakeLockSupported);
  const completeChecklistItem = useAppStore((s) => s.completeChecklistItem);
  const pushToast = useAppStore((s) => s.pushToast);

  const handleRandomizeNow = () => {
    const scope: Exclude<RandomThemeScope, "disabled"> =
      extras.randomTheme === "disabled" ? "all" : extras.randomTheme;
    const currentId = getModeRawThemeId(dashboardMode, effectiveSettings);
    resetRandomThemeSessionCache();
    const picked = pickSessionRandomTheme(dashboardMode, scope, {
      excludeId: currentId,
      forceRepick: true,
    });
    setModeTheme(dashboardMode, picked.id);
    completeChecklistItem("theme");
    pushToast(`Applied theme: ${picked.name}`, { tone: "success" });
  };

  const wakeBadge = !wakeLockSupported && extras.wakeLock ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--jf-fg-muted)]">
      Unsupported
    </span>
  ) : wakeLockActive ? (
    <span
      data-testid="wakelock-status-badge"
      className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
    >
      <span className="size-1.5 rounded-full bg-emerald-400" />
      Active
    </span>
  ) : (
    <span
      data-testid="wakelock-status-badge"
      className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--jf-fg-muted)]"
    >
      <span className="size-1.5 rounded-full bg-white/35" />
      Inactive
    </span>
  );

  return (
    <div
      data-testid="settings-extras-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">Extras</h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Personalization, Clear Mode, screen wake lock, and theme randomization.
        </p>
      </header>

      {/* Personalization Card */}
      <section className="space-y-4 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div>
          <label
            htmlFor="jf-extras-dashboard-name"
            className="block text-sm font-semibold text-white"
          >
            Dashboard Display Name
          </label>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Shown inside your Home greeting. Leave empty to use the inline prompt.
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <input
              id="jf-extras-dashboard-name"
              type="text"
              maxLength={40}
              value={extras.dashboardName ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                setSetting(
                  "extras",
                  "dashboardName",
                  val.trim().length > 0 ? val : null
                );
              }}
              placeholder="Your name"
              className="min-w-0 flex-1 rounded-xl border border-[var(--jf-border-hover)] bg-white/[0.04] px-3.5 py-2 text-sm text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
            />
            {extras.dashboardName && (
              <button
                type="button"
                onClick={() => setSetting("extras", "dashboardName", null)}
                className="rounded-xl border border-[var(--jf-border)] bg-white/[0.05] px-3 py-2 text-xs font-medium text-[var(--jf-fg-muted)] hover:bg-white/[0.1] hover:text-white"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--jf-border)] pt-4">
          <label
            htmlFor="jf-extras-default-tab"
            className="block text-sm font-semibold text-white"
          >
            Default Settings Shortcut
          </label>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Choose which tab opens first when you click the Settings icon.
          </p>
          <select
            id="jf-extras-default-tab"
            value={extras.defaultTab}
            onChange={(e) =>
              setSetting(
                "extras",
                "defaultTab",
                e.target.value as "none" | SettingsTabId
              )
            }
            className="mt-2.5 w-full max-w-xs rounded-xl border border-[var(--jf-border-hover)] bg-[var(--jf-bg-card-elevated)] px-3 py-2 text-sm text-white focus:border-[var(--jf-accent)] focus:outline-none"
          >
            {DEFAULT_TAB_OPTIONS.map((opt) => (
              <option
                key={opt.value}
                value={opt.value}
                className="bg-[#141426] text-white"
              >
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Focus & Performance Toggles */}
      <section className="space-y-3 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <ExtrasSwitchRow
          id="jf-extras-clear-mode"
          label="Clear mode"
          description="Automatically fades surrounding controls after 3 seconds of inactivity while your Focus timer runs."
          checked={extras.autoClear}
          badge={
            <span className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-[var(--jf-fg-muted)]">
              Shortcut: <kbd className="font-mono font-bold text-white">C</kbd>
            </span>
          }
          onChange={() => {
            toggleClearModePreference({ announce: true });
          }}
        />

        <div className="border-t border-[var(--jf-border)] pt-3">
          <ExtrasSwitchRow
            id="jf-extras-no-animated"
            label="Disable animated themes"
            description="Replaces animated WebGL and scene backgrounds with static fallbacks to save battery and GPU."
            checked={extras.noAnimatedThemes}
            onChange={(checked) =>
              setSetting("extras", "noAnimatedThemes", checked)
            }
          />
        </div>

        <div className="border-t border-[var(--jf-border)] pt-3">
          <ExtrasSwitchRow
            id="jf-extras-wake-lock"
            label="Prevent sleep"
            description="Uses the Screen Wake Lock API to keep your screen awake while JustFocus is visible."
            checked={extras.wakeLock}
            badge={wakeBadge}
            onChange={(checked) => setSetting("extras", "wakeLock", checked)}
          />
        </div>
      </section>

      {/* Theme Randomizer Card */}
      <section className="space-y-3 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div>
          <label
            htmlFor="jf-extras-random-theme"
            className="block text-sm font-semibold text-white"
          >
            Theme Randomizer
          </label>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Pick a fresh theme automatically each session, or shuffle one right now.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            id="jf-extras-random-theme"
            value={extras.randomTheme}
            onChange={(e) => {
              resetRandomThemeSessionCache();
              setSetting(
                "extras",
                "randomTheme",
                e.target.value as RandomThemeScope
              );
            }}
            className="min-w-[200px] flex-1 rounded-xl border border-[var(--jf-border-hover)] bg-[var(--jf-bg-card-elevated)] px-3 py-2 text-sm text-white focus:border-[var(--jf-accent)] focus:outline-none"
          >
            <option value="disabled" className="bg-[#141426] text-white">
              Disabled
            </option>
            <option value="all" className="bg-[#141426] text-white">
              All themes
            </option>
            {THEME_CATEGORIES.map((category) => (
              <option
                key={category.id}
                value={category.id}
                className="bg-[#141426] text-white"
              >
                {category.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleRandomizeNow}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--jf-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)]"
          >
            <Shuffle className="size-3.5" aria-hidden="true" />
            <span>Randomize now</span>
          </button>
        </div>
      </section>
    </div>
  );
}
