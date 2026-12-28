import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { noteServerTime } from "@/lib/serverClock";

let browserClient: SupabaseClient | null | undefined;

/**
 * Returns whether public Supabase browser environment variables are configured.
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

const fetchAndNoteTime: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  noteServerTime(response.headers.get("date"));
  return response;
};

/**
 * Creates (or reuses) a browser Supabase client.
 * Gracefully degrades to `null` when Supabase env vars are omitted so
 * JustFocus runs 100% offline/local-first without any API keys.
 */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }

  if (browserClient !== undefined) {
    return browserClient;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    browserClient = null;
    return null;
  }

  browserClient = createBrowserClient(url, anonKey, {
    global: { fetch: fetchAndNoteTime },
  });
  return browserClient;
}
