import { NextResponse } from "next/server";
import {
  deleteMemoryRoom,
  getMemoryRoom,
  isRoomExpired,
  pruneRoomPresence,
} from "@/app/api/_lib/memoryStore";
import {
  databaseUnavailable,
  getApiDatabase,
  isValidId,
  jsonError,
  type IdRouteContext,
} from "@/app/api/_lib/http";
import { isOwner } from "@/app/api/_lib/ownerToken";

export async function GET(_request: Request, context: IdRouteContext) {
  const { id } = await context.params;
  if (!isValidId(id)) return jsonError("Invalid room ID", 400);
  const now = Date.now();

  const database = await getApiDatabase();
  if (database) {
    const { data, error } = await database.client
      .from("rooms")
      .select(
        "id, host_id, name, mode, options, state, presence, created_at, updated_at"
      )
      .eq("id", id)
      .maybeSingle();
    if (error) return databaseUnavailable(error);
    if (!data || isRoomExpired(data.updated_at, now)) {
      return jsonError("Room not found", 404);
    }
    return NextResponse.json({
      id: data.id,
      name: data.name,
      mode: data.mode,
      hostId: data.host_id ?? null,
      options: data.options ?? {},
      state: data.state,
      participantsCount: pruneRoomPresence(data.presence, now)
        .participantsCount,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      serverNow: now,
      url: `/r/${data.id}`,
      storage: "supabase",
    });
  }

  const room = getMemoryRoom(id, now);
  if (!room) return jsonError("Room not found", 404);
  return NextResponse.json({
    id: room.id,
    name: room.name,
    mode: room.mode,
    hostId: room.hostId,
    options: room.options,
    state: room.state,
    participantsCount: room.participantsCount,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    serverNow: now,
    url: `/r/${room.id}`,
    storage: "memory",
  });
}

export async function DELETE(request: Request, context: IdRouteContext) {
  const { id } = await context.params;
  if (!isValidId(id)) return jsonError("Invalid room ID", 400);

  const database = await getApiDatabase();
  if ((!database || database.bypassesRls) && !isOwner(request, "room", id)) {
    return jsonError("Only the host can close this room.", 403);
  }

  if (database) {
    const { data, error } = await database.client
      .from("rooms")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) return databaseUnavailable(error);
    return data
      ? NextResponse.json({ ok: true, id, storage: "supabase" })
      : jsonError("Room not found", 404);
  }

  return deleteMemoryRoom(id)
    ? NextResponse.json({ ok: true, id, storage: "memory" })
    : jsonError("Room not found", 404);
}
