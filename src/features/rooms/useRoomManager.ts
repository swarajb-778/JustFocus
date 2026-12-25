"use client";

import { useEffect } from "react";
import { create } from "zustand";
import type { RealtimeChannel } from "@supabase/supabase-js";
import type {
  RoomRecord,
  RoomState,
  RoomTimerAction,
  ShareGroupId,
} from "@/types";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { useAppStore } from "@/store/useAppStore";
import {
  extractShareGroups,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { useTimerStore } from "@/features/timer/useTimerStore";
import { useSoundscapeStore } from "@/features/sounds/useSoundscapeStore";
import { OWNER_TOKEN_HEADER } from "@/lib/ownerToken";
import { readJson } from "@/lib/storage";
import { getOrCreateParticipantId } from "./roomUtils";

export const POLL_INTERVAL_MS = 3_000;
export const RATE_LIMIT_BACKOFF_MS = 32_000;
const RESUME_RETRY_MS = 5_000;
const POKE_DELAY_MS = 200;
export const ROOMS_BROADCAST_CHANNEL = "justfocus-rooms";

const ROOM_SHARE_GROUPS: readonly ShareGroupId[] = [
  "theme",
  "timer",
  "clock",
  "sounds",
  "music",
  "quotes",
];

/**
 * Peers only ever tell each other "something changed". The state itself always
 * comes from the server, so nobody can spoof the host and everyone shares one clock.
 */
interface RoomChangedMessage {
  type: "room_changed";
  roomId: string;
  senderId: string;
}

const HOSTED_ROOM_KEY = "justfocus_hosted_room_v1";

interface HostedRoom {
  id: string;
  ownerToken: string;
}

function readHostedRoom(): HostedRoom | null {
  return readJson<HostedRoom>(HOSTED_ROOM_KEY, () => window.sessionStorage);
}

/** Kept per tab so that reloading the page doesn't orphan the room. */
function writeHostedRoom(room: HostedRoom | null): void {
  if (typeof window === "undefined") return;
  try {
    if (room) window.sessionStorage.setItem(HOSTED_ROOM_KEY, JSON.stringify(room));
    else window.sessionStorage.removeItem(HOSTED_ROOM_KEY);
  } catch {
    // Without session storage the room still works until the page is reloaded
  }
}

export interface RoomManagerStoreState {
  activeRoom: RoomRecord | null;
  pendingJoinRoom: RoomRecord | null;
  isHost: boolean;
  isCreating: boolean;
  isJoining: boolean;
  isLoadingRoom: boolean;
  error: string | null;
  rateLimitUntil: number;
  participantId: string;

  createRoom: (name?: string) => Promise<RoomRecord | null>;
  hostAction: (
    action: RoomTimerAction,
    options?: { skipLocalExecution?: boolean }
  ) => Promise<RoomState | null>;
  closeRoom: () => Promise<void>;
  fetchRoom: (roomId: string) => Promise<RoomRecord | null>;
  joinRoom: (room: RoomRecord) => Promise<void>;
  /** Takes control back after the host reloads the page. */
  resumeHostedRoom: (roomId?: string | null) => Promise<boolean>;
  dismissJoinPrompt: () => void;
  leaveRoom: (options?: { reason?: string }) => Promise<void>;
  pollRoomOnce: () => Promise<void>;
  clearError: () => void;
  resetRoomManagerForTest: () => void;
}

// Runtime transport singletons (cleaned up automatically on leave/close/reset)
let pollIntervalId: ReturnType<typeof setInterval> | null = null;
let broadcastChannel: BroadcastChannel | null = null;
let realtimeChannel: RealtimeChannel | null = null;
let lastAppliedUpdatedAt = 0;
let isExecutingLocalHostAction = false;
/** This device's clock minus the server's, refreshed with every response. */
let clockOffsetMs = 0;
let hostRequests: Promise<unknown> = Promise.resolve();

function trackServerClock(serverNow: number | undefined): void {
  if (typeof serverNow === "number") clockOffsetMs = Date.now() - serverNow;
}

/** Applies a server state after translating its timestamps to the local clock. */
function followHost(state: RoomState): void {
  lastAppliedUpdatedAt = state.updatedAt;
  useTimerStore.getState().applyRemoteRoomState(
    {
      ...state,
      updatedAt: state.updatedAt + clockOffsetMs,
      startedAt:
        state.startedAt === null ? null : state.startedAt + clockOffsetMs,
    },
    { isHost: false }
  );
}

function stopTransports(): void {
  if (pollIntervalId !== null) {
    clearInterval(pollIntervalId);
    pollIntervalId = null;
  }
  if (broadcastChannel) {
    try {
      broadcastChannel.close();
    } catch {
      // Ignore BroadcastChannel close errors
    }
    broadcastChannel = null;
  }
  if (realtimeChannel) {
    const client = getSupabaseBrowserClient();
    if (client) {
      void client.removeChannel(realtimeChannel);
    }
    realtimeChannel = null;
  }
}

let pendingPoke: ReturnType<typeof setTimeout> | null = null;

/** However many "something changed" messages arrive at once, ask the server once. */
function pollSoon(): void {
  pendingPoke ??= setTimeout(() => {
    pendingPoke = null;
    void useRoomManagerStore.getState().pollRoomOnce();
  }, POKE_DELAY_MS);
}

function announceRoomChange(roomId: string, senderId: string): void {
  const message: RoomChangedMessage = { type: "room_changed", roomId, senderId };
  try {
    broadcastChannel?.postMessage(message);
  } catch {
    // Channel already closed; guests still notice through polling
  }
  void realtimeChannel?.send({
    type: "broadcast",
    event: message.type,
    payload: {},
  });
}

function startTransports(roomId: string, participantId: string): void {
  stopTransports();

  // 1. Cross-tab instant local sync via BroadcastChannel
  if (typeof BroadcastChannel !== "undefined") {
    try {
      broadcastChannel = new BroadcastChannel(ROOMS_BROADCAST_CHANNEL);
      broadcastChannel.onmessage = (event: MessageEvent<RoomChangedMessage>) => {
        const message = event.data;
        if (message?.roomId === roomId && message.senderId !== participantId) {
          pollSoon();
        }
      };
    } catch {
      broadcastChannel = null;
    }
  }

  // 2. Supabase Realtime Broadcast + Presence channel when configured
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      const channel = supabase.channel(`justfocus-room:${roomId}`, {
        config: {
          broadcast: { self: false },
          presence: { key: participantId },
        },
      });

      channel
        .on("broadcast", { event: "room_changed" }, pollSoon)
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState();
          const count = Math.max(1, Object.keys(state).length);
          const current = useRoomManagerStore.getState().activeRoom;
          if (current && current.id === roomId) {
            const next = { ...current, participantsCount: count };
            useRoomManagerStore.setState({ activeRoom: next });
            useAppStore.getState().setRoomState(next);
          }
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            void channel.track({
              participantId,
              joinedAt: Date.now(),
            });
          }
        });

      realtimeChannel = channel;
    }
  }

  // 3. 3-second polling heartbeat fallback (always keeps presence & state fresh)
  pollIntervalId = setInterval(() => {
    void useRoomManagerStore.getState().pollRoomOnce();
  }, POLL_INTERVAL_MS);
}

export const useRoomManagerStore = create<RoomManagerStoreState>()(
  (set, get) => ({
    activeRoom: null,
    pendingJoinRoom: null,
    isHost: false,
    isCreating: false,
    isJoining: false,
    isLoadingRoom: false,
    error: null,
    rateLimitUntil: 0,
    participantId: getOrCreateParticipantId(),

    createRoom: async (name) => {
      const state = get();
      if (state.isCreating) return null;

      set({ isCreating: true, error: null });

      try {
        const savedSettings = useSettingsStore.getState().settings;
        const sharedOptions = extractShareGroups(savedSettings, ROOM_SHARE_GROUPS);
        const timerPayload = useTimerStore
          .getState()
          .getRoomSegmentPayload("idle");
        const participantId = state.participantId || getOrCreateParticipantId();

        const res = await fetch("/api/rooms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: (name ?? "").trim() || "Focus Room",
            mode: timerPayload.mode,
            options: sharedOptions,
            state: timerPayload,
            hostParticipantId: participantId,
          }),
        });

        if (res.status === 429) {
          set({
            isCreating: false,
            rateLimitUntil: Date.now() + RATE_LIMIT_BACKOFF_MS,
            error: "Too many requests. Please wait a moment and try again.",
          });
          return null;
        }

        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          set({
            isCreating: false,
            error: errBody.error ?? "Could not open room.",
          });
          return null;
        }

        const room = (await res.json()) as RoomRecord;
        const normalized: RoomRecord = {
          ...room,
          isHost: true,
          participantsCount: Math.max(1, room.participantsCount ?? 1),
        };

        lastAppliedUpdatedAt = normalized.state?.updatedAt ?? Date.now();
        trackServerClock(room.serverNow);
        if (room.ownerToken) {
          writeHostedRoom({ id: room.id, ownerToken: room.ownerToken });
        }

        set({
          activeRoom: normalized,
          pendingJoinRoom: null,
          isHost: true,
          isCreating: false,
          error: null,
          participantId,
        });

        useAppStore.getState().setRoomState(normalized);
        useAppStore.getState().setDashboardMode("focus");
        useAppStore
          .getState()
          .pushToast(`Room "${normalized.name}" is live — share the link to focus together.`, {
            tone: "success",
          });

        startTransports(normalized.id, participantId);
        return normalized;
      } catch {
        set({
          isCreating: false,
          error: "Network error while creating room.",
        });
        return null;
      }
    },

    hostAction: async (action, options) => {
      const state = get();
      if (!state.activeRoom || !state.isHost) return null;

      if (!options?.skipLocalExecution) {
        const timer = useTimerStore.getState();
        isExecutingLocalHostAction = true;
        try {
          switch (action) {
            case "start":
            case "resume":
              timer.start();
              break;
            case "pause":
              timer.pause();
              break;
            case "skip":
              timer.skipBreak();
              break;
            case "reset":
              timer.resetSegment();
              break;
            default:
              break;
          }
        } finally {
          isExecutingLocalHostAction = false;
        }
      }

      const payload = useTimerStore.getState().getRoomSegmentPayload(action);
      const roomId = state.activeRoom.id;

      // One at a time, otherwise "pause" and "start" can arrive in the wrong order
      const request = hostRequests.then(() =>
        fetch(`/api/rooms/${encodeURIComponent(roomId)}/state`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            [OWNER_TOKEN_HEADER]: readHostedRoom()?.ownerToken ?? "",
          },
          body: JSON.stringify(payload),
        })
      );
      hostRequests = request.catch(() => {});

      try {
        const res = await request;

        if (res.status === 429) {
          set({ rateLimitUntil: Date.now() + RATE_LIMIT_BACKOFF_MS });
          return payload;
        }

        if (!res.ok) {
          return payload;
        }

        const data = (await res.json()) as {
          state: RoomState;
          participantsCount?: number;
          serverNow?: number;
        };
        trackServerClock(data.serverNow);
        announceRoomChange(roomId, state.participantId);

        const currentRoom = get().activeRoom;
        if (currentRoom && currentRoom.id === roomId) {
          const nextRoom: RoomRecord = {
            ...currentRoom,
            mode: data.state.mode,
            state: data.state,
            participantsCount:
              data.participantsCount ?? currentRoom.participantsCount,
          };
          lastAppliedUpdatedAt = data.state.updatedAt;
          set({ activeRoom: nextRoom });
          useAppStore.getState().setRoomState(nextRoom);
        }

        return data.state;
      } catch {
        return payload;
      }
    },

    closeRoom: async () => {
      const state = get();
      const room = state.activeRoom;
      if (!room) return;

      try {
        await fetch(`/api/rooms/${encodeURIComponent(room.id)}`, {
          method: "DELETE",
          headers: {
            [OWNER_TOKEN_HEADER]: readHostedRoom()?.ownerToken ?? "",
          },
        });
      } catch {
        // Offline: the abandoned room expires on its own
      }
      announceRoomChange(room.id, state.participantId);
      stopTransports();
      writeHostedRoom(null);

      useTimerStore.getState().clearRoomControl();
      useAppStore.getState().setRoomState(null);
      useAppStore.getState().setRoomMutedSounds(false);
      set({
        activeRoom: null,
        pendingJoinRoom: null,
        isHost: false,
        error: null,
      });

      useAppStore
        .getState()
        .pushToast(`Closed room "${room.name}".`, { tone: "info" });
    },

    fetchRoom: async (roomId) => {
      const trimmed = roomId.trim();
      if (!trimmed) return null;

      set({ isLoadingRoom: true, error: null });

      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(trimmed)}`);
        if (res.status === 429) {
          set({
            isLoadingRoom: false,
            rateLimitUntil: Date.now() + RATE_LIMIT_BACKOFF_MS,
            error: "Too many requests — retrying shortly.",
          });
          return null;
        }
        if (!res.ok) {
          set({
            isLoadingRoom: false,
            pendingJoinRoom: null,
            error:
              res.status === 404
                ? "This room has ended or could not be found."
                : "Could not load shared room.",
          });
          return null;
        }

        const room = (await res.json()) as RoomRecord;
        trackServerClock(room.serverNow);
        const normalized: RoomRecord = {
          ...room,
          isHost: false,
          participantsCount: Math.max(1, room.participantsCount ?? 1),
        };
        set({
          pendingJoinRoom: normalized,
          isLoadingRoom: false,
          error: null,
        });
        return normalized;
      } catch {
        set({
          isLoadingRoom: false,
          error: "Network error while loading room.",
        });
        return null;
      }
    },

    joinRoom: async (room) => {
      const state = get();
      if (state.isJoining) return;

      set({ isJoining: true, error: null });
      const participantId = state.participantId || getOrCreateParticipantId();

      // Apply host's setup NON-DESTRUCTIVELY into presetOverlay — never mutating saved settings!
      useSettingsStore.getState().applyPresetOverlay(room.options, {
        id: room.id,
        name: room.name,
        source: "room",
      });

      // Sync timer store to host's authoritative room state
      followHost(room.state);

      // Start shared ambient sounds (if included & not muted)
      const sharedSounds = room.options.sounds?.active ?? [];
      if (sharedSounds.length > 0) {
        const muted = useAppStore.getState().roomMutedSounds;
        useSoundscapeStore.getState().applyExternalSounds(sharedSounds, !muted);
      }

      const joinedRecord: RoomRecord = {
        ...room,
        isHost: false,
      };

      set({
        activeRoom: joinedRecord,
        pendingJoinRoom: null,
        isHost: false,
        isJoining: false,
        error: null,
        participantId,
      });

      useAppStore.getState().setRoomState(joinedRecord);
      useAppStore.getState().setDashboardMode("focus");

      // Send immediate presence heartbeat to register participant
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(room.id)}/presence`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ participant_id: participantId }),
          }
        );

        if (res.status === 429) {
          set({ rateLimitUntil: Date.now() + RATE_LIMIT_BACKOFF_MS });
        } else if (res.ok) {
          const data = (await res.json()) as {
            participants?: number;
            participantsCount?: number;
            state?: RoomState;
            serverNow?: number;
          };
          trackServerClock(data.serverNow);
          const liveCount = Math.max(
            1,
            data.participantsCount ?? data.participants ?? joinedRecord.participantsCount
          );
          const updatedRoom: RoomRecord = {
            ...joinedRecord,
            participantsCount: liveCount,
            state: data.state ?? joinedRecord.state,
          };
          set({ activeRoom: updatedRoom });
          useAppStore.getState().setRoomState(updatedRoom);
          if (data.state && data.state.updatedAt > lastAppliedUpdatedAt) {
            followHost(data.state);
          }
        }
      } catch {
        // Presence polling will retry on the next tick
      }

      startTransports(room.id, participantId);
    },

    resumeHostedRoom: async (roomId) => {
      const hosted = readHostedRoom();
      if (!hosted || (roomId && roomId !== hosted.id)) return false;
      if (get().activeRoom) return true;

      const res = await fetch(
        `/api/rooms/${encodeURIComponent(hosted.id)}`
      ).catch(() => null);
      if (res?.status === 404) {
        writeHostedRoom(null);
        return false;
      }
      if (!res?.ok) {
        // Offline or busy: the room still exists, so keep the only proof of ownership
        setTimeout(() => void get().resumeHostedRoom(roomId), RESUME_RETRY_MS);
        return true;
      }

      const room = (await res.json()) as RoomRecord;
      if (get().activeRoom) return true;
      trackServerClock(room.serverNow);
      const resumed: RoomRecord = {
        ...room,
        isHost: true,
        participantsCount: Math.max(1, room.participantsCount ?? 1),
      };
      lastAppliedUpdatedAt = room.state.updatedAt;
      set({ activeRoom: resumed, pendingJoinRoom: null, isHost: true });
      useAppStore.getState().setRoomState(resumed);
      startTransports(room.id, get().participantId);
      return true;
    },

    dismissJoinPrompt: () => {
      set({ pendingJoinRoom: null, error: null });
    },

    leaveRoom: async (options) => {
      const state = get();
      const room = state.activeRoom;
      if (!room) {
        set({ pendingJoinRoom: null });
        return;
      }

      if (state.isHost) {
        await get().closeRoom();
        return;
      }

      stopTransports();

      // Best-effort leave presence call
      try {
        await fetch(`/api/rooms/${encodeURIComponent(room.id)}/presence`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            participant_id: state.participantId,
            leave: true,
          }),
        });
      } catch {
        // Ignore network errors while leaving
      }

      // Restore guest's own saved settings cleanly
      const currentOverlayMeta = useSettingsStore.getState().presetMeta;
      if (currentOverlayMeta?.source === "room") {
        useSettingsStore.getState().clearPresetOverlay();
      }

      useTimerStore.getState().clearRoomControl();
      useTimerStore
        .getState()
        .syncFromSettings(useSettingsStore.getState().effectiveSettings().pomodorotimer);
      useAppStore.getState().setRoomMutedSounds(false);
      useAppStore.getState().setRoomState(null);
      useSoundscapeStore.getState().syncFromSettings();

      set({
        activeRoom: null,
        pendingJoinRoom: null,
        isHost: false,
        error: null,
      });

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("FlocusRoomLeft", { detail: { roomId: room.id } })
        );
      }

      useAppStore.getState().pushToast(
        options?.reason ?? `Left room "${room.name}". Your setup is restored.`,
        { tone: "info" }
      );
    },

    pollRoomOnce: async () => {
      const state = get();
      const room = state.activeRoom;
      if (!room) return;

      const now = Date.now();
      if (now < state.rateLimitUntil) return;

      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(room.id)}/presence`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ participant_id: state.participantId }),
          }
        );

        if (res.status === 429) {
          set({ rateLimitUntil: now + RATE_LIMIT_BACKOFF_MS });
          return;
        }

        if (res.status === 404) {
          if (!state.isHost) {
            await get().leaveRoom({ reason: "The host closed this room." });
          }
          return;
        }

        if (!res.ok) return;

        const data = (await res.json()) as {
          participants?: number;
          participantsCount?: number;
          state?: RoomState;
          serverNow?: number;
        };
        trackServerClock(data.serverNow);

        const current = get().activeRoom;
        if (!current || current.id !== room.id) return;

        const liveCount = Math.max(
          1,
          data.participantsCount ?? data.participants ?? current.participantsCount
        );

        const nextState = data.state ?? current.state;
        const nextRoom: RoomRecord = {
          ...current,
          participantsCount: liveCount,
          state: nextState,
          mode: nextState.mode,
        };

        set({ activeRoom: nextRoom });
        useAppStore.getState().setRoomState(nextRoom);

        if (
          !get().isHost &&
          data.state &&
          data.state.updatedAt > lastAppliedUpdatedAt
        ) {
          followHost(data.state);
        }
      } catch {
        // Silently wait for next polling cycle
      }
    },

    clearError: () => set({ error: null }),

    resetRoomManagerForTest: () => {
      stopTransports();
      lastAppliedUpdatedAt = 0;
      clockOffsetMs = 0;
      writeHostedRoom(null);
      set({
        activeRoom: null,
        pendingJoinRoom: null,
        isHost: false,
        isCreating: false,
        isJoining: false,
        isLoadingRoom: false,
        error: null,
        rateLimitUntil: 0,
      });
    },
  })
);

/**
 * Runtime hook that binds `/r/:id` deep-links, syncs host timer controls
 * automatically to the room API/channels, and cleans up gracefully on unload.
 */
export function useRoomManager(options?: { roomId?: string | null }) {
  const roomId = options?.roomId ?? null;
  const activeRoom = useRoomManagerStore((s) => s.activeRoom);
  const pendingJoinRoom = useRoomManagerStore((s) => s.pendingJoinRoom);
  const isHost = useRoomManagerStore((s) => s.isHost);
  const isCreating = useRoomManagerStore((s) => s.isCreating);
  const isJoining = useRoomManagerStore((s) => s.isJoining);
  const isLoadingRoom = useRoomManagerStore((s) => s.isLoadingRoom);
  const error = useRoomManagerStore((s) => s.error);

  const createRoom = useRoomManagerStore((s) => s.createRoom);
  const hostAction = useRoomManagerStore((s) => s.hostAction);
  const closeRoom = useRoomManagerStore((s) => s.closeRoom);
  const fetchRoom = useRoomManagerStore((s) => s.fetchRoom);
  const joinRoom = useRoomManagerStore((s) => s.joinRoom);
  const dismissJoinPrompt = useRoomManagerStore((s) => s.dismissJoinPrompt);
  const leaveRoom = useRoomManagerStore((s) => s.leaveRoom);

  // Hosts get their own room back after a reload; everyone else previews `/r/:id`
  useEffect(() => {
    const open = async () => {
      const store = useRoomManagerStore.getState();
      if (await store.resumeHostedRoom(roomId)) return;
      if (!roomId) return;
      const current = useRoomManagerStore.getState();
      if (current.activeRoom?.id === roomId) return;
      if (current.pendingJoinRoom?.id === roomId) return;
      void fetchRoom(roomId);
    };
    void open();
  }, [roomId, fetchRoom]);

  // Automatically push timer state updates whenever the host clicks Play/Pause/Reset/Skip
  useEffect(() => {
    if (!activeRoom || !isHost) return;

    const unsubscribe = useTimerStore.subscribe((timerState, prevState) => {
      if (isExecutingLocalHostAction) return;
      const changed =
        timerState.isRunning !== prevState.isRunning ||
        timerState.phase !== prevState.phase ||
        timerState.mode !== prevState.mode ||
        timerState.lastRoomAction !== prevState.lastRoomAction;

      if (!changed) return;

      const action: RoomTimerAction = timerState.isRunning
        ? prevState.hasStartedSegment
          ? "resume"
          : "start"
        : timerState.lastRoomAction === "reset"
          ? "reset"
          : timerState.lastRoomAction === "skip"
            ? "skip"
            : "pause";

      void useRoomManagerStore
        .getState()
        .hostAction(action, { skipLocalExecution: true });
    });

    return unsubscribe;
  }, [activeRoom?.id, isHost]);

  return {
    activeRoom,
    pendingJoinRoom,
    isHost,
    isCreating,
    isJoining,
    isLoadingRoom,
    error,
    createRoom,
    hostAction,
    closeRoom,
    fetchRoom,
    joinRoom,
    dismissJoinPrompt,
    leaveRoom,
  };
}
