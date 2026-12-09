import { ulid } from "ulid";
import { MAX_SIMULTANEOUS_SOUNDS, SOUNDS_BY_ID } from "@/data/sounds";
import type { ActiveSound, SoundMix } from "@/types";

export const MAX_SAVED_MIXES = 12;
export const MIX_VOLUME_TOLERANCE = 0.01;
export const MAX_MIX_NAME_LENGTH = 40;

export type MixMatchState = "none" | "current" | "edited" | "cleared";

/**
 * Clamps a sound volume to [0, 1] and rounds to 3 decimal places to avoid
 * floating-point noise in persistence and dirty comparisons.
 */
export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0.5;
  const clamped = Math.min(1, Math.max(0, volume));
  return Math.round(clamped * 1000) / 1000;
}

/**
 * Sanitizes an active sound list: drops unknown sound IDs, deduplicates by ID
 * (preserving order), clamps volumes, and enforces MAX_SIMULTANEOUS_SOUNDS (5).
 */
export function normalizeActiveSounds(
  sounds: readonly ActiveSound[]
): ActiveSound[] {
  const seen = new Set<string>();
  const normalized: ActiveSound[] = [];

  for (const item of sounds) {
    if (!item || typeof item.id !== "string") continue;
    if (!SOUNDS_BY_ID[item.id] || seen.has(item.id)) continue;
    seen.add(item.id);
    normalized.push({
      id: item.id,
      volume: clampVolume(item.volume),
    });
    if (normalized.length >= MAX_SIMULTANEOUS_SOUNDS) break;
  }

  return normalized;
}

/**
 * Order-independent equality check for two ActiveSound arrays using exact
 * volume comparison within `tolerance` (default 0.01).
 */
export function areSoundListsEqual(
  a: readonly ActiveSound[],
  b: readonly ActiveSound[],
  tolerance: number = MIX_VOLUME_TOLERANCE
): boolean {
  const mapA = new Map<string, number>();
  for (const item of a) {
    mapA.set(item.id, clampVolume(item.volume));
  }

  const mapB = new Map<string, number>();
  for (const item of b) {
    mapB.set(item.id, clampVolume(item.volume));
  }

  if (mapA.size !== mapB.size) return false;

  for (const [id, volA] of mapA.entries()) {
    const volB = mapB.get(id);
    if (volB === undefined) return false;
    if (Math.abs(volA - volB) > tolerance) return false;
  }

  return true;
}

/**
 * Computes the v2.6 Soundscape Mix dirty/match state relative to the currently
 * loaded mix and active sounds:
 * - `'none'`    — no mix is loaded
 * - `'cleared'` — a mix was loaded, then all sounds were turned off / cleared
 * - `'current'` — active sounds match the loaded mix within 0.01 volume tolerance
 * - `'edited'`  — active sounds differ in membership or volume from the loaded mix
 */
export function getMixState(
  loadedMix: SoundMix | null | undefined,
  activeSounds: readonly ActiveSound[]
): MixMatchState {
  if (!loadedMix) return "none";
  if (activeSounds.length === 0) return "cleared";
  return areSoundListsEqual(loadedMix.sounds, activeSounds, MIX_VOLUME_TOLERANCE)
    ? "current"
    : "edited";
}

/**
 * Suggests a concise default name for a Soundscape Mix based on active sounds.
 * Examples:
 * - 1 sound:  "Rain"
 * - 2 sounds: "Rain + Fireplace"
 * - 3 sounds: "Rain + 2 more"
 */
export function suggestMixName(activeSounds: readonly ActiveSound[]): string {
  if (activeSounds.length === 0) return "My Mix";
  const resolveName = (id: string) => SOUNDS_BY_ID[id]?.name ?? id;

  if (activeSounds.length === 1) {
    return resolveName(activeSounds[0].id).slice(0, MAX_MIX_NAME_LENGTH);
  }
  if (activeSounds.length === 2) {
    return `${resolveName(activeSounds[0].id)} + ${resolveName(activeSounds[1].id)}`.slice(
      0,
      MAX_MIX_NAME_LENGTH
    );
  }
  return `${resolveName(activeSounds[0].id)} + ${activeSounds.length - 1} more`.slice(
    0,
    MAX_MIX_NAME_LENGTH
  );
}

/**
 * Finds the first saved mix matching `activeSounds` within tolerance.
 */
export function findMatchingMix(
  mixes: readonly SoundMix[],
  activeSounds: readonly ActiveSound[]
): SoundMix | null {
  if (activeSounds.length === 0) return null;
  return (
    mixes.find((mix) =>
      areSoundListsEqual(mix.sounds, activeSounds, MIX_VOLUME_TOLERANCE)
    ) ?? null
  );
}

/**
 * Formats a compact preview string for a saved mix row (e.g. "☔️ Rain · 🔥 Fireplace").
 */
export function formatMixSummary(mix: SoundMix): string {
  if (mix.sounds.length === 0) return "No sounds";
  const preview = mix.sounds.slice(0, 2).map((s) => {
    const item = SOUNDS_BY_ID[s.id];
    return item ? `${item.emoji} ${item.name}` : s.id;
  });
  const extra = mix.sounds.length - preview.length;
  return extra > 0 ? `${preview.join(" · ")} +${extra}` : preview.join(" · ");
}

export function createMixId(): string {
  return `mix_${ulid()}`;
}

export function sanitizeMixName(raw: string, fallbackSounds: readonly ActiveSound[]): string {
  const trimmed = raw.trim().slice(0, MAX_MIX_NAME_LENGTH);
  return trimmed.length > 0 ? trimmed : suggestMixName(fallbackSounds);
}
