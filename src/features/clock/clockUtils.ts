import type { ClockFormat, ClockScale, GreetingPeriod } from "@/types";
import { DYNAMIC_GREETINGS, getGreetingPeriod } from "@/data/quotes";

export interface FormattedClockParts {
  hours: string;
  hoursPadded: string;
  minutes: string;
  seconds: string;
  period: "AM" | "PM" | null;
  formatted: string;
}

/**
 * Formats a Date into structured 12h/24h parts matching Flocus v2.6 clock rules:
 * - 12h: "2:24" (or "2:24:09" with seconds), hours without leading zero, period AM/PM
 * - 24h: "14:24" / "08:02" (or "14:24:09" with seconds), 2-digit hours, period null
 */
export function formatClockParts(
  date: Date,
  clockStyle: ClockFormat,
  showSeconds: boolean
): FormattedClockParts {
  const rawHours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");

  if (clockStyle === "24h") {
    const hours24 = String(rawHours).padStart(2, "0");
    return {
      hours: hours24,
      hoursPadded: hours24,
      minutes,
      seconds,
      period: null,
      formatted: showSeconds
        ? `${hours24}:${minutes}:${seconds}`
        : `${hours24}:${minutes}`,
    };
  }

  const period: "AM" | "PM" = rawHours >= 12 ? "PM" : "AM";
  const hours12Num = rawHours % 12 === 0 ? 12 : rawHours % 12;
  const hours = String(hours12Num);
  const hoursPadded = hours.padStart(2, "0");

  return {
    hours,
    hoursPadded,
    minutes,
    seconds,
    period,
    formatted: showSeconds
      ? `${hours}:${minutes}:${seconds}`
      : `${hours}:${minutes}`,
  };
}

/**
 * Resolves the greeting bucket (`morning`, `afternoon`, `evening`, `night`, or `generic`).
 */
export function resolveGreetingBucket(
  hour: number,
  showDynamicGreetings: boolean
): GreetingPeriod {
  if (!showDynamicGreetings) return "generic";
  return getGreetingPeriod(hour);
}

/**
 * Selects a greeting template from `DYNAMIC_GREETINGS`.
 * Pass an optional deterministic `index` for stable rendering or testing.
 */
export function selectGreetingTemplate(
  hour: number,
  showDynamicGreetings: boolean,
  index?: number
): string {
  const bucket = resolveGreetingBucket(hour, showDynamicGreetings);
  const pool = DYNAMIC_GREETINGS[bucket];
  if (pool.length === 0) return "Welcome back, {name}.";
  const safeIndex =
    typeof index === "number" && Number.isFinite(index)
      ? Math.abs(Math.floor(index)) % pool.length
      : 0;
  return pool[safeIndex] ?? pool[0]!;
}

export interface SplitGreeting {
  before: string;
  after: string;
  hasPlaceholder: boolean;
}

const NAME_TOKEN = "{name}";

export function splitGreetingTemplate(template: string): SplitGreeting {
  const idx = template.indexOf(NAME_TOKEN);
  if (idx === -1) {
    return { before: template, after: "", hasPlaceholder: false };
  }
  return {
    before: template.slice(0, idx),
    after: template.slice(idx + NAME_TOKEN.length),
    hasPlaceholder: true,
  };
}

/**
 * Maps ClockScale (`1 | 1.35 | 1.8`) to a responsive CSS clamp expression for digital clock display.
 */
export function getClockFontSizeCss(scale: ClockScale): string {
  switch (scale) {
    case 1.8:
      return "clamp(5.25rem, 15vw, 11.25rem)";
    case 1.35:
      return "clamp(4.25rem, 11.5vw, 8.5rem)";
    case 1:
    default:
      return "clamp(3.25rem, 8.5vw, 6.25rem)";
  }
}
