import {
  CURATED_STATIONS,
  CURATED_STATIONS_BY_ID,
  parseMusicEmbedUrl,
} from "@/data/music";
import type {
  MusicFavorite,
  MusicPlatform,
  MusicStation,
  ParsedMusicEmbed,
} from "@/types";

export const MAX_MUSIC_FAVORITES = 5;
export const MAX_FAVORITE_NAME_LENGTH = 48;

export interface MusicPlatformMeta {
  id: MusicPlatform;
  label: string;
  shortLabel: string;
  badgeClass: string;
  embedHeight: number;
}

export const MUSIC_PLATFORM_META: Readonly<Record<MusicPlatform, MusicPlatformMeta>> = {
  spotify: {
    id: "spotify",
    label: "Spotify",
    shortLabel: "Spotify",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    embedHeight: 152,
  },
  youtube: {
    id: "youtube",
    label: "YouTube",
    shortLabel: "YouTube",
    badgeClass: "bg-red-500/15 text-red-300 border-red-500/30",
    embedHeight: 224,
  },
  apple: {
    id: "apple",
    label: "Apple Music",
    shortLabel: "Apple",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    embedHeight: 210,
  },
  soundcloud: {
    id: "soundcloud",
    label: "SoundCloud",
    shortLabel: "SoundCloud",
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/30",
    embedHeight: 210,
  },
  amazon: {
    id: "amazon",
    label: "Amazon Music",
    shortLabel: "Amazon",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    embedHeight: 210,
  },
};

export const SUPPORTED_MUSIC_PLATFORMS: readonly MusicPlatformMeta[] = [
  MUSIC_PLATFORM_META.spotify,
  MUSIC_PLATFORM_META.youtube,
  MUSIC_PLATFORM_META.apple,
  MUSIC_PLATFORM_META.soundcloud,
  MUSIC_PLATFORM_META.amazon,
];

export interface ResolvedMusicEmbed extends ParsedMusicEmbed {
  displayName: string;
}

export type AddFavoriteResult =
  | {
      ok: true;
      favorites: MusicFavorite[];
      added: MusicFavorite;
    }
  | {
      ok: false;
      reason: "invalid" | "duplicate" | "limit";
      message: string;
    };

export function getStationById(stationId: string | undefined | null): MusicStation {
  if (stationId && CURATED_STATIONS_BY_ID[stationId]) {
    return CURATED_STATIONS_BY_ID[stationId];
  }
  return CURATED_STATIONS[0];
}

export function resolveMusicEmbed(
  uri: string | undefined | null,
  favorites: readonly MusicFavorite[] = []
): ResolvedMusicEmbed | null {
  if (!uri || !uri.trim()) return null;
  const parsed = parseMusicEmbedUrl(uri);
  if (!parsed) return null;

  const matchingFavorite = favorites.find(
    (fav) =>
      fav.uri === parsed.originalUri ||
      fav.uri === uri.trim() ||
      (fav.embedUrl !== undefined && fav.embedUrl === parsed.embedUrl)
  );

  return {
    ...parsed,
    displayName: matchingFavorite?.name || parsed.title,
  };
}

export function isFavoriteUri(
  favorites: readonly MusicFavorite[],
  uri: string | undefined | null,
  embedUrl?: string
): boolean {
  if (!uri && !embedUrl) return false;
  const trimmed = uri?.trim();
  return favorites.some(
    (fav) =>
      (trimmed && fav.uri === trimmed) ||
      (embedUrl && fav.embedUrl === embedUrl)
  );
}

/**
 * Pure helper to add a custom music embed to Favorites with strict max-5 cap
 * and canonical URI deduplication.
 */
export function addMusicFavorite(
  favorites: readonly MusicFavorite[],
  input: { uri: string; name?: string }
): AddFavoriteResult {
  const parsed = parseMusicEmbedUrl(input.uri);
  if (!parsed) {
    return {
      ok: false,
      reason: "invalid",
      message:
        "Unsupported link. Paste a Spotify, YouTube, Apple Music, SoundCloud, or Amazon Music URL.",
    };
  }

  if (isFavoriteUri(favorites, parsed.originalUri, parsed.embedUrl)) {
    return {
      ok: false,
      reason: "duplicate",
      message: "This link is already in your favorites.",
    };
  }

  if (favorites.length >= MAX_MUSIC_FAVORITES) {
    return {
      ok: false,
      reason: "limit",
      message: `You can save up to ${MAX_MUSIC_FAVORITES} favorites — remove one to add another.`,
    };
  }

  const trimmedName = (input.name ?? "").trim().slice(0, MAX_FAVORITE_NAME_LENGTH);
  const added: MusicFavorite = {
    name: trimmedName || parsed.title,
    uri: parsed.originalUri,
    type: parsed.platform,
    embedUrl: parsed.embedUrl,
  };

  return {
    ok: true,
    favorites: [...favorites, added],
    added,
  };
}

export function removeMusicFavorite(
  favorites: readonly MusicFavorite[],
  uri: string
): MusicFavorite[] {
  return favorites.filter((fav) => fav.uri !== uri);
}

export function renameMusicFavorite(
  favorites: readonly MusicFavorite[],
  uri: string,
  nextName: string
): MusicFavorite[] {
  const trimmed = nextName.trim().slice(0, MAX_FAVORITE_NAME_LENGTH);
  if (!trimmed) return [...favorites];
  return favorites.map((fav) =>
    fav.uri === uri ? { ...fav, name: trimmed } : fav
  );
}

export function getEmbedHeight(embed: ParsedMusicEmbed): number {
  if (embed.platform === "spotify" && embed.embedUrl.includes("/playlist/")) {
    return 232;
  }
  return MUSIC_PLATFORM_META[embed.platform].embedHeight;
}
