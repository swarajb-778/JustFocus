"use client";

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type {
  AllSettings,
  DashboardMode,
  PartialSettingsOverlay,
  SettingsGroupKey,
  ShareGroupId,
} from "@/types";

export const SETTINGS_STORAGE_KEY = "justfocus_settings_v1";

export const DEFAULT_SETTINGS: AllSettings = {
  clock: {
    clockStyle: "12h",
    showDynamicGreetings: true,
    showGreetings: true,
    showSeconds: false,
    useFlip: false,
    flipClockTheme: "black",
    clockFont: "Default",
    clockScale: 1,
  },
  appearance: {
    accentColor: null,
  },
  extras: {
    autoClear: true,
    noAnimatedThemes: false,
    dashboardName: null,
    randomTheme: "disabled",
    wakeLock: false,
    defaultTab: "none",
  },
  quotes: {
    font: "serif",
    tags: "All",
    quoteShowFocus: true,
    quoteShowHome: true,
  },
  pomodorotimer: {
    mode: "pomodoro",
    pomodoroDuration: 1500, // 25m
    shortBreakDuration: 300, // 5m
    longBreakDuration: 600, // 10m
    countdownDuration: 1200, // 20m
    playSound: true,
    alertSound: "sparkle",
    alertVolume: 0.75,
    continuousTimer: true,
    celebrate: true,
    pomodoroIndicators: "dots",
    showNotification: false,
    showStreaks: true,
    showPipTask: true,
    taskMode: false,
    taskBreak: true,
    taskProgress: true,
    taskAutoBreak: false,
    taskBreakLength: 600, // 10m
    showProgress: false,
    showTaskCount: true,
    hideTasks: false,
    pinTasks: false,
    useFlip: false,
    flipTimerTheme: "black",
    timerStyle: "default",
    showNumericTimer: true,
  },
  themes: {
    videos: [],
  },
  customBackgrounds: {
    uploads: [],
  },
  homeTheme: {
    homeTheme: "Thermal",
  },
  focusTheme: {
    focusTheme: "Thermal",
  },
  ambientTheme: {
    ambientTheme: "totoforest",
  },
  music: {
    showSpotify: true,
    playlist: "lofi",
    favorites: [],
    lastFavorite: "",
    spotifyNoteClosed: false,
  },
  sounds: {
    active: [],
  },
  soundMixes: {
    mixes: [],
  },
  stats: {
    showStreaks: true,
  },
};

export interface PresetOverlayMeta {
  id: string;
  name: string;
  source: "preset" | "room";
}

/**
 * Defensively merges persisted or remote partial settings onto DEFAULT_SETTINGS
 * so every nested section and key always has a valid default value.
 */
export function mergeWithDefaultSettings(
  incoming?: PartialSettingsOverlay | null
): AllSettings {
  if (!incoming) {
    return structuredClone(DEFAULT_SETTINGS);
  }

  return {
    clock: { ...DEFAULT_SETTINGS.clock, ...incoming.clock },
    appearance: { ...DEFAULT_SETTINGS.appearance, ...incoming.appearance },
    extras: { ...DEFAULT_SETTINGS.extras, ...incoming.extras },
    quotes: { ...DEFAULT_SETTINGS.quotes, ...incoming.quotes },
    pomodorotimer: {
      ...DEFAULT_SETTINGS.pomodorotimer,
      ...incoming.pomodorotimer,
    },
    themes: {
      videos: Array.isArray(incoming.themes?.videos)
        ? [...incoming.themes.videos]
        : [...DEFAULT_SETTINGS.themes.videos],
    },
    customBackgrounds: {
      uploads: Array.isArray(incoming.customBackgrounds?.uploads)
        ? [...incoming.customBackgrounds.uploads]
        : [...DEFAULT_SETTINGS.customBackgrounds.uploads],
    },
    homeTheme: { ...DEFAULT_SETTINGS.homeTheme, ...incoming.homeTheme },
    focusTheme: { ...DEFAULT_SETTINGS.focusTheme, ...incoming.focusTheme },
    ambientTheme: {
      ...DEFAULT_SETTINGS.ambientTheme,
      ...incoming.ambientTheme,
    },
    music: {
      ...DEFAULT_SETTINGS.music,
      ...incoming.music,
      favorites: Array.isArray(incoming.music?.favorites)
        ? [...incoming.music.favorites]
        : [...DEFAULT_SETTINGS.music.favorites],
    },
    sounds: {
      active: Array.isArray(incoming.sounds?.active)
        ? [...incoming.sounds.active]
        : [...DEFAULT_SETTINGS.sounds.active],
    },
    soundMixes: {
      mixes: Array.isArray(incoming.soundMixes?.mixes)
        ? [...incoming.soundMixes.mixes]
        : [...DEFAULT_SETTINGS.soundMixes.mixes],
    },
    stats: { ...DEFAULT_SETTINGS.stats, ...incoming.stats },
  };
}

/**
 * Pure non-destructive overlay combiner used by `/p/:id` Share Setup and `/r/:id` Rooms.
 * Saved user settings are NEVER mutated while an overlay is active.
 */
export function computeEffectiveSettings(
  saved: AllSettings,
  overlay: PartialSettingsOverlay | null
): AllSettings {
  if (!overlay) {
    return saved;
  }

  return {
    clock: overlay.clock ? { ...saved.clock, ...overlay.clock } : saved.clock,
    appearance: overlay.appearance
      ? { ...saved.appearance, ...overlay.appearance }
      : saved.appearance,
    extras: overlay.extras
      ? { ...saved.extras, ...overlay.extras }
      : saved.extras,
    quotes: overlay.quotes
      ? { ...saved.quotes, ...overlay.quotes }
      : saved.quotes,
    pomodorotimer: overlay.pomodorotimer
      ? { ...saved.pomodorotimer, ...overlay.pomodorotimer }
      : saved.pomodorotimer,
    // Shared videos are added to the user's library, never replacing it
    themes: overlay.themes?.videos
      ? {
          videos: [
            ...saved.themes.videos,
            ...overlay.themes.videos.filter(
              (shared) => !saved.themes.videos.some((own) => own.videoId === shared.videoId)
            ),
          ],
        }
      : saved.themes,
    customBackgrounds: overlay.customBackgrounds
      ? { ...saved.customBackgrounds, ...overlay.customBackgrounds }
      : saved.customBackgrounds,
    homeTheme: overlay.homeTheme
      ? { ...saved.homeTheme, ...overlay.homeTheme }
      : saved.homeTheme,
    focusTheme: overlay.focusTheme
      ? { ...saved.focusTheme, ...overlay.focusTheme }
      : saved.focusTheme,
    ambientTheme: overlay.ambientTheme
      ? { ...saved.ambientTheme, ...overlay.ambientTheme }
      : saved.ambientTheme,
    music: overlay.music ? { ...saved.music, ...overlay.music } : saved.music,
    sounds: overlay.sounds
      ? { ...saved.sounds, ...overlay.sounds }
      : saved.sounds,
    soundMixes: overlay.soundMixes
      ? { ...saved.soundMixes, ...overlay.soundMixes }
      : saved.soundMixes,
    stats: overlay.stats ? { ...saved.stats, ...overlay.stats } : saved.stats,
  };
}

/**
 * Extracts only the selected share groups from a user's settings for Share Setup
 * (`/p/:id`) or Shared Rooms (`/r/:id`). Private data (tasks, notes, stats, account,
 * custom private uploads) is NEVER included.
 */
export function extractShareGroups(
  settings: AllSettings,
  groups: readonly ShareGroupId[]
): PartialSettingsOverlay {
  const overlay: PartialSettingsOverlay = {};

  for (const group of groups) {
    switch (group) {
      case "theme": {
        const { homeTheme, focusTheme, ambientTheme } = settings;
        // Uploaded wallpapers are private and can't be opened by anyone else
        const isShareable = (themeId: string) => !themeId.startsWith("upload|");
        if (isShareable(homeTheme.homeTheme)) overlay.homeTheme = { ...homeTheme };
        if (isShareable(focusTheme.focusTheme)) {
          overlay.focusTheme = { ...focusTheme };
        }
        if (isShareable(ambientTheme.ambientTheme)) {
          overlay.ambientTheme = { ...ambientTheme };
        }
        overlay.appearance = { ...settings.appearance };
        const usedThemes = [
          homeTheme.homeTheme,
          focusTheme.focusTheme,
          ambientTheme.ambientTheme,
        ];
        const videos = settings.themes.videos.filter((video) =>
          usedThemes.includes(`youtube|${video.videoId}`)
        );
        if (videos.length > 0) overlay.themes = { videos };
        break;
      }
      case "timer": {
        const t = settings.pomodorotimer;
        overlay.pomodorotimer = {
          mode: t.mode,
          pomodoroDuration: t.pomodoroDuration,
          shortBreakDuration: t.shortBreakDuration,
          longBreakDuration: t.longBreakDuration,
          countdownDuration: t.countdownDuration,
          playSound: t.playSound,
          alertSound: t.alertSound,
          alertVolume: t.alertVolume,
          continuousTimer: t.continuousTimer,
          celebrate: t.celebrate,
          pomodoroIndicators: t.pomodoroIndicators,
          showProgress: t.showProgress,
          useFlip: t.useFlip,
          flipTimerTheme: t.flipTimerTheme,
          timerStyle: t.timerStyle,
          showNumericTimer: t.showNumericTimer,
        };
        break;
      }
      case "clock": {
        overlay.clock = { ...settings.clock };
        break;
      }
      case "sounds": {
        overlay.sounds = {
          active: settings.sounds.active.map((item) => ({ ...item })),
        };
        break;
      }
      case "music": {
        overlay.music = {
          showSpotify: settings.music.showSpotify,
          playlist: settings.music.playlist,
          lastFavorite: settings.music.lastFavorite,
        };
        break;
      }
      case "quotes": {
        overlay.quotes = { ...settings.quotes };
        break;
      }
    }
  }

  return overlay;
}

export interface SettingsStoreState {
  settings: AllSettings;
  presetOverlay: PartialSettingsOverlay | null;
  presetMeta: PresetOverlayMeta | null;
  hasHydrated: boolean;

  effectiveSettings: () => AllSettings;
  updateGroup: <K extends SettingsGroupKey>(
    group: K,
    patch: Partial<AllSettings[K]>
  ) => void;
  setSetting: <K extends SettingsGroupKey, F extends keyof AllSettings[K]>(
    group: K,
    field: F,
    value: AllSettings[K][F]
  ) => void;
  setModeTheme: (mode: DashboardMode, themeId: string) => void;
  applyThemeToAllModes: (themeId: string) => void;
  replaceAllSettings: (next: PartialSettingsOverlay) => void;
  resetSettings: () => void;
  applyPresetOverlay: (
    overlay: PartialSettingsOverlay,
    meta?: PresetOverlayMeta
  ) => void;
  clearPresetOverlay: () => void;
  savePresetOverlayToSaved: () => void;
  setHasHydrated: (hydrated: boolean) => void;
}

const noopStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

function getSafeLocalStorage(): StateStorage {
  if (typeof window === "undefined") return noopStorage;
  try {
    const candidate = window.localStorage;
    if (
      candidate &&
      typeof candidate.getItem === "function" &&
      typeof candidate.setItem === "function" &&
      typeof candidate.removeItem === "function"
    ) {
      return candidate;
    }
  } catch {
    // Ignore security/privacy storage access errors
  }
  return noopStorage;
}

export const useSettingsStore = create<SettingsStoreState>()(
  persist(
    (set, get) => ({
      settings: structuredClone(DEFAULT_SETTINGS),
      presetOverlay: null,
      presetMeta: null,
      hasHydrated: false,

      effectiveSettings: () =>
        computeEffectiveSettings(get().settings, get().presetOverlay),

      updateGroup: (group, patch) =>
        set((state) => ({
          settings: {
            ...state.settings,
            [group]: {
              ...state.settings[group],
              ...patch,
            },
          },
        })),

      setSetting: (group, field, value) =>
        set((state) => ({
          settings: {
            ...state.settings,
            [group]: {
              ...state.settings[group],
              [field]: value,
            },
          },
        })),

      setModeTheme: (mode, themeId) =>
        set((state) => {
          if (mode === "home") {
            return {
              settings: { ...state.settings, homeTheme: { homeTheme: themeId } },
            };
          }
          if (mode === "focus") {
            return {
              settings: {
                ...state.settings,
                focusTheme: { focusTheme: themeId },
              },
            };
          }
          return {
            settings: {
              ...state.settings,
              ambientTheme: { ambientTheme: themeId },
            },
          };
        }),

      applyThemeToAllModes: (themeId) =>
        set((state) => ({
          settings: {
            ...state.settings,
            homeTheme: { homeTheme: themeId },
            focusTheme: { focusTheme: themeId },
            ambientTheme: { ambientTheme: themeId },
          },
        })),

      replaceAllSettings: (next) =>
        set({
          settings: mergeWithDefaultSettings(next),
        }),

      resetSettings: () =>
        set({
          settings: structuredClone(DEFAULT_SETTINGS),
        }),

      applyPresetOverlay: (overlay, meta) =>
        set({
          presetOverlay: overlay,
          presetMeta: meta ?? null,
        }),

      clearPresetOverlay: () =>
        set({
          presetOverlay: null,
          presetMeta: null,
        }),

      savePresetOverlayToSaved: () =>
        set((state) => {
          if (!state.presetOverlay) return state;
          return {
            settings: computeEffectiveSettings(
              state.settings,
              state.presetOverlay
            ),
            presetOverlay: null,
            presetMeta: null,
          };
        }),

      setHasHydrated: (hydrated) => set({ hasHydrated: hydrated }),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      storage: createJSONStorage(() => getSafeLocalStorage()),
      // Non-destructive guarantee: NEVER persist temporary preset/room overlays!
      partialize: (state) => ({ settings: state.settings }),
      merge: (persisted, current) => {
        const raw = persisted as { settings?: PartialSettingsOverlay } | undefined;
        return {
          ...current,
          settings: mergeWithDefaultSettings(raw?.settings),
        };
      },
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

/**
 * Selector helper returning the active effective settings (saved + non-destructive overlay).
 */
export function useEffectiveSettings(): AllSettings {
  const settings = useSettingsStore((s) => s.settings);
  const presetOverlay = useSettingsStore((s) => s.presetOverlay);
  return computeEffectiveSettings(settings, presetOverlay);
}
