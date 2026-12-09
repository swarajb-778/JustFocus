"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Check } from "lucide-react";
import { getClockFont } from "@/data/fonts";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { FlipClockDisplay } from "./FlipClockDisplay";
import {
  formatClockParts,
  getClockFontSizeCss,
  resolveGreetingBucket,
  selectGreetingTemplate,
  splitGreetingTemplate,
} from "./clockUtils";

export interface HomeClockHeroProps {
  /** Optional fixed date for deterministic previews or unit tests. */
  now?: Date;
  /** Optional deterministic index within the greeting pool. */
  greetingIndex?: number;
  className?: string;
}

const MAX_NAME_LENGTH = 40;

export function HomeClockHero({
  now: nowOverride,
  greetingIndex,
  className = "",
}: HomeClockHeroProps) {
  const effectiveSettings = useEffectiveSettings();
  const setSetting = useSettingsStore((s) => s.setSetting);

  const [liveNow, setLiveNow] = useState<Date | null>(() => nowOverride ?? null);
  const [randomSeed, setRandomSeed] = useState<number>(() =>
    typeof greetingIndex === "number" ? greetingIndex : 0
  );
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [showSavedNotice, setShowSavedNotice] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const savedTimeoutRef = useRef<number | null>(null);
  const cancellingRef = useRef(false);

  // Pick a randomized greeting once client-side after hydration when no fixed index is provided
  useEffect(() => {
    if (typeof greetingIndex === "number") {
      setRandomSeed(greetingIndex);
      return;
    }
    setRandomSeed(Math.floor(Math.random() * 100));
  }, [greetingIndex]);

  // Live 1-second tick when no fixed `now` override is supplied (starts after hydration)
  useEffect(() => {
    if (nowOverride) return undefined;
    setLiveNow(new Date());
    const interval = window.setInterval(() => {
      setLiveNow(new Date());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [nowOverride]);

  useEffect(() => {
    if (isEditingName) {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }
  }, [isEditingName]);

  useEffect(() => {
    return () => {
      if (savedTimeoutRef.current !== null) {
        window.clearTimeout(savedTimeoutRef.current);
      }
    };
  }, []);

  const currentNow = nowOverride ?? liveNow;
  const clockSettings = effectiveSettings.clock;
  const dashboardName = effectiveSettings.extras.dashboardName?.trim() ?? "";

  const fontConfig = useMemo(
    () => getClockFont(clockSettings.clockFont),
    [clockSettings.clockFont]
  );

  const timeParts = useMemo(
    () =>
      currentNow
        ? formatClockParts(
            currentNow,
            clockSettings.clockStyle,
            clockSettings.showSeconds
          )
        : {
            hours: "--",
            hoursPadded: "--",
            minutes: "--",
            seconds: "--",
            period: null,
            formatted: clockSettings.showSeconds ? "--:--:--" : "--:--",
          },
    [currentNow, clockSettings.clockStyle, clockSettings.showSeconds]
  );

  const greetingBucket = currentNow
    ? resolveGreetingBucket(
        currentNow.getHours(),
        clockSettings.showDynamicGreetings
      )
    : "generic";

  const greetingTemplate = useMemo(
    () =>
      currentNow
        ? selectGreetingTemplate(
            currentNow.getHours(),
            clockSettings.showDynamicGreetings,
            greetingIndex ?? randomSeed
          )
        : selectGreetingTemplate(12, false, 0),
    // Keep greeting stable within the same bucket/mode so it never flickers on every tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      currentNow !== null,
      greetingBucket,
      clockSettings.showDynamicGreetings,
      greetingIndex,
      randomSeed,
    ]
  );

  const splitGreeting = useMemo(
    () => splitGreetingTemplate(greetingTemplate),
    [greetingTemplate]
  );

  const startEditingName = () => {
    cancellingRef.current = false;
    setDraftName(dashboardName);
    setIsEditingName(true);
    setShowSavedNotice(false);
  };

  const commitName = () => {
    const trimmed = draftName.trim().slice(0, MAX_NAME_LENGTH);
    setIsEditingName(false);
    if (trimmed.length > 0) {
      setSetting("extras", "dashboardName", trimmed);
      setShowSavedNotice(true);
      if (savedTimeoutRef.current !== null) {
        window.clearTimeout(savedTimeoutRef.current);
      }
      savedTimeoutRef.current = window.setTimeout(() => {
        setShowSavedNotice(false);
      }, 4500);
    }
  };

  const cancelEditingName = () => {
    cancellingRef.current = true;
    setIsEditingName(false);
    setDraftName("");
  };

  const handleNameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitName();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancelEditingName();
    }
  };

  const handleNameBlur = () => {
    if (cancellingRef.current) {
      cancellingRef.current = false;
      return;
    }
    commitName();
  };

  const inputChWidth = Math.max(9, Math.min(22, draftName.length + 2));

  return (
    <div
      data-testid="home-clock-hero"
      className={`flex flex-col items-center justify-center gap-3 text-center ${className}`}
    >
      {/* Greeting + v2.6 Inline Name Prompt */}
      {clockSettings.showGreetings && (
        <div
          data-testid="home-greeting"
          className="flex flex-col items-center gap-2"
        >
          <p
            suppressHydrationWarning
            className="max-w-xl text-xl font-medium leading-snug sm:text-2xl"
            style={{
              color: "var(--jf-stage-fg)",
              textShadow: "var(--jf-stage-text-shadow)",
            }}
          >
            {splitGreeting.hasPlaceholder ? (
              <>
                <span suppressHydrationWarning>{splitGreeting.before}</span>
                {dashboardName && !isEditingName ? (
                  <span data-testid="greeting-user-name">{dashboardName}</span>
                ) : isEditingName ? (
                  <input
                    ref={nameInputRef}
                    type="text"
                    data-testid="inline-name-input"
                    aria-label="Your name"
                    value={draftName}
                    maxLength={MAX_NAME_LENGTH}
                    placeholder="your name"
                    onChange={(e) => setDraftName(e.target.value)}
                    onKeyDown={handleNameKeyDown}
                    onBlur={handleNameBlur}
                    style={{ width: `${inputChWidth}ch` }}
                    className="mx-0.5 inline-block border-b-2 border-white/80 bg-white/10 px-1.5 py-0.5 text-center font-medium text-inherit outline-none backdrop-blur-xs placeholder:text-current/45 rounded-t-md"
                  />
                ) : (
                  <button
                    type="button"
                    data-testid="inline-name-prompt"
                    onClick={startEditingName}
                    className="inline cursor-pointer border-b border-current/50 pb-0.5 opacity-75 transition-opacity hover:border-current hover:opacity-100 focus-visible:opacity-100"
                  >
                    your name
                  </button>
                )}
                <span suppressHydrationWarning>{splitGreeting.after}</span>
              </>
            ) : (
              greetingTemplate
            )}
          </p>

          {isEditingName && (
            <div
              onMouseDown={(e) => e.preventDefault()}
              className="flex items-center gap-2"
            >
              <button
                type="button"
                onClick={commitName}
                className="rounded-lg bg-[var(--jf-accent)] px-3 py-1 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[var(--jf-accent-hover)]"
              >
                Save
              </button>
              <button
                type="button"
                onClick={cancelEditingName}
                className="rounded-lg border border-white/15 bg-black/25 px-3 py-1 text-xs font-medium text-white/80 backdrop-blur-md transition-colors hover:bg-black/40 hover:text-white"
              >
                Cancel
              </button>
            </div>
          )}

          {showSavedNotice && (
            <p
              role="status"
              data-testid="inline-name-saved"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur-md"
            >
              <Check className="size-3 text-emerald-400" aria-hidden="true" />
              <span>Saved. Change it anytime in Settings → Extras.</span>
            </p>
          )}
        </div>
      )}

      {/* Live Clock Display (Standard Typography OR 3D Split-Card Flip Clock) */}
      {clockSettings.useFlip ? (
        <div
          className="mt-2"
          aria-live="off"
          suppressHydrationWarning
        >
          <FlipClockDisplay
            hours={
              clockSettings.clockStyle === "24h"
                ? timeParts.hoursPadded
                : timeParts.hours
            }
            minutes={timeParts.minutes}
            seconds={timeParts.seconds}
            showSeconds={clockSettings.showSeconds}
            period={timeParts.period}
            themeId={clockSettings.flipClockTheme}
            scale={clockSettings.clockScale}
            fontConfig={fontConfig}
          />
        </div>
      ) : (
        <time
          data-testid="home-clock-time"
          data-clock-font={fontConfig.id}
          data-clock-scale={clockSettings.clockScale}
          dateTime={currentNow ? currentNow.toISOString() : undefined}
          suppressHydrationWarning
          className="select-none transition-[font-size] duration-200"
          style={{
            color: "var(--jf-stage-fg)",
            textShadow: "var(--jf-stage-text-shadow)",
            fontFamily: fontConfig.fontFamily,
            fontWeight: fontConfig.fontWeight,
            letterSpacing: fontConfig.letterSpacing,
            lineHeight: fontConfig.lineHeight,
            fontVariantNumeric: fontConfig.tabularNums
              ? "tabular-nums"
              : "normal",
            fontSize: getClockFontSizeCss(clockSettings.clockScale),
          }}
        >
          {timeParts.formatted}
        </time>
      )}
    </div>
  );
}
