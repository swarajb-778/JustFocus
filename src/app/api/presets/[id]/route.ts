import { NextResponse } from "next/server";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import {
  deleteMemoryPreset,
  getMemoryPreset,
  inferShareGroupsFromOverlay,
  normalizeShareGroups,
  sanitizeSharedOverlay,
  updateMemoryPreset,
} from "@/app/api/_lib/memoryStore";

interface PresetRouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  _request: Request,
  context: PresetRouteContext
) {
  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Invalid preset ID" }, { status: 400 });
  }

  if (isSupabaseServerConfigured()) {
    try {
      const db = getSupabaseServiceClient() ?? (await getSupabaseServerClient());
      if (db) {
        const { data, error } = await db
          .from("presets")
          .select("id, name, groups, options, open_count, created_at, updated_at")
          .eq("id", id)
          .maybeSingle();

        if (!error && data) {
          const nextCount = (typeof data.open_count === "number" ? data.open_count : 0) + 1;
          // Best-effort open count increment (requires service role or owner policy)
          const serviceClient = getSupabaseServiceClient();
          if (serviceClient) {
            void serviceClient
              .from("presets")
              .update({ open_count: nextCount })
              .eq("id", id);
          }

          return NextResponse.json({
            id: data.id,
            name: data.name,
            groups: data.groups ?? [],
            options: data.options ?? {},
            openCount: nextCount,
            createdAt: data.created_at,
            updatedAt: data.updated_at,
            url: `/p/${data.id}`,
            storage: "supabase",
          });
        }
      }
    } catch {
      // Fall through to memory fallback
    }
  }

  const preset = getMemoryPreset(id, { incrementOpenCount: true });
  if (!preset) {
    return NextResponse.json({ error: "Preset not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: preset.id,
    name: preset.name,
    groups: preset.groups,
    options: preset.options,
    openCount: preset.openCount,
    createdAt: preset.createdAt,
    updatedAt: preset.updatedAt,
    url: `/p/${preset.id}`,
    storage: "memory",
  });
}

export async function PUT(
  request: Request,
  context: PresetRouteContext
) {
  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Invalid preset ID" }, { status: 400 });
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

  const name =
    typeof body.name === "string" ? body.name.trim().slice(0, 64) : undefined;
  const options =
    body.options !== undefined ? sanitizeSharedOverlay(body.options) : undefined;
  const explicitGroups =
    body.groups !== undefined ? normalizeShareGroups(body.groups) : undefined;
  const groups =
    explicitGroups && explicitGroups.length > 0
      ? explicitGroups
      : options
        ? inferShareGroupsFromOverlay(options)
        : undefined;

  if (isSupabaseServerConfigured()) {
    try {
      const db = getSupabaseServiceClient() ?? (await getSupabaseServerClient());
      if (db) {
        const updatePayload: Record<string, unknown> = {};
        if (name) updatePayload.name = name;
        if (groups) updatePayload.groups = groups;
        if (options) updatePayload.options = options;

        const { data, error } = await db
          .from("presets")
          .update(updatePayload)
          .eq("id", id)
          .select("id, name, groups, options, open_count, created_at, updated_at")
          .maybeSingle();

        if (!error && data) {
          return NextResponse.json({
            id: data.id,
            name: data.name,
            groups: data.groups ?? [],
            options: data.options ?? {},
            openCount: data.open_count ?? 0,
            createdAt: data.created_at,
            updatedAt: data.updated_at,
            url: `/p/${data.id}`,
            storage: "supabase",
          });
        }
      }
    } catch {
      // Fall through to memory fallback
    }
  }

  const updated = updateMemoryPreset(id, {
    ...(name !== undefined ? { name } : {}),
    ...(groups !== undefined ? { groups } : {}),
    ...(options !== undefined ? { options } : {}),
  });

  if (!updated) {
    return NextResponse.json({ error: "Preset not found" }, { status: 404 });
  }

  return NextResponse.json({
    id: updated.id,
    name: updated.name,
    groups: updated.groups,
    options: updated.options,
    openCount: updated.openCount,
    createdAt: updated.createdAt,
    updatedAt: updated.updatedAt,
    url: `/p/${updated.id}`,
    storage: "memory",
  });
}

export async function DELETE(
  _request: Request,
  context: PresetRouteContext
) {
  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "Invalid preset ID" }, { status: 400 });
  }

  if (isSupabaseServerConfigured()) {
    try {
      const db = getSupabaseServiceClient() ?? (await getSupabaseServerClient());
      if (db) {
        const { data, error } = await db
          .from("presets")
          .delete()
          .eq("id", id)
          .select("id")
          .maybeSingle();

        if (!error && data) {
          return NextResponse.json({ ok: true, id: data.id, storage: "supabase" });
        }
      }
    } catch {
      // Fall through to memory fallback
    }
  }

  const deleted = deleteMemoryPreset(id);
  if (!deleted) {
    return NextResponse.json({ error: "Preset not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id, storage: "memory" });
}
