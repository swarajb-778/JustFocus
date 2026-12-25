"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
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
}

/** Full size of a card, and how big its digits and the colons are compared to it. */
const CARD_SIZES: Record<ClockScale, string> = {
  1: "[--card:6rem] [--digits:0.5] [--colon:0.3125] sm:[--card:8rem] sm:[--digits:0.5625] sm:[--colon:0.375]",
  1.35: "[--card:7rem] [--digits:0.536] [--colon:0.321] sm:[--card:10rem] sm:[--digits:0.6] sm:[--colon:0.375]",
  1.8: "[--card:9rem] [--digits:0.5] [--colon:0.333] sm:[--card:12rem] sm:[--digits:0.625] sm:[--colon:0.375]",
};

/** The most of its row a card may take up, so that phones show the whole clock. */
const SHARE_OF_THREE: Record<ClockScale, string> = {
  1: "21cqi",
  1.35: "24cqi",
  1.8: "27cqi",
};
const SHARE_OF_TWO = "42cqi";

const CARD_SIZE = "min(var(--card), var(--fit))";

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
      className="relative select-none overflow-hidden rounded-2xl shadow-[0_14px_34px_rgba(0,0,0,0.34)]"
      style={{
        width: CARD_SIZE,
        height: CARD_SIZE,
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
        className={`relative z-10 flex h-full w-full items-center justify-center leading-none tabular-nums transition-transform duration-300 motion-reduce:transition-none ${
          flipping ? "[transform:rotateX(-14deg)_scaleY(0.96)]" : ""
        }`}
        style={{
          color: text,
          fontFamily,
          fontSize: `calc(${CARD_SIZE} * var(--digits))`,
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
}: FlipClockDisplayProps) {
  const theme =
    FLIP_CLOCK_THEMES_BY_ID[themeId] ?? FLIP_CLOCK_THEMES_BY_ID.black;

  const fit = showSeconds ? SHARE_OF_THREE[scale] : SHARE_OF_TWO;
  const colonStyle = {
    color: theme.isLight ? theme.text : "var(--jf-stage-fg)",
    fontSize: `calc(${CARD_SIZE} * var(--colon))`,
  };

  return (
    <div
      data-testid="flip-clock-display"
      data-flip-theme={theme.id}
      className={`inline-flex items-center gap-2 sm:gap-3 ${CARD_SIZES[scale]}`}
      style={{ "--fit": fit } as CSSProperties}
    >
      <FlipCardUnit
        value={hours}
        label="hours"
        badge={period}
        cardBg={theme.cardBg}
        cardBottomBg={theme.cardBottomBg}
        text={theme.text}
        divider={theme.divider}
        accent={theme.accent}
        fontFamily={fontConfig?.fontFamily}
        fontWeight={fontConfig?.fontWeight}
      />

      <span
        aria-hidden="true"
        className="font-bold opacity-80"
        style={colonStyle}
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
      />

      {showSeconds && (
        <>
          <span
            aria-hidden="true"
            className="font-bold opacity-80"
            style={colonStyle}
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
          />
        </>
      )}
    </div>
  );
}
