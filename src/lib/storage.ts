/** Reads JSON from web storage; missing, blocked or corrupt entries are `null`. */
export function readJson<T>(
  key: string,
  getStorage: () => Storage = () => window.localStorage
): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = getStorage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Where the cloud sync remembers what it did last, and for whom. */
export const SYNC_META_KEY = "justfocus_sync_v1";

/** The account this browser's data belongs to, or `null` before the first sign-in. */
export function readDataOwner(): string | null {
  return readJson<{ ownerId: string | null }>(SYNC_META_KEY)?.ownerId ?? null;
}
