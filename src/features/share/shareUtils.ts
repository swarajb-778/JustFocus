import { CURATED_STATIONS_BY_ID } from "@/data/music";
import { SOUNDS_BY_ID } from "@/data/sounds";
import { getThemeById } from "@/data/themes";
import type {
  AllSettings,
  PartialSettingsOverlay,
  ShareGroupId,
} from "@/types";

export const LAST_PRESET_STORAGE_KEY = "justfocus_last_preset_v1";

export interface ShareGroupDescriptor {
  id: ShareGroupId;
  label: string;
  description: string;
}

export const SHARE_GROUPS: readonly ShareGroupDescriptor[] = [
  { id: "theme", label: "Theme", description: "Mode themes & accent" },
  { id: "timer", label: "Timer", description: "Mode, lengths & style" },
  { id: "clock", label: "Clock", description: "Font, size & format" },
  { id: "sounds", label: "Sounds", description: "Active soundscape mix" },
  { id: "music", label: "Music", description: "Selected playlist" },
  { id: "quotes", label: "Quotes", description: "Quote style & tags" },
] as const;

export const ALL_SHARE_GROUP_IDS: readonly ShareGroupId[] = SHARE_GROUPS.map(
  (g) => g.id
);

export interface SavedShareLinkMeta {
  id: string;
  name: string;
  groups: ShareGroupId[];
  url: string;
  updatedAt: string;
  /** Proves to the server that this browser created the link. */
  ownerToken?: string;
}

export function buildPresetUrl(presetId: string): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/p/${presetId}`;
  }
  return `/p/${presetId}`;
}

export function readLastShareLink(): SavedShareLinkMeta | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_PRESET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedShareLinkMeta>;
    if (!parsed || typeof parsed.id !== "string") return null;
    return {
      id: parsed.id,
      name: typeof parsed.name === "string" ? parsed.name : "Shared Setup",
      groups: Array.isArray(parsed.groups)
        ? (parsed.groups as ShareGroupId[])
        : [...ALL_SHARE_GROUP_IDS],
      url: typeof parsed.url === "string" ? parsed.url : buildPresetUrl(parsed.id),
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
      ownerToken: parsed.ownerToken,
    };
  } catch {
    return null;
  }
}

export function writeLastShareLink(meta: SavedShareLinkMeta | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!meta) {
      window.localStorage.removeItem(LAST_PRESET_STORAGE_KEY);
    } else {
      window.localStorage.setItem(LAST_PRESET_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export interface ShareGroupSummary {
  id: ShareGroupId;
  label: string;
  summary: string;
}

export function summarizeShareSelection(
  settings: AllSettings | PartialSettingsOverlay,
  groups: readonly ShareGroupId[]
): ShareGroupSummary[] {
  const results: ShareGroupSummary[] = [];

  for (const group of groups) {
    switch (group) {
      case "theme": {
        const focusId = settings.focusTheme?.focusTheme;
        const homeId = settings.homeTheme?.homeTheme;
        const themeObj = getThemeById(focusId ?? homeId ?? "");
        results.push({
          id: "theme",
          label: "Theme",
          summary: themeObj?.name ?? focusId ?? homeId ?? "Custom",
        });
        break;
      }
      case "timer": {
        const t = settings.pomodorotimer;
        const mode = t?.mode ?? "pomodoro";
        const focusMin = Math.round((t?.pomodoroDuration ?? 1500) / 60);
        const breakMin = Math.round((t?.shortBreakDuration ?? 300) / 60);
        const summary =
          mode === "pomodoro"
            ? `Pomodoro ${focusMin}/${breakMin}m`
            : mode === "countdown"
              ? `Countdown ${Math.round((t?.countdownDuration ?? 1200) / 60)}m`
              : mode === "fiftytwo"
                ? "52/17"
                : mode === "animedoro"
                  ? "Animedoro"
                  : mode === "stopwatch"
                    ? "Stopwatch"
                    : "Task ETA";
        results.push({ id: "timer", label: "Timer", summary });
        break;
      }
      case "clock": {
        const c = settings.clock;
        const font = c?.clockFont ?? "Default";
        const fmt = c?.clockStyle === "24h" ? "24h" : "12h";
        results.push({
          id: "clock",
          label: "Clock",
          summary: `${font} (${fmt})`,
        });
        break;
      }
      case "sounds": {
        const active = settings.sounds?.active ?? [];
        const names = active
          .map((item) => SOUNDS_BY_ID[item.id]?.name ?? item.id)
          .filter(Boolean);
        results.push({
          id: "sounds",
          label: "Sounds",
          summary:
            names.length > 0 ? names.slice(0, 2).join(" + ") : "No active sounds",
        });
        break;
      }
      case "music": {
        const playlistId = settings.music?.playlist ?? "lofi";
        const station = CURATED_STATIONS_BY_ID[playlistId];
        results.push({
          id: "music",
          label: "Music",
          summary: station ? `${station.emoji} ${station.name}` : playlistId,
        });
        break;
      }
      case "quotes": {
        const tags = settings.quotes?.tags ?? "All";
        results.push({
          id: "quotes",
          label: "Quotes",
          summary: `${tags} quotes`,
        });
        break;
      }
    }
  }

  return results;
}
