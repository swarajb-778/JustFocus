"use client";

import { create } from "zustand";
import { MAX_SIMULTANEOUS_SOUNDS, SOUNDS_BY_ID } from "@/data/sounds";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";
import type { ActiveSound, SoundMix } from "@/types";
import {
  MAX_SAVED_MIXES,
  clampVolume,
  createMixId,
  findMatchingMix,
  normalizeActiveSounds,
  sanitizeMixName,
} from "./mixUtils";
import { getSoundEngine } from "./soundEngine";

export const SOUND_LIMIT_WARNING_MS = 4000;
export const SOUND_LIMIT_WARNING_MESSAGE =
  "Mix up to 5 sounds — Turn one off to add another.";

let limitWarningTimer: ReturnType<typeof setTimeout> | null = null;

function clearLimitWarningTimer(): void {
  if (limitWarningTimer !== null) {
    clearTimeout(limitWarningTimer);
    limitWarningTimer = null;
  }
}

function readEffectiveActiveSounds(): ActiveSound[] {
  const effective = useSettingsStore.getState().effectiveSettings();
  return normalizeActiveSounds(effective.sounds.active);
}

function persistActiveSounds(next: ActiveSound[]): void {
  const active = next.map((item) => ({
    id: item.id,
    volume: clampVolume(item.volume),
  }));
  const { presetOverlay, presetMeta, applyPresetOverlay, setSetting } =
    useSettingsStore.getState();
  // While visiting a room or shared setup, never overwrite the user's own mix
  if (presetOverlay?.sounds) {
    applyPresetOverlay(
      { ...presetOverlay, sounds: { active } },
      presetMeta ?? undefined
    );
  } else {
    setSetting("sounds", "active", active);
  }
}

function readSavedMixes(): SoundMix[] {
  return useSettingsStore.getState().settings.soundMixes.mixes;
}

function persistSavedMixes(nextMixes: SoundMix[]): void {
  useSettingsStore.getState().setSetting("soundMixes", "mixes", nextMixes);
}

export interface SoundscapeStoreState {
  isPlaying: boolean;
  isMuted: boolean;
  activeSounds: ActiveSound[];
  loadedMixId: string | null;
  limitWarningVisible: boolean;
  limitWarningMessage: string;

  toggleSound: (id: string) => boolean;
  addSound: (id: string, volume?: number) => boolean;
  removeSound: (id: string) => void;
  setSoundVolume: (id: string, volume: number) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  setMuted: (muted: boolean) => void;
  toggleMute: () => void;
  clearAllSounds: () => void;
  dismissLimitWarning: () => void;

  saveNewMix: (name?: string) => SoundMix | null;
  updateMix: (id: string) => SoundMix | null;
  renameMix: (id: string, name: string) => SoundMix | null;
  deleteMix: (id: string) => boolean;
  loadMix: (id: string) => boolean;

  syncFromSettings: () => void;
  applyExternalSounds: (sounds: readonly ActiveSound[], autoPlay?: boolean) => void;
  resetRuntime: () => void;
}

export const useSoundscapeStore = create<SoundscapeStoreState>()((set, get) => ({
  isPlaying: false,
  isMuted: useAppStore.getState().roomMutedSounds,
  activeSounds: readEffectiveActiveSounds(),
  loadedMixId: null,
  limitWarningVisible: false,
  limitWarningMessage: SOUND_LIMIT_WARNING_MESSAGE,

  dismissLimitWarning: () => {
    clearLimitWarningTimer();
    set({ limitWarningVisible: false });
  },

  addSound: (id, volume) => {
    const sound = SOUNDS_BY_ID[id];
    if (!sound) return false;

    const state = get();
    const existing = state.activeSounds.find((s) => s.id === id);
    if (existing) {
      if (volume !== undefined) {
        get().setSoundVolume(id, volume);
      }
      if (!state.isPlaying) {
        get().play();
      }
      return true;
    }

    if (state.activeSounds.length >= MAX_SIMULTANEOUS_SOUNDS) {
      clearLimitWarningTimer();
      set({
        limitWarningVisible: true,
        limitWarningMessage: SOUND_LIMIT_WARNING_MESSAGE,
      });
      limitWarningTimer = setTimeout(() => {
        limitWarningTimer = null;
        useSoundscapeStore.setState({ limitWarningVisible: false });
      }, SOUND_LIMIT_WARNING_MS);
      return false;
    }

    const nextVolume = clampVolume(volume ?? sound.defaultVolume);
    const nextSounds: ActiveSound[] = [
      ...state.activeSounds,
      { id, volume: nextVolume },
    ];

    clearLimitWarningTimer();
    set({
      activeSounds: nextSounds,
      isPlaying: true,
      limitWarningVisible: false,
    });

    persistActiveSounds(nextSounds);
    useAppStore.getState().completeChecklistItem("sound");
    getSoundEngine().syncSounds(nextSounds, true, state.isMuted);
    return true;
  },

  removeSound: (id) => {
    const state = get();
    if (!state.activeSounds.some((s) => s.id === id)) return;

    const nextSounds = state.activeSounds.filter((s) => s.id !== id);
    const nextPlaying = nextSounds.length > 0 ? state.isPlaying : false;

    set({
      activeSounds: nextSounds,
      isPlaying: nextPlaying,
      limitWarningVisible: false,
    });
    clearLimitWarningTimer();

    persistActiveSounds(nextSounds);
    getSoundEngine().syncSounds(nextSounds, nextPlaying, state.isMuted);
  },

  toggleSound: (id) => {
    const state = get();
    if (state.activeSounds.some((s) => s.id === id)) {
      state.removeSound(id);
      return false;
    }
    return state.addSound(id);
  },

  setSoundVolume: (id, volume) => {
    const state = get();
    const clamped = clampVolume(volume);
    if (!state.activeSounds.some((s) => s.id === id)) return;

    const nextSounds = state.activeSounds.map((s) =>
      s.id === id ? { ...s, volume: clamped } : s
    );

    set({ activeSounds: nextSounds });
    persistActiveSounds(nextSounds);
    getSoundEngine().setVolume(id, clamped);
  },

  play: () => {
    const state = get();
    if (state.activeSounds.length === 0) return;
    set({ isPlaying: true });
    useAppStore.getState().completeChecklistItem("sound");
    getSoundEngine().syncSounds(state.activeSounds, true, state.isMuted);
  },

  pause: () => {
    set({ isPlaying: false });
    getSoundEngine().setPlaying(false);
  },

  togglePlay: () => {
    const state = get();
    if (state.isPlaying) {
      state.pause();
    } else {
      state.play();
    }
  },

  setMuted: (muted) => {
    set({ isMuted: muted });
    if (useAppStore.getState().roomMutedSounds !== muted) {
      useAppStore.getState().setRoomMutedSounds(muted);
    }
    getSoundEngine().setMuted(muted);
  },

  toggleMute: () => {
    get().setMuted(!get().isMuted);
  },

  clearAllSounds: () => {
    clearLimitWarningTimer();
    set({
      activeSounds: [],
      isPlaying: false,
      limitWarningVisible: false,
    });
    persistActiveSounds([]);
    getSoundEngine().stopAll();
    getSoundEngine().setPlaying(false);
  },

  saveNewMix: (name) => {
    const state = get();
    if (state.activeSounds.length === 0) return null;

    const existingMixes = readSavedMixes();
    if (existingMixes.length >= MAX_SAVED_MIXES) {
      useAppStore.getState().pushToast(
        `Maximum of ${MAX_SAVED_MIXES} soundscape mixes reached. Delete one to save a new mix.`,
        { tone: "warning" }
      );
      return null;
    }

    const finalName = sanitizeMixName(name ?? "", state.activeSounds);
    const newMix: SoundMix = {
      id: createMixId(),
      name: finalName,
      sounds: state.activeSounds.map((s) => ({
        id: s.id,
        volume: clampVolume(s.volume),
      })),
    };

    const nextMixes = [...existingMixes, newMix];
    persistSavedMixes(nextMixes);
    set({ loadedMixId: newMix.id });
    return newMix;
  },

  updateMix: (id) => {
    const state = get();
    if (state.activeSounds.length === 0) return null;

    const existingMixes = readSavedMixes();
    const target = existingMixes.find((m) => m.id === id);
    if (!target) return null;

    const updated: SoundMix = {
      ...target,
      sounds: state.activeSounds.map((s) => ({
        id: s.id,
        volume: clampVolume(s.volume),
      })),
    };

    const nextMixes = existingMixes.map((m) => (m.id === id ? updated : m));
    persistSavedMixes(nextMixes);
    set({ loadedMixId: id });
    return updated;
  },

  renameMix: (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return null;

    const existingMixes = readSavedMixes();
    const target = existingMixes.find((m) => m.id === id);
    if (!target) return null;

    const updated: SoundMix = {
      ...target,
      name: sanitizeMixName(trimmed, target.sounds),
    };

    const nextMixes = existingMixes.map((m) => (m.id === id ? updated : m));
    persistSavedMixes(nextMixes);
    return updated;
  },

  deleteMix: (id) => {
    const existingMixes = readSavedMixes();
    if (!existingMixes.some((m) => m.id === id)) return false;

    const nextMixes = existingMixes.filter((m) => m.id !== id);
    persistSavedMixes(nextMixes);

    if (get().loadedMixId === id) {
      set({ loadedMixId: null });
    }
    return true;
  },

  loadMix: (id) => {
    const existingMixes = readSavedMixes();
    const target = existingMixes.find((m) => m.id === id);
    if (!target) return false;

    const nextSounds = normalizeActiveSounds(target.sounds);
    const shouldPlay = nextSounds.length > 0;

    clearLimitWarningTimer();
    set({
      activeSounds: nextSounds,
      loadedMixId: id,
      isPlaying: shouldPlay,
      limitWarningVisible: false,
    });

    persistActiveSounds(nextSounds);
    if (shouldPlay) {
      useAppStore.getState().completeChecklistItem("sound");
    }
    getSoundEngine().syncSounds(nextSounds, shouldPlay, get().isMuted);
    return true;
  },

  syncFromSettings: () => {
    const nextSounds = readEffectiveActiveSounds();
    const state = get();
    const mixes = readSavedMixes();

    // Preserve loadedMixId if it still exists; otherwise infer matching mix
    let nextLoadedMixId = state.loadedMixId;
    if (nextLoadedMixId && !mixes.some((m) => m.id === nextLoadedMixId)) {
      nextLoadedMixId = null;
    }
    if (!nextLoadedMixId && nextSounds.length > 0) {
      nextLoadedMixId = findMatchingMix(mixes, nextSounds)?.id ?? null;
    }

    const nextPlaying = nextSounds.length > 0 ? state.isPlaying : false;
    set({
      activeSounds: nextSounds,
      loadedMixId: nextLoadedMixId,
      isPlaying: nextPlaying,
    });

    if (nextPlaying || getSoundEngine().getActiveVoiceIds().length > 0) {
      getSoundEngine().syncSounds(nextSounds, nextPlaying, state.isMuted);
    }
  },

  applyExternalSounds: (sounds, autoPlay = false) => {
    const nextSounds = normalizeActiveSounds(sounds);
    const nextPlaying = autoPlay && nextSounds.length > 0;
    set({
      activeSounds: nextSounds,
      isPlaying: nextPlaying,
      loadedMixId: null,
    });
    getSoundEngine().syncSounds(nextSounds, nextPlaying, get().isMuted);
  },

  resetRuntime: () => {
    clearLimitWarningTimer();
    getSoundEngine().stopAll();
    getSoundEngine().setPlaying(false);
    getSoundEngine().setMuted(false);
    set({
      isPlaying: false,
      isMuted: false,
      activeSounds: readEffectiveActiveSounds(),
      loadedMixId: null,
      limitWarningVisible: false,
      limitWarningMessage: SOUND_LIMIT_WARNING_MESSAGE,
    });
  },
}));

// Keep Rooms mute banner (`useAppStore.roomMutedSounds`) synced into soundscape engine
useAppStore.subscribe((state, prev) => {
  if (state.roomMutedSounds !== prev.roomMutedSounds) {
    const soundState = useSoundscapeStore.getState();
    if (soundState.isMuted !== state.roomMutedSounds) {
      useSoundscapeStore.setState({ isMuted: state.roomMutedSounds });
      getSoundEngine().setMuted(state.roomMutedSounds);
    }
  }
});

// Keep active sounds synced when settings rehydrate or preset/room overlays change
useSettingsStore.subscribe((state, prev) => {
  const hydrationCompleted = !prev.hasHydrated && state.hasHydrated;
  const overlayChanged = state.presetOverlay !== prev.presetOverlay;
  if (hydrationCompleted || overlayChanged) {
    useSoundscapeStore.getState().syncFromSettings();
  }
});
