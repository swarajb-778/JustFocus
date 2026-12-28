import { AsyncLocalStorage } from "node:async_hooks";
import { act, renderHook } from "@testing-library/react";
import { expect, vi } from "vitest";
import { FakeLocks } from "@/features/timer/__tests__/fakeLocks";
import { TIMER_LOCK_PREFIX } from "@/hooks/useTabHeartbeat";
import type { FakeCloud } from "./fakeSupabase";

/**
 * Several devices in one test process. Each tab has its own copy of the app, and all
 * code it starts, however long ago, sees only its own device: storage, clock, network
 * and window events. A sleeping device runs nothing until it wakes up.
 */
export const USER = { id: "user-1", email: "user-1@example.com" };
const LATENCY_MS = 40;
/** The timers' clocks tick more often than this, which only makes the tests slow. */
const MIN_INTERVAL_MS = 1_000;

class MemoryStorage {
  private entries = new Map<string, string>();
  get length() { return this.entries.size; }
  key(index: number) { return Array.from(this.entries.keys())[index] ?? null; }
  getItem(key: string) { return this.entries.get(key) ?? null; }
  setItem(key: string, value: string) { this.entries.set(key, String(value)); }
  removeItem(key: string) { this.entries.delete(key); }
  clear() { this.entries.clear(); }
}

interface Device {
  localStorage: MemoryStorage;
  locks: FakeLocks;
  clockSkewMs: number;
  isOnline: boolean;
  isAsleep: boolean;
  /** What should have run while the device slept. */
  missed: Set<() => void>;
}

interface TabContext {
  device: Device;
  sessionStorage: MemoryStorage;
}

const context = new AsyncLocalStorage<TabContext>();

function bindToTab(callback: () => void): () => void {
  const tab = context.getStore();
  if (!tab) return callback;
  const run = () => context.run(tab, callback);
  return () => {
    if (tab.device.isAsleep) tab.device.missed.add(run);
    else run();
  };
}

let undoInstall: (() => void) | null = null;

/** Call in `beforeEach`; time then only moves with `advance`. */
export function installDevices(): void {
  vi.useFakeTimers();
  const realNow = Date.now;
  vi.spyOn(Date, "now").mockImplementation(
    () => realNow() + (context.getStore()?.device.clockSkewMs ?? 0)
  );
  const { setTimeout: startTimeout, setInterval: startInterval } = globalThis;
  vi.stubGlobal("setTimeout", (run: () => void, ms?: number) =>
    startTimeout(bindToTab(() => run()), ms)
  );
  vi.stubGlobal("setInterval", (run: () => void, ms: number) =>
    startInterval(bindToTab(() => run()), Math.max(ms, MIN_INTERVAL_MS))
  );

  const replaced = (
    [
      [globalThis, "localStorage", () => context.getStore()?.device.localStorage],
      [globalThis, "sessionStorage", () => context.getStore()?.sessionStorage],
      [navigator, "locks", () => context.getStore()?.device.locks],
    ] as const
  ).map(([target, name, read]) => {
    const original = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { configurable: true, get: read });
    return () => {
      if (original) Object.defineProperty(target, name, original);
      else Reflect.deleteProperty(target, name);
    };
  });

  // An event reaches only the tab it was dispatched in
  for (const target of [window, document] as EventTarget[]) {
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);
    const bound = new Map<unknown, EventListener>();
    vi.spyOn(target, "addEventListener").mockImplementation((type, listener, options) => {
      const tab = context.getStore();
      const listen: EventListener = (event) => {
        if (context.getStore() === tab) (listener as EventListener)(event);
      };
      bound.set(listener, listen);
      add(type, listen, options);
    });
    vi.spyOn(target, "removeEventListener").mockImplementation((type, listener) =>
      remove(type, bound.get(listener) ?? null)
    );
  }
  // React runs as in a browser here, not step by step as in a component test
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
  undoInstall = () => replaced.forEach((restore) => restore());
}

export function uninstallDevices(): void {
  undoInstall?.();
  undoInstall = null;
  vi.doUnmock("@/lib/supabase/client");
  vi.doUnmock("@/features/timer/alertPlayer");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
}

/** Lets time pass everywhere at once. */
export async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

/** Lets time pass while all devices sleep, without calculating each second of it. */
export async function skipNight(ms: number): Promise<void> {
  vi.setSystemTime(Date.now() + ms);
  await advance(MIN_INTERVAL_MS);
}

export const minutes = (count: number): number => count * 60_000;

async function loadApp(cloud: FakeCloud, device: Device) {
  const tab = context.getStore()!;
  const client = cloud.client({
    isOnline: () => device.isOnline,
    deliver: (run) => {
      if (device.isOnline && !device.isAsleep) context.run(tab, run);
    },
    latencyMs: LATENCY_MS,
  });
  const ring = vi.fn();
  vi.resetModules();
  vi.doMock("@/lib/supabase/client", () => ({
    isSupabaseConfigured: () => true,
    getSupabaseBrowserClient: () => client,
  }));
  vi.doMock("@/features/timer/alertPlayer", () => ({
    playAlertSound: ring,
    primeAlertAudio: () => {},
    primeAlertAudioOnNextTap: () => {},
    sendTimerNotification: () => {},
  }));
  return {
    ring,
    sync: await import("../cloudSync"),
    persistence: await import("@/features/timer/timerPersistence"),
    timer: (await import("@/features/timer/useTimerStore")).useTimerStore,
    sessions: (await import("@/features/sessions/useSessionManager")).useSessionStore,
    sessionManager: await import("@/features/sessions/useSessionManager"),
    settings: (await import("@/store/useSettingsStore")).useSettingsStore,
    tasks: (await import("@/features/tasks/useTasksStore")).useTasksStore,
    app: (await import("@/store/useAppStore")).useAppStore,
    db: (await import("@/db/indexedDb")).justFocusDb,
    clock: await import("@/lib/serverClock"),
  };
}

export type App = Awaited<ReturnType<typeof loadApp>>;

/** Starts what the app shell starts. */
function mountApp(app: App): () => void {
  const applySettings = () =>
    app.timer
      .getState()
      .syncFromSettings(app.settings.getState().effectiveSettings().pomodorotimer);
  applySettings();
  const stopFollowingSettings = app.settings.subscribe(() => setTimeout(applySettings, 0));
  const stopFollowingBlocks = app.timer.subscribe((state, previous) => {
    if (state.hasStartedSegment !== previous.hasStartedSegment) setTimeout(applySettings, 0);
  });
  const { unmount } = renderHook(() => {
    app.persistence.useTimerPersistence();
    app.sessionManager.useSessionManager();
    app.sync.useCloudSync();
  });
  return () => {
    stopFollowingSettings();
    stopFollowingBlocks();
    unmount();
  };
}

export interface Tab {
  /** Runs something in this tab, like a click or a look at the screen. */
  use: <T>(run: (app: App) => T) => T;
  /** Loads the page again; the tab keeps its storage. */
  reload: (prepare?: (app: App) => void) => Promise<void>;
  close: () => void;
  signIn: (user: typeof USER | null) => Promise<void>;
}

async function openTab(
  cloud: FakeCloud,
  device: Device,
  isSignedIn: boolean
): Promise<Tab> {
  const tab: TabContext = { device, sessionStorage: new MemoryStorage() };
  const load = async (prepare?: (app: App) => void) => {
    const app = await context.run(tab, () => loadApp(cloud, device));
    const unmount = context.run(tab, () => {
      prepare?.(app);
      const { setAuthUser } = app.app.getState();
      if (isSignedIn) setAuthUser({ ...USER });
      else setAuthUser(null, "anonymous");
      return mountApp(app);
    });
    return { app, unmount };
  };
  let page = await load();
  await advance(1_000);

  const close = () =>
    context.run(tab, () => {
      window.dispatchEvent(new Event("pagehide"));
      page.unmount();
      page.app.timer.getState().resetStoreForTest(); // its clock and locks die with it
    });
  return {
    use: (run) => context.run(tab, () => run(page.app)),
    reload: async (prepare) => {
      close();
      page = await load(prepare);
      await advance(1_000);
    },
    close,
    signIn: async (user) => {
      cloud.currentUserId = user?.id ?? null;
      context.run(tab, () =>
        act(() =>
          page.app.app
            .getState()
            .setAuthUser(user && { ...user }, user ? "authenticated" : "anonymous")
        )
      );
      await advance(3_000);
    },
  };
}

export interface TestDevice extends Tab {
  openTab: () => Promise<Tab>;
  sleep: () => void;
  wake: () => Promise<void>;
  goOffline: () => void;
  goOnline: () => Promise<void>;
  /** Requests get through again, but the browser never noticed that they didn't. */
  recoverSilently: () => void;
  /** A page that is being replaced lets go of its timer a little late. */
  keepTimerLocked: (blockId: string, ms: number) => void;
}

/** A device with the app open and somebody signed in. */
export async function createDevice(
  cloud: FakeCloud,
  options: { clockSkewMs?: number; isSignedIn?: boolean } = {}
): Promise<TestDevice> {
  cloud.currentUserId = USER.id;
  const device: Device = {
    localStorage: new MemoryStorage(),
    locks: new FakeLocks(),
    clockSkewMs: options.clockSkewMs ?? 0,
    isOnline: true,
    isAsleep: false,
    missed: new Set(),
  };
  const isSignedIn = options.isSignedIn ?? true;
  const firstTab = await openTab(cloud, device, isSignedIn);
  return {
    ...firstTab,
    openTab: () => openTab(cloud, device, isSignedIn),
    sleep: () => {
      device.isAsleep = true;
    },
    wake: async () => {
      device.isAsleep = false;
      const missed = Array.from(device.missed);
      device.missed.clear();
      missed.forEach((run) => run());
      firstTab.use(() => window.dispatchEvent(new Event("focus")));
      await advance(1_000);
    },
    goOffline: () => {
      device.isOnline = false;
    },
    goOnline: async () => {
      device.isOnline = true;
      firstTab.use(() => window.dispatchEvent(new Event("online")));
      await advance(1_000);
    },
    recoverSilently: () => {
      device.isOnline = true;
    },
    keepTimerLocked: (blockId, ms) => {
      setTimeout(device.locks.holdFromAnotherTab(`${TIMER_LOCK_PREFIX}${blockId}`), ms);
    },
  };
}

export const timerOf = (tab: Tab) => tab.use((m) => m.timer.getState());
export const sessionOf = (tab: Tab) =>
  tab.use((m) => m.sessions.getState().activeSession);
export const reviewOf = (tab: Tab) =>
  tab.use((m) => m.app.getState().sessionReviewData?.session ?? null);
export const ringsOf = (tab: Tab) => tab.use((m) => m.ring.mock.calls.length);

/** The clocks of two tabs don't tick at the same moment, so they may be a second apart. */
export const about = (seconds: number) => expect.closeTo(seconds, -0.5);

/** Presses something and lets it travel. */
export async function press(tab: Tab, action: (app: App) => void): Promise<void> {
  tab.use(action);
  await advance(500);
}
export const start = (tab: Tab) => press(tab, (m) => m.timer.getState().start());
export const pause = (tab: Tab) => press(tab, (m) => m.timer.getState().pause());
export const endSession = (tab: Tab) =>
  press(tab, (m) => {
    m.timer.getState().resetCycle();
    void m.sessions.getState().endSession("manual");
  });
export const setTimer = (tab: Tab, patch: Record<string, unknown>) =>
  press(tab, (m) => m.settings.getState().updateGroup("pomodorotimer", patch));

/** Makes saving focus time take a while, as it can in a real browser. */
export const slowDown = (ms: number) => ({ db }: App) => {
  const putStat = db.putStat.bind(db);
  vi.spyOn(db, "putStat").mockImplementation(async (stat) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    return putStat(stat);
  });
};

/** Minutes of focus in the statistics, once all devices have synced. */
export async function focusMinutesOf(...tabs: Tab[]): Promise<number[]> {
  await advance(minutes(3));
  return Promise.all(
    tabs.map((tab) =>
      tab.use(async (m) => {
        const stats = await m.db.getAllStats();
        const focus = stats.filter((stat) => !stat.type.endsWith("Break"));
        return Math.round(focus.reduce((sum, stat) => sum + stat.duration, 0) / 60);
      })
    )
  );
}

/** A phone and a laptop of one account, whose timers stop after each block. */
export async function createPair(cloud: FakeCloud) {
  const phone = await createDevice(cloud);
  const laptop = await createDevice(cloud);
  for (const device of [phone, laptop]) {
    await setTimer(device, { continuousTimer: false });
  }
  await advance(minutes(2));
  return { phone, laptop };
}
