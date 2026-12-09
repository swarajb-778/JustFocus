"use client";

import { useEffect, useRef, useState } from "react";
import type { ClockFontConfig, ClockScale, FlipThemeId } from "@/types";
import { FLIP_CLOCK_THEMES_BY_ID } from "@/data/tallies";

export interface FlipClockDisplayProps {
  hours: string;
  minutes: string;
  seconds?: string;
  showSeconds?: boolean;
  period?: "AM" | "PM" | null;
  themeId: FlipThemeId;
  scale: ClockScale;
  fontConfig?: ClockFontConfig;
  compact?: boolean;
}

interface FlipCardUnitProps {
  value: string;
  label: string;
  badge?: string | null;
  cardBg: string;
  cardBottomBg: string;
  text: string;
  divider: string;
  accent: string;
  fontFamily?: string;
  fontWeight?: number;
  sizeClass: string;
  textSizeClass: string;
}

function FlipCardUnit({
  value,
  label,
  badge,
  cardBg,
  cardBottomBg,
  text,
  divider,
  accent,
  fontFamily,
  fontWeight,
  sizeClass,
  textSizeClass,
}: FlipCardUnitProps) {
  const prevRef = useRef(value);
  const [flipping, setFlipping] = useState(false);

  useEffect(() => {
    if (prevRef.current !== value) {
      setFlipping(true);
      prevRef.current = value;
      const timer = window.setTimeout(() => setFlipping(false), 320);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [value]);

  return (
    <div
      data-testid={`flip-card-${label}`}
      aria-label={`${value} ${label}`}
      className={`relative select-none overflow-hidden rounded-2xl shadow-[0_14px_34px_rgba(0,0,0,0.34)] ${sizeClass}`}
      style={{
        backgroundColor: cardBg,
        perspective: "600px",
      }}
    >
      {/* Top half surface */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
        style={{ backgroundColor: cardBg }}
      />

      {/* Bottom half surface (slightly deeper shade for authentic 3D split card depth) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2"
        style={{ backgroundColor: cardBottomBg }}
      />

      {/* AM/PM corner badge on 12h hours card */}
      {badge && (
        <span
          className="pointer-events-none absolute left-2.5 top-2 z-20 text-[10px] font-bold tracking-wider uppercase sm:text-xs"
          style={{ color: accent }}
        >
          {badge}
        </span>
      )}

      {/* Digits */}
      <span
        className={`relative z-10 flex h-full w-full items-center justify-center leading-none tabular-nums transition-transform duration-300 motion-reduce:transition-none ${textSizeClass} ${
          flipping ? "[transform:rotateX(-14deg)_scaleY(0.96)]" : ""
        }`}
        style={{
          color: text,
          fontFamily,
          fontWeight: fontWeight ?? 700,
        }}
      >
        {value}
      </span>

      {/* Center split hinge line */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 z-20 h-[2px] -translate-y-1/2"
        style={{ backgroundColor: divider }}
      />

      {/* Left & right hinge pins */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-1/2 z-20 h-3 w-1 -translate-y-1/2 rounded-r-full opacity-70"
        style={{ backgroundColor: divider }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-1/2 z-20 h-3 w-1 -translate-y-1/2 rounded-l-full opacity-70"
        style={{ backgroundColor: divider }}
      />
    </div>
  );
}

export function FlipClockDisplay({
  hours,
  minutes,
  seconds = "00",
  showSeconds = false,
  period = null,
  themeId,
  scale,
  fontConfig,
  compact = false,
}: FlipClockDisplayProps) {
  const theme =
    FLIP_CLOCK_THEMES_BY_ID[themeId] ?? FLIP_CLOCK_THEMES_BY_ID.black;

  const sizeClass = compact
    ? "h-12 w-14 rounded-lg"
    : scale === 1.8
      ? "h-36 w-36 sm:h-48 sm:w-48"
      : scale === 1.35
        ? "h-28 w-28 sm:h-40 sm:w-40"
        : "h-24 w-24 sm:h-32 sm:w-32";

  const textSizeClass = compact
    ? "text-2xl"
    : scale === 1.8
      ? "text-7xl sm:text-[7.5rem]"
      : scale === 1.35
        ? "text-6xl sm:text-8xl"
        : "text-5xl sm:text-7xl";

  const separatorClass = compact
    ? "text-xl"
    : scale === 1.8
      ? "text-5xl sm:text-7xl"
      : scale === 1.35
        ? "text-4xl sm:text-6xl"
        : "text-3xl sm:text-5xl";

  return (
    <div
      data-testid="flip-clock-display"
      data-flip-theme={theme.id}
      className="inline-flex items-center gap-2 sm:gap-3"
    >
      <FlipCardUnit
        value={hours}
        label="hours"
        badge={compact ? null : period}
        cardBg={theme.cardBg}
        cardBottomBg={theme.cardBottomBg}
        text={theme.text}
        divider={theme.divider}
        accent={theme.accent}
        fontFamily={fontConfig?.fontFamily}
        fontWeight={fontConfig?.fontWeight}
        sizeClass={sizeClass}
        textSizeClass={textSizeClass}
      />

      <span
        aria-hidden="true"
        className={`font-bold opacity-80 ${separatorClass}`}
        style={{ color: theme.isLight ? theme.text : "var(--jf-stage-fg)" }}
      >
        :
      </span>

      <FlipCardUnit
        value={minutes}
        label="minutes"
        cardBg={theme.cardBg}
        cardBottomBg={theme.cardBottomBg}
        text={theme.text}
        divider={theme.divider}
        accent={theme.accent}
        fontFamily={fontConfig?.fontFamily}
        fontWeight={fontConfig?.fontWeight}
        sizeClass={sizeClass}
        textSizeClass={textSizeClass}
      />

      {showSeconds && (
        <>
          <span
            aria-hidden="true"
            className={`font-bold opacity-80 ${separatorClass}`}
            style={{ color: theme.isLight ? theme.text : "var(--jf-stage-fg)" }}
          >
            :
          </span>

          <FlipCardUnit
            value={seconds}
            label="seconds"
            cardBg={theme.cardBg}
            cardBottomBg={theme.cardBottomBg}
            text={theme.text}
            divider={theme.divider}
            accent={theme.accent}
            fontFamily={fontConfig?.fontFamily}
            fontWeight={fontConfig?.fontWeight}
            sizeClass={sizeClass}
            textSizeClass={textSizeClass}
          />
        </>
      )}
    </div>
  );
}
