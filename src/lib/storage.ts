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
