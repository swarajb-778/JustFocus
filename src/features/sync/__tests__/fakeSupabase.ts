import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;

const PRIMARY_KEYS: Record<string, string> = {
  tasks: "ulid",
  focus_stats: "id",
  focus_sessions: "id",
  user_settings: "user_id",
  active_timers: "user_id",
};

/** Tables whose rows carry the time of their last change, like in the real schema. */
const STAMPED_ON_UPDATE = new Set(["user_settings", "active_timers"]);

/** How one simulated device reaches the cloud. */
export interface Connection {
  isOnline: () => boolean;
  /** Runs a live update on the device, or drops it while the device can't hear it. */
  deliver: (run: () => void) => void;
  latencyMs: number;
}

const DIRECT: Connection = {
  isOnline: () => true,
  deliver: (run) => run(),
  latencyMs: 0,
};

interface FakeChannel {
  on: (type: string, filter: { table: string }, listener: () => void) => FakeChannel;
  subscribe: (onStatus?: (status: string) => void) => FakeChannel;
}

/** In-memory stand-in for the cloud project, shared by several "devices". */
export class FakeCloud {
  tables = new Map<string, Map<string, Row>>();
  files = new Map<string, Blob>();
  currentUserId: string | null = null;
  /** Runs once before the next request on the given table is answered. */
  beforeNext: { table: string; run: () => void } | null = null;
  /** Rows returned per table, to notice needless downloads. */
  rowsSent = new Map<string, number>();
  /** Tables that were never created, as before a migration. */
  missingTables = new Set<string>();
  private listeners = new Map<FakeChannel, Map<string, () => void>>();
  private clock = Date.now();

  table(name: string): Map<string, Row> {
    const existing = this.tables.get(name) ?? new Map<string, Row>();
    this.tables.set(name, existing);
    return existing;
  }

  stamp(): string {
    this.clock += 1;
    return new Date(this.clock).toISOString();
  }

  /** Live updates reach every subscribed device, including the one that wrote. */
  announce(table: string): void {
    this.listeners.forEach((tables) => tables.get(table)?.());
  }

  private channel(connection: Connection): FakeChannel {
    const tables = new Map<string, () => void>();
    const channel: FakeChannel = {
      on: (_type, { table }, listener) => {
        tables.set(table, () => connection.deliver(listener));
        return channel;
      },
      subscribe: (onStatus) => {
        this.listeners.set(channel, tables);
        connection.deliver(() => onStatus?.("SUBSCRIBED"));
        return channel;
      },
    };
    return channel;
  }

  client(connection: Connection = DIRECT): SupabaseClient {
    const client = {
      channel: () => this.channel(connection),
      removeChannel: async (channel: FakeChannel) => {
        this.listeners.delete(channel);
      },
      auth: {
        getSession: async () => ({
          data: {
            session: this.currentUserId
              ? { user: { id: this.currentUserId } }
              : null,
          },
        }),
      },
      from: (name: string) => new FakeQuery(this, name, connection),
      storage: {
        from: () => ({
          list: async (folder: string) => ({
            data: Array.from(this.files.keys())
              .filter((path) => path.startsWith(`${folder}/`))
              .map((path) => ({ name: path.slice(folder.length + 1) })),
            error: null,
          }),
          upload: async (path: string, blob: Blob) => {
            this.files.set(path, blob);
            return { error: null };
          },
          download: async (path: string) => ({
            data: this.files.get(path),
            error: null,
          }),
          remove: async (paths: string[]) => {
            paths.forEach((path) => this.files.delete(path));
            return { error: null };
          },
        }),
      },
    };
    return client as unknown as SupabaseClient;
  }
}

class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private filters: Array<(row: Row) => boolean> = [];
  private action: "select" | "upsert" | "update" | "delete" = "select";
  private values: Row[] = [];
  private ignoreDuplicates = false;
  private window: [number, number] | null = null;
  private single = false;

  constructor(
    private cloud: FakeCloud,
    private name: string,
    private connection: Connection
  ) {}

  select() { return this; }
  order() { return this; }
  or(expression: string) {
    const conditions = expression.split(",").map((part) => {
      const [, column, operator, value] = /^(\w+)\.(gte?)\."?([^"]+)"?$/.exec(part)!;
      return (row: Row) => {
        const cell = row[column];
        const limit = typeof cell === "number" ? Number(value) : value;
        return cell === limit
          ? operator === "gte"
          : (cell as string | number) > limit;
      };
    });
    this.filters.push((row) => conditions.some((matches) => matches(row)));
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  in(column: string, values: unknown[]) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }
  range(from: number, to: number) { this.window = [from, to]; return this; }
  maybeSingle() { this.single = true; return this; }
  delete() { this.action = "delete"; return this; }
  update(values: Row) { this.action = "update"; this.values = [values]; return this; }
  upsert(values: Row | Row[], options?: { ignoreDuplicates?: boolean }) {
    this.action = "upsert";
    this.values = Array.isArray(values) ? values : [values];
    this.ignoreDuplicates = options?.ignoreDuplicates ?? false;
    return this;
  }

  then<A, B>(
    resolve?: ((value: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null,
    reject?: ((reason: unknown) => B | PromiseLike<B>) | null
  ): Promise<A | B> {
    return this.request().then(resolve, reject);
  }

  private async request(): Promise<{ data: unknown; error: unknown }> {
    const { isOnline, latencyMs } = this.connection;
    const travel = () =>
      latencyMs > 0
        ? new Promise((done) => setTimeout(done, latencyMs))
        : Promise.resolve();
    const failure = { data: null, error: { message: "TypeError: Failed to fetch" } };
    if (!isOnline()) return failure;
    await travel();
    const answer = this.run();
    await travel();
    return isOnline() ? answer : failure;
  }

  private run(): { data: unknown; error: unknown } {
    if (this.cloud.missingTables.has(this.name)) {
      return { data: null, error: { code: "PGRST205", message: "Could not find the table" } };
    }
    if (this.cloud.beforeNext?.table === this.name) {
      const { run } = this.cloud.beforeNext;
      this.cloud.beforeNext = null;
      run();
    }
    const table = this.cloud.table(this.name);
    const key = PRIMARY_KEYS[this.name];
    const userId = this.cloud.currentUserId;
    // Row level security: other people's rows are invisible.
    const visible = Array.from(table.values()).filter(
      (row) => row.user_id === userId && this.filters.every((f) => f(row))
    );

    if (this.action === "delete") {
      visible.forEach((row) => table.delete(String(row[key])));
      return { data: null, error: null };
    }
    if (this.action === "update") {
      const values = JSON.parse(JSON.stringify(this.values[0])) as Row;
      const updated = visible.map((row) => ({
        ...row,
        ...values,
        updated_at: this.cloud.stamp(),
      }));
      updated.forEach((row: Row) => table.set(String(row[key]), row));
      if (updated.length > 0) this.cloud.announce(this.name);
      return { data: updated, error: null };
    }
    if (this.action === "upsert") {
      const written: Row[] = [];
      for (const value of this.values) {
        const id = String(value[key]);
        const existing = table.get(id);
        if (existing && this.ignoreDuplicates) continue;
        if (value.user_id !== userId || (existing && existing.user_id !== userId)) {
          return { data: null, error: { message: "row-level security violation" } };
        }
        const stamps = STAMPED_ON_UPDATE.has(this.name)
          ? { updated_at: this.cloud.stamp() }
          : { created_at: existing?.created_at ?? this.cloud.stamp() };
        const row = JSON.parse(JSON.stringify({ ...existing, ...value, ...stamps })) as Row;
        table.set(id, row);
        written.push(row);
      }
      if (written.length > 0) this.cloud.announce(this.name);
      return { data: written, error: null };
    }
    const page = this.window
      ? visible.slice(this.window[0], this.window[1] + 1)
      : visible;
    this.cloud.rowsSent.set(
      this.name,
      (this.cloud.rowsSent.get(this.name) ?? 0) + page.length
    );
    return { data: this.single ? (page[0] ?? null) : page, error: null };
  }
}
