import type { AllSettings, FocusStatRecord } from "@/types";

/** JSON with sorted keys, because Postgres `jsonb` does not preserve key order. */
export function stableStringify(value: unknown): string {
  return (
    JSON.stringify(value, (_key, v: unknown) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(
            Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))
          )
        : v
    ) ?? "undefined"
  );
}

function isSame(a: unknown, b: unknown): boolean {
  return stableStringify(a) === stableStringify(b);
}

function listItemKey(item: unknown): string {
  if (item && typeof item === "object" && "id" in item) {
    return String(item.id);
  }
  return stableStringify(item);
}

/** Keeps additions from both sides and drops whatever either side removed. */
function mergeList(
  base: readonly unknown[],
  local: readonly unknown[],
  remote: readonly unknown[]
): unknown[] {
  const toMap = (items: readonly unknown[]) =>
    new Map(items.map((item) => [listItemKey(item), item]));
  const baseMap = toMap(base);
  const localMap = toMap(local);
  const remoteMap = toMap(remote);

  const kept = local.filter((item) => {
    const key = listItemKey(item);
    return remoteMap.has(key) || !baseMap.has(key);
  });
  const resolved = kept.map((item) => {
    const key = listItemKey(item);
    const locallyEdited = !isSame(item, baseMap.get(key));
    return locallyEdited ? item : (remoteMap.get(key) ?? item);
  });
  const added = remote.filter((item) => {
    const key = listItemKey(item);
    return !localMap.has(key) && !baseMap.has(key);
  });
  return [...resolved, ...added];
}

/** Three-way merge of one value: whichever side moved away from `base` wins. */
function mergeValue(base: unknown, local: unknown, remote: unknown): unknown {
  if (isSame(local, remote) || isSame(local, base)) return remote;
  if (isSame(remote, base)) return local;
  if (Array.isArray(base) && Array.isArray(local) && Array.isArray(remote)) {
    return mergeList(base, local, remote);
  }
  // ponytail: same field edited on two devices -> the device syncing last wins
  return local;
}

/**
 * Field-by-field three-way merge. `base` is what this device last saw in the
 * cloud (or the defaults if it never synced), so an untouched device can never
 * overwrite another device's customisations with stock values.
 */
export function mergeSettings(
  base: AllSettings,
  local: AllSettings,
  remote: AllSettings
): AllSettings {
  const groups = Object.keys(local) as Array<keyof AllSettings>;
  const merged = groups.map((group) => {
    const l = local[group] as unknown as Record<string, unknown>;
    const r = remote[group] as unknown as Record<string, unknown>;
    const b = base[group] as unknown as Record<string, unknown>;
    const fields = Array.from(new Set([...Object.keys(l), ...Object.keys(r)]));
    return [
      group,
      Object.fromEntries(fields.map((f) => [f, mergeValue(b[f], l[f], r[f])])),
    ];
  });
  return Object.fromEntries(merged) as AllSettings;
}

/** Never drops text: if both devices edited the note, both versions are kept. */
export function mergeNote(base: string, local: string, remote: string): string {
  if (local === remote || local === base) return remote;
  if (remote === base) return local;
  if (!local || remote.includes(local)) return remote;
  if (!remote || local.includes(remote)) return local;
  return `${local}<p></p>${remote}`;
}

/** Stat rows only ever grow (partial credit), so the longer duration wins. */
export function diffStats(
  local: readonly FocusStatRecord[],
  remote: ReadonlyMap<string, FocusStatRecord>
): {
  toInsert: FocusStatRecord[];
  toUpdate: FocusStatRecord[];
  toPull: FocusStatRecord[];
} {
  const localById = new Map(local.map((stat) => [stat.id, stat]));
  return {
    toInsert: local.filter((stat) => !remote.has(stat.id)),
    toUpdate: local.filter((stat) => {
      const other = remote.get(stat.id);
      return other !== undefined && stat.duration > other.duration;
    }),
    toPull: Array.from(remote.values()).filter(
      (stat) => stat.duration > (localById.get(stat.id)?.duration ?? -1)
    ),
  };
}

export { isSame };
