import { NextResponse } from "next/server";
import {
  getSupabaseServerClient,
  getSupabaseServiceClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";
import {
  createMemoryPreset,
  generateShortId,
  inferShareGroupsFromOverlay,
  normalizeShareGroups,
  sanitizeSharedOverlay,
} from "@/app/api/_lib/memoryStore";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 }
    );
  }

  const rawName = typeof body.name === "string" ? body.name.trim() : "";
  const name = (rawName || "Shared Setup").slice(0, 64);
  const options = sanitizeSharedOverlay(body.options);
  const explicitGroups = normalizeShareGroups(body.groups);
  const groups =
    explicitGroups.length > 0
      ? explicitGroups
      : inferShareGroupsFromOverlay(options);

  if (groups.length === 0 || Object.keys(options).length === 0) {
    return NextResponse.json(
      { error: "Select at least one setup group to share." },
      { status: 400 }
    );
  }

  const id = generateShortId(8);

  if (isSupabaseServerConfigured()) {
    try {
      const serverClient = await getSupabaseServerClient();
      const serviceClient = getSupabaseServiceClient();
      let ownerId: string | null = null;

      if (serverClient) {
        const {
          data: { user },
        } = await serverClient.auth.getUser();
        ownerId = user?.id ?? null;
      }

      const db = serviceClient ?? serverClient;
      if (db) {
        const { data, error } = await db
          .from("presets")
          .insert({
            id,
            owner_id: ownerId,
            name,
            groups,
            options,
          })
          .select("id, name, groups, options, open_count, created_at, updated_at")
          .single();

        if (!error && data) {
          return NextResponse.json(
            {
              id: data.id,
              name: data.name,
              groups: data.groups ?? groups,
              options: data.options ?? options,
              openCount: data.open_count ?? 0,
              createdAt: data.created_at,
              updatedAt: data.updated_at,
              url: `/p/${data.id}`,
              storage: "supabase",
            },
            { status: 201 }
          );
        }
      }
    } catch {
      // Gracefully fall back to local memory store when Supabase is unreachable
    }
  }

  const created = createMemoryPreset({
    id,
    name,
    groups,
    options,
  });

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
    },
    { status: 201 }
  );
}
