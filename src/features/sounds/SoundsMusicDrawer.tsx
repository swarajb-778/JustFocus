"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { ChevronDown, Pause, Play, RotateCcw, X } from "lucide-react";
import { SOUND_CATEGORIES } from "@/data/sounds";
import { MyMusicTab } from "@/features/music/MyMusicTab";
import { PlaylistLibraryTab } from "@/features/music/PlaylistLibraryTab";
import {
  useMusicStore,
  type SoundsMusicTabId,
} from "@/features/music/useMusicStore";
import { useAppStore } from "@/store/useAppStore";
import type { SoundCategoryFilter } from "@/types";
import { MixesPopover } from "./MixesPopover";
import { SoundsTab } from "./SoundsTab";
import { useSoundscapeStore } from "./useSoundscapeStore";

const TABS: ReadonlyArray<{ id: SoundsMusicTabId; label: string }> = [
  { id: "sounds", label: "Sounds" },
  { id: "music", label: "My Music" },
  { id: "playlists", label: "Playlist Library" },
];

export interface SoundsMusicDrawerProps {
  initialTab?: SoundsMusicTabId;
  onClose?: () => void;
  className?: string;
}

export function SoundsMusicDrawer({
  initialTab,
  onClose,
  className = "",
}: SoundsMusicDrawerProps) {
  const activeTab = useMusicStore((s) => s.activeTab);
  const setActiveTab = useMusicStore((s) => s.setActiveTab);

  const isPlaying = useSoundscapeStore((s) => s.isPlaying);
  const activeSounds = useSoundscapeStore((s) => s.activeSounds);
  const togglePlay = useSoundscapeStore((s) => s.togglePlay);
  const clearAllSounds = useSoundscapeStore((s) => s.clearAllSounds);
  const syncFromSettings = useSoundscapeStore((s) => s.syncFromSettings);

  const [category, setCategory] = useState<SoundCategoryFilter>("All");

  // Refs for smooth sliding segmented pill indicator
  const tablistRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Record<SoundsMusicTabId, HTMLButtonElement | null>>({
    sounds: null,
    music: null,
    playlists: null,
  });
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number } | null>(
    null
  );

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, setActiveTab]);

  useEffect(() => {
    syncFromSettings();
  }, [syncFromSettings]);

  const measureActivePill = useCallback(() => {
    const activeBtn = tabButtonRefs.current[activeTab];
    const container = tablistRef.current;
    if (!activeBtn || !container) return;
    const width = activeBtn.offsetWidth;
    if (width <= 0) return;
    setPillStyle({
      left: activeBtn.offsetLeft,
      width,
    });
  }, [activeTab]);

  useLayoutEffect(() => {
    measureActivePill();
  }, [measureActivePill]);

  useEffect(() => {
    const container = tablistRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureActivePill());
    observer.observe(container);
    return () => observer.disconnect();
  }, [measureActivePill]);

  const handleClose = useCallback(() => {
    if (onClose) {
      onClose();
    } else {
      useAppStore.getState().setActiveDrawer(null);
    }
  }, [onClose]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = TABS[nextIndex].id;
      setActiveTab(targetTab);
      tabButtonRefs.current[targetTab]?.focus();
    }
  };

  const hasActiveSounds = activeSounds.length > 0;

  return (
    <section
      aria-label="Sounds and Music"
      className={`jf-glass-panel flex w-[min(94vw,860px)] max-h-[min(78dvh,600px)] max-sm:max-h-[calc(100dvh-11rem)] flex-col p-4 text-left sm:p-5 ${className}`}
    >
      {/* Top Bar: Sliding Segmented Pill Tabs + Sounds Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-3.5">
        {/* Sliding Segmented Pill Tablist */}
        <div
          ref={tablistRef}
          role="tablist"
          aria-label="Sounds and Music sections"
          className="relative inline-flex items-center rounded-xl border border-white/[0.08] bg-white/[0.04] p-1"
        >
          {pillStyle && (
            <span
              aria-hidden="true"
              style={{
                transform: `translateX(${pillStyle.left - 4}px)`,
                width: `${pillStyle.width}px`,
              }}
              className="pointer-events-none absolute top-1 bottom-1 left-1 rounded-lg border border-[#a57aff]/50 bg-[var(--jf-accent)]/85 shadow-sm transition-[transform,width] duration-200 ease-[var(--jf-ease-standard)] motion-reduce:transition-none"
            />
          )}

          {TABS.map((tab, index) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabButtonRefs.current[tab.id] = el;
                }}
                id={`jf-sm-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={`relative z-10 shrink-0 rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? pillStyle
                      ? "border-transparent text-white"
                      : "border-[#a57aff]/50 bg-[var(--jf-accent)]/85 text-white"
                    : "border-transparent text-white/65 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "sounds" && (
            <>
              {/* Purple Play / Pause Button */}
              <button
                type="button"
                aria-label={isPlaying ? "Pause sounds" : "Play sounds"}
                title={
                  hasActiveSounds
                    ? isPlaying
                      ? "Pause sounds"
                      : "Play active sounds"
                    : "Select a sound below to play"
                }
                disabled={!hasActiveSounds}
                onClick={togglePlay}
                className="inline-flex size-9 items-center justify-center rounded-lg bg-[var(--jf-accent)] text-white shadow-md shadow-[#7432ff]/30 transition-all hover:bg-[var(--jf-accent-hover)] disabled:opacity-50"
              >
                {isPlaying ? (
                  <Pause className="size-4 fill-current" />
                ) : (
                  <Play className="ml-0.5 size-4 fill-current" />
                )}
              </button>

              {/* Clear / Reset Button */}
              <button
                type="button"
                aria-label="Clear all sounds"
                title="Clear all active sounds"
                disabled={!hasActiveSounds}
                onClick={clearAllSounds}
                className="inline-flex size-9 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.05] text-white/80 transition-colors hover:border-white/[0.18] hover:bg-white/[0.1] hover:text-white disabled:opacity-40"
              >
                <RotateCcw className="size-3.5" />
              </button>

              {/* Category Filter Dropdown */}
              <div className="relative">
                <select
                  aria-label="Filter sounds by category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as SoundCategoryFilter)
                  }
                  className="h-9 min-w-[104px] cursor-pointer appearance-none rounded-lg border border-white/[0.1] bg-white/[0.05] pr-8 pl-3 text-xs font-medium text-white/90 transition-colors hover:border-white/[0.18] hover:bg-white/[0.09] focus:border-[var(--jf-accent)] focus:outline-none"
                >
                  {SOUND_CATEGORIES.map((cat) => (
                    <option
                      key={cat}
                      value={cat}
                      className="bg-[#121324] text-white"
                    >
                      {cat}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-white/55"
                />
              </div>

              {/* v2.6 Soundscape Mixes Popover */}
              <MixesPopover />
            </>
          )}

          <button
            type="button"
            aria-label="Close Sounds and Music"
            onClick={handleClose}
            className="inline-flex size-9 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Tab Panels: kept mounted with `hidden` so active music iframes keep playing across tab switches */}
      <div className="min-h-0 flex-1 overflow-y-auto jf-scroll">
        <div
          role="tabpanel"
          id="jf-sm-panel-sounds"
          aria-labelledby="jf-sm-tab-sounds"
          hidden={activeTab !== "sounds"}
        >
          <SoundsTab category={category} />
        </div>

        <div
          role="tabpanel"
          id="jf-sm-panel-music"
          aria-labelledby="jf-sm-tab-music"
          hidden={activeTab !== "music"}
        >
          <MyMusicTab />
        </div>

        <div
          role="tabpanel"
          id="jf-sm-panel-playlists"
          aria-labelledby="jf-sm-tab-playlists"
          hidden={activeTab !== "playlists"}
        >
          <PlaylistLibraryTab />
        </div>
      </div>
    </section>
  );
}
