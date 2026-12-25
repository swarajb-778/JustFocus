import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { FocusStatRecord } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import {
  CALENDAR_LEVEL_COLORS,
  FocusCalendar,
  SettingsStatsPanel,
  StreakBadge,
  addLocalDays,
  aggregateStats,
  calculateDailyFocusScores,
  calculateFocusScore,
  calculateFocusScoreBreakdown,
  computeStreaks,
  createEmptyDayMetrics,
  formatStatsDuration,
  getStreakMultiplier,
  toLocalDateString,
  useStatsStore,
} from "../index";

// Recharts ResponsiveContainer needs ResizeObserver in jsdom
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver =
    MockResizeObserver as unknown as typeof ResizeObserver;
}

function makeRecord(
  id: string,
  date: Date,
  type: FocusStatRecord["type"],
  duration: number
): FocusStatRecord {
  return {
    id,
    date: toLocalDateString(date),
    timestamp: date.getTime(),
    type,
    duration,
  };
}

describe("Wave 2A — Focus Score Exact Algorithm (Flocus v2.6)", () => {
  it("applies all 4 streak multiplier tiers at exact boundaries", () => {
    expect(getStreakMultiplier(0)).toBe(1.0);
    expect(getStreakMultiplier(6)).toBe(1.0);
    expect(getStreakMultiplier(7)).toBe(1.05);
    expect(getStreakMultiplier(29)).toBe(1.05);
    expect(getStreakMultiplier(30)).toBe(1.1);
    expect(getStreakMultiplier(89)).toBe(1.1);
    expect(getStreakMultiplier(90)).toBe(1.15);
    expect(getStreakMultiplier(179)).toBe(1.15);
    expect(getStreakMultiplier(180)).toBe(1.2);
    expect(getStreakMultiplier(365)).toBe(1.2);
  });

  it("enforces strict healthy break ratio bounds (0.15 < ratio < 0.35)", () => {
    const base = {
      ...createEmptyDayMetrics(),
      sessions: 2,
      tasks: 2,
    };

    // Exactly 15% break (150 / 1000) -> 0 pts
    const exact15 = calculateFocusScoreBreakdown(
      { ...base, pomodoro: 850, shortBreak: 150 },
      0
    );
    expect(exact15.breakRatio).toBeCloseTo(0.15, 6);
    expect(exact15.breakPts).toBe(0);

    // Just above 15% (151 / 1000) -> 5 pts
    const above15 = calculateFocusScoreBreakdown(
      { ...base, pomodoro: 849, shortBreak: 151 },
      0
    );
    expect(above15.breakPts).toBe(5);

    // Healthy 25% using mixed focus & break types -> 5 pts
    const healthy25 = calculateFocusScoreBreakdown(
      {
        ...base,
        pomodoro: 300,
        countdown: 200,
        stopwatch: 150,
        taskEta: 100,
        shortBreak: 150,
        longBreak: 100,
      },
      0
    );
    expect(healthy25.breakRatio).toBeCloseTo(0.25, 6);
    expect(healthy25.breakPts).toBe(5);

    // Just below 35% (349 / 1000) -> 5 pts
    const below35 = calculateFocusScoreBreakdown(
      { ...base, pomodoro: 651, longBreak: 349 },
      0
    );
    expect(below35.breakPts).toBe(5);

    // Exactly 35% (350 / 1000) -> 0 pts
    const exact35 = calculateFocusScoreBreakdown(
      { ...base, pomodoro: 650, longBreak: 350 },
      0
    );
    expect(exact35.breakRatio).toBeCloseTo(0.35, 6);
    expect(exact35.breakPts).toBe(0);

    // Zero total duration -> 0 pts (no NaN)
    const zeroTime = calculateFocusScoreBreakdown(createEmptyDayMetrics(), 0);
    expect(zeroTime.breakRatio).toBe(0);
    expect(zeroTime.breakPts).toBe(0);
    expect(zeroTime.score).toBe(0);
  });

  it("caps sessionsPts at 40, tasksPts at 25, awards goal (>3) & streak (>2), and clamps final score to 100", () => {
    // 3 sessions -> no goal bonus; 2d streak -> no streak bonus
    const day3 = calculateFocusScoreBreakdown(
      {
        ...createEmptyDayMetrics(),
        sessions: 3,
        tasks: 2,
        pomodoro: 3000,
      },
      2
    );
    expect(day3.sessionsPts).toBe(30);
    expect(day3.tasksPts).toBe(10);
    expect(day3.goalPts).toBe(0);
    expect(day3.streakPts).toBe(0);
    expect(day3.score).toBe(Math.round((40 / 90) * 100)); // 44

    // 6 sessions (capped at 40), 8 tasks (capped at 25), goal (+10), streak 3 (+5), healthy break (+5)
    // base = 85 -> raw = 94.444... -> streak 3 multiplier 1.0 -> 94
    const maxNoMultiplier = calculateFocusScoreBreakdown(
      {
        ...createEmptyDayMetrics(),
        sessions: 6,
        tasks: 8,
        pomodoro: 4000,
        shortBreak: 1000, // 20% break ratio
      },
      3
    );
    expect(maxNoMultiplier.sessionsPts).toBe(40);
    expect(maxNoMultiplier.tasksPts).toBe(25);
    expect(maxNoMultiplier.goalPts).toBe(10);
    expect(maxNoMultiplier.streakPts).toBe(5);
    expect(maxNoMultiplier.breakPts).toBe(5);
    expect(maxNoMultiplier.score).toBe(94);

    // With >29d streak (1.10x): 94.444 * 1.10 = 103.88 -> clamped to 100
    expect(
      calculateFocusScore(
        {
          ...createEmptyDayMetrics(),
          sessions: 4,
          tasks: 5,
          pomodoro: 4000,
          shortBreak: 1000,
        },
        30
      )
    ).toBe(100);

    // Verify all 4 multipliers on a 50-pt raw base (raw = 50/90*100 = 55.5556)
    const sampleDay = {
      ...createEmptyDayMetrics(),
      sessions: 3, // 30
      tasks: 3, // 15
      pomodoro: 1000,
      shortBreak: 0,
    }; // +5 streak when streak > 2 => 50 pts total
    expect(calculateFocusScore(sampleDay, 3)).toBe(Math.round((50 / 90) * 100 * 1.0)); // 56
    expect(calculateFocusScore(sampleDay, 7)).toBe(Math.round((50 / 90) * 100 * 1.05)); // 58
    expect(calculateFocusScore(sampleDay, 30)).toBe(Math.round((50 / 90) * 100 * 1.1)); // 61
    expect(calculateFocusScore(sampleDay, 90)).toBe(Math.round((50 / 90) * 100 * 1.15)); // 64
    expect(calculateFocusScore(sampleDay, 180)).toBe(Math.round((50 / 90) * 100 * 1.2)); // 67
  });

  it("computes yesterday's Focus Score with Math.max(streakLength - 1, 0)", () => {
    const identicalDay = {
      ...createEmptyDayMetrics(),
      sessions: 3, // 30
      tasks: 2, // 10
      pomodoro: 1500,
    };

    // Streak = 3: today gets streakPts=5 (45/90*100=50), yesterday uses streak=2 -> streakPts=0 (40/90*100=44)
    const streak3 = calculateDailyFocusScores(identicalDay, identicalDay, 3);
    expect(streak3.today.streakPts).toBe(5);
    expect(streak3.today.score).toBe(50);
    expect(streak3.yesterday.streakPts).toBe(0);
    expect(streak3.yesterday.score).toBe(44);

    // Streak = 7: today gets 1.05x, yesterday uses streak=6 -> 1.0x
    const streak7 = calculateDailyFocusScores(identicalDay, identicalDay, 7);
    expect(streak7.today.multiplier).toBe(1.05);
    expect(streak7.yesterday.multiplier).toBe(1.0);
    expect(streak7.today.score).toBe(53);
    expect(streak7.yesterday.score).toBe(50);

    // Streak = 0: yesterday clamps to 0 cleanly
    const streak0 = calculateDailyFocusScores(identicalDay, identicalDay, 0);
    expect(streak0.yesterday.score).toBe(44);
  });
});

describe("Wave 2A — Streaks & 7-Timeframe Aggregation Engine", () => {
  const fixedNow = new Date(2026, 11, 9, 14, 30, 0); // Dec 9, 2026 2:30 PM local

  it("computes currentStreak and longestStreak accurately and ignores task-only days", () => {
    const records: FocusStatRecord[] = [
      // Historical 4-day streak (20 to 17 days ago)
      makeRecord("h1", addLocalDays(fixedNow, -20), "pomodoro", 1500),
      makeRecord("h2", addLocalDays(fixedNow, -19), "countdown", 1200),
      makeRecord("h3", addLocalDays(fixedNow, -18), "stopwatch", 900),
      makeRecord("h4", addLocalDays(fixedNow, -17), "taskEta", 600),
      // Task-only day should NOT extend streak
      makeRecord("t1", addLocalDays(fixedNow, -16), "tasks", 1),
      // Current 2-day streak (yesterday + today)
      makeRecord("c1", addLocalDays(fixedNow, -1), "pomodoro", 1500),
      makeRecord("c2", fixedNow, "pomodoro", 1500),
    ];

    const streaks = computeStreaks(records, fixedNow);
    expect(streaks.currentStreak).toBe(2);
    expect(streaks.longestStreak).toBe(4);
    expect(streaks.lastActiveDate).toBe("2026-12-09");
  });

  it("leaves out a task that was unticked again", () => {
    const records = [
      makeRecord("done", fixedNow, "tasks", 1),
      makeRecord("unticked", fixedNow, "tasks", 0),
    ];
    // Each of these builds its trend in a different way
    for (const timeframe of ["today", "week", "1year"] as const) {
      const { tasksCompleted, trendSeries } = aggregateStats(records, timeframe, fixedNow);
      expect(tasksCompleted).toBe(1);
      expect(trendSeries.reduce((sum, point) => sum + point.tasks, 0)).toBe(1);
    }
  });

  it("aggregates KPI totals, trend series granularities, and calendar buckets across all 7 timeframes", () => {
    const todayMorning = new Date(2026, 11, 9, 9, 15, 0);
    const todayAfternoon = new Date(2026, 11, 9, 14, 15, 0);
    const threeDaysAgo = addLocalDays(fixedNow, -3);
    const twentyDaysAgo = addLocalDays(fixedNow, -20);
    const sixtyDaysAgo = addLocalDays(fixedNow, -60);
    const hundredTwentyDaysAgo = addLocalDays(fixedNow, -120);
    const twoFiftyDaysAgo = addLocalDays(fixedNow, -250);
    const fourHundredDaysAgo = addLocalDays(fixedNow, -400);

    const records: FocusStatRecord[] = [
      makeRecord("r1", todayMorning, "pomodoro", 1500),
      makeRecord("r2", todayMorning, "shortBreak", 300),
      makeRecord("r3", todayAfternoon, "countdown", 1200),
      makeRecord("r4", todayAfternoon, "tasks", 1),
      makeRecord("r5", threeDaysAgo, "pomodoro", 1800),
      makeRecord("r6", twentyDaysAgo, "stopwatch", 2400),
      makeRecord("r7", sixtyDaysAgo, "taskEta", 1500),
      makeRecord("r8", hundredTwentyDaysAgo, "pomodoro", 3000),
      makeRecord("r9", twoFiftyDaysAgo, "pomodoro", 3600),
      makeRecord("r10", fourHundredDaysAgo, "pomodoro", 4200),
    ];

    const todayAgg = aggregateStats(records, "today", fixedNow);
    expect(todayAgg.focusSeconds).toBe(2700);
    expect(todayAgg.breakSeconds).toBe(300);
    expect(todayAgg.timersCompleted).toBe(2);
    expect(todayAgg.tasksCompleted).toBe(1);
    expect(todayAgg.trendSeries).toHaveLength(24);
    expect(todayAgg.trendSeries[9]?.focusSeconds).toBe(1500);
    expect(todayAgg.trendSeries[14]?.focusSeconds).toBe(1200);

    const weekAgg = aggregateStats(records, "week", fixedNow);
    expect(weekAgg.focusSeconds).toBe(2700 + 1800);
    expect(weekAgg.timersCompleted).toBe(3);
    expect(weekAgg.trendSeries).toHaveLength(7);

    const monthAgg = aggregateStats(records, "month", fixedNow);
    expect(monthAgg.focusSeconds).toBe(2700 + 1800 + 2400);
    expect(monthAgg.trendSeries).toHaveLength(30);

    const qAgg = aggregateStats(records, "3months", fixedNow);
    expect(qAgg.focusSeconds).toBe(2700 + 1800 + 2400 + 1500);
    expect(qAgg.trendSeries).toHaveLength(13);

    const sixMAgg = aggregateStats(records, "6months", fixedNow);
    expect(sixMAgg.focusSeconds).toBe(2700 + 1800 + 2400 + 1500 + 3000);
    expect(sixMAgg.trendSeries).toHaveLength(26);

    const yearAgg = aggregateStats(records, "1year", fixedNow);
    expect(yearAgg.focusSeconds).toBe(2700 + 1800 + 2400 + 1500 + 3000 + 3600);
    expect(yearAgg.trendSeries).toHaveLength(12);

    const allAgg = aggregateStats(records, "all", fixedNow);
    expect(allAgg.focusSeconds).toBe(
      2700 + 1800 + 2400 + 1500 + 3000 + 3600 + 4200
    );
    expect(allAgg.timersCompleted).toBe(8);
    expect(allAgg.trendSeries.length).toBeGreaterThanOrEqual(12);

    // Calendar days check: 182 (6 months) & 364 (1 year)
    expect(todayAgg.calendarDays.sixMonths).toHaveLength(182);
    expect(todayAgg.calendarDays.oneYear).toHaveLength(364);
    expect(todayAgg.calendarDays.sixMonths[181]?.date).toBe("2026-12-09");
    expect(todayAgg.calendarDays.sixMonths[181]?.timers).toBe(2);
    expect(todayAgg.calendarDays.sixMonths[181]?.hoursLevel).toBeGreaterThan(0);

    // Duration formatting
    expect(formatStatsDuration(0)).toBe("0s");
    expect(formatStatsDuration(45)).toBe("45s");
    expect(formatStatsDuration(1500)).toBe("25m");
    expect(formatStatsDuration(4800)).toBe("1h 20m");
    expect(formatStatsDuration(7200)).toBe("2h");
  });
});

describe("Wave 2A — Stats UI Components (StreakBadge, FocusCalendar, SettingsStatsPanel)", () => {
  beforeEach(() => {
    cleanup();
    useSettingsStore.getState().resetSettings();
    useStatsStore.getState().resetStore();
    useAppStore.setState({ dashboardMode: "focus", settingsOpen: false });
  });

  it("StreakBadge renders in Focus mode when showStreaks is true and hides otherwise", () => {
    const openSpy = vi.spyOn(useAppStore.getState(), "openSettings");
    const { rerender } = render(
      <StreakBadge currentStreak={5} longestStreak={12} />
    );

    const badge = screen.getByTestId("streak-badge");
    expect(screen.getByTestId("streak-badge-count").textContent).toBe("5");

    // Hover shows tooltip with current & longest streak
    fireEvent.mouseEnter(badge.parentElement!);
    expect(screen.getByRole("tooltip").textContent).toContain("5 days streak");
    expect(screen.getByRole("tooltip").textContent).toContain("12 days");

    fireEvent.click(badge);
    expect(openSpy).toHaveBeenCalledWith("stats");

    // Disable showStreaks -> hidden
    act(() => {
      useSettingsStore
        .getState()
        .setSetting("pomodorotimer", "showStreaks", false);
    });
    rerender(<StreakBadge currentStreak={5} longestStreak={12} />);
    expect(screen.queryByTestId("streak-badge")).toBeNull();

    // Re-enable showStreaks but switch to Home mode -> hidden
    act(() => {
      useSettingsStore
        .getState()
        .setSetting("pomodorotimer", "showStreaks", true);
      useAppStore.setState({ dashboardMode: "home" });
    });
    rerender(<StreakBadge currentStreak={5} longestStreak={12} />);
    expect(screen.queryByTestId("streak-badge")).toBeNull();
  });

  it("FocusCalendar toggles 6 months/1 year & Hours/Timers and shows tooltips", () => {
    const fixedNow = new Date(2026, 11, 9, 12, 0, 0);
    const records: FocusStatRecord[] = [
      makeRecord("c1", fixedNow, "pomodoro", 5400), // 1.5h
      makeRecord("c2", fixedNow, "pomodoro", 1800), // +0.5h = 2h, 2 timers
    ];
    const agg = aggregateStats(records, "today", fixedNow);

    render(<FocusCalendar calendarDays={agg.calendarDays} />);

    expect(screen.getAllByTestId("calendar-cell")).toHaveLength(182);
    expect(CALENDAR_LEVEL_COLORS[0]).toBe("#1b1829");
    expect(CALENDAR_LEVEL_COLORS[4]).toBe("#7432ff");

    // Switch to 1 year
    fireEvent.click(screen.getByRole("button", { name: "1 year" }));
    expect(screen.getAllByTestId("calendar-cell")).toHaveLength(364);

    // Switch to Timers and hover today's cell
    fireEvent.click(screen.getByRole("button", { name: "Timers" }));
    const cells = screen.getAllByTestId("calendar-cell");
    const todayCell = cells[cells.length - 1]!;
    fireEvent.focus(todayCell);
    expect(screen.getByTestId("focus-calendar-tooltip").textContent).toContain(
      "2 timers"
    );
  });

  it("SettingsStatsPanel switches all 7 timeframes, displays all 6 KPI cards, and refreshes", () => {
    const fixedNow = new Date(2026, 11, 9, 15, 0, 0);
    const records: FocusStatRecord[] = [
      makeRecord("s1", fixedNow, "pomodoro", 3600),
      makeRecord("s2", fixedNow, "shortBreak", 900),
      makeRecord("s3", fixedNow, "tasks", 1),
      makeRecord("s4", addLocalDays(fixedNow, -2), "pomodoro", 1800),
    ];

    render(<SettingsStatsPanel records={records} now={fixedNow} />);

    // All 7 timeframe pills
    for (const label of [
      "Today",
      "Week",
      "Month",
      "3 Months",
      "6 Months",
      "1 Year",
      "All Time",
    ]) {
      expect(screen.getByRole("tab", { name: label })).toBeTruthy();
    }

    // Today metrics
    expect(screen.getByTestId("kpi-focus-time-value").textContent).toBe("1h");
    expect(screen.getByTestId("kpi-break-time-value").textContent).toBe("15m");
    expect(screen.getByTestId("kpi-timers-value").textContent).toBe("1");
    expect(screen.getByTestId("kpi-tasks-completed-value").textContent).toBe("1");
    expect(screen.getByTestId("kpi-current-streak-value").textContent).toBe(
      "1 day"
    );

    // Switch to Week -> includes 2-days-ago record (+30m)
    fireEvent.click(screen.getByRole("tab", { name: "Week" }));
    expect(screen.getByTestId("kpi-focus-time-value").textContent).toBe("1h 30m");
    expect(screen.getByTestId("kpi-timers-value").textContent).toBe("2");

    // Toggle Trend chart to Bar and click Refresh stats
    fireEvent.click(screen.getByRole("button", { name: "Bar" }));
    fireEvent.click(screen.getByRole("button", { name: "Refresh stats" }));
    expect(screen.getByTestId("stats-last-calculated").textContent).toContain(
      "Last calculated:"
    );
  });
});
