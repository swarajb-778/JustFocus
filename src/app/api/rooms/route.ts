import { NextResponse } from "next/server";
import type { RoomState, TimerMode } from "@/types";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import {
  VALID_TIMER_MODES,
  buildDefaultRoomState,
  createMemoryRoom,
  generateShortId,
  sanitizeSharedOverlay,
} from "@/app/api/_lib/memoryStore";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const rawName = typeof body.name === "string" ? body.name.trim() : "";
  const name = (rawName || "Focus Room").slice(0, 64);

  const rawMode = typeof body.mode === "string" ? body.mode : "pomodoro";
  const mode: TimerMode = VALID_TIMER_MODES.has(rawMode as TimerMode)
    ? (rawMode as TimerMode)
    : "pomodoro";

  const options = sanitizeSharedOverlay(body.options);
  const now = Date.now();
  const baseState = buildDefaultRoomState(mode, options, now);

  const incomingState =
    body.state && typeof body.state === "object"
      ? (body.state as Partial<RoomState>)
      : undefined;

  const initialState: RoomState = {
    ...baseState,
    ...(incomingState?.phase ? { phase: incomingState.phase } : {}),
    ...(typeof incomingState?.durationSec === "number"
      ? { durationSec: Math.max(0, Math.round(incomingState.durationSec)) }
      : {}),
    ...(typeof incomingState?.remainingSec === "number"
      ? { remainingSec: Math.max(0, Math.round(incomingState.remainingSec)) }
      : {}),
    ...(typeof incomingState?.isRunning === "boolean"
      ? { isRunning: incomingState.isRunning }
      : {}),
    ...(typeof incomingState?.cycleCount === "number"
      ? { cycleCount: Math.max(0, Math.round(incomingState.cycleCount)) }
      : {}),
    action: incomingState?.action ?? "idle",
    startedAt: incomingState?.isRunning ? now : null,
    updatedAt: now,
  };

  const hostParticipantId =
    typeof body.hostParticipantId === "string" && body.hostParticipantId.trim()
      ? body.hostParticipantId.trim().slice(0, 80)
      : undefined;

  const id = generateShortId(8);
  const initialPresence: Record<string, number> = {
    [hostParticipantId ?? `host-${id}`]: now,
  };

  if (isSupabaseServerConfigured()) {
    try {
      const serverClient = await getSupabaseServerClient();
      const serviceClient = getSupabaseServiceClient();
      let hostId: string | null = null;

      if (serverClient) {
        const {
          data: { user },
        } = await serverClient.auth.getUser();
        hostId = user?.id ?? null;
      }

      const db = serviceClient ?? serverClient;
      if (db) {
        const { data, error } = await db
          .from("rooms")
          .insert({
            id,
            host_id: hostId,
            name,
            mode,
            options,
            state: initialState,
            participants_count: 1,
            presence: initialPresence,
          })
          .select(
            "id, host_id, name, mode, options, state, participants_count, created_at, updated_at"
          )
          .single();

        if (!error && data) {
          return NextResponse.json(
            {
              id: data.id,
              name: data.name,
              mode: data.mode,
              hostId: data.host_id ?? null,
              isHost: true,
              options: data.options ?? options,
              state: data.state ?? initialState,
              participantsCount: data.participants_count ?? 1,
              createdAt: data.created_at,
              updatedAt: data.updated_at,
              url: `/r/${data.id}`,
              storage: "supabase",
            },
            { status: 201 }
          );
        }
      }
    } catch {
      // Fall back to in-memory room store
    }
  }

  const room = createMemoryRoom({
    id,
    name,
    mode,
    options,
    state: initialState,
    hostParticipantId,
    now,
  });

  return NextResponse.json(
    {
      id: room.id,
      name: room.name,
      mode: room.mode,
      hostId: room.hostId,
      isHost: true,
      options: room.options,
      state: room.state,
      participantsCount: room.participantsCount,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      url: `/r/${room.id}`,
      storage: "memory",
    },
    { status: 201 }
  );
}
