import type { FocusStatRecord, FocusStatType } from "@/types";

export type StatsTimeframe =
  | "today"
  | "week"
  | "month"
  | "3months"
  | "6months"
  | "1year"
  | "all";

export interface TimeframeOption {
  id: StatsTimeframe;
  label: string;
}

export const STATS_TIMEFRAME_OPTIONS: readonly TimeframeOption[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "3months", label: "3 Months" },
  { id: "6months", label: "6 Months" },
  { id: "1year", label: "1 Year" },
  { id: "all", label: "All Time" },
] as const;

export const FOCUS_STAT_TYPES: ReadonlySet<FocusStatType> = new Set([
  "pomodoro",
  "countdown",
  "stopwatch",
  "taskEta",
]);

export const BREAK_STAT_TYPES: ReadonlySet<FocusStatType> = new Set([
  "shortBreak",
  "longBreak",
]);

export interface DayFocusMetrics {
  sessions: number;
  tasks: number;
  pomodoro: number;
  countdown: number;
  stopwatch: number;
  taskEta: number;
  shortBreak: number;
  longBreak: number;
}

export interface FocusScoreBreakdown {
  score: number;
  sessionsPts: number;
  tasksPts: number;
  goalPts: number;
  streakPts: number;
  breakPts: number;
  breakRatio: number;
  raw: number;
  multiplier: number;
}

export interface TrendPoint {
  key: string;
  label: string;
  fullLabel: string;
  focusSeconds: number;
  focusMinutes: number;
  breakSeconds: number;
  timers: number;
  tasks: number;
}

export type CalendarIntensityLevel = 0 | 1 | 2 | 3 | 4;

export interface CalendarDayBucket {
  date: string;
  focusSeconds: number;
  hours: number;
  timers: number;
  tasks: number;
  breakSeconds: number;
  hoursLevel: CalendarIntensityLevel;
  timersLevel: CalendarIntensityLevel;
}

export interface CalendarDaysSummary {
  sixMonths: CalendarDayBucket[];
  oneYear: CalendarDayBucket[];
  maxHours6m: number;
  maxTimers6m: number;
  maxHours1y: number;
  maxTimers1y: number;
}

export interface AggregatedStats {
  timeframe: StatsTimeframe;
  focusSeconds: number;
  breakSeconds: number;
  timersCompleted: number;
  tasksCompleted: number;
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  todayFocusScore: number;
  yesterdayFocusScore: number;
  todayScoreBreakdown: FocusScoreBreakdown;
  yesterdayScoreBreakdown: FocusScoreBreakdown;
  trendSeries: TrendPoint[];
  calendarDays: CalendarDaysSummary;
}

export function createEmptyDayMetrics(): DayFocusMetrics {
  return {
    sessions: 0,
    tasks: 0,
    pomodoro: 0,
    countdown: 0,
    stopwatch: 0,
    taskEta: 0,
    shortBreak: 0,
    longBreak: 0,
  };
}

/**
 * Formats a Date into a YYYY-MM-DD string in local time (matching Intl en-CA).
 */
export function toLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD local date string into a local-midnight Date object.
 */
export function parseLocalDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map((part) => Number(part));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return new Date(NaN);
  }
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * Returns a new local-midnight Date shifted by `days`.
 */
export function addLocalDays(date: Date, days: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    0,
    0,
    0,
    0
  );
}

/**
 * Whole calendar day difference (b - a) in local time, DST-safe via UTC date stamp.
 */
function diffLocalCalendarDays(a: Date, b: Date): number {
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86_400_000);
}

/**
 * Exact Flocus v2.6 streak multiplier tiers.
 * >179d: 1.20 | >89d: 1.15 | >29d: 1.10 | >6d: 1.05 | else: 1.0
 */
export function getStreakMultiplier(streakLength: number): number {
  if (streakLength > 179) return 1.2;
  if (streakLength > 89) return 1.15;
  if (streakLength > 29) return 1.1;
  if (streakLength > 6) return 1.05;
  return 1.0;
}

/**
 * Exact Flocus v2.6 Focus Score algorithm with full breakdown.
 */
export function calculateFocusScoreBreakdown(
  day: DayFocusMetrics,
  streakLength: number
): FocusScoreBreakdown {
  const safeStreak = Math.max(0, streakLength);
  const sessionsPts = Math.min(10 * day.sessions, 40);
  const tasksPts = Math.min(5 * day.tasks, 25);
  const goalPts = day.sessions > 3 ? 10 : 0;
  const streakPts = safeStreak > 2 ? 5 : 0;

  const breakTime = day.longBreak + day.shortBreak;
  const totalTime =
    day.pomodoro +
    day.countdown +
    day.stopwatch +
    day.taskEta +
    breakTime;

  const breakRatio = totalTime > 0 ? breakTime / totalTime : 0;
  const breakPts = breakRatio > 0.15 && breakRatio < 0.35 ? 5 : 0;

  const raw =
    ((sessionsPts + tasksPts + goalPts + streakPts + breakPts) / 90) * 100;
  const multiplier = getStreakMultiplier(safeStreak);
  const score = Math.min(Math.round(raw * multiplier), 100);

  return {
    score,
    sessionsPts,
    tasksPts,
    goalPts,
    streakPts,
    breakPts,
    breakRatio,
    raw,
    multiplier,
  };
}

/**
 * Exact Flocus v2.6 Focus Score (0–100 integer).
 */
export function calculateFocusScore(
  day: DayFocusMetrics,
  streakLength: number
): number {
  return calculateFocusScoreBreakdown(day, streakLength).score;
}

/**
 * Computes today's and yesterday's Focus Score, using `Math.max(streakLength - 1, 0)`
 * for yesterday as implemented in Flocus v2.6.
 */
export function calculateDailyFocusScores(
  today: DayFocusMetrics,
  yesterday: DayFocusMetrics,
  streakLength: number
): {
  today: FocusScoreBreakdown;
  yesterday: FocusScoreBreakdown;
} {
  return {
    today: calculateFocusScoreBreakdown(today, streakLength),
    yesterday: calculateFocusScoreBreakdown(
      yesterday,
      Math.max(streakLength - 1, 0)
    ),
  };
}

function getRecordDateString(record: FocusStatRecord): string {
  if (typeof record.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(record.date)) {
    return record.date;
  }
  return toLocalDateString(new Date(record.timestamp));
}

/** Partial credit keeps its seconds but is not a finished timer. */
function countsAsTimer(record: FocusStatRecord): boolean {
  return !record.expected || record.duration >= record.expected;
}

function addRecordToDayMetrics(
  metrics: DayFocusMetrics,
  record: FocusStatRecord
): void {
  const duration = Math.max(0, Number(record.duration) || 0);

  switch (record.type) {
    case "pomodoro":
      metrics.pomodoro += duration;
      metrics.sessions += countsAsTimer(record) ? 1 : 0;
      break;
    case "countdown":
      metrics.countdown += duration;
      metrics.sessions += countsAsTimer(record) ? 1 : 0;
      break;
    case "stopwatch":
      metrics.stopwatch += duration;
      metrics.sessions += countsAsTimer(record) ? 1 : 0;
      break;
    case "taskEta":
      metrics.taskEta += duration;
      metrics.sessions += countsAsTimer(record) ? 1 : 0;
      break;
    case "shortBreak":
      metrics.shortBreak += duration;
      break;
    case "longBreak":
      metrics.longBreak += duration;
      break;
    case "tasks":
      metrics.tasks += duration > 0 ? duration : 1;
      break;
  }
}

/**
 * Computes currentStreak, longestStreak, and lastActiveDate from stat records.
 * Any calendar day with at least one focus timer record counts toward streaks.
 */
export function computeStreaks(
  records: readonly FocusStatRecord[],
  now: Date = new Date()
): {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
} {
  const activeDateSet = new Set<string>();

  for (const record of records) {
    if (FOCUS_STAT_TYPES.has(record.type) && (Number(record.duration) || 0) > 0) {
      activeDateSet.add(getRecordDateString(record));
    }
  }

  if (activeDateSet.size === 0) {
    return { currentStreak: 0, longestStreak: 0, lastActiveDate: null };
  }

  const sortedDates = Array.from(activeDateSet).sort();
  const lastActiveDate = sortedDates[sortedDates.length - 1] ?? null;

  // Compute longest consecutive day run
  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < sortedDates.length; i++) {
    const prevDate = parseLocalDateString(sortedDates[i - 1]!);
    const currDate = parseLocalDateString(sortedDates[i]!);
    if (diffLocalCalendarDays(prevDate, currDate) === 1) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 1;
    }
  }

  // Compute current active streak (anchored to today or yesterday)
  const todayMidnight = addLocalDays(now, 0);
  const todayStr = toLocalDateString(todayMidnight);
  const yesterdayMidnight = addLocalDays(todayMidnight, -1);
  const yesterdayStr = toLocalDateString(yesterdayMidnight);

  let anchor: Date | null = null;
  if (activeDateSet.has(todayStr)) {
    anchor = todayMidnight;
  } else if (activeDateSet.has(yesterdayStr)) {
    anchor = yesterdayMidnight;
  }

  let currentStreak = 0;
  if (anchor) {
    let cursor = anchor;
    while (activeDateSet.has(toLocalDateString(cursor))) {
      currentStreak += 1;
      cursor = addLocalDays(cursor, -1);
    }
  }

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    lastActiveDate,
  };
}

function computeIntensityLevel(
  value: number,
  max: number
): CalendarIntensityLevel {
  if (value <= 0 || max <= 0) return 0;
  const ratio = value / max;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.5) return 2;
  if (ratio <= 0.75) return 3;
  return 4;
}

function buildCalendarWindow(
  dayMap: Map<string, DayFocusMetrics>,
  todayMidnight: Date,
  totalDays: number
): {
  days: CalendarDayBucket[];
  maxHours: number;
  maxTimers: number;
} {
  const rawDays: Array<{
    date: string;
    focusSeconds: number;
    hours: number;
    timers: number;
    tasks: number;
    breakSeconds: number;
  }> = [];

  let maxHours = 0;
  let maxTimers = 0;

  for (let offset = totalDays - 1; offset >= 0; offset--) {
    const d = addLocalDays(todayMidnight, -offset);
    const dateStr = toLocalDateString(d);
    const metrics = dayMap.get(dateStr);
    const focusSeconds = metrics
      ? metrics.pomodoro + metrics.countdown + metrics.stopwatch + metrics.taskEta
      : 0;
    const hours = focusSeconds / 3600;
    const timers = metrics ? metrics.sessions : 0;
    const tasks = metrics ? metrics.tasks : 0;
    const breakSeconds = metrics ? metrics.shortBreak + metrics.longBreak : 0;

    if (hours > maxHours) maxHours = hours;
    if (timers > maxTimers) maxTimers = timers;

    rawDays.push({
      date: dateStr,
      focusSeconds,
      hours,
      timers,
      tasks,
      breakSeconds,
    });
  }

  const days: CalendarDayBucket[] = rawDays.map((item) => ({
    ...item,
    hoursLevel: computeIntensityLevel(item.hours, maxHours),
    timersLevel: computeIntensityLevel(item.timers, maxTimers),
  }));

  return { days, maxHours, maxTimers };
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const SHORT_WEEKDAYS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

function formatShortMonthDay(date: Date): string {
  return `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export function formatFullDateLabel(dateStr: string): string {
  const date = parseLocalDateString(dateStr);
  if (Number.isNaN(date.getTime())) return dateStr;
  return `${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function formatHourLabel(hour: number): string {
  if (hour === 0) return "12a";
  if (hour < 12) return `${hour}a`;
  if (hour === 12) return "12p";
  return `${hour - 12}p`;
}

function formatFullHourLabel(hour: number): string {
  const start = hour === 0 ? "12:00 AM" : hour < 12 ? `${hour}:00 AM` : hour === 12 ? "12:00 PM" : `${hour - 12}:00 PM`;
  return start;
}

function buildHourlyTrend(
  todayRecords: readonly FocusStatRecord[]
): TrendPoint[] {
  const buckets = Array.from({ length: 24 }, (_, hour) => ({
    key: String(hour).padStart(2, "0"),
    label: formatHourLabel(hour),
    fullLabel: formatFullHourLabel(hour),
    focusSeconds: 0,
    focusMinutes: 0,
    breakSeconds: 0,
    timers: 0,
    tasks: 0,
  }));

  for (const record of todayRecords) {
    const hour = new Date(record.timestamp).getHours();
    const bucket = buckets[hour];
    if (!bucket) continue;
    const duration = Math.max(0, Number(record.duration) || 0);
    if (FOCUS_STAT_TYPES.has(record.type)) {
      bucket.focusSeconds += duration;
      bucket.timers += countsAsTimer(record) ? 1 : 0;
    } else if (BREAK_STAT_TYPES.has(record.type)) {
      bucket.breakSeconds += duration;
    } else if (record.type === "tasks") {
      bucket.tasks += duration > 0 ? duration : 1;
    }
  }

  for (const bucket of buckets) {
    bucket.focusMinutes = Math.round((bucket.focusSeconds / 60) * 10) / 10;
  }

  return buckets;
}

function buildDailyTrend(
  dayMap: Map<string, DayFocusMetrics>,
  todayMidnight: Date,
  numDays: number,
  useWeekdayLabel: boolean
): TrendPoint[] {
  const points: TrendPoint[] = [];

  for (let offset = numDays - 1; offset >= 0; offset--) {
    const d = addLocalDays(todayMidnight, -offset);
    const dateStr = toLocalDateString(d);
    const metrics = dayMap.get(dateStr);
    const focusSeconds = metrics
      ? metrics.pomodoro + metrics.countdown + metrics.stopwatch + metrics.taskEta
      : 0;
    const breakSeconds = metrics ? metrics.shortBreak + metrics.longBreak : 0;

    points.push({
      key: dateStr,
      label: useWeekdayLabel
        ? SHORT_WEEKDAYS[d.getDay()]!
        : formatShortMonthDay(d),
      fullLabel: formatFullDateLabel(dateStr),
      focusSeconds,
      focusMinutes: Math.round((focusSeconds / 60) * 10) / 10,
      breakSeconds,
      timers: metrics ? metrics.sessions : 0,
      tasks: metrics ? metrics.tasks : 0,
    });
  }

  return points;
}

function buildWeeklyTrend(
  dayMap: Map<string, DayFocusMetrics>,
  todayMidnight: Date,
  numWeeks: number
): TrendPoint[] {
  const points: TrendPoint[] = [];
  const totalDays = numWeeks * 7;

  for (let weekIdx = 0; weekIdx < numWeeks; weekIdx++) {
    const startOffset = totalDays - 1 - weekIdx * 7;
    const endOffset = Math.max(0, startOffset - 6);
    const startDate = addLocalDays(todayMidnight, -startOffset);
    const endDate = addLocalDays(todayMidnight, -endOffset);

    let focusSeconds = 0;
    let breakSeconds = 0;
    let timers = 0;
    let tasks = 0;

    for (let offset = startOffset; offset >= endOffset; offset--) {
      const d = addLocalDays(todayMidnight, -offset);
      const metrics = dayMap.get(toLocalDateString(d));
      if (!metrics) continue;
      focusSeconds +=
        metrics.pomodoro + metrics.countdown + metrics.stopwatch + metrics.taskEta;
      breakSeconds += metrics.shortBreak + metrics.longBreak;
      timers += metrics.sessions;
      tasks += metrics.tasks;
    }

    const startLabel = formatShortMonthDay(startDate);
    const endLabel = formatShortMonthDay(endDate);

    points.push({
      key: toLocalDateString(startDate),
      label: startLabel,
      fullLabel: `${startLabel} – ${endLabel}`,
      focusSeconds,
      focusMinutes: Math.round((focusSeconds / 60) * 10) / 10,
      breakSeconds,
      timers,
      tasks,
    });
  }

  return points;
}

function buildMonthlyTrend(
  records: readonly FocusStatRecord[],
  now: Date,
  timeframe: "1year" | "all"
): TrendPoint[] {
  const endYear = now.getFullYear();
  const endMonth = now.getMonth();

  let startYear = endYear;
  let startMonth = endMonth - 11;

  if (timeframe === "all") {
    if (records.length === 0) {
      startMonth = endMonth - 5;
    } else {
      let earliestDateStr = toLocalDateString(now);
      for (const r of records) {
        const ds = getRecordDateString(r);
        if (ds < earliestDateStr) earliestDateStr = ds;
      }
      const earliestDate = parseLocalDateString(earliestDateStr);
      if (!Number.isNaN(earliestDate.getTime())) {
        startYear = earliestDate.getFullYear();
        startMonth = earliestDate.getMonth();
      }
    }
  }

  const startDate = new Date(startYear, startMonth, 1);
  const endDate = new Date(endYear, endMonth, 1);

  const monthMap = new Map<string, TrendPoint>();
  const orderedKeys: string[] = [];

  const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
  while (cursor <= endDate) {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const key = `${y}-${String(m + 1).padStart(2, "0")}`;
    const shortYear = String(y).slice(-2);
    const point: TrendPoint = {
      key,
      label: `${SHORT_MONTHS[m]} '${shortYear}`,
      fullLabel: `${SHORT_MONTHS[m]} ${y}`,
      focusSeconds: 0,
      focusMinutes: 0,
      breakSeconds: 0,
      timers: 0,
      tasks: 0,
    };
    monthMap.set(key, point);
    orderedKeys.push(key);
    cursor.setMonth(cursor.getMonth() + 1);
  }

  for (const record of records) {
    const ds = getRecordDateString(record);
    const monthKey = ds.slice(0, 7);
    const bucket = monthMap.get(monthKey);
    if (!bucket) continue;
    const duration = Math.max(0, Number(record.duration) || 0);
    if (FOCUS_STAT_TYPES.has(record.type)) {
      bucket.focusSeconds += duration;
      bucket.timers += countsAsTimer(record) ? 1 : 0;
    } else if (BREAK_STAT_TYPES.has(record.type)) {
      bucket.breakSeconds += duration;
    } else if (record.type === "tasks") {
      bucket.tasks += duration > 0 ? duration : 1;
    }
  }

  return orderedKeys.map((key) => {
    const bucket = monthMap.get(key)!;
    bucket.focusMinutes = Math.round((bucket.focusSeconds / 60) * 10) / 10;
    return bucket;
  });
}

/**
 * Returns the inclusive start date string (YYYY-MM-DD) for a timeframe, or null for `all`.
 */
export function getTimeframeStartDate(
  timeframe: StatsTimeframe,
  now: Date = new Date()
): string | null {
  const todayMidnight = addLocalDays(now, 0);
  switch (timeframe) {
    case "today":
      return toLocalDateString(todayMidnight);
    case "week":
      return toLocalDateString(addLocalDays(todayMidnight, -6));
    case "month":
      return toLocalDateString(addLocalDays(todayMidnight, -29));
    case "3months":
      return toLocalDateString(addLocalDays(todayMidnight, -89));
    case "6months":
      return toLocalDateString(addLocalDays(todayMidnight, -181));
    case "1year":
      return toLocalDateString(addLocalDays(todayMidnight, -364));
    case "all":
      return null;
  }
}

/**
 * Pure aggregation engine supporting all 7 Flocus v2.6 timeframes, Focus Score,
 * streaks, trend series, and 6-month / 1-year Focus Calendar buckets.
 */
export function aggregateStats(
  records: readonly FocusStatRecord[],
  timeframe: StatsTimeframe = "today",
  now: Date = new Date()
): AggregatedStats {
  const todayMidnight = addLocalDays(now, 0);
  const todayStr = toLocalDateString(todayMidnight);
  const yesterdayStr = toLocalDateString(addLocalDays(todayMidnight, -1));
  const startDateStr = getTimeframeStartDate(timeframe, now);

  // Group all records by YYYY-MM-DD for calendar, daily trends, and Focus Score
  const dayMap = new Map<string, DayFocusMetrics>();
  const todayRecords: FocusStatRecord[] = [];
  const filteredRecords: FocusStatRecord[] = [];

  for (const record of records) {
    const ds = getRecordDateString(record);
    let metrics = dayMap.get(ds);
    if (!metrics) {
      metrics = createEmptyDayMetrics();
      dayMap.set(ds, metrics);
    }
    addRecordToDayMetrics(metrics, record);

    if (ds === todayStr) {
      todayRecords.push(record);
    }

    if (
      startDateStr === null ||
      (ds >= startDateStr && ds <= todayStr)
    ) {
      filteredRecords.push(record);
    }
  }

  // Aggregate KPI totals for the active timeframe
  let focusSeconds = 0;
  let breakSeconds = 0;
  let timersCompleted = 0;
  let tasksCompleted = 0;

  for (const record of filteredRecords) {
    const duration = Math.max(0, Number(record.duration) || 0);
    if (FOCUS_STAT_TYPES.has(record.type)) {
      focusSeconds += duration;
      timersCompleted += countsAsTimer(record) ? 1 : 0;
    } else if (BREAK_STAT_TYPES.has(record.type)) {
      breakSeconds += duration;
    } else if (record.type === "tasks") {
      tasksCompleted += duration > 0 ? duration : 1;
    }
  }

  // Streaks across full history
  const { currentStreak, longestStreak, lastActiveDate } = computeStreaks(
    records,
    now
  );

  // Today & Yesterday Focus Scores
  const todayMetrics = dayMap.get(todayStr) ?? createEmptyDayMetrics();
  const yesterdayMetrics = dayMap.get(yesterdayStr) ?? createEmptyDayMetrics();
  const scores = calculateDailyFocusScores(
    todayMetrics,
    yesterdayMetrics,
    currentStreak
  );

  // Trend series per timeframe
  let trendSeries: TrendPoint[];
  switch (timeframe) {
    case "today":
      trendSeries = buildHourlyTrend(todayRecords);
      break;
    case "week":
      trendSeries = buildDailyTrend(dayMap, todayMidnight, 7, true);
      break;
    case "month":
      trendSeries = buildDailyTrend(dayMap, todayMidnight, 30, false);
      break;
    case "3months":
      trendSeries = buildWeeklyTrend(dayMap, todayMidnight, 13);
      break;
    case "6months":
      trendSeries = buildWeeklyTrend(dayMap, todayMidnight, 26);
      break;
    case "1year":
      trendSeries = buildMonthlyTrend(filteredRecords, now, "1year");
      break;
    case "all":
      trendSeries = buildMonthlyTrend(records, now, "all");
      break;
  }

  // Focus Calendar: 26 weeks (182 days) & 52 weeks (364 days)
  const cal6m = buildCalendarWindow(dayMap, todayMidnight, 26 * 7);
  const cal1y = buildCalendarWindow(dayMap, todayMidnight, 52 * 7);

  return {
    timeframe,
    focusSeconds,
    breakSeconds,
    timersCompleted,
    tasksCompleted,
    currentStreak,
    longestStreak,
    lastActiveDate,
    todayFocusScore: scores.today.score,
    yesterdayFocusScore: scores.yesterday.score,
    todayScoreBreakdown: scores.today,
    yesterdayScoreBreakdown: scores.yesterday,
    trendSeries,
    calendarDays: {
      sixMonths: cal6m.days,
      oneYear: cal1y.days,
      maxHours6m: cal6m.maxHours,
      maxTimers6m: cal6m.maxTimers,
      maxHours1y: cal1y.maxHours,
      maxTimers1y: cal1y.maxTimers,
    },
  };
}

/**
 * Formats a duration in seconds cleanly matching Flocus v2.6 KPI cards
 * (e.g., "0s", "45s", "25m", "1h 20m", "3h").
 */
export function formatStatsDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe === 0) return "0s";
  if (safe < 60) return `${safe}s`;

  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}
