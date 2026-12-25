import { NextResponse } from "next/server";
import {
  deleteMemoryPreset,
  getMemoryPreset,
  inferShareGroupsFromOverlay,
  normalizeShareGroups,
  sanitizeSharedOverlay,
  updateMemoryPreset,
  type StoredPreset,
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
import { PRESET_COLUMNS, toPresetResponse } from "@/app/api/_lib/presetRows";

function toMemoryResponse(preset: StoredPreset) {
  return {
    id: preset.id,
    name: preset.name,
    groups: preset.groups,
    options: preset.options,
    openCount: preset.openCount,
    createdAt: preset.createdAt,
    updatedAt: preset.updatedAt,
    url: `/p/${preset.id}`,
    storage: "memory",
  };
}

export async function GET(_request: Request, context: IdRouteContext) {
  const { id } = await context.params;
  if (!isValidId(id)) return jsonError("Invalid preset ID", 400);

  const database = await getApiDatabase();
  if (database) {
    const { data, error } = await database.client
      .from("presets")
      .select(PRESET_COLUMNS)
      .eq("id", id)
      .maybeSingle();
    if (error) return databaseUnavailable(error);
    if (!data) return jsonError("Preset not found", 404);

    const openCount = (data.open_count ?? 0) + 1;
    // Must be awaited: Supabase queries are lazy and `void` never sends them.
    // Losing a count is harmless, so a failure here doesn't fail the request.
    await database.client
      .from("presets")
      .update({ open_count: openCount })
      .eq("id", id);
    return NextResponse.json({ ...toPresetResponse(data), openCount });
  }

  const preset = getMemoryPreset(id, { incrementOpenCount: true });
  return preset
    ? NextResponse.json(toMemoryResponse(preset))
    : jsonError("Preset not found", 404);
}

export async function PUT(request: Request, context: IdRouteContext) {
  const { id } = await context.params;
  if (!isValidId(id)) return jsonError("Invalid preset ID", 400);

  const body = await readJsonBody(request);
  if (!body) return jsonError("Invalid JSON payload", 400);

  const database = await getApiDatabase();
  if ((!database || database.bypassesRls) && !isOwner(request, "preset", id)) {
    return jsonError("Only the creator can change this link.", 403);
  }

  const name =
    typeof body.name === "string" ? body.name.trim().slice(0, 64) : "";
  const options =
    body.options !== undefined ? sanitizeSharedOverlay(body.options) : undefined;
  const explicitGroups = normalizeShareGroups(body.groups);
  const groups =
    explicitGroups.length > 0
      ? explicitGroups
      : options
        ? inferShareGroupsFromOverlay(options)
        : undefined;
  const patch = {
    ...(name ? { name } : {}),
    ...(groups ? { groups } : {}),
    ...(options ? { options } : {}),
  };
  if (Object.keys(patch).length === 0) return jsonError("Nothing to update", 400);

  if (database) {
    const { data, error } = await database.client
      .from("presets")
      .update(patch)
      .eq("id", id)
      .select(PRESET_COLUMNS)
      .maybeSingle();
    if (error) return databaseUnavailable(error);
    return data
      ? NextResponse.json(toPresetResponse(data))
      : jsonError("Preset not found", 404);
  }

  const updated = updateMemoryPreset(id, patch);
  return updated
    ? NextResponse.json(toMemoryResponse(updated))
    : jsonError("Preset not found", 404);
}

export async function DELETE(request: Request, context: IdRouteContext) {
  const { id } = await context.params;
  if (!isValidId(id)) return jsonError("Invalid preset ID", 400);

  const database = await getApiDatabase();
  if ((!database || database.bypassesRls) && !isOwner(request, "preset", id)) {
    return jsonError("Only the creator can delete this link.", 403);
  }

  if (database) {
    const { data, error } = await database.client
      .from("presets")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (error) return databaseUnavailable(error);
    return data
      ? NextResponse.json({ ok: true, id, storage: "supabase" })
      : jsonError("Preset not found", 404);
  }

  return deleteMemoryPreset(id)
    ? NextResponse.json({ ok: true, id, storage: "memory" })
    : jsonError("Preset not found", 404);
}
