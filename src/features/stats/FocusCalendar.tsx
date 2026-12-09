"use client";

import { useMemo, useState, type KeyboardEvent } from "react";
import {
  formatFullDateLabel,
  formatStatsDuration,
  type CalendarDayBucket,
  type CalendarDaysSummary,
  type CalendarIntensityLevel,
} from "./focusScore";

export type CalendarRange = "6months" | "1year";
export type CalendarMetric = "hours" | "timers";

export const CALENDAR_LEVEL_COLORS: Readonly<Record<CalendarIntensityLevel, string>> =
  {
    0: "#1b1829",
    1: "#341f5c",
    2: "#4e2692",
    3: "#642cc9",
    4: "#7432ff",
  } as const;

const LEGEND_LEVELS: readonly CalendarIntensityLevel[] = [0, 1, 2, 3, 4];

export interface FocusCalendarProps {
  calendarDays: CalendarDaysSummary;
  defaultRange?: CalendarRange;
  defaultMetric?: CalendarMetric;
}

function formatDayMetricLabel(
  day: CalendarDayBucket,
  metric: CalendarMetric
): string {
  if (metric === "hours") {
    if (day.focusSeconds === 0) return "0h focused";
    if (day.focusSeconds < 3600) {
      return `${formatStatsDuration(day.focusSeconds)} focused`;
    }
    const hrs = Math.round(day.hours * 10) / 10;
    return `${hrs} ${hrs === 1 ? "hr" : "hrs"} (${formatStatsDuration(day.focusSeconds)})`;
  }
  return day.timers === 1 ? "1 timer" : `${day.timers} timers`;
}

export function FocusCalendar({
  calendarDays,
  defaultRange = "6months",
  defaultMetric = "hours",
}: FocusCalendarProps) {
  const [range, setRange] = useState<CalendarRange>(defaultRange);
  const [metric, setMetric] = useState<CalendarMetric>(defaultMetric);
  const [activeDay, setActiveDay] = useState<CalendarDayBucket | null>(null);

  const days =
    range === "6months" ? calendarDays.sixMonths : calendarDays.oneYear;

  const weeks = useMemo(() => {
    const columns: CalendarDayBucket[][] = [];
    for (let i = 0; i < days.length; i += 7) {
      columns.push(days.slice(i, i + 7));
    }
    return columns;
  }, [days]);

  const startDateLabel =
    days.length > 0 ? formatFullDateLabel(days[0]!.date) : "";
  const endDateLabel =
    days.length > 0 ? formatFullDateLabel(days[days.length - 1]!.date) : "";

  const handleCellKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") {
      setActiveDay(null);
    }
  };

  const activeLevel: CalendarIntensityLevel = activeDay
    ? metric === "hours"
      ? activeDay.hoursLevel
      : activeDay.timersLevel
    : 0;

  return (
    <section
      data-testid="focus-calendar"
      className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold tracking-tight text-white">
          Focus Calendar
        </h3>
      </div>

      {/* Controls row: Hours|Timers (left) + 6 months|1 year (right) matching Flocus v2.6 */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Calendar metric"
          className="inline-flex rounded-[11px] bg-white/[0.06] p-[3px]"
        >
          <button
            type="button"
            aria-pressed={metric === "hours"}
            onClick={() => setMetric("hours")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              metric === "hours"
                ? "bg-[var(--jf-accent)] text-white shadow-sm"
                : "text-[var(--jf-fg-muted)] hover:text-white"
            }`}
          >
            Hours
          </button>
          <button
            type="button"
            aria-pressed={metric === "timers"}
            onClick={() => setMetric("timers")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              metric === "timers"
                ? "bg-[var(--jf-accent)] text-white shadow-sm"
                : "text-[var(--jf-fg-muted)] hover:text-white"
            }`}
          >
            Timers
          </button>
        </div>

        <div
          role="group"
          aria-label="Calendar range"
          className="inline-flex rounded-[11px] bg-white/[0.06] p-[3px]"
        >
          <button
            type="button"
            aria-pressed={range === "6months"}
            onClick={() => setRange("6months")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              range === "6months"
                ? "bg-[var(--jf-accent)] text-white shadow-sm"
                : "text-[var(--jf-fg-muted)] hover:text-white"
            }`}
          >
            6 months
          </button>
          <button
            type="button"
            aria-pressed={range === "1year"}
            onClick={() => setRange("1year")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              range === "1year"
                ? "bg-[var(--jf-accent)] text-white shadow-sm"
                : "text-[var(--jf-fg-muted)] hover:text-white"
            }`}
          >
            1 year
          </button>
        </div>
      </div>

      {/* Heatmap Grid */}
      <div
        className="relative"
        onMouseLeave={() => setActiveDay(null)}
      >
        <div
          role="grid"
          aria-label={`Focus activity heatmap for the last ${range === "6months" ? "6 months" : "1 year"} by ${metric}`}
          data-testid="focus-calendar-grid"
          data-range={range}
          data-metric={metric}
          className="flex w-full flex-nowrap gap-[2px]"
        >
          {weeks.map((week, weekIndex) => (
            <div
              key={week[0]?.date ?? weekIndex}
              role="row"
              className="flex min-w-0 flex-1 flex-col gap-[2px]"
            >
              {week.map((day) => {
                const level =
                  metric === "hours" ? day.hoursLevel : day.timersLevel;
                const isSelected = activeDay?.date === day.date;
                const valueLabel = formatDayMetricLabel(day, metric);
                const fullDate = formatFullDateLabel(day.date);

                return (
                  <button
                    key={day.date}
                    type="button"
                    role="gridcell"
                    data-testid="calendar-cell"
                    data-date={day.date}
                    data-level={level}
                    aria-label={`${fullDate}: ${valueLabel}`}
                    onMouseEnter={() => setActiveDay(day)}
                    onFocus={() => setActiveDay(day)}
                    onBlur={() =>
                      setActiveDay((prev) =>
                        prev?.date === day.date ? null : prev
                      )
                    }
                    onKeyDown={handleCellKeyDown}
                    style={{
                      backgroundColor: CALENDAR_LEVEL_COLORS[level],
                    }}
                    className={`aspect-square w-full rounded-[2px] transition-all duration-150 focus-visible:z-10 focus-visible:scale-125 focus-visible:outline-1 focus-visible:outline-white ${
                      isSelected
                        ? "relative z-10 scale-125 ring-1 ring-white"
                        : "hover:relative hover:z-10 hover:scale-125 hover:ring-1 hover:ring-white/90"
                    }`}
                  />
                );
              })}
            </div>
          ))}
        </div>

        {/* Accessible hover / focus detail readout */}
        <div
          role="status"
          aria-live="polite"
          data-testid="focus-calendar-tooltip"
          className="mt-2.5 flex min-h-6 items-center justify-between text-xs"
        >
          {activeDay ? (
            <div className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#161525] px-2.5 py-1 text-white shadow-md">
              <span
                aria-hidden="true"
                className="inline-block size-2.5 rounded-[3px]"
                style={{
                  backgroundColor: CALENDAR_LEVEL_COLORS[activeLevel],
                }}
              />
              <span className="font-medium text-white/60">
                {formatFullDateLabel(activeDay.date)}
              </span>
              <span className="font-semibold text-white">
                {formatDayMetricLabel(activeDay, metric)}
              </span>
            </div>
          ) : (
            <span className="text-[11px] text-[var(--jf-fg-subtle)]">
              Hover or focus a square to inspect daily activity.
            </span>
          )}
        </div>
      </div>

      {/* Footer row: Start date (left) + Less ■■■■■ More & End date (right) */}
      <div className="mt-2 flex flex-wrap items-end justify-between gap-2 text-[11px] text-[var(--jf-fg-subtle)]">
        <span data-testid="calendar-start-date">{startDateLabel}</span>
        <div className="flex flex-col items-end gap-1.5">
          <div
            aria-label="Activity intensity legend from less to more"
            className="flex items-center gap-1"
          >
            <span>Less</span>
            {LEGEND_LEVELS.map((lvl) => (
              <span
                key={lvl}
                aria-hidden="true"
                data-legend-level={lvl}
                className="inline-block size-2.5 rounded-[2px]"
                style={{ backgroundColor: CALENDAR_LEVEL_COLORS[lvl] }}
              />
            ))}
            <span>More</span>
          </div>
          <span data-testid="calendar-end-date">{endDateLabel}</span>
        </div>
      </div>
    </section>
  );
}
