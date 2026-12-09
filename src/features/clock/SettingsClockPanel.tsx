"use client";

import { Check } from "lucide-react";
import { CLOCK_FONTS, CLOCK_SIZE_OPTIONS, getClockFont } from "@/data/fonts";
import { FLIP_CLOCK_THEMES } from "@/data/tallies";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";

const PREVIEW_GRADIENT =
  "radial-gradient(circle at 20% 22%, #6d28d9 0%, #3b0764 42%, transparent 72%), radial-gradient(circle at 82% 86%, #ffb38a 0%, #f97316 32%, #7c3aed 68%, #1a0f33 100%)";

interface ClockSwitchRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

function ClockSwitchRow({
  id,
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: ClockSwitchRowProps) {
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

export function SettingsClockPanel() {
  const effectiveSettings = useEffectiveSettings();
  const setSetting = useSettingsStore((s) => s.setSetting);

  const clock = effectiveSettings.clock;
  const activeFont = getClockFont(clock.clockFont);

  return (
    <div
      data-testid="settings-clock-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      {/* Pane Header */}
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">Clock</h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Customize your clock and greetings.
        </p>
      </header>

      {/* Card 1: Clock Format (12h vs 24h Live Gradient Preview Cards) */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-white">Clock Format</h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Choose between 12-hour or 24-hour clock format.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Clock format"
          className="grid grid-cols-2 gap-4"
        >
          {(
            [
              { id: "12h", sample: "2:24", label: "12-hour Clock" },
              { id: "24h", sample: "14:24", label: "24-hour Clock" },
            ] as const
          ).map((opt) => {
            const active = clock.clockStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`clock-format-${opt.id}`}
                onClick={() => setSetting("clock", "clockStyle", opt.id)}
                className="group flex flex-col items-center gap-2 text-center focus-visible:outline-none"
              >
                <span
                  className={`flex aspect-[16/10] w-full items-center justify-center rounded-xl transition-all ${
                    active
                      ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--jf-bg-card)]"
                      : "ring-1 ring-white/10 group-hover:ring-white/35"
                  }`}
                  style={{ background: PREVIEW_GRADIENT }}
                >
                  <span
                    className="text-2xl text-white drop-shadow-md sm:text-3xl"
                    style={{
                      fontFamily: activeFont.fontFamily,
                      fontWeight: activeFont.fontWeight,
                      letterSpacing: activeFont.letterSpacing,
                      fontVariantNumeric: activeFont.tabularNums
                        ? "tabular-nums"
                        : "normal",
                    }}
                  >
                    {opt.sample}
                  </span>
                </span>
                <span
                  className={`text-xs font-medium ${
                    active ? "text-white" : "text-[var(--jf-fg-muted)]"
                  }`}
                >
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Card 2: Clock & Timer Size (Small | Regular | Huge Live Preview Cards) */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-white">
            Clock &amp; Timer Size
          </h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Applies to your clock and timer.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Clock and timer size"
          className="grid grid-cols-3 gap-3.5"
        >
          {CLOCK_SIZE_OPTIONS.map((opt) => {
            const active = clock.clockScale === opt.scale;
            const previewSizeClass =
              opt.id === "Huge"
                ? "text-2xl sm:text-3xl"
                : opt.id === "Regular"
                  ? "text-lg sm:text-xl"
                  : "text-xs sm:text-sm";

            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`clock-size-${opt.id.toLowerCase()}`}
                onClick={() => setSetting("clock", "clockScale", opt.scale)}
                className="group flex flex-col items-center gap-2 text-center focus-visible:outline-none"
              >
                <span
                  className={`flex aspect-[16/10] w-full items-center justify-center rounded-xl transition-all ${
                    active
                      ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--jf-bg-card)]"
                      : "ring-1 ring-white/10 group-hover:ring-white/35"
                  }`}
                  style={{ background: PREVIEW_GRADIENT }}
                >
                  <span
                    className={`text-white drop-shadow-md ${previewSizeClass}`}
                    style={{
                      fontFamily: activeFont.fontFamily,
                      fontWeight: activeFont.fontWeight,
                      letterSpacing: activeFont.letterSpacing,
                      fontVariantNumeric: activeFont.tabularNums
                        ? "tabular-nums"
                        : "normal",
                    }}
                  >
                    {clock.clockStyle === "24h" ? "14:24" : "2:24"}
                  </span>
                </span>
                <span
                  className={`text-xs font-medium ${
                    active ? "text-white" : "text-[var(--jf-fg-muted)]"
                  }`}
                >
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Card 3: Display Toggles & Conditional 9 Flip Clock Theme Swatches */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="space-y-4">
          <ClockSwitchRow
            id="clock-use-flip"
            label="Use flip clock"
            description="Display the clock with a flip animation."
            checked={clock.useFlip}
            onChange={(checked) => setSetting("clock", "useFlip", checked)}
          />

          {/* Conditional 9 Flip Clock Theme Swatches */}
          {clock.useFlip && (
            <div
              data-testid="flip-clock-themes"
              className="rounded-xl border border-[var(--jf-border)] bg-white/[0.025] p-3.5"
            >
              <div className="mb-3">
                <h4 className="text-xs font-semibold text-white">
                  Flip Clock Theme
                </h4>
                <p className="mt-0.5 text-[11px] text-[var(--jf-fg-muted)]">
                  Choose a color theme for your flip clock.
                </p>
              </div>
              <div
                role="radiogroup"
                aria-label="Flip clock theme"
                className="grid grid-cols-3 gap-2.5 sm:grid-cols-5"
              >
                {FLIP_CLOCK_THEMES.map((theme) => {
                  const active = clock.flipClockTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`flip-theme-${theme.id}`}
                      onClick={() =>
                        setSetting("clock", "flipClockTheme", theme.id)
                      }
                      className={`group flex flex-col items-center gap-1.5 rounded-xl border p-2 transition-all ${
                        active
                          ? "border-white bg-white/10"
                          : "border-[var(--jf-border)] bg-white/[0.02] hover:border-white/30"
                      }`}
                    >
                      <span
                        className="relative flex h-9 w-full items-center justify-center overflow-hidden rounded-lg border border-black/15"
                        style={{ backgroundColor: theme.bg }}
                      >
                        <span
                          className="relative flex h-6 w-7 items-center justify-center overflow-hidden rounded-[5px] text-[11px] font-bold shadow-xs"
                          style={{
                            background: `linear-gradient(180deg, ${theme.cardBg} 0%, ${theme.cardBg} 50%, ${theme.cardBottomBg} 50%, ${theme.cardBottomBg} 100%)`,
                            color: theme.text,
                          }}
                        >
                          24
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 top-1/2 h-[1px]"
                            style={{ backgroundColor: theme.divider }}
                          />
                        </span>
                      </span>
                      <span className="text-[11px] font-medium text-white/90">
                        {theme.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <ClockSwitchRow
            id="clock-show-seconds"
            label="Show clock seconds"
            description="Shows seconds on the clock."
            checked={clock.showSeconds}
            onChange={(checked) => setSetting("clock", "showSeconds", checked)}
          />

          <ClockSwitchRow
            id="clock-dynamic-greetings"
            label="Show dynamic greetings"
            description="Turn off for generic greetings."
            checked={clock.showDynamicGreetings}
            disabled={!clock.showGreetings}
            onChange={(checked) =>
              setSetting("clock", "showDynamicGreetings", checked)
            }
          />

          <ClockSwitchRow
            id="clock-show-greetings"
            label="Show greetings"
            description="Turn off to hide dashboard greetings."
            checked={clock.showGreetings}
            onChange={(checked) =>
              setSetting("clock", "showGreetings", checked)
            }
          />
        </div>
      </section>

      {/* Card 4: Clock & Timer Style — 3-column grid of all 12 Clock Fonts */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-white">
            Clock &amp; Timer Style
          </h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Pick a font style for your clock and focus timer.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Clock and timer font style"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3"
        >
          {CLOCK_FONTS.map((font) => {
            const active = clock.clockFont === font.id;
            return (
              <button
                key={font.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`clock-font-${font.id}`}
                onClick={() => setSetting("clock", "clockFont", font.id)}
                className={`group relative flex flex-col items-center justify-between gap-2 rounded-xl border p-3.5 text-center transition-all ${
                  active
                    ? "border-white bg-white/[0.08] shadow-sm"
                    : "border-[var(--jf-border)] bg-white/[0.02] hover:border-white/30 hover:bg-white/[0.05]"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-2 top-2 inline-flex size-4 items-center justify-center rounded-full bg-[var(--jf-accent)] text-white"
                  >
                    <Check className="size-2.5" />
                  </span>
                )}
                <span
                  className="flex h-11 items-center justify-center text-3xl text-white"
                  style={{
                    fontFamily: font.fontFamily,
                    fontWeight: font.fontWeight,
                    letterSpacing: font.letterSpacing,
                    lineHeight: font.lineHeight,
                    fontVariantNumeric: font.tabularNums
                      ? "tabular-nums"
                      : "normal",
                  }}
                >
                  2:24
                </span>
                <span
                  className={`text-xs font-medium ${
                    active ? "text-white" : "text-[var(--jf-fg-muted)]"
                  }`}
                >
                  {font.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
