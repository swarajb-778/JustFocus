import { NextResponse } from "next/server";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import {
  deleteMemoryRoom,
  getMemoryRoom,
  pruneRoomPresence,
} from "@/app/api/_lib/memoryStore";

interface RoomRouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  _request: Request,
  context: RoomRouteContext
) {
  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Invalid room ID" }, { status: 400 });
  }

  const now = Date.now();

  if (isSupabaseServerConfigured()) {
    try {
      const db = getSupabaseServiceClient() ?? (await getSupabaseServerClient());
      if (db) {
        const { data, error } = await db
          .from("rooms")
          .select(
            "id, host_id, name, mode, options, state, participants_count, presence, created_at, updated_at"
          )
          .eq("id", id)
          .maybeSingle();

        if (!error && data) {
          const { activePresence, participantsCount } = pruneRoomPresence(
            data.presence as Record<string, number> | undefined,
            now
          );

          const serviceClient = getSupabaseServiceClient();
          if (serviceClient && participantsCount !== data.participants_count) {
            void serviceClient
              .from("rooms")
              .update({
                presence: activePresence,
                participants_count: participantsCount,
              })
              .eq("id", id);
          }

          return NextResponse.json({
            id: data.id,
            name: data.name,
            mode: data.mode,
            hostId: data.host_id ?? null,
            options: data.options ?? {},
            state: data.state,
            participantsCount,
            createdAt: data.created_at,
            updatedAt: data.updated_at,
            url: `/r/${data.id}`,
            storage: "supabase",
          });
        }
      }
    } catch {
      // Fall through to memory store
    }
  }

  const room = getMemoryRoom(id, now);
  if (!room) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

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
    url: `/r/${room.id}`,
    storage: "memory",
  });
}

export async function DELETE(
  _request: Request,
  context: RoomRouteContext
) {
  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Invalid room ID" }, { status: 400 });
  }

  if (isSupabaseServerConfigured()) {
    try {
      const db = getSupabaseServiceClient() ?? (await getSupabaseServerClient());
      if (db) {
        const { data, error } = await db
          .from("rooms")
          .delete()
          .eq("id", id)
          .select("id")
          .maybeSingle();

        if (!error && data) {
          return NextResponse.json({ ok: true, id: data.id, storage: "supabase" });
        }
      }
    } catch {
      // Fall through to memory store
    }
  }

  const deleted = deleteMemoryRoom(id);
  if (!deleted) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id, storage: "memory" });
}
