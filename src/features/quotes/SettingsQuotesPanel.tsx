"use client";

import { useMemo } from "react";
import {
  QUOTE_CATEGORIES,
  getQuotesByCategory,
  type QuoteCategoryFilter,
} from "@/data/quotes";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { getQuoteFontFamily } from "./QuoteDisplay";

interface QuoteSwitchRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function QuoteSwitchRow({
  id,
  label,
  description,
  checked,
  onChange,
}: QuoteSwitchRowProps) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3.5">
      <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center">
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={checked}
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

const CATEGORY_LABELS: Readonly<Record<QuoteCategoryFilter, string>> = {
  All: "All Quotes",
  Motivational: "Motivational",
  Inspirational: "Inspirational",
  "Self Care": "Self Care",
  Gratitude: "Gratitude",
};

export function SettingsQuotesPanel() {
  const effectiveSettings = useEffectiveSettings();
  const setSetting = useSettingsStore((s) => s.setSetting);

  const quotes = effectiveSettings.quotes;
  const isSerif = quotes.font !== "sans";

  const previewQuote = useMemo(() => {
    const list = getQuotesByCategory(quotes.tags);
    return list[0] ?? null;
  }, [quotes.tags]);

  return (
    <div
      data-testid="settings-quotes-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      {/* Pane Header */}
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">Quotes</h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Choose which quotes show on your dashboard.
        </p>
      </header>

      {/* Card 1: Category & Font Style */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="space-y-5">
          {/* Category Dropdown */}
          <div>
            <label
              htmlFor="quotes-category-select"
              className="block text-sm font-semibold text-white"
            >
              Select category
            </label>
            <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
              Filter quotes by mood and focus theme.
            </p>
            <select
              id="quotes-category-select"
              data-testid="quotes-category-select"
              value={quotes.tags}
              onChange={(e) =>
                setSetting(
                  "quotes",
                  "tags",
                  e.target.value as QuoteCategoryFilter
                )
              }
              className="mt-3 w-full max-w-xs rounded-lg border border-[var(--jf-border-hover)] bg-[var(--jf-bg-card-elevated)] px-3 py-2 text-sm font-medium text-white transition-colors hover:border-white/30 focus:border-[var(--jf-accent)] focus:outline-none"
            >
              {QUOTE_CATEGORIES.map((category) => (
                <option
                  key={category}
                  value={category}
                  className="bg-[#141426] text-white"
                >
                  {CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
          </div>

          {/* Quote Font Style Toggle (Serif / Sans) */}
          <div className="border-t border-[var(--jf-border)] pt-4">
            <div className="mb-3">
              <h3 className="text-sm font-semibold text-white">
                Quote font style
              </h3>
              <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
                Switch between classic serif and clean sans-serif typography.
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Quote font style"
              className="inline-flex rounded-[11px] bg-white/[0.06] p-[3px]"
            >
              <button
                type="button"
                role="radio"
                aria-checked={isSerif}
                data-testid="quotes-font-serif"
                onClick={() => setSetting("quotes", "font", "serif")}
                className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
                  isSerif
                    ? "bg-[var(--jf-accent)] text-white shadow-sm"
                    : "text-[var(--jf-fg-muted)] hover:text-white"
                }`}
                style={{ fontFamily: getQuoteFontFamily("serif") }}
              >
                Serif
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!isSerif}
                data-testid="quotes-font-sans"
                onClick={() => setSetting("quotes", "font", "sans")}
                className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
                  !isSerif
                    ? "bg-[var(--jf-accent)] text-white shadow-sm"
                    : "text-[var(--jf-fg-muted)] hover:text-white"
                }`}
                style={{ fontFamily: getQuoteFontFamily("sans") }}
              >
                Sans
              </button>
            </div>

            {/* Live Preview */}
            {previewQuote && (
              <div
                data-testid="quotes-preview"
                className="mt-4 rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-4 py-3 text-right"
              >
                <p
                  className={`text-sm leading-relaxed text-white/90 ${
                    isSerif ? "italic" : "not-italic"
                  }`}
                  style={{ fontFamily: getQuoteFontFamily(quotes.font) }}
                >
                  &ldquo;{previewQuote.text}&rdquo;
                </p>
                <p className="mt-1 text-[11px] text-[var(--jf-fg-subtle)]">
                  {previewQuote.category} preview
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Card 2: Visibility Switches */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-white">Display</h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Choose where quotes appear on your workspace.
          </p>
        </div>

        <div className="space-y-4">
          <QuoteSwitchRow
            id="quotes-show-focus"
            label="Show quotes in Focus Mode"
            description="Display a rotating quote in the top-right corner of Focus mode."
            checked={quotes.quoteShowFocus}
            onChange={(checked) =>
              setSetting("quotes", "quoteShowFocus", checked)
            }
          />

          <QuoteSwitchRow
            id="quotes-show-home"
            label="Show quotes in Home"
            description="Display a rotating quote in the top-right corner of Home."
            checked={quotes.quoteShowHome}
            onChange={(checked) =>
              setSetting("quotes", "quoteShowHome", checked)
            }
          />
        </div>
      </section>
    </div>
  );
}
