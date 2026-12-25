import { NextResponse } from "next/server";
import {
  createMemoryPreset,
  generateShortId,
  inferShareGroupsFromOverlay,
  normalizeShareGroups,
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
import { PRESET_COLUMNS, toPresetResponse } from "@/app/api/_lib/presetRows";

export async function POST(request: Request) {
  const body = await readJsonBody(request);
  if (!body) return jsonError("Invalid JSON payload", 400);

  const rawName = typeof body.name === "string" ? body.name.trim() : "";
  const name = (rawName || "Shared Setup").slice(0, 64);
  const options = sanitizeSharedOverlay(body.options);
  const explicitGroups = normalizeShareGroups(body.groups);
  const groups =
    explicitGroups.length > 0
      ? explicitGroups
      : inferShareGroupsFromOverlay(options);
  if (groups.length === 0 || Object.keys(options).length === 0) {
    return jsonError("Select at least one setup group to share.", 400);
  }

  const id = generateShortId(8);
  const ownerToken = createOwnerToken("preset", id);

  const database = await getApiDatabase();
  const userId = database ? await getSignedInUserId() : null;
  const refusal = await refuseIfTooMany({ request, table: "presets", database, userId });
  if (refusal) return refusal;

  if (database) {
    const { data, error } = await database.client
      .from("presets")
      .insert({
        id,
        owner_id: userId,
        name,
        groups,
        options,
      })
      .select(PRESET_COLUMNS)
      .single();
    if (error) return databaseUnavailable(error);
    return NextResponse.json(
      { ...toPresetResponse(data), ownerToken },
      { status: 201 }
    );
  }

  const created = createMemoryPreset({ id, name, groups, options });
  return NextResponse.json(
    {
      id: created.id,
      name: created.name,
      groups: created.groups,
      options: created.options,
      openCount: created.openCount,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      url: `/p/${created.id}`,
      storage: "memory",
      ownerToken,
    },
    { status: 201 }
  );
}
