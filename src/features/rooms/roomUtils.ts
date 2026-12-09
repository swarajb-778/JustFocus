import { CURATED_STATIONS_BY_ID } from "@/data/music";
import { SOUNDS_BY_ID } from "@/data/sounds";
import { getThemeById } from "@/data/themes";
import type { PartialSettingsOverlay, TimerMode } from "@/types";

export const ROOM_PARTICIPANT_STORAGE_KEY = "justfocus_room_participant_id_v1";

export const TIMER_MODE_LABELS: Record<TimerMode, string> = {
  pomodoro: "Pomodoro",
  countdown: "Countdown",
  stopwatch: "Stopwatch",
  animedoro: "Animedoro",
  fiftytwo: "52/17",
  task: "Task ETA",
};

export interface RoomOptionSummaryItem {
  id: "theme" | "timer" | "clock" | "sounds" | "music" | "quotes";
  label: string;
  value: string;
}

export function getOrCreateParticipantId(): string {
  if (typeof window === "undefined") {
    return `participant-${Math.random().toString(36).slice(2, 10)}`;
  }
  try {
    const existing = window.sessionStorage.getItem(ROOM_PARTICIPANT_STORAGE_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `p-${crypto.randomUUID().slice(0, 12)}`
        : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(ROOM_PARTICIPANT_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function buildRoomUrl(roomId: string): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/r/${roomId}`;
  }
  return `/r/${roomId}`;
}

export function formatParticipantCount(count: number): string {
  const safe = Math.max(1, Math.round(count || 1));
  return safe === 1 ? "1 person here" : `${safe} people here`;
}

export function formatParticipantBadge(count: number): string {
  const safe = Math.max(1, Math.round(count || 1));
  return `${safe} here`;
}

export function formatRoomSoundNames(
  options?: PartialSettingsOverlay | null
): string[] {
  const active = options?.sounds?.active;
  if (!Array.isArray(active) || active.length === 0) return [];
  return active
    .map((item) => SOUNDS_BY_ID[item.id]?.name ?? item.id)
    .filter(Boolean);
}

export function formatRoomSoundPreview(
  options?: PartialSettingsOverlay | null
): string | null {
  const names = formatRoomSoundNames(options);
  if (names.length === 0) return null;
  if (names.length === 1) {
    return `Starts playing ${names[0]} when you join`;
  }
  if (names.length === 2) {
    return `Starts playing ${names[0]} + ${names[1]} when you join`;
  }
  return `Starts playing ${names[0]}, ${names[1]} + ${names.length - 2} more when you join`;
}

export function summarizeRoomOptions(
  options?: PartialSettingsOverlay | null,
  fallbackMode: TimerMode = "pomodoro"
): RoomOptionSummaryItem[] {
  if (!options) return [];
  const items: RoomOptionSummaryItem[] = [];

  const focusThemeId =
    options.focusTheme?.focusTheme ??
    options.homeTheme?.homeTheme ??
    options.ambientTheme?.ambientTheme;
  if (focusThemeId) {
    const theme = getThemeById(focusThemeId);
    items.push({
      id: "theme",
      label: "Theme",
      value: theme?.name ?? focusThemeId,
    });
  }

  if (options.pomodorotimer) {
    const pomo = options.pomodorotimer;
    const mode = pomo.mode ?? fallbackMode;
    const modeLabel = TIMER_MODE_LABELS[mode] ?? "Pomodoro";
    let detail = modeLabel;
    if (mode === "pomodoro" && pomo.pomodoroDuration) {
      const focusMin = Math.round(pomo.pomodoroDuration / 60);
      const breakMin = Math.round((pomo.shortBreakDuration ?? 300) / 60);
      detail = `${modeLabel} · ${focusMin}/${breakMin}m`;
    } else if (mode === "countdown" && pomo.countdownDuration) {
      detail = `${modeLabel} · ${Math.round(pomo.countdownDuration / 60)}m`;
    }
    items.push({
      id: "timer",
      label: "Timer",
      value: detail,
    });
  }

  if (options.clock) {
    const format = options.clock.clockStyle === "24h" ? "24h" : "12h";
    const font = options.clock.clockFont ?? "Default";
    items.push({
      id: "clock",
      label: "Clock",
      value: `${font} · ${format}`,
    });
  }

  const soundNames = formatRoomSoundNames(options);
  if (soundNames.length > 0) {
    items.push({
      id: "sounds",
      label: "Sounds",
      value: soundNames.slice(0, 3).join(", "),
    });
  }

  if (options.music?.playlist) {
    const station = CURATED_STATIONS_BY_ID[options.music.playlist];
    items.push({
      id: "music",
      label: "Music",
      value: station ? `${station.emoji} ${station.name}` : options.music.playlist,
    });
  }

  if (options.quotes) {
    items.push({
      id: "quotes",
      label: "Quotes",
      value: options.quotes.tags ?? "All",
    });
  }

  return items;
}
