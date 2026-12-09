"use client";

import { useMemo } from "react";
import { AlertCircle, VolumeX, X } from "lucide-react";
import { SOUNDS_CATALOG } from "@/data/sounds";
import type { SoundCategoryFilter } from "@/types";
import { SoundTile } from "./SoundTile";
import { useSoundscapeStore } from "./useSoundscapeStore";

export interface SoundsTabProps {
  category: SoundCategoryFilter;
}

export function SoundsTab({ category }: SoundsTabProps) {
  const activeSounds = useSoundscapeStore((s) => s.activeSounds);
  const isMuted = useSoundscapeStore((s) => s.isMuted);
  const limitWarningVisible = useSoundscapeStore((s) => s.limitWarningVisible);
  const limitWarningMessage = useSoundscapeStore((s) => s.limitWarningMessage);
  const toggleSound = useSoundscapeStore((s) => s.toggleSound);
  const setSoundVolume = useSoundscapeStore((s) => s.setSoundVolume);
  const setMuted = useSoundscapeStore((s) => s.setMuted);
  const dismissLimitWarning = useSoundscapeStore((s) => s.dismissLimitWarning);

  const activeMap = useMemo(
    () => new Map(activeSounds.map((item) => [item.id, item.volume])),
    [activeSounds]
  );

  const filteredSounds = useMemo(() => {
    if (category === "All") return SOUNDS_CATALOG;
    return SOUNDS_CATALOG.filter((sound) => sound.categories.includes(category));
  }, [category]);

  return (
    <div className="flex flex-col gap-3 pt-4">
      {/* 5-sound cap warning toast (auto-dismisses after 4 seconds) */}
      {limitWarningVisible && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/12 px-3 py-2 text-xs text-amber-100"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0 text-amber-300" />
            <span>{limitWarningMessage}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss limit warning"
            onClick={dismissLimitWarning}
            className="rounded-md p-1 text-amber-200/70 hover:bg-white/10 hover:text-white"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Room / Global Muted Notice */}
      {isMuted && activeSounds.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs text-white/80">
          <span className="flex items-center gap-2">
            <VolumeX className="size-3.5 text-white/60" />
            <span>Ambient sounds are muted</span>
          </span>
          <button
            type="button"
            onClick={() => setMuted(false)}
            className="rounded-md bg-[var(--jf-accent)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--jf-accent-hover)]"
          >
            Unmute
          </button>
        </div>
      )}

      {/* 6-Column Responsive Grid of All 43 Ambient Soundscapes */}
      <div
        role="group"
        aria-label="Ambient soundscapes"
        className="jf-scroll grid max-h-[420px] grid-cols-2 gap-2.5 overflow-y-auto pt-1 pr-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
      >
        {filteredSounds.map((sound, index) => {
          const volume = activeMap.get(sound.id);
          const isActive = volume !== undefined;
          return (
            <SoundTile
              key={sound.id}
              sound={sound}
              isActive={isActive}
              volume={volume ?? sound.defaultVolume}
              tooltipPlacement={index < 6 ? "bottom" : "top"}
              onToggle={toggleSound}
              onVolumeChange={setSoundVolume}
            />
          );
        })}
      </div>
    </div>
  );
}
