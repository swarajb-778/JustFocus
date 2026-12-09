import { NextResponse } from "next/server";
import type { RoomState, RoomTimerAction } from "@/types";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import {
  VALID_ROOM_ACTIONS,
  applyRoomActionTransition,
  pruneRoomPresence,
  sanitizeSharedOverlay,
  updateMemoryRoomState,
} from "@/app/api/_lib/memoryStore";

interface RoomStateRouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(
  request: Request,
  context: RoomStateRouteContext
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

  const rawAction = typeof body.action === "string" ? body.action : "";
  if (!VALID_ROOM_ACTIONS.has(rawAction as RoomTimerAction)) {
    return NextResponse.json(
      {
        error:
          "Invalid action. Expected one of: start, pause, resume, skip, reset, idle.",
      },
      { status: 400 }
    );
  }

  const action = rawAction as RoomTimerAction;
  const now = Date.now();
  const incomingState: Partial<RoomState> = {
    ...(typeof body.phase === "string"
      ? { phase: body.phase as RoomState["phase"] }
      : {}),
    ...(typeof body.mode === "string"
      ? { mode: body.mode as RoomState["mode"] }
      : {}),
    ...(typeof body.durationSec === "number"
      ? { durationSec: body.durationSec }
      : {}),
    ...(typeof body.remainingSec === "number"
      ? { remainingSec: body.remainingSec }
      : {}),
    ...(typeof body.isRunning === "boolean"
      ? { isRunning: body.isRunning }
      : {}),
    ...(typeof body.startedAt === "number" || body.startedAt === null
      ? { startedAt: body.startedAt as number | null }
      : {}),
    ...(typeof body.cycleCount === "number"
      ? { cycleCount: body.cycleCount }
      : {}),
  };

  const optionsPatch =
    body.options !== undefined ? sanitizeSharedOverlay(body.options) : undefined;

  if (isSupabaseServerConfigured()) {
    try {
      const db = getSupabaseServiceClient() ?? (await getSupabaseServerClient());
      if (db) {
        const { data: existing, error: fetchError } = await db
          .from("rooms")
          .select("id, state, options, presence")
          .eq("id", id)
          .maybeSingle();

        if (!fetchError && existing) {
          const nextState = applyRoomActionTransition(
            existing.state as RoomState,
            action,
            incomingState,
            now
          );
          const { activePresence, participantsCount } = pruneRoomPresence(
            existing.presence as Record<string, number> | undefined,
            now
          );

          const { data: updated, error: updateError } = await db
            .from("rooms")
            .update({
              mode: nextState.mode,
              state: nextState,
              options: optionsPatch ?? existing.options,
              presence: activePresence,
              participants_count: participantsCount,
            })
            .eq("id", id)
            .select("id, state, participants_count, updated_at")
            .single();

          if (!updateError && updated) {
            return NextResponse.json({
              id: updated.id,
              state: updated.state,
              participantsCount: updated.participants_count,
              updatedAt: nextState.updatedAt,
              storage: "supabase",
            });
          }
        }
      }
    } catch {
      // Fall through to memory store
    }
  }

  const updated = updateMemoryRoomState(
    id,
    action,
    incomingState,
    optionsPatch,
    now
  );

  if (!updated) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: updated.id,
    state: updated.state,
    participantsCount: updated.participantsCount,
    updatedAt: updated.state.updatedAt,
    storage: "memory",
  });
}
