"use client";

import { create } from "zustand";
import { isSoundCloudShortLink, parseMusicEmbedUrl } from "@/data/music";
import { useSettingsStore } from "@/store/useSettingsStore";
import type { MusicFavorite } from "@/types";
import {
  type AddFavoriteResult,
  type ResolvedMusicEmbed,
  addMusicFavorite,
  getStationById,
  removeMusicFavorite,
  renameMusicFavorite,
  resolveMusicEmbed,
} from "./musicUtils";

export type SoundsMusicTabId = "sounds" | "music" | "playlists";

function readInitialEmbed(): ResolvedMusicEmbed | null {
  const music = useSettingsStore.getState().effectiveSettings().music;
  return resolveMusicEmbed(music.lastFavorite, music.favorites);
}

export interface MusicStoreState {
  activeTab: SoundsMusicTabId;
  spotifyPlayerLoaded: boolean;
  activeCustomEmbed: ResolvedMusicEmbed | null;
  customUrlInput: string;
  customUrlError: string | null;
  favoriteFeedback: string | null;

  setActiveTab: (tab: SoundsMusicTabId) => void;
  loadSpotifyPlayer: () => void;
  unloadSpotifyPlayer: () => void;
  selectStation: (stationId: string) => void;
  dismissSpotifyNote: () => void;

  setCustomUrlInput: (value: string) => void;
  clearCustomUrlError: () => void;
  loadCustomUrl: (rawUrl: string) => ResolvedMusicEmbed | null;
  clearActiveCustomEmbed: () => void;

  saveFavorite: (uri: string, customName?: string) => AddFavoriteResult;
  saveCurrentAsFavorite: (customName?: string) => AddFavoriteResult;
  removeFavorite: (uri: string) => void;
  renameFavorite: (uri: string, nextName: string) => void;
  selectFavorite: (favorite: MusicFavorite) => ResolvedMusicEmbed | null;
  resumeLastFavorite: () => ResolvedMusicEmbed | null;
  resetRuntime: () => void;
}

export const useMusicStore = create<MusicStoreState>()((set, get) => ({
  activeTab: "sounds",
  spotifyPlayerLoaded: false,
  activeCustomEmbed: readInitialEmbed(),
  customUrlInput: readInitialEmbed()?.originalUri ?? "",
  customUrlError: null,
  favoriteFeedback: null,

  setActiveTab: (tab) => set({ activeTab: tab }),

  loadSpotifyPlayer: () => set({ spotifyPlayerLoaded: true }),

  unloadSpotifyPlayer: () => set({ spotifyPlayerLoaded: false }),

  selectStation: (stationId) => {
    const station = getStationById(stationId);
    useSettingsStore.getState().setSetting("music", "playlist", station.id);
  },

  dismissSpotifyNote: () => {
    useSettingsStore.getState().setSetting("music", "spotifyNoteClosed", true);
  },

  setCustomUrlInput: (value) =>
    set({ customUrlInput: value, customUrlError: null }),

  clearCustomUrlError: () => set({ customUrlError: null }),

  loadCustomUrl: (rawUrl) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      set({
        customUrlError: "Paste a playlist or video link to load the player.",
      });
      return null;
    }

    const parsed = parseMusicEmbedUrl(trimmed);
    if (!parsed) {
      set({
        customUrlError: isSoundCloudShortLink(trimmed)
          ? "Couldn't open this SoundCloud link. Check your connection, or paste the full soundcloud.com link."
          : "Unsupported link. Try Spotify, YouTube, Apple Music, SoundCloud, or Amazon Music.",
      });
      return null;
    }

    const favorites = useSettingsStore.getState().settings.music.favorites;
    const resolved = resolveMusicEmbed(parsed.originalUri, favorites) ?? {
      ...parsed,
      displayName: parsed.title,
    };

    useSettingsStore
      .getState()
      .setSetting("music", "lastFavorite", resolved.originalUri);

    set({
      activeCustomEmbed: resolved,
      customUrlInput: trimmed,
      customUrlError: null,
      favoriteFeedback: null,
    });

    return resolved;
  },

  clearActiveCustomEmbed: () => {
    useSettingsStore.getState().setSetting("music", "lastFavorite", "");
    set({
      activeCustomEmbed: null,
      customUrlInput: "",
      customUrlError: null,
      favoriteFeedback: null,
    });
  },

  saveFavorite: (uri, customName) => {
    const musicSettings = useSettingsStore.getState().settings.music;
    const result = addMusicFavorite(musicSettings.favorites, {
      uri,
      name: customName,
    });

    if (!result.ok) {
      set({ favoriteFeedback: result.message });
      return result;
    }

    useSettingsStore.getState().updateGroup("music", {
      favorites: result.favorites,
      lastFavorite: result.added.uri,
    });

    const current = get().activeCustomEmbed;
    if (
      current &&
      (current.originalUri === result.added.uri ||
        current.embedUrl === result.added.embedUrl)
    ) {
      set({
        activeCustomEmbed: {
          ...current,
          displayName: result.added.name,
        },
        favoriteFeedback: null,
      });
    } else {
      set({ favoriteFeedback: null });
    }

    return result;
  },

  saveCurrentAsFavorite: (customName) => {
    const current = get().activeCustomEmbed;
    if (!current) {
      const failure: AddFavoriteResult = {
        ok: false,
        reason: "invalid",
        message: "Load a playlist or video first before saving a favorite.",
      };
      set({ favoriteFeedback: failure.message });
      return failure;
    }
    return get().saveFavorite(current.originalUri, customName);
  },

  removeFavorite: (uri) => {
    const musicSettings = useSettingsStore.getState().settings.music;
    const nextFavorites = removeMusicFavorite(musicSettings.favorites, uri);
    const shouldClearLast = musicSettings.lastFavorite === uri;

    useSettingsStore.getState().updateGroup("music", {
      favorites: nextFavorites,
      ...(shouldClearLast ? { lastFavorite: "" } : {}),
    });

    const current = get().activeCustomEmbed;
    if (current && current.originalUri === uri) {
      set({
        activeCustomEmbed: {
          ...current,
          displayName: current.title,
        },
        favoriteFeedback: null,
      });
    } else {
      set({ favoriteFeedback: null });
    }
  },

  renameFavorite: (uri, nextName) => {
    const musicSettings = useSettingsStore.getState().settings.music;
    const nextFavorites = renameMusicFavorite(
      musicSettings.favorites,
      uri,
      nextName
    );
    useSettingsStore.getState().setSetting("music", "favorites", nextFavorites);

    const updated = nextFavorites.find((f) => f.uri === uri);
    const current = get().activeCustomEmbed;
    if (updated && current && current.originalUri === uri) {
      set({
        activeCustomEmbed: {
          ...current,
          displayName: updated.name,
        },
      });
    }
  },

  selectFavorite: (favorite) => {
    const favorites = useSettingsStore.getState().settings.music.favorites;
    const resolved = resolveMusicEmbed(favorite.uri, favorites) ??
      (favorite.embedUrl
        ? {
            platform: favorite.type,
            embedUrl: favorite.embedUrl,
            title: favorite.name,
            originalUri: favorite.uri,
            displayName: favorite.name,
          }
        : null);

    if (!resolved) {
      set({ customUrlError: "Could not load this saved favorite." });
      return null;
    }

    useSettingsStore
      .getState()
      .setSetting("music", "lastFavorite", favorite.uri);

    set({
      activeCustomEmbed: {
        ...resolved,
        displayName: favorite.name || resolved.displayName,
      },
      customUrlInput: favorite.uri,
      customUrlError: null,
      favoriteFeedback: null,
    });

    return resolved;
  },

  resumeLastFavorite: () => {
    const music = useSettingsStore.getState().effectiveSettings().music;
    const resolved = resolveMusicEmbed(music.lastFavorite, music.favorites);
    set({
      activeCustomEmbed: resolved,
      customUrlInput: resolved?.originalUri ?? "",
      customUrlError: null,
    });
    return resolved;
  },

  resetRuntime: () => {
    const resumed = readInitialEmbed();
    set({
      activeTab: "sounds",
      spotifyPlayerLoaded: false,
      activeCustomEmbed: resumed,
      customUrlInput: resumed?.originalUri ?? "",
      customUrlError: null,
      favoriteFeedback: null,
    });
  },
}));

// Auto-resume lastFavorite after settings hydrate or preset overlay changes
useSettingsStore.subscribe((state, prev) => {
  const hydrationCompleted = !prev.hasHydrated && state.hasHydrated;
  const overlayChanged = state.presetOverlay !== prev.presetOverlay;
  if (hydrationCompleted || overlayChanged) {
    useMusicStore.getState().resumeLastFavorite();
  }
});
