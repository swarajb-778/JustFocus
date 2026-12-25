"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { getQuotesByCategory, type QuoteCategoryFilter } from "@/data/quotes";
import { useAppStore } from "@/store/useAppStore";
import { useEffectiveSettings } from "@/store/useSettingsStore";

export type QuotePlacement = "home" | "focus";

interface QuoteRotationState {
  indices: Record<QuotePlacement, number>;
  lastCategory: QuoteCategoryFilter;
  advance: (placement: QuotePlacement, poolSize: number) => void;
  syncCategory: (category: QuoteCategoryFilter) => void;
  reset: () => void;
}

/**
 * Keeps Home and Focus on independent quote rotations so switching dashboard
 * modes shows a distinct, persistent quote for each mode.
 */
export const useQuoteRotationStore = create<QuoteRotationState>()((set) => ({
  indices: {
    home: 0,
    focus: 7,
  },
  lastCategory: "All",

  advance: (placement, poolSize) =>
    set((state) => {
      if (poolSize <= 1) return state;
      const nextIdx = (state.indices[placement] + 1) % poolSize;
      return {
        indices: {
          ...state.indices,
          [placement]: nextIdx,
        },
      };
    }),

  syncCategory: (category) =>
    set((state) => {
      if (state.lastCategory === category) return state;
      return {
        lastCategory: category,
        indices: {
          home: 0,
          focus: 7,
        },
      };
    }),

  reset: () =>
    set({
      indices: { home: 0, focus: 7 },
      lastCategory: "All",
    }),
}));

export interface QuoteDisplayProps {
  /** Override mode placement; defaults to active dashboardMode (`home` | `focus`). */
  placement?: QuotePlacement;
  className?: string;
}

export function getQuoteFontFamily(font: string): string {
  if (font === "sans") {
    return "var(--font-ui, var(--font-plus-jakarta-sans), system-ui, sans-serif)";
  }
  return 'var(--font-playfair-display, "Playfair Display"), Georgia, serif';
}

export function QuoteDisplay({ placement, className = "" }: QuoteDisplayProps) {
  const dashboardMode = useAppStore((s) => s.dashboardMode);
  const effectiveSettings = useEffectiveSettings();

  const resolvedPlacement: QuotePlacement | null =
    placement ??
    (dashboardMode === "home" || dashboardMode === "focus"
      ? dashboardMode
      : null);

  const quotesSettings = effectiveSettings.quotes;
  const indices = useQuoteRotationStore((s) => s.indices);
  const advance = useQuoteRotationStore((s) => s.advance);
  const syncCategory = useQuoteRotationStore((s) => s.syncCategory);

  const [isTransitioning, setIsTransitioning] = useState(false);
  const transitionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    syncCategory(quotesSettings.tags);
  }, [quotesSettings.tags, syncCategory]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, []);

  const pool = useMemo(
    () => getQuotesByCategory(quotesSettings.tags),
    [quotesSettings.tags]
  );

  if (!resolvedPlacement) {
    return null;
  }

  const isVisible =
    resolvedPlacement === "home"
      ? quotesSettings.quoteShowHome
      : quotesSettings.quoteShowFocus;

  if (!isVisible || pool.length === 0) {
    return null;
  }

  const activeIndex = indices[resolvedPlacement] % pool.length;
  const currentQuote = pool[activeIndex] ?? pool[0]!;
  const isSerif = quotesSettings.font !== "sans";

  const handleCycle = () => {
    setIsTransitioning(true);
    advance(resolvedPlacement, pool.length);
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      transitionTimerRef.current = null;
      setIsTransitioning(false);
    }, 140);
  };

  return (
    <button
      type="button"
      data-testid={`quote-display-${resolvedPlacement}`}
      data-quote-id={currentQuote.id}
      data-quote-category={currentQuote.category}
      data-quote-font={isSerif ? "serif" : "sans"}
      aria-label={`Motivational quote: ${currentQuote.text}. Click for next quote.`}
      title="Click for next quote"
      onClick={handleCycle}
      className={`group min-w-0 max-w-[300px] cursor-pointer rounded-xl px-2 py-1 text-right transition-opacity duration-200 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jf-accent)] sm:max-w-[340px] ${
        isTransitioning ? "opacity-55" : "opacity-92"
      } ${className}`}
      style={{
        color: "var(--jf-stage-fg)",
        textShadow: "var(--jf-stage-text-shadow)",
      }}
    >
      <span
        className={`block text-xs leading-relaxed sm:text-[15px] ${
          isSerif ? "font-medium italic" : "font-medium not-italic tracking-tight"
        }`}
        style={{
          fontFamily: getQuoteFontFamily(quotesSettings.font),
        }}
      >
        &ldquo;{currentQuote.text}&rdquo;
      </span>
      {currentQuote.author && (
        <span className="mt-0.5 block text-xs opacity-70">
          — {currentQuote.author}
        </span>
      )}
    </button>
  );
}
