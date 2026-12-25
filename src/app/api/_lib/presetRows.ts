export const PRESET_COLUMNS =
  "id, name, groups, options, open_count, created_at, updated_at";

interface PresetRow {
  id: string;
  name: string;
  groups: string[] | null;
  options: unknown;
  open_count: number | null;
  created_at: string;
  updated_at: string;
}

export function toPresetResponse(row: PresetRow) {
  return {
    id: row.id,
    name: row.name,
    groups: row.groups ?? [],
    options: row.options ?? {},
    openCount: row.open_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    url: `/p/${row.id}`,
    storage: "supabase" as const,
  };
}
