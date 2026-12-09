import { NextResponse } from "next/server";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import {
  pruneRoomPresence,
  recordMemoryRoomPresence,
} from "@/app/api/_lib/memoryStore";

interface RoomPresenceRouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(
  request: Request,
  context: RoomPresenceRouteContext
) {
  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Invalid room ID" }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const participantId =
    typeof body.participant_id === "string"
      ? body.participant_id.trim().slice(0, 80)
      : typeof body.participantId === "string"
        ? body.participantId.trim().slice(0, 80)
        : "";

  if (!participantId) {
    return NextResponse.json(
      { error: "participant_id is required" },
      { status: 400 }
    );
  }

  const leave = body.leave === true;
  const now = Date.now();

  if (isSupabaseServerConfigured()) {
    try {
      const db = getSupabaseServiceClient() ?? (await getSupabaseServerClient());
      if (db) {
        const { data: existing, error: fetchError } = await db
          .from("rooms")
          .select("id, name, mode, options, state, presence")
          .eq("id", id)
          .maybeSingle();

        if (!fetchError && existing) {
          const nextPresence: Record<string, number> = {
            ...((existing.presence as Record<string, number> | null) ?? {}),
          };
          if (leave) {
            delete nextPresence[participantId];
          } else {
            nextPresence[participantId] = now;
          }

          const { activePresence, participantsCount } = pruneRoomPresence(
            nextPresence,
            now
          );

          await db
            .from("rooms")
            .update({
              presence: activePresence,
              participants_count: participantsCount,
            })
            .eq("id", id);

          return NextResponse.json({
            id: existing.id,
            name: existing.name,
            mode: existing.mode,
            options: existing.options ?? {},
            participants: participantsCount,
            participantsCount,
            state: existing.state,
            storage: "supabase",
          });
        }
      }
    } catch {
      // Fall through to memory store
    }
  }

  const updated = recordMemoryRoomPresence(id, participantId, { leave, now });
  if (!updated) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: updated.id,
    name: updated.name,
    mode: updated.mode,
    options: updated.options,
    participants: updated.participantsCount,
    participantsCount: updated.participantsCount,
    state: updated.state,
    storage: "memory",
  });
}
