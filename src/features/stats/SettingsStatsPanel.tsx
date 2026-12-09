"use client";

import { useId, useMemo, useState } from "react";
import {
  Coffee,
  Flame,
  Lightbulb,
  ListChecks,
  RefreshCw,
  Timer,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { FocusStatRecord } from "@/types";
import {
  STATS_TIMEFRAME_OPTIONS,
  aggregateStats,
  formatStatsDuration,
  type StatsTimeframe,
  type TrendPoint,
} from "./focusScore";
import { FocusCalendar } from "./FocusCalendar";
import { useStatsStore, useStatsSync } from "./useStatsStore";

export interface SettingsStatsPanelProps {
  /** Optional records override for deterministic testing or previews. */
  records?: readonly FocusStatRecord[];
  /** Optional reference clock for deterministic testing. */
  now?: Date;
  defaultTimeframe?: StatsTimeframe;
}

type TrendChartType = "area" | "bar";

function pluralizeDays(count: number): string {
  return count === 1 ? "1 day" : `${count} days`;
}

function formatLastCalculated(timestamp: number | null): string {
  if (!timestamp) return "Just now";
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleTimeString();
  }
}

interface CustomTrendTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: TrendPoint }>;
}

function TrendChartTooltip({ active, payload }: CustomTrendTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-xl border border-white/15 bg-[#151424]/95 px-3 py-2 text-xs text-white shadow-xl backdrop-blur-xl">
      <p className="font-semibold text-white/70">{point.fullLabel}</p>
      <p className="mt-1 text-sm font-bold text-white">
        {formatStatsDuration(point.focusSeconds)}
      </p>
      <p className="mt-0.5 text-[11px] text-white/60">
        {point.timers} {point.timers === 1 ? "timer" : "timers"} ·{" "}
        {point.tasks} {point.tasks === 1 ? "task" : "tasks"}
      </p>
    </div>
  );
}

export function SettingsStatsPanel({
  records: recordsOverride,
  now,
  defaultTimeframe = "today",
}: SettingsStatsPanelProps) {
  const gradientId = useId().replace(/:/g, "");
  const [timeframe, setTimeframe] = useState<StatsTimeframe>(defaultTimeframe);
  const [chartType, setChartType] = useState<TrendChartType>("area");

  const useLive = recordsOverride === undefined;
  useStatsSync(useLive);

  const liveRecords = useStatsStore((s) => s.records);
  const isLoading = useStatsStore((s) => s.isLoading);
  const lastCalculatedAt = useStatsStore((s) => s.lastCalculatedAt);
  const refreshStats = useStatsStore((s) => s.refreshStats);
  const [manualCalcStamp, setManualCalcStamp] = useState<number>(() =>
    Date.now()
  );

  const effectiveRecords = recordsOverride ?? liveRecords;

  const stats = useMemo(
    () => aggregateStats(effectiveRecords, timeframe, now ?? new Date()),
    [effectiveRecords, timeframe, now]
  );

  const handleRefresh = async () => {
    if (useLive) {
      await refreshStats();
    } else {
      setManualCalcStamp(Date.now());
    }
  };

  const calculatedTimestamp = useLive ? lastCalculatedAt : manualCalcStamp;
  const hasTrendActivity = stats.trendSeries.some((p) => p.focusSeconds > 0);

  return (
    <div
      data-testid="settings-stats-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      {/* Pane Header */}
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Focus Stats
        </h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Refine your workflow with insights into your productivity patterns.
        </p>
      </header>

      {/* 7 Timeframe Pill Buttons */}
      <div
        role="tablist"
        aria-label="Stats timeframe"
        className="flex flex-wrap items-center gap-1.5"
      >
        {STATS_TIMEFRAME_OPTIONS.map((opt) => {
          const active = timeframe === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-timeframe={opt.id}
              onClick={() => setTimeframe(opt.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-[var(--jf-accent)] bg-[var(--jf-accent)] text-white shadow-sm shadow-[#7432ff]/30"
                  : "border-[var(--jf-border)] bg-[var(--jf-bg-card)] text-[var(--jf-fg-muted)] hover:border-[var(--jf-border-hover)] hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* 3x2 Vibrant Gradient KPI Cards */}
      <section
        aria-label="Key focus metrics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {/* 1. Current Streak (Red-Orange) */}
        <article
          data-testid="kpi-current-streak"
          className="relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-2xl p-4 text-white shadow-lg"
          style={{
            background:
              "linear-gradient(135deg, #ff7a18 0%, #ff3b00 58%, #e60023 100%)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-white/90">
              Current Streak
            </span>
            <span
              aria-hidden="true"
              className="inline-flex items-center gap-0.5 text-white/95"
            >
              <Flame className="size-4" />
            </span>
          </div>
          <div>
            <p
              data-testid="kpi-current-streak-value"
              className="text-2xl font-bold tracking-tight tabular-nums"
            >
              {pluralizeDays(stats.currentStreak)}
            </p>
            <p
              data-testid="kpi-longest-streak"
              className="mt-0.5 text-[11px] font-medium text-white/80"
            >
              Longest: {pluralizeDays(stats.longestStreak)}
            </p>
          </div>
        </article>

        {/* 2. Focus Time (Amber-Gold) */}
        <article
          data-testid="kpi-focus-time"
          className="relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-2xl p-4 text-white shadow-lg"
          style={{
            background:
              "linear-gradient(135deg, #ffc914 0%, #ff9900 55%, #f56a00 100%)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-white/95">
              Focus Time
            </span>
            <Zap className="size-4 text-white/95" aria-hidden="true" />
          </div>
          <div>
            <p
              data-testid="kpi-focus-time-value"
              className="text-2xl font-bold tracking-tight tabular-nums"
            >
              {formatStatsDuration(stats.focusSeconds)}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-white/80">
              Total focused
            </p>
          </div>
        </article>

        {/* 3. Focus Score (Indigo-Purple) */}
        <article
          data-testid="kpi-focus-score"
          className="relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-2xl p-4 text-white shadow-lg"
          style={{
            background:
              "linear-gradient(135deg, #7c3aed 0%, #5b21b6 55%, #2e1065 100%)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-white/90">
              Focus Score
            </span>
            <Lightbulb className="size-4 text-white/95" aria-hidden="true" />
          </div>
          <div>
            <p
              data-testid="kpi-focus-score-value"
              className="text-2xl font-bold tracking-tight tabular-nums"
            >
              {stats.todayFocusScore}
            </p>
            <p
              data-testid="kpi-focus-score-yesterday"
              className="mt-0.5 text-[11px] font-medium text-white/80"
            >
              Yesterday: {stats.yesterdayFocusScore}
            </p>
          </div>
        </article>

        {/* 4. Tasks Completed (Emerald-Green) */}
        <article
          data-testid="kpi-tasks-completed"
          className="relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-2xl p-4 text-white shadow-lg"
          style={{
            background:
              "linear-gradient(135deg, #22c55e 0%, #15803d 62%, #14532d 100%)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-white/90">
              Tasks Completed
            </span>
            <ListChecks className="size-4 text-white/95" aria-hidden="true" />
          </div>
          <div>
            <p
              data-testid="kpi-tasks-completed-value"
              className="text-2xl font-bold tracking-tight tabular-nums"
            >
              {stats.tasksCompleted}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-white/80">
              Checked off
            </p>
          </div>
        </article>

        {/* 5. Timers (Azure-Cyan) */}
        <article
          data-testid="kpi-timers"
          className="relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-2xl p-4 text-white shadow-lg"
          style={{
            background:
              "linear-gradient(135deg, #06b6d4 0%, #0284c7 55%, #1d4ed8 100%)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-white/90">Timers</span>
            <Timer className="size-4 text-white/95" aria-hidden="true" />
          </div>
          <div>
            <p
              data-testid="kpi-timers-value"
              className="text-2xl font-bold tracking-tight tabular-nums"
            >
              {stats.timersCompleted}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-white/80">
              Completed
            </p>
          </div>
        </article>

        {/* 6. Break Time (Magenta-Pink) */}
        <article
          data-testid="kpi-break-time"
          className="relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-2xl p-4 text-white shadow-lg"
          style={{
            background:
              "linear-gradient(135deg, #ff66c4 0%, #ff0084 58%, #db0073 100%)",
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs font-medium text-white/90">
              Break Time
            </span>
            <Coffee className="size-4 text-white/95" aria-hidden="true" />
          </div>
          <div>
            <p
              data-testid="kpi-break-time-value"
              className="text-2xl font-bold tracking-tight tabular-nums"
            >
              {formatStatsDuration(stats.breakSeconds)}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-white/80">
              Recharged
            </p>
          </div>
        </article>
      </section>

      {/* Focus Calendar Card */}
      <FocusCalendar calendarDays={stats.calendarDays} />

      {/* Focus Trend Interactive Recharts Card */}
      <section
        data-testid="focus-trend-card"
        className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold tracking-tight text-white">
              Focus Trend
            </h3>
            <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
              Focus minutes across{" "}
              {STATS_TIMEFRAME_OPTIONS.find((o) => o.id === timeframe)?.label ??
                "Today"}
            </p>
          </div>

          <div
            role="group"
            aria-label="Chart visualization type"
            className="inline-flex rounded-[11px] bg-white/[0.06] p-[3px]"
          >
            <button
              type="button"
              aria-pressed={chartType === "area"}
              onClick={() => setChartType("area")}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                chartType === "area"
                  ? "bg-[var(--jf-accent)] text-white"
                  : "text-[var(--jf-fg-muted)] hover:text-white"
              }`}
            >
              Area
            </button>
            <button
              type="button"
              aria-pressed={chartType === "bar"}
              onClick={() => setChartType("bar")}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                chartType === "bar"
                  ? "bg-[var(--jf-accent)] text-white"
                  : "text-[var(--jf-fg-muted)] hover:text-white"
              }`}
            >
              Bar
            </button>
          </div>
        </div>

        <div className="h-56 w-full min-w-0">
          <ResponsiveContainer width="100%" height={224} minWidth={0}>
            {chartType === "area" ? (
              <AreaChart
                data={stats.trendSeries}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#7432ff" stopOpacity={0.55} />
                    <stop offset="95%" stopColor="#7432ff" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "rgba(255,255,255,0.48)", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  tick={{ fill: "rgba(255,255,255,0.48)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  unit="m"
                />
                <Tooltip content={<TrendChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="focusMinutes"
                  name="Focus Minutes"
                  stroke="#7432ff"
                  strokeWidth={2}
                  fill={`url(#${gradientId})`}
                  dot={{ r: 2.5, fill: "#9f6eff", strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: "#ffffff", stroke: "#7432ff", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            ) : (
              <BarChart
                data={stats.trendSeries}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "rgba(255,255,255,0.48)", fontSize: 11 }}
                  axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  tick={{ fill: "rgba(255,255,255,0.48)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  unit="m"
                />
                <Tooltip content={<TrendChartTooltip />} />
                <Bar
                  dataKey="focusMinutes"
                  name="Focus Minutes"
                  fill="#7432ff"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>

        {!hasTrendActivity && (
          <p className="mt-2 text-center text-xs text-[var(--jf-fg-subtle)]">
            Complete a focus block to see your focus trend come to life.
          </p>
        )}
      </section>

      {/* Footer: Refresh stats + Last calculated */}
      <footer className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--jf-border-hover)] bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.1] disabled:opacity-50"
        >
          <RefreshCw
            className={`size-3.5 ${isLoading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Refresh stats</span>
        </button>

        <p
          data-testid="stats-last-calculated"
          className="text-xs text-[var(--jf-fg-subtle)]"
        >
          Last calculated: {formatLastCalculated(calculatedTimestamp)}
        </p>
      </footer>
    </div>
  );
}
