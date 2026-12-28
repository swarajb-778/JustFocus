import type { SupabaseClient } from "@supabase/supabase-js";

/** Supabase caps every response at 1000 rows, so larger tables must be paged. */
export const PAGE_SIZE = 1000;

interface PageResult {
  data: unknown[] | null;
  error: unknown;
}

export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < PAGE_SIZE) return rows;
  }
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size)
  );
}

/** PostgREST errors are plain objects, so `instanceof Error` is not enough. */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    return String(error.message) || fallback;
  }
  return fallback;
}

/**
 * Writes the user's only row in `table`, unless another device did since `seenUpdatedAt`.
 * Resolves to the new `updated_at`, or to `null` if the caller has to read it again.
 */
export async function writeOwnRow(
  supabase: SupabaseClient,
  table: string,
  userId: string,
  values: Record<string, unknown>,
  seenUpdatedAt: string | null
): Promise<string | null> {
  if (seenUpdatedAt === null) {
    const { data, error } = await supabase
      .from(table)
      .upsert(
        { user_id: userId, ...values },
        { onConflict: "user_id", ignoreDuplicates: true }
      )
      .select("updated_at");
    if (error) throw error;
    return data?.[0]?.updated_at ?? null;
  }
  const { data, error } = await supabase
    .from(table)
    .update(values)
    .eq("user_id", userId)
    .eq("updated_at", seenUpdatedAt)
    .select("updated_at");
  if (error) throw error;
  return data?.[0]?.updated_at ?? null;
}
