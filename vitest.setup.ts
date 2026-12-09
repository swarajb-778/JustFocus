// Node 25+/26 exposes an experimental `globalThis.localStorage` getter that is
// undefined/non-functional when `--localstorage-file` is omitted, which can
// shadow jsdom's Storage implementation during Vitest runs.
// Install a clean, spec-compliant in-memory Storage polyfill when missing.

class MemoryStorage implements Storage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

function ensureWorkingStorage(target: Record<string, unknown>, prop: "localStorage" | "sessionStorage") {
  let current: unknown;
  try {
    current = target[prop];
  } catch {
    current = undefined;
  }

  const isValid =
    current !== null &&
    typeof current === "object" &&
    typeof (current as Storage).getItem === "function" &&
    typeof (current as Storage).setItem === "function" &&
    typeof (current as Storage).clear === "function";

  if (!isValid) {
    const polyfill = new MemoryStorage();
    Object.defineProperty(target, prop, {
      value: polyfill,
      configurable: true,
      writable: true,
    });
  }
}

ensureWorkingStorage(globalThis as unknown as Record<string, unknown>, "localStorage");
ensureWorkingStorage(globalThis as unknown as Record<string, unknown>, "sessionStorage");

if (typeof window !== "undefined") {
  ensureWorkingStorage(window as unknown as Record<string, unknown>, "localStorage");
  ensureWorkingStorage(window as unknown as Record<string, unknown>, "sessionStorage");
}
