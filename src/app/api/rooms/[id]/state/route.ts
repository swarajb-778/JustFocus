import { NextResponse } from "next/server";
import {
  VALID_ROOM_ACTIONS,
  applyRoomActionTransition,
  pruneRoomPresence,
  sanitizeRoomState,
  sanitizeSharedOverlay,
  updateMemoryRoomState,
} from "@/app/api/_lib/memoryStore";
import {
  databaseUnavailable,
  getApiDatabase,
  isValidId,
  jsonError,
  readJsonBody,
  type IdRouteContext,
} from "@/app/api/_lib/http";
import { isOwner } from "@/app/api/_lib/ownerToken";
import type { RoomState, RoomTimerAction } from "@/types";

export async function POST(request: Request, context: IdRouteContext) {
  const { id } = await context.params;
  if (!isValidId(id)) return jsonError("Invalid room ID", 400);

  const body = await readJsonBody(request);
  if (!body) return jsonError("Invalid JSON payload", 400);
  if (!VALID_ROOM_ACTIONS.has(body.action as RoomTimerAction)) {
    return jsonError(
      "Invalid action. Expected one of: start, pause, resume, skip, reset, idle.",
      400
    );
  }

  const database = await getApiDatabase();
  if ((!database || database.bypassesRls) && !isOwner(request, "room", id)) {
    return jsonError("Only the host can control this room.", 403);
  }

  const action = body.action as RoomTimerAction;
  const now = Date.now();
  const incoming = sanitizeRoomState(body);
  const optionsPatch =
    body.options !== undefined ? sanitizeSharedOverlay(body.options) : undefined;

  if (database) {
    const { data: existing, error: fetchError } = await database.client
      .from("rooms")
      .select("id, state, options, presence")
      .eq("id", id)
      .maybeSingle();
    if (fetchError) return databaseUnavailable(fetchError);
    if (!existing) return jsonError("Room not found", 404);

    const state = applyRoomActionTransition(
      existing.state as RoomState,
      action,
      incoming,
      now
    );
    const { data: updated, error } = await database.client
      .from("rooms")
      .update({
        mode: state.mode,
        state,
        ...(optionsPatch ? { options: optionsPatch } : {}),
      })
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) return databaseUnavailable(error);
    if (!updated) return jsonError("Only the host can control this room.", 403);
    return NextResponse.json({
      id,
      state,
      participantsCount: pruneRoomPresence(existing.presence, now)
        .participantsCount,
      updatedAt: state.updatedAt,
      serverNow: now,
      storage: "supabase",
    });
  }

  const updated = updateMemoryRoomState(id, action, incoming, optionsPatch, now);
  if (!updated) return jsonError("Room not found", 404);
  return NextResponse.json({
    id: updated.id,
    state: updated.state,
    participantsCount: updated.participantsCount,
    updatedAt: updated.state.updatedAt,
    serverNow: now,
    storage: "memory",
  });
}
