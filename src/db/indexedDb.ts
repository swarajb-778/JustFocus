import type {
  CustomThemeBlobRecord,
  FocusSessionRecord,
  FocusStatRecord,
} from "@/types";

export const JUSTFOCUS_DB_NAME = "JustFocusDB";
export const JUSTFOCUS_DB_VERSION = 1;

export const STORE_NAMES = {
  sessions: "sessions", // FlocusSessions equivalent
  stats: "stats", // FocusStats equivalent
  customThemes: "customThemes", // Offline binary/dataUrl wallpaper uploads
} as const;

export type JustFocusStoreName = (typeof STORE_NAMES)[keyof typeof STORE_NAMES];

export interface JustFocusDb {
  readonly isMemoryFallback: boolean;

  // Sessions (`FlocusSessions`)
  putSession(record: FocusSessionRecord): Promise<FocusSessionRecord>;
  updateSession(
    id: string,
    patch: Partial<FocusSessionRecord>
  ): Promise<FocusSessionRecord | null>;
  getSession(id: string): Promise<FocusSessionRecord | null>;
  getAllSessions(): Promise<FocusSessionRecord[]>;
  deleteSession(id: string): Promise<void>;
  clearSessions(): Promise<void>;

  // Stats (`FocusStats`)
  putStat(record: FocusStatRecord): Promise<FocusStatRecord>;
  bulkPutStats(records: FocusStatRecord[]): Promise<void>;
  getStat(id: string): Promise<FocusStatRecord | null>;
  getAllStats(): Promise<FocusStatRecord[]>;
  getStatsByDateRange(
    startDate: string,
    endDate: string
  ): Promise<FocusStatRecord[]>;
  deleteStat(id: string): Promise<void>;
  clearStats(): Promise<void>;

  // Custom Theme Uploads (`customThemes`)
  putCustomTheme(record: CustomThemeBlobRecord): Promise<CustomThemeBlobRecord>;
  getCustomTheme(id: string): Promise<CustomThemeBlobRecord | null>;
  getAllCustomThemes(): Promise<CustomThemeBlobRecord[]>;
  deleteCustomTheme(id: string): Promise<void>;
  clearCustomThemes(): Promise<void>;

  clearAll(): Promise<void>;
  close(): void;
}

function hasIndexedDb(): boolean {
  return (
    typeof globalThis !== "undefined" &&
    typeof globalThis.indexedDB !== "undefined" &&
    globalThis.indexedDB !== null
  );
}

class MemoryJustFocusDb implements JustFocusDb {
  readonly isMemoryFallback = true;
  private sessions = new Map<string, FocusSessionRecord>();
  private stats = new Map<string, FocusStatRecord>();
  private customThemes = new Map<string, CustomThemeBlobRecord>();

  async putSession(record: FocusSessionRecord): Promise<FocusSessionRecord> {
    const copy = { ...record };
    this.sessions.set(copy.id, copy);
    return copy;
  }

  async updateSession(
    id: string,
    patch: Partial<FocusSessionRecord>
  ): Promise<FocusSessionRecord | null> {
    const existing = this.sessions.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch, id };
    this.sessions.set(id, updated);
    return updated;
  }

  async getSession(id: string): Promise<FocusSessionRecord | null> {
    const found = this.sessions.get(id);
    return found ? { ...found } : null;
  }

  async getAllSessions(): Promise<FocusSessionRecord[]> {
    return Array.from(this.sessions.values())
      .map((s) => ({ ...s }))
      .sort((a, b) => b.endedAt - a.endedAt);
  }

  async deleteSession(id: string): Promise<void> {
    this.sessions.delete(id);
  }

  async clearSessions(): Promise<void> {
    this.sessions.clear();
  }

  async putStat(record: FocusStatRecord): Promise<FocusStatRecord> {
    const copy = { ...record };
    this.stats.set(copy.id, copy);
    return copy;
  }

  async bulkPutStats(records: FocusStatRecord[]): Promise<void> {
    for (const record of records) {
      this.stats.set(record.id, { ...record });
    }
  }

  async getStat(id: string): Promise<FocusStatRecord | null> {
    const found = this.stats.get(id);
    return found ? { ...found } : null;
  }

  async getAllStats(): Promise<FocusStatRecord[]> {
    return Array.from(this.stats.values())
      .map((s) => ({ ...s }))
      .sort((a, b) => a.timestamp - b.timestamp);
  }

  async getStatsByDateRange(
    startDate: string,
    endDate: string
  ): Promise<FocusStatRecord[]> {
    return (await this.getAllStats()).filter(
      (item) => item.date >= startDate && item.date <= endDate
    );
  }

  async deleteStat(id: string): Promise<void> {
    this.stats.delete(id);
  }

  async clearStats(): Promise<void> {
    this.stats.clear();
  }

  async putCustomTheme(
    record: CustomThemeBlobRecord
  ): Promise<CustomThemeBlobRecord> {
    const copy = { ...record };
    this.customThemes.set(copy.id, copy);
    return copy;
  }

  async getCustomTheme(id: string): Promise<CustomThemeBlobRecord | null> {
    const found = this.customThemes.get(id);
    return found ? { ...found } : null;
  }

  async getAllCustomThemes(): Promise<CustomThemeBlobRecord[]> {
    return Array.from(this.customThemes.values())
      .map((item) => ({ ...item }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  async deleteCustomTheme(id: string): Promise<void> {
    this.customThemes.delete(id);
  }

  async clearCustomThemes(): Promise<void> {
    this.customThemes.clear();
  }

  async clearAll(): Promise<void> {
    this.sessions.clear();
    this.stats.clear();
    this.customThemes.clear();
  }

  close(): void {
    // No-op for memory backend
  }
}

class NativeIndexedDbAdapter implements JustFocusDb {
  readonly isMemoryFallback = false;
  private dbPromise: Promise<IDBDatabase> | null = null;
  private fallback: MemoryJustFocusDb | null = null;
  private readonly dbName: string;

  constructor(dbName = JUSTFOCUS_DB_NAME) {
    this.dbName = dbName;
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = globalThis.indexedDB.open(
        this.dbName,
        JUSTFOCUS_DB_VERSION
      );

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(STORE_NAMES.sessions)) {
          const store = db.createObjectStore(STORE_NAMES.sessions, {
            keyPath: "id",
          });
          store.createIndex("endedAt", "endedAt", { unique: false });
        }

        if (!db.objectStoreNames.contains(STORE_NAMES.stats)) {
          const store = db.createObjectStore(STORE_NAMES.stats, {
            keyPath: "id",
          });
          store.createIndex("date", "date", { unique: false });
          store.createIndex("timestamp", "timestamp", { unique: false });
          store.createIndex("type", "type", { unique: false });
        }

        if (!db.objectStoreNames.contains(STORE_NAMES.customThemes)) {
          const store = db.createObjectStore(STORE_NAMES.customThemes, {
            keyPath: "id",
          });
          store.createIndex("createdAt", "createdAt", { unique: false });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          this.dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error ?? new Error("Failed to open IndexedDB"));
      };
    });

    return this.dbPromise;
  }

  private getFallback(): MemoryJustFocusDb {
    if (!this.fallback) {
      this.fallback = new MemoryJustFocusDb();
    }
    return this.fallback;
  }

  private async runStore<T>(
    storeName: JustFocusStoreName,
    mode: IDBTransactionMode,
    fn: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error ?? new Error(`IndexedDB request failed on ${storeName}`));
    });
  }

  async putSession(record: FocusSessionRecord): Promise<FocusSessionRecord> {
    try {
      await this.runStore(STORE_NAMES.sessions, "readwrite", (store) =>
        store.put(record)
      );
      return { ...record };
    } catch {
      return this.getFallback().putSession(record);
    }
  }

  async updateSession(
    id: string,
    patch: Partial<FocusSessionRecord>
  ): Promise<FocusSessionRecord | null> {
    const existing = await this.getSession(id);
    if (!existing) return null;
    const merged: FocusSessionRecord = { ...existing, ...patch, id };
    return this.putSession(merged);
  }

  async getSession(id: string): Promise<FocusSessionRecord | null> {
    try {
      const result = await this.runStore<FocusSessionRecord | undefined>(
        STORE_NAMES.sessions,
        "readonly",
        (store) => store.get(id)
      );
      return result ?? null;
    } catch {
      return this.getFallback().getSession(id);
    }
  }

  async getAllSessions(): Promise<FocusSessionRecord[]> {
    try {
      const items = await this.runStore<FocusSessionRecord[]>(
        STORE_NAMES.sessions,
        "readonly",
        (store) => store.getAll()
      );
      return items.sort((a, b) => b.endedAt - a.endedAt);
    } catch {
      return this.getFallback().getAllSessions();
    }
  }

  async deleteSession(id: string): Promise<void> {
    try {
      await this.runStore(STORE_NAMES.sessions, "readwrite", (store) =>
        store.delete(id)
      );
    } catch {
      await this.getFallback().deleteSession(id);
    }
  }

  async clearSessions(): Promise<void> {
    try {
      await this.runStore(STORE_NAMES.sessions, "readwrite", (store) =>
        store.clear()
      );
    } catch {
      await this.getFallback().clearSessions();
    }
  }

  async putStat(record: FocusStatRecord): Promise<FocusStatRecord> {
    try {
      await this.runStore(STORE_NAMES.stats, "readwrite", (store) =>
        store.put(record)
      );
      return { ...record };
    } catch {
      return this.getFallback().putStat(record);
    }
  }

  async bulkPutStats(records: FocusStatRecord[]): Promise<void> {
    if (records.length === 0) return;
    try {
      const db = await this.open();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAMES.stats, "readwrite");
        const store = tx.objectStore(STORE_NAMES.stats);
        for (const record of records) {
          store.put(record);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error("IndexedDB bulkPutStats failed"));
      });
    } catch {
      await this.getFallback().bulkPutStats(records);
    }
  }

  async getStat(id: string): Promise<FocusStatRecord | null> {
    try {
      const result = await this.runStore<FocusStatRecord | undefined>(
        STORE_NAMES.stats,
        "readonly",
        (store) => store.get(id)
      );
      return result ?? null;
    } catch {
      return this.getFallback().getStat(id);
    }
  }

  async getAllStats(): Promise<FocusStatRecord[]> {
    try {
      const items = await this.runStore<FocusStatRecord[]>(
        STORE_NAMES.stats,
        "readonly",
        (store) => store.getAll()
      );
      return items.sort((a, b) => a.timestamp - b.timestamp);
    } catch {
      return this.getFallback().getAllStats();
    }
  }

  async getStatsByDateRange(
    startDate: string,
    endDate: string
  ): Promise<FocusStatRecord[]> {
    try {
      const db = await this.open();
      return await new Promise<FocusStatRecord[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAMES.stats, "readonly");
        const index = tx.objectStore(STORE_NAMES.stats).index("date");
        const range = IDBKeyRange.bound(startDate, endDate);
        const req = index.getAll(range);
        req.onsuccess = () =>
          resolve(
            (req.result as FocusStatRecord[]).sort(
              (a, b) => a.timestamp - b.timestamp
            )
          );
        req.onerror = () => reject(req.error);
      });
    } catch {
      return this.getFallback().getStatsByDateRange(startDate, endDate);
    }
  }

  async deleteStat(id: string): Promise<void> {
    try {
      await this.runStore(STORE_NAMES.stats, "readwrite", (store) =>
        store.delete(id)
      );
    } catch {
      await this.getFallback().deleteStat(id);
    }
  }

  async clearStats(): Promise<void> {
    try {
      await this.runStore(STORE_NAMES.stats, "readwrite", (store) =>
        store.clear()
      );
    } catch {
      await this.getFallback().clearStats();
    }
  }

  async putCustomTheme(
    record: CustomThemeBlobRecord
  ): Promise<CustomThemeBlobRecord> {
    try {
      await this.runStore(STORE_NAMES.customThemes, "readwrite", (store) =>
        store.put(record)
      );
      return { ...record };
    } catch {
      return this.getFallback().putCustomTheme(record);
    }
  }

  async getCustomTheme(id: string): Promise<CustomThemeBlobRecord | null> {
    try {
      const result = await this.runStore<CustomThemeBlobRecord | undefined>(
        STORE_NAMES.customThemes,
        "readonly",
        (store) => store.get(id)
      );
      return result ?? null;
    } catch {
      return this.getFallback().getCustomTheme(id);
    }
  }

  async getAllCustomThemes(): Promise<CustomThemeBlobRecord[]> {
    try {
      const items = await this.runStore<CustomThemeBlobRecord[]>(
        STORE_NAMES.customThemes,
        "readonly",
        (store) => store.getAll()
      );
      return items.sort((a, b) => b.createdAt - a.createdAt);
    } catch {
      return this.getFallback().getAllCustomThemes();
    }
  }

  async deleteCustomTheme(id: string): Promise<void> {
    try {
      await this.runStore(STORE_NAMES.customThemes, "readwrite", (store) =>
        store.delete(id)
      );
    } catch {
      await this.getFallback().deleteCustomTheme(id);
    }
  }

  async clearCustomThemes(): Promise<void> {
    try {
      await this.runStore(STORE_NAMES.customThemes, "readwrite", (store) =>
        store.clear()
      );
    } catch {
      await this.getFallback().clearCustomThemes();
    }
  }

  async clearAll(): Promise<void> {
    await Promise.all([
      this.clearSessions(),
      this.clearStats(),
      this.clearCustomThemes(),
    ]);
  }

  close(): void {
    if (this.dbPromise) {
      void this.dbPromise.then((db) => db.close()).catch(() => {});
      this.dbPromise = null;
    }
  }
}

/**
 * Factory for creating an isolated JustFocusDb instance (great for tests
 * or custom DB names). Automatically uses the in-memory backend when
 * `forceMemory: true` or when IndexedDB is unavailable.
 */
export function createJustFocusDb(options?: {
  forceMemory?: boolean;
  dbName?: string;
}): JustFocusDb {
  if (options?.forceMemory || !hasIndexedDb()) {
    return new MemoryJustFocusDb();
  }
  return new NativeIndexedDbAdapter(options?.dbName);
}

/**
 * Singleton application database instance (`sessions`, `stats`, `customThemes`).
 */
export const justFocusDb: JustFocusDb = createJustFocusDb();
