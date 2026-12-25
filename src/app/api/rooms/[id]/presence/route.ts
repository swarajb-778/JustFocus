import { NextResponse } from "next/server";
import {
  PRESENCE_REFRESH_MS,
  isRoomExpired,
  pruneRoomPresence,
  recordMemoryRoomPresence,
} from "@/app/api/_lib/memoryStore";
import {
  databaseUnavailable,
  getApiDatabase,
  isValidId,
  jsonError,
  readJsonBody,
  type IdRouteContext,
} from "@/app/api/_lib/http";

export async function POST(request: Request, context: IdRouteContext) {
  const { id } = await context.params;
  if (!isValidId(id)) return jsonError("Invalid room ID", 400);

  const body = await readJsonBody(request);
  if (!body) return jsonError("Invalid JSON payload", 400);
  const rawParticipantId = body.participant_id ?? body.participantId;
  const participantId =
    typeof rawParticipantId === "string"
      ? rawParticipantId.trim().slice(0, 80)
      : "";
  if (!participantId) return jsonError("participant_id is required", 400);

  const leave = body.leave === true;
  const now = Date.now();

  const database = await getApiDatabase();
  if (database) {
    const { data: room, error } = await database.client
      .from("rooms")
      .select("id, name, mode, options, state, presence, updated_at")
      .eq("id", id)
      .maybeSingle();
    if (error) return databaseUnavailable(error);
    if (!room || isRoomExpired(room.updated_at, now)) {
      return jsonError("Room not found", 404);
    }

    const { [participantId]: lastSeen, ...others } = (room.presence ??
      {}) as Record<string, number>;
    const { activePresence, participantsCount } = pruneRoomPresence(
      leave ? others : { ...others, [participantId]: now },
      now
    );
    // Clients poll every 3 s; writing each time would make simultaneous
    // heartbeats overwrite one another.
    const isDue = lastSeen === undefined || now - lastSeen > PRESENCE_REFRESH_MS;
    if (leave || isDue) {
      const { error: updateError } = await database.client
        .from("rooms")
        .update({
          presence: activePresence,
          participants_count: participantsCount,
        })
        .eq("id", id);
      if (updateError) return databaseUnavailable(updateError);
    }
    return NextResponse.json({
      id: room.id,
      name: room.name,
      mode: room.mode,
      options: room.options ?? {},
      participants: participantsCount,
      participantsCount,
      state: room.state,
      serverNow: now,
      storage: "supabase",
    });
  }

  const updated = recordMemoryRoomPresence(id, participantId, { leave, now });
  if (!updated) return jsonError("Room not found", 404);
  return NextResponse.json({
    id: updated.id,
    name: updated.name,
    mode: updated.mode,
    options: updated.options,
    participants: updated.participantsCount,
    participantsCount: updated.participantsCount,
    state: updated.state,
    serverNow: now,
    storage: "memory",
  });
}
