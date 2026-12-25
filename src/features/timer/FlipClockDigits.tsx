"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties } from "react";
import type { ClockScale, FlipThemeId } from "@/types";
import { FLIP_CLOCK_THEMES_BY_ID } from "@/data/tallies";
import styles from "./FlipClockDigits.module.css";

export interface FlipClockDigitsProps {
  /** Digit pairs to render as split cards, e.g. `["25", "00"]` or `["01", "25", "00"]` */
  groups: readonly string[];
  /** Optional AM/PM indicator for Home Clock reuse */
  meridiem?: "AM" | "PM" | null;
  /** One of the 9 curated flip clock palettes (`black`, `white`, `sakura`, ...) */
  themeId?: FlipThemeId;
  /** Numeric font scale multiplier (`1`, `1.35`, `1.8`) */
  scale?: ClockScale | number;
  /** Base visual sizing tier */
  size?: "sm" | "md" | "lg";
  /** Render colon dot separators between cards */
  showSeparator?: boolean;
  className?: string;
  ariaLabel?: string;
}

interface FlipCardProps {
  value: string;
  meridiem?: "AM" | "PM" | null;
}

function FlipCard({ value, meridiem }: FlipCardProps) {
  const prevValueRef = useRef<string>(value);
  const [flipState, setFlipState] = useState<{
    from: string;
    to: string;
    flipKey: number;
    flipping: boolean;
  }>({
    from: value,
    to: value,
    flipKey: 0,
    flipping: false,
  });

  useEffect(() => {
    if (prevValueRef.current === value) return;
    const previous = prevValueRef.current;
    prevValueRef.current = value;

    setFlipState((curr) => ({
      from: previous,
      to: value,
      flipKey: curr.flipKey + 1,
      flipping: true,
    }));

    const timer = window.setTimeout(() => {
      setFlipState((curr) =>
        curr.to === value
          ? { ...curr, from: value, flipping: false }
          : curr
      );
    }, 520);

    return () => window.clearTimeout(timer);
  }, [value]);

  const lowerStaticValue = flipState.flipping ? flipState.from : value;

  return (
    <div className={styles.card} data-flip-card="">
      {/* Static upper half: target digit */}
      <div className={styles.halfTop} aria-hidden="true">
        <span className={styles.digitInner}>{value}</span>
      </div>

      {/* Static lower half: previous digit while folding, then target */}
      <div className={styles.halfBottom} aria-hidden="true">
        <span className={styles.digitInner}>{lowerStaticValue}</span>
      </div>

      {/* 3D Animated Flaps when digit changes */}
      {flipState.flipping && (
        <Fragment key={flipState.flipKey}>
          <div className={styles.flapTop} aria-hidden="true">
            <span className={styles.digitInner}>{flipState.from}</span>
          </div>
          <div className={styles.flapBottom} aria-hidden="true">
            <span className={styles.digitInner}>{flipState.to}</span>
          </div>
        </Fragment>
      )}

      {/* Center horizontal mechanical hinge */}
      <div className={styles.hinge} aria-hidden="true" />

      {meridiem && <span className={styles.meridiem}>{meridiem}</span>}

      {/* Accessible text for assistive technologies */}
      <span className="sr-only">{value}</span>
    </div>
  );
}

const BASE_FONT_PX: Record<"sm" | "md" | "lg", number> = {
  sm: 36,
  md: 72,
  lg: 96,
};

/**
 * Authentic split-card 3D CSS flip clock component supporting all 9
 * `FLIP_CLOCK_THEMES`. Designed to be shared across both Focus Timer and Home Clock.
 */
export function FlipClockDigits({
  groups,
  meridiem = null,
  themeId = "black",
  scale = 1,
  size = "lg",
  showSeparator = false,
  className = "",
  ariaLabel,
}: FlipClockDigitsProps) {
  const palette =
    FLIP_CLOCK_THEMES_BY_ID[themeId] ?? FLIP_CLOCK_THEMES_BY_ID.black;

  const basePx = BASE_FONT_PX[size];
  const clampedScale = Math.max(0.5, Math.min(2.2, scale));
  // Clamp fluidly so huge scales remain responsive on narrow screens
  const targetPx = Math.round(basePx * Math.min(1.55, 0.8 + clampedScale * 0.28));

  // A card is 1.55em wide and the gap after it 0.35em; phones have no room for three
  // full-size ones, which a timer of an hour or more needs
  const rowShare = (94 / (groups.length * 1.9 - 0.35)).toFixed(2);

  const themeVars = {
    "--fc-bg": palette.bg,
    "--fc-card-bg": palette.cardBg,
    "--fc-card-bottom-bg": palette.cardBottomBg,
    "--fc-text": palette.text,
    "--fc-divider": palette.divider,
    "--fc-accent": palette.accent,
    fontSize: `min(clamp(${Math.round(targetPx * 0.56)}px, ${Math.round(
      targetPx * 0.11
    )}vw, ${targetPx}px), ${rowShare}cqi)`,
  } as CSSProperties;

  return (
    <div
      className={`${styles.flipRoot} ${className}`}
      style={themeVars}
      data-flip-theme={palette.id}
      role="timer"
      aria-label={ariaLabel ?? groups.join(":")}
    >
      {groups.map((group, idx) => (
        <Fragment key={`${idx}-${groups.length}`}>
          <FlipCard value={group} meridiem={idx === 0 ? meridiem : null} />
          {showSeparator && idx < groups.length - 1 && (
            <span className={styles.separator} aria-hidden="true">
              <span className={styles.sepDot} />
              <span className={styles.sepDot} />
            </span>
          )}
        </Fragment>
      ))}
    </div>
  );
}
