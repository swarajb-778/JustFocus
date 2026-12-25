import type { SupabaseClient } from "@supabase/supabase-js";
import type { FocusSessionRecord, FocusStatRecord } from "@/types";
import { justFocusDb } from "@/db/indexedDb";
import { notifyStatsUpdated } from "@/features/stats/useStatsStore";
import { chunk, fetchAllRows } from "@/lib/supabase/rows";
import { diffStats } from "./merge";

const UPSERT_BATCH_SIZE = 500;
const RECENT_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

interface CloudRow {
  id: string;
  created_at: string;
}

interface StatRow extends CloudRow {
  date: string;
  timestamp_ms: number;
  duration: number;
  expected: number | null;
  type: FocusStatRecord["type"];
}

interface SessionRow extends CloudRow {
  started_at: number;
  ended_at: number;
  focus_seconds: number;
  break_seconds: number;
  timers_completed: number;
  tasks_completed: number;
  end_reason: FocusSessionRecord["endReason"];
  rating: number | null;
}

/** A table's rows as last seen by this page. */
interface RowCache<T> {
  userId: string;
  rows: ReadonlyMap<string, T>;
  /** Newest `created_at`, kept as text because `Date` would cut off microseconds. */
  cursor: string;
}

let statsCache: RowCache<FocusStatRecord> | null = null;
let sessionsCache: RowCache<FocusSessionRecord> | null = null;

/**
 * Brings the cache up to date. The first sync of a page load reads the whole
 * history; later ones only read rows that are new or recent enough to change.
 */
async function pullRows<Row extends CloudRow, T>(options: {
  supabase: SupabaseClient;
  userId: string;
  table: string;
  columns: string;
  timeColumn: string;
  parse: (row: Row) => T;
  cache: RowCache<T> | null;
}): Promise<RowCache<T>> {
  const { supabase, userId, table, columns, timeColumn, parse } = options;
  const isUsable = options.cache?.userId === userId && options.cache.cursor;
  const cache = isUsable ? options.cache : null;
  const rows = await fetchAllRows<Row>((from, to) => {
    const query = supabase.from(table).select(columns).eq("user_id", userId);
    const scoped = cache
      ? query.or(
          `created_at.gt."${cache.cursor}",${timeColumn}.gte.${Date.now() - RECENT_WINDOW_MS}`
        )
      : query;
    return scoped.order("id").range(from, to);
  });
  return {
    userId,
    rows: new Map([
      ...(cache?.rows ?? []),
      ...rows.map((row) => [row.id, parse(row)] as const),
    ]),
    cursor: rows.reduce(
      (latest, row) => (row.created_at > latest ? row.created_at : latest),
      cache?.cursor ?? ""
    ),
  };
}

function withPushedRows<T extends { id: string }>(
  cache: RowCache<T>,
  pushed: readonly T[]
): RowCache<T> {
  return {
    ...cache,
    rows: new Map([...cache.rows, ...pushed.map((row) => [row.id, row] as const)]),
  };
}

function toCount(value: number): number {
  return Math.max(0, Math.round(value) || 0);
}

function fromStatRow(row: StatRow): FocusStatRecord {
  return {
    id: row.id,
    date: row.date,
    timestamp: Number(row.timestamp_ms),
    duration: row.duration,
    ...(row.expected === null ? {} : { expected: row.expected }),
    type: row.type,
  };
}

function toStatRow(stat: FocusStatRecord, userId: string) {
  return {
    id: stat.id,
    user_id: userId,
    date: stat.date,
    timestamp_ms: Math.round(stat.timestamp),
    duration: toCount(stat.duration),
    expected: stat.expected === undefined ? null : Math.round(stat.expected),
    type: stat.type,
  };
}

export async function syncStats(
  supabase: SupabaseClient,
  userId: string
): Promise<void> {
  const cache = await pullRows<StatRow, FocusStatRecord>({
    supabase,
    userId,
    table: "focus_stats",
    columns: "id, date, timestamp_ms, duration, expected, type, created_at",
    timeColumn: "timestamp_ms",
    parse: fromStatRow,
    cache: statsCache,
  });
  const { toInsert, toUpdate, toPull } = diffStats(
    await justFocusDb.getAllStats(),
    cache.rows
  );

  if (toPull.length > 0) {
    await justFocusDb.bulkPutStats(toPull);
    notifyStatsUpdated();
  }
  for (const batch of chunk(toInsert, UPSERT_BATCH_SIZE)) {
    const { error } = await supabase.from("focus_stats").upsert(
      batch.map((stat) => toStatRow(stat, userId)),
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) throw error;
  }
  for (const batch of chunk(toUpdate, UPSERT_BATCH_SIZE)) {
    const { error } = await supabase.from("focus_stats").upsert(
      batch.map((stat) => toStatRow(stat, userId)),
      { onConflict: "id" }
    );
    if (error) throw error;
  }

  statsCache = withPushedRows(cache, [...toInsert, ...toUpdate]);
}

function fromSessionRow(row: SessionRow): FocusSessionRecord {
  return {
    id: row.id,
    startedAt: Number(row.started_at),
    endedAt: Number(row.ended_at),
    focusSeconds: row.focus_seconds,
    breakSeconds: row.break_seconds,
    timersCompleted: row.timers_completed,
    tasksCompleted: row.tasks_completed,
    endReason: row.end_reason,
    ...(row.rating === null
      ? {}
      : { rating: row.rating as FocusSessionRecord["rating"] }),
  };
}

export async function syncSessions(
  supabase: SupabaseClient,
  userId: string
): Promise<void> {
  const cache = await pullRows<SessionRow, FocusSessionRecord>({
    supabase,
    userId,
    table: "focus_sessions",
    columns:
      "id, started_at, ended_at, focus_seconds, break_seconds, timers_completed, tasks_completed, end_reason, rating, created_at",
    timeColumn: "ended_at",
    parse: fromSessionRow,
    cache: sessionsCache,
  });
  const remote = cache.rows;
  const local = await justFocusDb.getAllSessions();
  const localById = new Map(local.map((session) => [session.id, session]));

  // A finished session never changes except for its rating.
  const toPull = Array.from(remote.values()).filter((session) => {
    const mine = localById.get(session.id);
    return !mine || (mine.rating === undefined && session.rating !== undefined);
  });
  for (const session of toPull) {
    await justFocusDb.putSession(session);
  }

  const toRow = (session: FocusSessionRecord) => ({
    id: session.id,
    user_id: userId,
    started_at: Math.round(session.startedAt),
    ended_at: Math.round(session.endedAt),
    focus_seconds: toCount(session.focusSeconds),
    break_seconds: toCount(session.breakSeconds),
    timers_completed: toCount(session.timersCompleted),
    tasks_completed: toCount(session.tasksCompleted),
    end_reason: session.endReason,
    rating: session.rating ?? null,
  });
  const created = local.filter((session) => !remote.has(session.id));
  const rated = local.filter((session) => {
    const other = remote.get(session.id);
    return (
      other !== undefined &&
      session.rating !== undefined &&
      session.rating !== other.rating
    );
  });
  for (const batch of chunk(created, UPSERT_BATCH_SIZE)) {
    const { error } = await supabase
      .from("focus_sessions")
      .upsert(batch.map(toRow), { onConflict: "id", ignoreDuplicates: true });
    if (error) throw error;
  }
  for (const batch of chunk(rated, UPSERT_BATCH_SIZE)) {
    const { error } = await supabase
      .from("focus_sessions")
      .upsert(batch.map(toRow), { onConflict: "id" });
    if (error) throw error;
  }
  sessionsCache = withPushedRows(cache, [...created, ...rated]);
}
