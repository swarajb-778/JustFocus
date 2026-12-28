import { NextResponse } from "next/server";
import { VALID_TIMER_MODES } from "@/features/timer/timerUtils";
import {
  buildDefaultRoomState,
  createMemoryRoom,
  generateShortId,
  sanitizeRoomState,
  sanitizeSharedOverlay,
} from "@/app/api/_lib/memoryStore";
import {
  databaseUnavailable,
  getApiDatabase,
  getSignedInUserId,
  jsonError,
  readJsonBody,
} from "@/app/api/_lib/http";
import { refuseIfTooMany } from "@/app/api/_lib/creationLimit";
import { createOwnerToken } from "@/app/api/_lib/ownerToken";
import type { RoomState, TimerMode } from "@/types";

export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (!body) return jsonError("Invalid JSON payload", 400);

  const rawName = typeof body.name === "string" ? body.name.trim() : "";
  const name = (rawName || "Focus Room").slice(0, 64);
  const mode: TimerMode = VALID_TIMER_MODES.has(body.mode as TimerMode)
    ? (body.mode as TimerMode)
    : "pomodoro";
  const options = sanitizeSharedOverlay(body.options);
  const now = Date.now();
  const incoming = sanitizeRoomState(body.state);
  const state: RoomState = {
    ...buildDefaultRoomState(mode, options, now),
    ...incoming,
    mode,
    startedAt: incoming.isRunning ? now : null,
    updatedAt: now,
  };
  const id = generateShortId(8);
  const hostParticipantId =
    typeof body.hostParticipantId === "string" && body.hostParticipantId.trim()
      ? body.hostParticipantId.trim().slice(0, 80)
      : `host-${id}`;
  const created = {
    isHost: true,
    ownerToken: createOwnerToken("room", id),
    serverNow: now,
    url: `/r/${id}`,
  };

  const database = await getApiDatabase();
  const userId = database ? await getSignedInUserId() : null;
  const refusal = await refuseIfTooMany({ request, table: "rooms", database, userId });
  if (refusal) return refusal;

  if (database) {
    const { data, error } = await database.client
      .from("rooms")
      .insert({
        id,
        host_id: userId,
        name,
        mode,
        options,
        state,
        participants_count: 1,
        presence: { [hostParticipantId]: now },
      })
      .select("id, host_id, created_at, updated_at")
      .single();
    if (error) return databaseUnavailable(error);
    return NextResponse.json(
      {
        ...created,
        id,
        name,
        mode,
        hostId: data.host_id ?? null,
        options,
        state,
        participantsCount: 1,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        storage: "supabase",
      },
      { status: 201 }
    );
  }

  const room = createMemoryRoom({
    id,
    name,
    mode,
    options,
    state,
    hostParticipantId,
    now,
  });
  return NextResponse.json(
    {
      ...created,
      id: room.id,
      name: room.name,
      mode: room.mode,
      hostId: room.hostId,
      options: room.options,
      state: room.state,
      participantsCount: room.participantsCount,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      storage: "memory",
    },
    { status: 201 }
  );
}
