import { randomBytes } from "node:crypto";
import type {
  PartialSettingsOverlay,
  PresetPayload,
  RoomRecord,
  RoomState,
  RoomTimerAction,
  ShareGroupId,
  TimerMode,
  TimerPhase,
} from "@/types";

export const PRESENCE_TTL_MS = 60_000;
/** How stale a participant's heartbeat may get before it is written again. */
export const PRESENCE_REFRESH_MS = 20_000;
/** Heartbeats touch the room, so this long without one means everybody left. */
const ROOM_EXPIRY_MS = 12 * 60 * 60 * 1000;
const MAX_DURATION_SEC = 24 * 60 * 60;
const MAX_SHARED_VIDEOS = 10;
const MAX_FIELD_LENGTH = 200;

export function isRoomExpired(updatedAt: string, now = Date.now()): boolean {
  return now - Date.parse(updatedAt) > ROOM_EXPIRY_MS;
}

export const VALID_SHARE_GROUPS: ReadonlySet<ShareGroupId> = new Set([
  "theme",
  "timer",
  "clock",
  "sounds",
  "music",
  "quotes",
]);

export const VALID_TIMER_MODES: ReadonlySet<TimerMode> = new Set([
  "pomodoro",
  "countdown",
  "stopwatch",
  "animedoro",
  "fiftytwo",
  "task",
]);

const VALID_TIMER_PHASES: ReadonlySet<TimerPhase> = new Set([
  "pomodoro",
  "shortBreak",
  "longBreak",
  "countdown",
  "stopwatch",
  "task",
]);

export const VALID_ROOM_ACTIONS: ReadonlySet<RoomTimerAction> = new Set([
  "idle",
  "start",
  "pause",
  "resume",
  "skip",
  "reset",
]);

export interface StoredPreset extends PresetPayload {
  ownerId: string | null;
  openCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredRoom extends RoomRecord {
  hostId: string | null;
  presence: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

interface JustFocusMemoryStoreData {
  presets: Map<string, StoredPreset>;
  rooms: Map<string, StoredRoom>;
}

const GLOBAL_STORE_KEY = "__justfocusMemoryStore_v1";

function getStore(): JustFocusMemoryStoreData {
  const g = globalThis as unknown as Record<string, unknown>;
  if (!g[GLOBAL_STORE_KEY]) {
    g[GLOBAL_STORE_KEY] = {
      presets: new Map<string, StoredPreset>(),
      rooms: new Map<string, StoredRoom>(),
    } satisfies JustFocusMemoryStoreData;
  }
  return g[GLOBAL_STORE_KEY] as JustFocusMemoryStoreData;
}

const SHORT_ID_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateShortId(length = 8): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += SHORT_ID_ALPHABET[bytes[i] % SHORT_ID_ALPHABET.length];
  }
  return out;
}

function toBoundedInt(value: unknown, max: number): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.round(value)))
    : undefined;
}

/** Keeps only known, well-typed and bounded fields of a client's timer state. */
export function sanitizeRoomState(raw: unknown): Partial<RoomState> {
  if (!raw || typeof raw !== "object") return {};
  const input = raw as Record<string, unknown>;
  const durationSec = toBoundedInt(input.durationSec, MAX_DURATION_SEC);
  const remainingSec = toBoundedInt(input.remainingSec, MAX_DURATION_SEC);
  const cycleCount = toBoundedInt(input.cycleCount, 1000);
  return {
    ...(VALID_ROOM_ACTIONS.has(input.action as RoomTimerAction)
      ? { action: input.action as RoomTimerAction }
      : {}),
    ...(VALID_TIMER_PHASES.has(input.phase as TimerPhase)
      ? { phase: input.phase as TimerPhase }
      : {}),
    ...(VALID_TIMER_MODES.has(input.mode as TimerMode)
      ? { mode: input.mode as TimerMode }
      : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
    ...(remainingSec !== undefined ? { remainingSec } : {}),
    ...(cycleCount !== undefined ? { cycleCount } : {}),
    ...(typeof input.isRunning === "boolean"
      ? { isRunning: input.isRunning }
      : {}),
  };
}

/** Copies plain, bounded values only, so shared payloads can't smuggle blobs. */
function pickPrimitives<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, field]) =>
        field === null ||
        typeof field === "boolean" ||
        (typeof field === "number" && Number.isFinite(field)) ||
        (typeof field === "string" && field.length <= MAX_FIELD_LENGTH)
    )
  ) as T;
}

/**
 * Strips private/non-shareable fields from a settings overlay before persisting
 * a shared preset or shared room snapshot.
 */
export function sanitizeSharedOverlay(
  raw: unknown
): PartialSettingsOverlay {
  if (!raw || typeof raw !== "object") return {};
  const input = raw as PartialSettingsOverlay;
  const clean: PartialSettingsOverlay = {};

  if (input.homeTheme && typeof input.homeTheme === "object") {
    clean.homeTheme = pickPrimitives(input.homeTheme);
  }
  if (input.focusTheme && typeof input.focusTheme === "object") {
    clean.focusTheme = pickPrimitives(input.focusTheme);
  }
  if (input.ambientTheme && typeof input.ambientTheme === "object") {
    clean.ambientTheme = pickPrimitives(input.ambientTheme);
  }
  if (input.appearance && typeof input.appearance === "object") {
    clean.appearance = pickPrimitives(input.appearance);
  }
  if (input.themes && Array.isArray(input.themes.videos)) {
    clean.themes = {
      videos: input.themes.videos
        .filter((video) => video && typeof video === "object")
        .slice(0, MAX_SHARED_VIDEOS)
        .map(pickPrimitives),
    };
  }
  if (input.pomodorotimer && typeof input.pomodorotimer === "object") {
    const t = input.pomodorotimer;
    clean.pomodorotimer = pickPrimitives({
      ...(t.mode !== undefined ? { mode: t.mode } : {}),
      ...(t.pomodoroDuration !== undefined ? { pomodoroDuration: t.pomodoroDuration } : {}),
      ...(t.shortBreakDuration !== undefined ? { shortBreakDuration: t.shortBreakDuration } : {}),
      ...(t.longBreakDuration !== undefined ? { longBreakDuration: t.longBreakDuration } : {}),
      ...(t.countdownDuration !== undefined ? { countdownDuration: t.countdownDuration } : {}),
      ...(t.playSound !== undefined ? { playSound: t.playSound } : {}),
      ...(t.alertSound !== undefined ? { alertSound: t.alertSound } : {}),
      ...(t.alertVolume !== undefined ? { alertVolume: t.alertVolume } : {}),
      ...(t.continuousTimer !== undefined ? { continuousTimer: t.continuousTimer } : {}),
      ...(t.celebrate !== undefined ? { celebrate: t.celebrate } : {}),
      ...(t.pomodoroIndicators !== undefined ? { pomodoroIndicators: t.pomodoroIndicators } : {}),
      ...(t.showProgress !== undefined ? { showProgress: t.showProgress } : {}),
      ...(t.useFlip !== undefined ? { useFlip: t.useFlip } : {}),
      ...(t.flipTimerTheme !== undefined ? { flipTimerTheme: t.flipTimerTheme } : {}),
      ...(t.timerStyle !== undefined ? { timerStyle: t.timerStyle } : {}),
      ...(t.showNumericTimer !== undefined ? { showNumericTimer: t.showNumericTimer } : {}),
    });
  }
  if (input.clock && typeof input.clock === "object") {
    clean.clock = pickPrimitives(input.clock);
  }
  if (input.sounds && Array.isArray(input.sounds.active)) {
    clean.sounds = {
      active: input.sounds.active
        .filter((s) => s && typeof s.id === "string")
        .slice(0, 5)
        .map((s) => ({
          id: s.id,
          volume: typeof s.volume === "number" ? Math.min(1, Math.max(0, s.volume)) : 0.5,
        })),
    };
  }
  if (input.music && typeof input.music === "object") {
    clean.music = pickPrimitives({
      ...(input.music.showSpotify !== undefined ? { showSpotify: input.music.showSpotify } : {}),
      ...(input.music.playlist !== undefined ? { playlist: input.music.playlist } : {}),
      ...(input.music.lastFavorite !== undefined ? { lastFavorite: input.music.lastFavorite } : {}),
    });
  }
  if (input.quotes && typeof input.quotes === "object") {
    clean.quotes = pickPrimitives(input.quotes);
  }

  return clean;
}

export function normalizeShareGroups(raw: unknown): ShareGroupId[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Set<ShareGroupId>();
  for (const item of raw) {
    if (typeof item === "string" && VALID_SHARE_GROUPS.has(item as ShareGroupId)) {
      unique.add(item as ShareGroupId);
    }
  }
  return Array.from(unique);
}

export function inferShareGroupsFromOverlay(
  overlay: PartialSettingsOverlay
): ShareGroupId[] {
  const groups: ShareGroupId[] = [];
  if (
    overlay.homeTheme ||
    overlay.focusTheme ||
    overlay.ambientTheme ||
    overlay.appearance ||
    overlay.themes
  ) {
    groups.push("theme");
  }
  if (overlay.pomodorotimer) groups.push("timer");
  if (overlay.clock) groups.push("clock");
  if (overlay.sounds) groups.push("sounds");
  if (overlay.music) groups.push("music");
  if (overlay.quotes) groups.push("quotes");
  return groups;
}

export function buildDefaultRoomState(
  mode: TimerMode,
  options?: PartialSettingsOverlay,
  now = Date.now()
): RoomState {
  const pomo = options?.pomodorotimer;
  let phase: TimerPhase = "pomodoro";
  let durationSec = pomo?.pomodoroDuration ?? 1500;

  switch (mode) {
    case "countdown":
      phase = "countdown";
      durationSec = pomo?.countdownDuration ?? 1200;
      break;
    case "stopwatch":
      phase = "stopwatch";
      durationSec = 0;
      break;
    case "animedoro":
      phase = "pomodoro";
      durationSec = 2400;
      break;
    case "fiftytwo":
      phase = "pomodoro";
      durationSec = 3120;
      break;
    case "task":
      phase = "task";
      durationSec = pomo?.pomodoroDuration ?? 1500;
      break;
    default:
      phase = "pomodoro";
      durationSec = pomo?.pomodoroDuration ?? 1500;
      break;
  }

  return {
    action: "idle",
    phase,
    mode,
    durationSec,
    remainingSec: mode === "stopwatch" ? 0 : durationSec,
    isRunning: false,
    startedAt: null,
    updatedAt: now,
    cycleCount: 0,
  };
}

/**
 * Authoritatively computes the next RoomState on the server, stamping `updatedAt`
 * with server epoch time and handling drift compensation for pause/resume/start/reset/skip.
 */
export function applyRoomActionTransition(
  current: RoomState,
  action: RoomTimerAction,
  incoming?: Partial<RoomState>,
  now = Date.now()
): RoomState {
  const nextMode = incoming?.mode ?? current.mode;
  const nextPhase = incoming?.phase ?? current.phase;
  const nextDurationSec =
    typeof incoming?.durationSec === "number" && Number.isFinite(incoming.durationSec)
      ? Math.max(0, Math.round(incoming.durationSec))
      : current.durationSec;
  const nextCycleCount =
    typeof incoming?.cycleCount === "number" && Number.isFinite(incoming.cycleCount)
      ? Math.max(0, Math.round(incoming.cycleCount))
      : current.cycleCount;

  // Drift-compensate current remaining if we were running prior to this transition
  const elapsedSinceLastUpdate = current.isRunning
    ? Math.max(0, Math.floor((now - current.updatedAt) / 1000))
    : 0;
  const computedCurrentRemaining =
    current.mode === "stopwatch" || current.phase === "stopwatch"
      ? current.remainingSec + elapsedSinceLastUpdate
      : Math.max(0, current.remainingSec - elapsedSinceLastUpdate);

  const incomingRemaining =
    typeof incoming?.remainingSec === "number" && Number.isFinite(incoming.remainingSec)
      ? Math.max(0, Math.round(incoming.remainingSec))
      : undefined;

  switch (action) {
    case "start":
      return {
        action: "start",
        mode: nextMode,
        phase: nextPhase,
        durationSec: nextDurationSec,
        remainingSec: incomingRemaining ?? (nextMode === "stopwatch" ? 0 : nextDurationSec),
        isRunning: true,
        startedAt: incoming?.startedAt ?? now,
        updatedAt: now,
        cycleCount: nextCycleCount,
      };
    case "resume":
      return {
        action: "resume",
        mode: nextMode,
        phase: nextPhase,
        durationSec: nextDurationSec,
        remainingSec: incomingRemaining ?? computedCurrentRemaining,
        isRunning: true,
        startedAt: current.startedAt ?? incoming?.startedAt ?? now,
        updatedAt: now,
        cycleCount: nextCycleCount,
      };
    case "pause":
      return {
        action: "pause",
        mode: nextMode,
        phase: nextPhase,
        durationSec: nextDurationSec,
        remainingSec: incomingRemaining ?? computedCurrentRemaining,
        isRunning: false,
        startedAt: current.startedAt,
        updatedAt: now,
        cycleCount: nextCycleCount,
      };
    case "reset":
      return {
        action: "reset",
        mode: nextMode,
        phase: nextPhase,
        durationSec: nextDurationSec,
        remainingSec: incomingRemaining ?? (nextMode === "stopwatch" ? 0 : nextDurationSec),
        isRunning: false,
        startedAt: null,
        updatedAt: now,
        cycleCount: nextCycleCount,
      };
    case "skip": {
      const fallbackPhase: TimerPhase =
        nextPhase === "shortBreak" || nextPhase === "longBreak"
          ? "pomodoro"
          : nextPhase;
      return {
        action: "skip",
        mode: nextMode,
        phase: incoming?.phase ?? fallbackPhase,
        durationSec: nextDurationSec,
        remainingSec: incomingRemaining ?? nextDurationSec,
        isRunning: incoming?.isRunning ?? false,
        startedAt: incoming?.isRunning ? now : null,
        updatedAt: now,
        cycleCount: nextCycleCount,
      };
    }
    default:
      return {
        action: "idle",
        mode: nextMode,
        phase: nextPhase,
        durationSec: nextDurationSec,
        remainingSec: incomingRemaining ?? current.remainingSec,
        isRunning: incoming?.isRunning ?? false,
        startedAt: incoming?.startedAt ?? current.startedAt,
        updatedAt: now,
        cycleCount: nextCycleCount,
      };
  }
}

export function pruneRoomPresence(
  presence: Record<string, number> | null | undefined,
  now = Date.now()
): { activePresence: Record<string, number>; participantsCount: number } {
  const activePresence: Record<string, number> = {};
  if (presence && typeof presence === "object") {
    for (const [participantId, lastSeen] of Object.entries(presence)) {
      if (
        typeof lastSeen === "number" &&
        Number.isFinite(lastSeen) &&
        now - lastSeen <= PRESENCE_TTL_MS
      ) {
        activePresence[participantId] = lastSeen;
      }
    }
  }
  return {
    activePresence,
    participantsCount: Object.keys(activePresence).length,
  };
}

// ============================================================================
// Preset CRUD (In-Memory Fallback)
// ============================================================================

export function createMemoryPreset(input: {
  id?: string;
  name: string;
  groups: ShareGroupId[];
  options: PartialSettingsOverlay;
  ownerId?: string | null;
}): StoredPreset {
  const store = getStore();
  const id = input.id || generateShortId(8);
  const nowIso = new Date().toISOString();
  const record: StoredPreset = {
    id,
    name: input.name.trim() || "Shared Setup",
    groups: input.groups,
    options: input.options,
    ownerId: input.ownerId ?? null,
    openCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.presets.set(id, record);
  return { ...record };
}

export function getMemoryPreset(
  id: string,
  options?: { incrementOpenCount?: boolean }
): StoredPreset | null {
  const store = getStore();
  const existing = store.presets.get(id);
  if (!existing) return null;
  if (options?.incrementOpenCount) {
    existing.openCount += 1;
    store.presets.set(id, existing);
  }
  return { ...existing };
}

export function updateMemoryPreset(
  id: string,
  patch: {
    name?: string;
    groups?: ShareGroupId[];
    options?: PartialSettingsOverlay;
  }
): StoredPreset | null {
  const store = getStore();
  const existing = store.presets.get(id);
  if (!existing) return null;

  const updated: StoredPreset = {
    ...existing,
    name:
      patch.name !== undefined
        ? patch.name.trim() || existing.name
        : existing.name,
    groups: patch.groups !== undefined ? patch.groups : existing.groups,
    options: patch.options !== undefined ? patch.options : existing.options,
    updatedAt: new Date().toISOString(),
  };
  store.presets.set(id, updated);
  return { ...updated };
}

export function deleteMemoryPreset(id: string): boolean {
  const store = getStore();
  return store.presets.delete(id);
}

// ============================================================================
// Rooms CRUD + Presence (In-Memory Fallback)
// ============================================================================

export function createMemoryRoom(input: {
  id?: string;
  name: string;
  mode: TimerMode;
  options: PartialSettingsOverlay;
  state?: RoomState;
  hostId?: string | null;
  hostParticipantId?: string;
  now?: number;
}): StoredRoom {
  const store = getStore();
  const now = input.now ?? Date.now();
  const id = input.id || generateShortId(8);
  const nowIso = new Date(now).toISOString();
  const initialPresence: Record<string, number> = {};
  if (input.hostParticipantId) {
    initialPresence[input.hostParticipantId] = now;
  } else {
    initialPresence[`host-${id}`] = now;
  }

  const record: StoredRoom = {
    id,
    name: input.name.trim() || "Focus Room",
    mode: input.mode,
    hostId: input.hostId ?? null,
    options: input.options,
    state: input.state ?? buildDefaultRoomState(input.mode, input.options, now),
    presence: initialPresence,
    participantsCount: Object.keys(initialPresence).length,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.rooms.set(id, record);
  return { ...record };
}

export function getMemoryRoom(id: string, now = Date.now()): StoredRoom | null {
  const store = getStore();
  const existing = store.rooms.get(id);
  if (!existing) return null;

  const { activePresence, participantsCount } = pruneRoomPresence(
    existing.presence,
    now
  );
  existing.presence = activePresence;
  existing.participantsCount = participantsCount;
  store.rooms.set(id, existing);

  return {
    ...existing,
    presence: { ...activePresence },
    state: { ...existing.state },
  };
}

export function updateMemoryRoomState(
  id: string,
  action: RoomTimerAction,
  incoming?: Partial<RoomState>,
  optionsPatch?: PartialSettingsOverlay,
  now = Date.now()
): StoredRoom | null {
  const store = getStore();
  const existing = store.rooms.get(id);
  if (!existing) return null;

  const { activePresence, participantsCount } = pruneRoomPresence(
    existing.presence,
    now
  );

  const nextState = applyRoomActionTransition(
    existing.state,
    action,
    incoming,
    now
  );
  const updated: StoredRoom = {
    ...existing,
    mode: nextState.mode,
    options: optionsPatch ?? existing.options,
    state: nextState,
    presence: activePresence,
    participantsCount,
    updatedAt: new Date(now).toISOString(),
  };
  store.rooms.set(id, updated);

  return {
    ...updated,
    presence: { ...activePresence },
    state: { ...nextState },
  };
}

export function recordMemoryRoomPresence(
  id: string,
  participantId: string,
  options?: { leave?: boolean; now?: number }
): StoredRoom | null {
  const store = getStore();
  const existing = store.rooms.get(id);
  if (!existing) return null;

  const now = options?.now ?? Date.now();
  const nextPresence: Record<string, number> = { ...existing.presence };

  if (options?.leave) {
    delete nextPresence[participantId];
  } else {
    nextPresence[participantId] = now;
  }

  const { activePresence, participantsCount } = pruneRoomPresence(
    nextPresence,
    now
  );

  existing.presence = activePresence;
  existing.participantsCount = participantsCount;
  existing.updatedAt = new Date(now).toISOString();
  store.rooms.set(id, existing);

  return {
    ...existing,
    presence: { ...activePresence },
    state: { ...existing.state },
  };
}

export function deleteMemoryRoom(id: string): boolean {
  const store = getStore();
  return store.rooms.delete(id);
}

export function clearMemoryStore(): void {
  const store = getStore();
  store.presets.clear();
  store.rooms.clear();
}
