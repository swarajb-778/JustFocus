import { NextResponse } from "next/server";
import type {
  FocusSessionRecord,
  FocusStatRecord,
  PartialSettingsOverlay,
  StreakData,
  TaskItem,
  UserProfile,
} from "@/types";
import {
  getSupabaseServerClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

interface SyncPostPayload {
  profile?: Partial<UserProfile>;
  settings?: PartialSettingsOverlay;
  tasks?: TaskItem[];
  stats?: FocusStatRecord[];
  sessions?: FocusSessionRecord[];
  streak?: StreakData;
}

export async function GET() {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({
      ok: true,
      mode: "local",
      configured: false,
      syncedAt: null,
    });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({
      ok: true,
      mode: "local",
      configured: false,
      syncedAt: null,
    });
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      {
        ok: false,
        mode: "cloud",
        configured: true,
        error: "Sign in to sync your JustFocus data across devices.",
      },
      { status: 401 }
    );
  }

  const [
    profileRes,
    settingsRes,
    tasksRes,
    statsRes,
    sessionsRes,
    streakRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, first_name, last_name, dashboard_name, timezone, avatar_url")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("user_settings")
      .select("settings, updated_at")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("tasks")
      .select(
        "ulid, name, emoji, tag_color, duration_sec, completed, sort_order, parent_ulid, later, updated_at"
      )
      .eq("user_id", user.id)
      .order("sort_order", { ascending: true }),
    supabase
      .from("focus_stats")
      .select("id, date, timestamp_ms, duration, expected, type")
      .eq("user_id", user.id)
      .order("timestamp_ms", { ascending: true })
      .limit(2000),
    supabase
      .from("focus_sessions")
      .select(
        "id, started_at, ended_at, focus_seconds, break_seconds, timers_completed, tasks_completed, end_reason, rating"
      )
      .eq("user_id", user.id)
      .order("ended_at", { ascending: false })
      .limit(500),
    supabase
      .from("streaks")
      .select("current_streak, longest_streak, last_active_date")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const tasks: TaskItem[] = (tasksRes.data ?? []).map((row) => ({
    ulid: row.ulid,
    name: row.name,
    emoji: row.emoji,
    tagColor: row.tag_color ?? null,
    durationSec: row.duration_sec,
    completed: row.completed,
    order: row.sort_order,
    parentUlid: row.parent_ulid ?? null,
    later: row.later,
    updatedAt: Number(row.updated_at),
  }));

  const stats: FocusStatRecord[] = (statsRes.data ?? []).map((row) => ({
    id: row.id,
    date: row.date,
    timestamp: Number(row.timestamp_ms),
    duration: row.duration,
    ...(row.expected !== null && row.expected !== undefined
      ? { expected: row.expected }
      : {}),
    type: row.type,
  }));

  const sessions: FocusSessionRecord[] = (sessionsRes.data ?? []).map((row) => ({
    id: row.id,
    startedAt: Number(row.started_at),
    endedAt: Number(row.ended_at),
    focusSeconds: row.focus_seconds,
    breakSeconds: row.break_seconds,
    timersCompleted: row.timers_completed,
    tasksCompleted: row.tasks_completed,
    endReason: row.end_reason,
    ...(row.rating !== null && row.rating !== undefined
      ? { rating: row.rating }
      : {}),
  }));

  const profile: UserProfile | null = profileRes.data
    ? {
        id: profileRes.data.id,
        email: profileRes.data.email ?? user.email ?? "",
        firstName: profileRes.data.first_name ?? null,
        lastName: profileRes.data.last_name ?? null,
        dashboardName: profileRes.data.dashboard_name ?? null,
        timezone: profileRes.data.timezone ?? "UTC",
        avatarUrl: profileRes.data.avatar_url ?? null,
      }
    : {
        id: user.id,
        email: user.email ?? "",
      };

  const streak: StreakData | null = streakRes.data
    ? {
        currentStreak: streakRes.data.current_streak,
        longestStreak: streakRes.data.longest_streak,
        lastActiveDate: streakRes.data.last_active_date ?? null,
      }
    : null;

  return NextResponse.json({
    ok: true,
    mode: "cloud",
    configured: true,
    syncedAt: new Date().toISOString(),
    data: {
      profile,
      settings: (settingsRes.data?.settings as PartialSettingsOverlay | null) ?? null,
      tasks,
      stats,
      sessions,
      streak,
    },
  });
}

export async function POST(request: Request) {
  if (!isSupabaseServerConfigured()) {
    return NextResponse.json({
      ok: true,
      mode: "local",
      configured: false,
      syncedAt: new Date().toISOString(),
    });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({
      ok: true,
      mode: "local",
      configured: false,
      syncedAt: new Date().toISOString(),
    });
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      {
        ok: false,
        mode: "cloud",
        configured: true,
        error: "Sign in to sync your JustFocus data across devices.",
      },
      { status: 401 }
    );
  }

  let body: SyncPostPayload;
  try {
    body = (await request.json()) as SyncPostPayload;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const errors: string[] = [];

  if (body.profile && typeof body.profile === "object") {
    const { error } = await supabase.from("profiles").upsert({
      id: user.id,
      email: body.profile.email ?? user.email ?? null,
      first_name: body.profile.firstName ?? null,
      last_name: body.profile.lastName ?? null,
      dashboard_name: body.profile.dashboardName ?? null,
      timezone: body.profile.timezone ?? "UTC",
      avatar_url: body.profile.avatarUrl ?? null,
    });
    if (error) errors.push(`profile: ${error.message}`);
  }

  if (body.settings && typeof body.settings === "object") {
    const { error } = await supabase.from("user_settings").upsert({
      user_id: user.id,
      settings: body.settings,
      app_version: "2.6",
    });
    if (error) errors.push(`settings: ${error.message}`);
  }

  if (Array.isArray(body.tasks)) {
    const rows = body.tasks.map((task) => ({
      ulid: task.ulid,
      user_id: user.id,
      name: task.name,
      emoji: task.emoji ?? "",
      tag_color: task.tagColor ?? null,
      duration_sec: Math.min(86400, Math.max(0, Math.round(task.durationSec ?? 900))),
      completed: Boolean(task.completed),
      sort_order: Math.round(task.order ?? 0),
      parent_ulid: task.parentUlid ?? null,
      later: Boolean(task.later),
      updated_at: Math.round(task.updatedAt ?? Date.now()),
    }));

    if (rows.length > 0) {
      // Upsert parents first so foreign key `parent_ulid` is always satisfied
      const parents = rows.filter((r) => !r.parent_ulid);
      const children = rows.filter((r) => Boolean(r.parent_ulid));

      if (parents.length > 0) {
        const { error } = await supabase.from("tasks").upsert(parents);
        if (error) errors.push(`tasks(parents): ${error.message}`);
      }
      if (children.length > 0) {
        const { error } = await supabase.from("tasks").upsert(children);
        if (error) errors.push(`tasks(subtasks): ${error.message}`);
      }
    }
  }

  if (Array.isArray(body.stats) && body.stats.length > 0) {
    const statRows = body.stats.map((stat) => ({
      id: stat.id,
      user_id: user.id,
      date: stat.date,
      timestamp_ms: Math.round(stat.timestamp),
      duration: Math.max(0, Math.round(stat.duration)),
      expected: stat.expected !== undefined ? Math.round(stat.expected) : null,
      type: stat.type,
    }));
    const { error } = await supabase
      .from("focus_stats")
      .upsert(statRows, { onConflict: "id" });
    if (error) errors.push(`stats: ${error.message}`);
  }

  if (Array.isArray(body.sessions) && body.sessions.length > 0) {
    const sessionRows = body.sessions.map((session) => ({
      id: session.id,
      user_id: user.id,
      started_at: Math.round(session.startedAt),
      ended_at: Math.round(session.endedAt),
      focus_seconds: Math.max(0, Math.round(session.focusSeconds)),
      break_seconds: Math.max(0, Math.round(session.breakSeconds)),
      timers_completed: Math.max(0, Math.round(session.timersCompleted)),
      tasks_completed: Math.max(0, Math.round(session.tasksCompleted)),
      end_reason: session.endReason,
      rating: session.rating ?? null,
    }));
    const { error } = await supabase
      .from("focus_sessions")
      .upsert(sessionRows, { onConflict: "id" });
    if (error) errors.push(`sessions: ${error.message}`);
  }

  if (body.streak && typeof body.streak === "object") {
    const { error } = await supabase.from("streaks").upsert({
      user_id: user.id,
      current_streak: Math.max(0, Math.round(body.streak.currentStreak)),
      longest_streak: Math.max(0, Math.round(body.streak.longestStreak)),
      last_active_date: body.streak.lastActiveDate ?? null,
    });
    if (error) errors.push(`streak: ${error.message}`);
  }

  if (errors.length > 0) {
    return NextResponse.json(
      {
        ok: false,
        mode: "cloud",
        configured: true,
        error: errors.join("; "),
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    mode: "cloud",
    configured: true,
    syncedAt: new Date().toISOString(),
  });
}
