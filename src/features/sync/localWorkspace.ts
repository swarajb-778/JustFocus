import type {
  AllSettings,
  FocusSessionRecord,
  FocusStatRecord,
  TaskItem,
  UserProfile,
} from "@/types";
import { justFocusDb } from "@/db/indexedDb";
import {
  loadNotepadContent,
  replaceNotepadContent,
} from "@/features/notepad/notepadStorage";
import { LOCAL_PROFILE_STORAGE_KEY } from "@/features/onboarding/localProfile";
import { useSessionStore } from "@/features/sessions/useSessionManager";
import { LAST_PRESET_STORAGE_KEY } from "@/features/share/shareUtils";
import { notifyStatsUpdated } from "@/features/stats/useStatsStore";
import { useTasksStore } from "@/features/tasks/useTasksStore";
import { restoreTimer } from "@/features/timer/timerPersistence";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { readJson, SYNC_META_KEY } from "@/lib/storage";
import { DEFAULT_SETTINGS, useSettingsStore } from "@/store/useSettingsStore";

export const WORKSPACE_ARCHIVE_PREFIX = "justfocus_workspace_v1:";

/** Personal entries that are neither synced nor kept in a store. */
const PERSONAL_KEYS = [LOCAL_PROFILE_STORAGE_KEY, LAST_PRESET_STORAGE_KEY];

/** What this device last agreed on with the cloud, and for which account. */
export interface SyncMeta {
  ownerId: string | null;
  /** Recognises someone whose account was deleted and created again. */
  ownerEmail?: string;
  settings: AllSettings | null;
  note: string;
  /** The owner's data is still being loaded, so an interrupted switch is redone. */
  isRestoring?: boolean;
}

const EMPTY_META: SyncMeta = { ownerId: null, settings: null, note: "" };

interface WorkspaceArchive {
  tasks: TaskItem[];
  deletedUlids: string[];
  syncedUlids: string[];
  stats: FocusStatRecord[];
  sessions: FocusSessionRecord[];
  settings: AllSettings;
  note: string;
  personal: Record<string, string | null>;
  meta: SyncMeta;
}

export function readSyncMeta(): SyncMeta {
  return { ...EMPTY_META, ...readJson<SyncMeta>(SYNC_META_KEY) };
}

export function writeSyncMeta(meta: SyncMeta): void {
  window.localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
}

/** Replaces the settings without resetting a timer that is running right now. */
export function applySettings(settings: AllSettings): void {
  useTimerStore.getState().holdMode(settings.pomodorotimer);
  useSettingsStore.getState().replaceAllSettings(settings);
}

async function archiveWorkspace(ownerId: string, meta: SyncMeta): Promise<void> {
  // Whatever was focused up to this moment still belongs to the previous account
  await restoreTimer();
  await useTimerStore.getState().restartCredit();
  await useSessionStore.getState().endSession("manual", { showReview: false });

  const { tasks, deletedUlids, syncedUlids } = useTasksStore.getState();
  const archive: WorkspaceArchive = {
    tasks,
    deletedUlids,
    syncedUlids,
    stats: await justFocusDb.getAllStats(),
    sessions: await justFocusDb.getAllSessions(),
    settings: useSettingsStore.getState().settings,
    note: loadNotepadContent(),
    personal: Object.fromEntries(
      PERSONAL_KEYS.map((key) => [key, window.localStorage.getItem(key)])
    ),
    meta,
  };
  // Throws when storage is full, which aborts the switch before anything is cleared
  window.localStorage.setItem(
    `${WORKSPACE_ARCHIVE_PREFIX}${ownerId}`,
    JSON.stringify(archive)
  );
}

/** Loads the account's archive, or a blank workspace. Safe to run repeatedly. */
async function restoreWorkspace(
  userId: string,
  ownerEmail: string
): Promise<void> {
  const archiveKey = `${WORKSPACE_ARCHIVE_PREFIX}${userId}`;
  const archive = readJson<WorkspaceArchive>(archiveKey);

  await justFocusDb.clearStats();
  await justFocusDb.clearSessions();
  await justFocusDb.bulkPutStats(archive?.stats ?? []);
  for (const session of archive?.sessions ?? []) {
    await justFocusDb.putSession(session);
  }
  useTasksStore.setState({
    tasks: archive?.tasks ?? [],
    deletedUlids: archive?.deletedUlids ?? [],
    syncedUlids: archive?.syncedUlids ?? [],
  });
  applySettings(archive?.settings ?? DEFAULT_SETTINGS);
  replaceNotepadContent(archive?.note ?? "");
  for (const key of PERSONAL_KEYS) {
    const value = archive?.personal?.[key];
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  }

  writeSyncMeta({
    ...(archive?.meta ?? EMPTY_META),
    ownerId: userId,
    ownerEmail,
    isRestoring: false,
  });
  window.localStorage.removeItem(archiveKey);
  notifyStatsUpdated();
}

/**
 * Makes sure the data on this device belongs to the user before it is synced.
 * Data created while signed out is adopted by the first account that signs in.
 * When a *different* account signs in, the previous account's data is archived
 * on this device (never uploaded to the new account) and restored on return.
 */
export async function claimWorkspace({
  id,
  email,
}: Pick<UserProfile, "id" | "email">): Promise<void> {
  const ownerEmail = email.toLowerCase();
  const meta = readSyncMeta();
  if (meta.ownerId === id && !meta.isRestoring) {
    if (meta.ownerEmail !== ownerEmail) writeSyncMeta({ ...meta, ownerEmail });
    return;
  }
  if (meta.ownerId === null) {
    await restoreTimer();
    if (!useTimerStore.getState().hasStartedSegment) {
      // A button pressed before signing in must not stop the timer on another device
      useTimerStore.setState({ changedAt: 0 });
    }
    writeSyncMeta({ ...meta, ownerId: id, ownerEmail });
    return;
  }
  if (!meta.isRestoring && ownerEmail && meta.ownerEmail === ownerEmail) {
    // Same person, new account: everything is uploaded again to the empty cloud
    useTasksStore.setState({ syncedUlids: [] });
    writeSyncMeta({ ...EMPTY_META, ownerId: id, ownerEmail });
    return;
  }

  // A half-loaded workspace is not worth archiving: its archive still exists
  if (!meta.isRestoring) await archiveWorkspace(meta.ownerId, meta);
  // From here on the switch can be interrupted anywhere and is simply redone
  writeSyncMeta({ ...EMPTY_META, ownerId: id, ownerEmail, isRestoring: true });
  await restoreWorkspace(id, ownerEmail);
}
