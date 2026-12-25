import type { NextResponse } from "next/server";
import { databaseUnavailable, jsonError, type ApiDatabase } from "./http";

const WINDOW_MS = 60 * 60 * 1000;
export const MAX_PER_PERSON = 20;
/** The database can't tell guests apart, so all of them share one budget. */
export const MAX_FOR_ALL_GUESTS = 200;

const TABLES = {
  rooms: { ownerColumn: "host_id", label: "rooms" },
  presets: { ownerColumn: "owner_id", label: "share links" },
} as const;

/** When each visitor created something during the last hour. */
let recentCreations: ReadonlyMap<string, readonly number[]> = new Map();

/** Also remembers this creation, unless it is one too many. */
function isVisitorOverLimit(visitor: string, now: number): boolean {
  // Dropping everyone who has been quiet keeps the map from growing for ever
  const recent = new Map(
    Array.from(recentCreations)
      .map(([key, times]) => [key, times.filter((t) => now - t < WINDOW_MS)] as const)
      .filter(([, times]) => times.length > 0)
  );
  const times = recent.get(visitor) ?? [];
  const isOver = times.length >= MAX_PER_PERSON;
  recentCreations = isOver
    ? recent
    : new Map([...recent, [visitor, [...times, now]]]);
  return isOver;
}

interface CreationAttempt {
  request: Request;
  table: keyof typeof TABLES;
  database: ApiDatabase | null;
  userId: string | null;
}

/**
 * Keeps scripts from filling up the database; people never get near these numbers.
 * Returns the refusal, or `null` when the room or link may be created.
 *
 * ponytail: visitors are counted in the memory of this server instance, and requests
 * sent at the same moment can slip past the database count. If that is ever abused,
 * a rate limit rule in the Vercel Firewall counts exactly and across instances.
 */
export async function refuseIfTooMany({
  request,
  table,
  database,
  userId,
}: CreationAttempt): Promise<NextResponse | null> {
  const { ownerColumn, label } = TABLES[table];
  const refusal = () =>
    jsonError(
      `Too many ${label} were created in the last hour. Please try again later.`,
      429
    );
  const now = Date.now();

  // Vercel sets this header itself, so a script can't invent a new address each time
  const address = request.headers.get("x-real-ip");
  if (address && isVisitorOverLimit(`${table}:${address}`, now)) return refusal();
  if (!database) return null;

  const recentRows = database.client
    .from(table)
    .select("id", { count: "exact", head: true })
    .gte("created_at", new Date(now - WINDOW_MS).toISOString());
  const { count, error } = await (userId
    ? recentRows.eq(ownerColumn, userId)
    : recentRows.is(ownerColumn, null));
  if (error) return databaseUnavailable(error);
  const limit = userId ? MAX_PER_PERSON : MAX_FOR_ALL_GUESTS;
  return (count ?? 0) >= limit ? refusal() : null;
}
