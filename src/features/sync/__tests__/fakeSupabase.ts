import type { SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;

const PRIMARY_KEYS: Record<string, string> = {
  tasks: "ulid",
  focus_stats: "id",
  focus_sessions: "id",
  user_settings: "user_id",
};

/** In-memory stand-in for the cloud project, shared by several "devices". */
export class FakeCloud {
  tables = new Map<string, Map<string, Row>>();
  files = new Map<string, Blob>();
  currentUserId: string | null = null;
  /** Runs once before the next request on the given table is answered. */
  beforeNext: { table: string; run: () => void } | null = null;
  /** Rows returned per table, to notice needless downloads. */
  rowsSent = new Map<string, number>();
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

  client(): SupabaseClient {
    const client = {
      auth: {
        getSession: async () => ({
          data: {
            session: this.currentUserId
              ? { user: { id: this.currentUserId } }
              : null,
          },
        }),
      },
      from: (name: string) => new FakeQuery(this, name),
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
    private name: string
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
    return Promise.resolve().then(() => this.run()).then(resolve, reject);
  }

  private run(): { data: unknown; error: unknown } {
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
      const updated = visible.map((row) => ({
        ...row,
        ...this.values[0],
        updated_at: this.cloud.stamp(),
      }));
      updated.forEach((row: Row) => table.set(String(row[key]), row));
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
        const stamps =
          this.name === "user_settings"
            ? { updated_at: this.cloud.stamp() }
            : { created_at: existing?.created_at ?? this.cloud.stamp() };
        const row = JSON.parse(JSON.stringify({ ...existing, ...value, ...stamps })) as Row;
        table.set(id, row);
        written.push(row);
      }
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
