import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_FOR_ALL_GUESTS,
  MAX_PER_PERSON,
  refuseIfTooMany,
} from "@/app/api/_lib/creationLimit";
import type { ApiDatabase } from "@/app/api/_lib/http";
import { clearMemoryStore } from "@/app/api/_lib/memoryStore";
import { POST as createPreset } from "@/app/api/presets/route";
import { POST as createRoom } from "@/app/api/rooms/route";

const HOUR_MS = 60 * 60 * 1000;

/** What the routes find on the server; nothing means local mode without Supabase. */
const server: { database: ApiDatabase | null; userId: string | null } = {
  database: null,
  userId: null,
};
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServiceClient: () => server.database?.client ?? null,
  getSupabaseServerClient: async () =>
    server.database && {
      auth: {
        getUser: async () => ({
          data: { user: server.userId ? { id: server.userId } : null },
        }),
      },
    },
}));

const requestFrom = (ip: string, body: unknown = {}) =>
  new Request("http://localhost:3000/api", {
    method: "POST",
    headers: { "x-real-ip": ip },
    body: JSON.stringify(body),
  });

const CREATE = {
  rooms: (ip: string) => createRoom(requestFrom(ip, { name: "Club" })),
  presets: (ip: string) =>
    createPreset(requestFrom(ip, { options: { clock: { clockStyle: "24h" } } })),
};

type Row = Record<string, string | null>;

const rows = (count: number, owner: Row, minutesAgo = 5): Row[] =>
  Array.from({ length: count }, () => ({
    ...owner,
    created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
  }));

/** Just enough of Supabase's query builder to count the rows of a table. */
function databaseWith(
  tables: Record<string, Row[]>,
  error: unknown = null
): ApiDatabase {
  const query = (found: Row[]): object => ({
    select: () => query(found),
    gte: (column: string, value: string) =>
      query(found.filter((row) => (row[column] ?? "") >= value)),
    eq: (column: string, value: string) =>
      query(found.filter((row) => row[column] === value)),
    is: (column: string, value: null) =>
      query(found.filter((row) => row[column] === value)),
    then: (resolve: (answer: unknown) => void) =>
      resolve({ count: error ? null : found.length, error }),
  });
  const client = {
    from: (table: string) => query(tables[table] ?? []),
  } as unknown as SupabaseClient;
  return { client, bypassesRls: true };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  Object.assign(server, { database: null, userId: null });
  clearMemoryStore();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("creating rooms and share links far faster than a person would", () => {
  it.each([
    ["rooms", "presets", "203.0.113.1"],
    ["presets", "rooms", "203.0.113.2"],
  ] as const)("is refused for %s, for that visitor only", async (kind, other, ip) => {
    for (let i = 0; i < MAX_PER_PERSON; i += 1) {
      expect((await CREATE[kind](ip)).status).toBe(201);
    }
    const refused = await CREATE[kind](ip);
    expect(refused.status).toBe(429);
    expect((await refused.json()).error).toMatch(/try again later/i);

    expect((await CREATE[kind]("203.0.113.99")).status).toBe(201);
    expect((await CREATE[other](ip)).status).toBe(201);

    vi.setSystemTime(Date.now() + HOUR_MS);
    expect((await CREATE[kind](ip)).status).toBe(201);
  });

  // Every server instance has its own memory, so the database has the last word
  const ask = (database: ApiDatabase, userId: string | null) =>
    refuseIfTooMany({
      request: new Request("http://localhost:3000/api", { method: "POST" }),
      table: "rooms",
      database,
      userId,
    });

  it("gives every account a budget of its own, and all guests together one", async () => {
    const database = databaseWith({
      rooms: [
        ...rows(MAX_FOR_ALL_GUESTS, { host_id: null }),
        ...rows(MAX_PER_PERSON, { host_id: "busy" }),
        ...rows(MAX_PER_PERSON - 1, { host_id: "normal" }),
      ],
    });
    expect((await ask(database, null))?.status).toBe(429);
    expect((await ask(database, "busy"))?.status).toBe(429);
    expect(await ask(database, "normal")).toBeNull();
  });

  it.each([
    ["rooms", "host_id"],
    ["presets", "owner_id"],
  ] as const)("holds for whoever is signed in when %s are created", async (kind, column) => {
    const database = databaseWith({
      [kind]: rows(MAX_PER_PERSON, { [column]: "busy" }),
    });
    Object.assign(server, { database, userId: "busy" });
    expect((await CREATE[kind]("203.0.113.3")).status).toBe(429);
  });

  it("only looks at the last hour", async () => {
    const old = databaseWith({ rooms: rows(MAX_FOR_ALL_GUESTS, { host_id: null }, 61) });
    expect(await ask(old, null)).toBeNull();
  });

  it("says so when the database can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = databaseWith({}, { message: "connection refused" });
    expect((await ask(broken, null))?.status).toBe(503);
  });
});
