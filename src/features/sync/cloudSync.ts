"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AllSettings,
  PartialSettingsOverlay,
  UserProfile,
} from "@/types";
import {
  NOTEPAD_CHANGED_EVENT,
  NOTEPAD_REPLACED_EVENT,
  NOTEPAD_STORAGE_KEY,
  flushPendingNote,
  loadNotepadContent,
  replaceNotepadContent,
} from "@/features/notepad/notepadStorage";
import { useSessionStore } from "@/features/sessions/useSessionManager";
import { STATS_UPDATED_EVENT } from "@/features/stats/useStatsStore";
import {
  TASKS_STORAGE_KEY,
  useTasksStore,
  type TasksStoreState,
} from "@/features/tasks/useTasksStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getErrorMessage } from "@/lib/supabase/rows";
import { readJson } from "@/lib/storage";
import { useAppStore } from "@/store/useAppStore";
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  mergeWithDefaultSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import {
  SYNC_META_KEY,
  applySettings,
  claimWorkspace,
  readSyncMeta,
  writeSyncMeta,
} from "./localWorkspace";
import { isSame, mergeNote, mergeSettings } from "./merge";
import { syncSessions, syncStats } from "./records";
import { syncWallpapers } from "./wallpapers";

const LOCAL_CHANGE_DEBOUNCE_MS = 2_000;
const POLL_INTERVAL_MS = 60_000;
const MAX_SETTINGS_ATTEMPTS = 3;
const SYNC_LOCK_NAME = "justfocus-cloud-sync";
const APP_VERSION = "2.6";

export interface CloudSyncState {
  status: "idle" | "syncing" | "ok" | "error";
  lastSyncedAt: number | null;
  error: string | null;
}

export const useCloudSyncStore = create<CloudSyncState>()(() => ({
  status: "idle",
  lastSyncedAt: null,
  error: null,
}));

/** The notepad travels inside the settings document so no migration is needed. */
type CloudDocument = PartialSettingsOverlay & { notepad?: string };

/** Set while cloud data is written locally so it is not mistaken for a user edit. */
let isApplyingRemote = false;

function applyRemote(apply: () => void): void {
  isApplyingRemote = true;
  try {
    apply();
  } finally {
    isApplyingRemote = false;
  }
}

/** The account whose data this tab holds in memory. */
let loadedOwnerId: string | null = null;

/**
 * Adopts what another tab saved. Storage is shared and always current, while this
 * tab's memory can be stale (e.g. after the browser froze it) and would otherwise
 * be mistaken for an edit, or even for the data of the account that just signed in.
 */
function refreshFromStorage(): void {
  const { ownerId } = readSyncMeta();
  if (loadedOwnerId !== null && ownerId !== loadedOwnerId) {
    void useTimerStore.getState().restartCredit({ flush: false });
  }
  loadedOwnerId = ownerId;

  const settings = readJson<{ state: { settings: PartialSettingsOverlay } }>(
    SETTINGS_STORAGE_KEY
  )?.state.settings;
  const memory = useSettingsStore.getState().settings;
  if (settings && !isSame(mergeWithDefaultSettings(settings), memory)) {
    const { pomodorotimer } = mergeWithDefaultSettings(settings);
    useTimerStore.getState().holdMode(pomodorotimer);
    void useSettingsStore.persist.rehydrate();
  }

  const stored = readJson<{ state: Partial<TasksStoreState> }>(TASKS_STORAGE_KEY)
    ?.state;
  const inMemory = useTasksStore.getState();
  // Not just the tasks: knowing which ones were synced decides whether one that is
  // missing in the cloud was deleted on another device or never got there.
  const isCurrent = (["tasks", "deletedUlids", "syncedUlids"] as const).every(
    (key) => !stored?.[key] || isSame(stored[key], inMemory[key])
  );
  if (!isCurrent) void useTasksStore.persist.rehydrate();
}

/** Returns false when another device wrote first, in which case the caller re-reads. */
async function writeDocument(
  supabase: SupabaseClient,
  userId: string,
  document: AllSettings & { notepad: string },
  seenUpdatedAt: string | null
): Promise<boolean> {
  const values = { settings: document, app_version: APP_VERSION };
  if (seenUpdatedAt === null) {
    const { data, error } = await supabase
      .from("user_settings")
      .upsert(
        { user_id: userId, ...values },
        { onConflict: "user_id", ignoreDuplicates: true }
      )
      .select("user_id");
    if (error) throw error;
    return (data?.length ?? 0) > 0;
  }
  const { data, error } = await supabase
    .from("user_settings")
    .update(values)
    .eq("user_id", userId)
    .eq("updated_at", seenUpdatedAt)
    .select("user_id");
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

async function syncSettingsOnce(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("user_settings")
    .select("settings, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;

  const meta = readSyncMeta();
  const base = mergeWithDefaultSettings(meta.settings);
  const localSettings = useSettingsStore.getState().settings;
  flushPendingNote();
  const localNote = loadNotepadContent();
  const cloud = (data?.settings ?? null) as CloudDocument | null;
  const cloudSettings = mergeWithDefaultSettings(cloud);
  const cloudNote = cloud?.notepad ?? "";

  const settings = cloud
    ? mergeSettings(base, localSettings, cloudSettings)
    : localSettings;
  const notepad = cloud
    ? mergeNote(meta.note, localNote, cloudNote)
    : localNote;

  const needsPush =
    !cloud || !isSame(settings, cloudSettings) || notepad !== cloudNote;
  if (
    needsPush &&
    !(await writeDocument(
      supabase,
      userId,
      { ...settings, notepad },
      data?.updated_at ?? null
    ))
  ) {
    return false;
  }

  // A wallpaper that fails to transfer is reported, but must not block settings.
  const wallpaperError = await syncWallpapers(
    supabase,
    userId,
    base,
    settings
  ).then(
    () => null,
    (error: unknown) => error
  );

  // Keep whatever the user changed while the requests above were in flight.
  flushPendingNote();
  const currentSettings = useSettingsStore.getState().settings;
  const nextSettings = mergeSettings(localSettings, currentSettings, settings);
  const nextNote = mergeNote(localNote, loadNotepadContent(), notepad);
  applyRemote(() => {
    if (!isSame(nextSettings, currentSettings)) {
      applySettings(nextSettings);
    }
    if (nextNote !== loadNotepadContent()) replaceNotepadContent(nextNote);
  });
  writeSyncMeta({ ...meta, settings, note: notepad });
  if (wallpaperError) {
    throw new Error(
      `Settings synced, but a custom wallpaper did not: ${getErrorMessage(wallpaperError, "unknown error")}`
    );
  }
  return true;
}

async function syncSettings(
  supabase: SupabaseClient,
  userId: string
): Promise<void> {
  for (let attempt = 0; attempt < MAX_SETTINGS_ATTEMPTS; attempt += 1) {
    if (await syncSettingsOnce(supabase, userId)) return;
  }
  throw new Error("Settings are being changed on another device. Retrying soon.");
}

async function syncTasks(userId: string): Promise<void> {
  await useTasksStore.getState().syncTasksNow(userId);
  const { syncState, syncError } = useTasksStore.getState();
  if (syncState === "error") throw new Error(syncError ?? "Failed to sync tasks");
}

async function runSync(
  supabase: SupabaseClient,
  user: UserProfile
): Promise<void> {
  const userId = user.id;
  useCloudSyncStore.setState({ status: "syncing", error: null });
  try {
    applyRemote(refreshFromStorage);
    await claimWorkspace(user);
    loadedOwnerId = userId;
    // One failing part must not hold back the others.
    const results = await Promise.allSettled([
      syncTasks(userId),
      syncStats(supabase, userId),
      syncSessions(supabase, userId),
      syncSettings(supabase, userId),
    ]);
    const failure = results.find((result) => result.status === "rejected");
    if (failure) throw failure.reason;
    useCloudSyncStore.setState({ status: "ok", lastSyncedAt: Date.now() });
  } catch (error) {
    useCloudSyncStore.setState({
      status: "error",
      error: getErrorMessage(error, "Cloud sync failed."),
    });
  }
}

async function withSyncLock(task: () => Promise<void>): Promise<void> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  // Two tabs share localStorage, so only one of them may sync at a time.
  if (locks?.request) await locks.request(SYNC_LOCK_NAME, task);
  else await task();
}

let inFlight: Promise<void> | null = null;
let shouldRerun = false;

/** Two-way syncs everything the signed-in user owns. Safe to call at any time. */
export function syncNow(options?: { hasNewChanges?: boolean }): Promise<void> {
  if (inFlight) {
    shouldRerun ||= options?.hasNewChanges ?? false;
    return inFlight;
  }
  const run = async () => {
    do {
      shouldRerun = false;
      const supabase = getSupabaseBrowserClient();
      const { status, user } = useAppStore.getState().auth;
      if (!supabase || status !== "authenticated" || !user) return;
      await withSyncLock(() => runSync(supabase, user));
    } while (shouldRerun);
  };
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** Keeps other open tabs of this browser on the latest data. */
function handleStorageEvent(event: StorageEvent): void {
  if (
    event.key === SYNC_META_KEY ||
    event.key === SETTINGS_STORAGE_KEY ||
    event.key === TASKS_STORAGE_KEY
  ) {
    applyRemote(refreshFromStorage);
  } else if (event.key === NOTEPAD_STORAGE_KEY) {
    window.dispatchEvent(new CustomEvent(NOTEPAD_REPLACED_EVENT));
  }
}

/**
 * Syncs on sign-in, shortly after every local change, when the app regains
 * focus or connectivity, and once a minute while visible.
 */
export function useCloudSync(): void {
  const userId = useAppStore((s) =>
    s.auth.status === "authenticated" ? (s.auth.user?.id ?? null) : null
  );

  useEffect(() => {
    applyRemote(refreshFromStorage);
    window.addEventListener("storage", handleStorageEvent);
    return () => window.removeEventListener("storage", handleStorageEvent);
  }, []);

  useEffect(() => {
    if (!userId) return;

    let pending: number | null = null;
    const flush = () => {
      const hasNewChanges = pending !== null;
      if (pending !== null) window.clearTimeout(pending);
      pending = null;
      void syncNow({ hasNewChanges });
    };
    const schedule = () => {
      if (isApplyingRemote) return;
      if (pending !== null) window.clearTimeout(pending);
      pending = window.setTimeout(flush, LOCAL_CHANGE_DEBOUNCE_MS);
    };
    const handleVisibility = () => {
      // Phones may freeze the page right after hiding it, so push at once.
      if (document.visibilityState === "visible" || pending !== null) flush();
    };

    void syncNow({ hasNewChanges: true });
    const unsubscribeSettings = useSettingsStore.subscribe((state, previous) => {
      if (state.settings !== previous.settings) schedule();
    });
    const unsubscribeTasks = useTasksStore.subscribe((state, previous) => {
      const isSyncResult = state.lastSyncedAt !== previous.lastSyncedAt;
      if (state.tasks !== previous.tasks && !isSyncResult) schedule();
    });
    const unsubscribeSessions = useSessionStore.subscribe((state, previous) => {
      if (state.lastSavedSession !== previous.lastSavedSession) schedule();
    });
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") flush();
    }, POLL_INTERVAL_MS);

    const localChangeEvents = [STATS_UPDATED_EVENT, NOTEPAD_CHANGED_EVENT];
    for (const name of localChangeEvents) window.addEventListener(name, schedule);
    window.addEventListener("focus", flush);
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (pending !== null) window.clearTimeout(pending);
      window.clearInterval(poll);
      unsubscribeSettings();
      unsubscribeTasks();
      unsubscribeSessions();
      for (const name of localChangeEvents) {
        window.removeEventListener(name, schedule);
      }
      window.removeEventListener("focus", flush);
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [userId]);
}
