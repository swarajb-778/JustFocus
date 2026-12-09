"use client";

import { ExternalLink, Play, X } from "lucide-react";
import { CURATED_STATIONS } from "@/data/music";
import { useEffectiveSettings } from "@/store/useSettingsStore";
import { getStationById } from "./musicUtils";
import { useMusicStore } from "./useMusicStore";

export function PlaylistLibraryTab() {
  const effectiveSettings = useEffectiveSettings();
  const spotifyPlayerLoaded = useMusicStore((s) => s.spotifyPlayerLoaded);
  const loadSpotifyPlayer = useMusicStore((s) => s.loadSpotifyPlayer);
  const unloadSpotifyPlayer = useMusicStore((s) => s.unloadSpotifyPlayer);
  const selectStation = useMusicStore((s) => s.selectStation);
  const dismissSpotifyNote = useMusicStore((s) => s.dismissSpotifyNote);

  const activeStation = getStationById(effectiveSettings.music.playlist);
  const showSpotifyNote = !effectiveSettings.music.spotifyNoteClosed;

  return (
    <div className="grid grid-cols-1 gap-4 pt-4 md:grid-cols-[270px_1fr]">
      {/* Left Column: Smarter Music Player & Dismissible Spotify Tip */}
      <div className="flex flex-col gap-3">
        {showSpotifyNote && (
          <div className="relative rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] p-3.5 pr-8 text-left">
            <button
              type="button"
              onClick={dismissSpotifyNote}
              aria-label="Dismiss Spotify note"
              className="absolute top-2.5 right-2.5 rounded-md p-1 text-white/50 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-3.5" />
            </button>
            <p className="text-xs font-semibold text-white">
              Hear playlists in full
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-white/65">
              Log in to Spotify web player to hear playlists in full.
            </p>
            <a
              href="https://open.spotify.com"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 transition-colors hover:text-emerald-300"
            >
              <span>Log in to Spotify</span>
              <ExternalLink className="size-3" />
            </a>
          </div>
        )}

        {!spotifyPlayerLoaded ? (
          <button
            type="button"
            onClick={loadSpotifyPlayer}
            className="group flex w-full items-center gap-3.5 rounded-xl border border-white/10 bg-black/35 p-4 text-left transition-all hover:border-emerald-400/45 hover:bg-black/50"
          >
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#1DB954] text-black shadow-lg shadow-[#1DB954]/25 transition-transform group-hover:scale-105"
            >
              <Play className="ml-0.5 size-4 fill-current" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-white">
                Load Spotify player
              </span>
              <span className="mt-0.5 block truncate text-xs text-white/60">
                Plays {activeStation.name}
              </span>
            </span>
          </button>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="overflow-hidden rounded-xl border border-white/10 bg-black/40">
              <iframe
                key={activeStation.id}
                src={activeStation.embedUrl}
                title={`${activeStation.name} — Spotify playlist player`}
                width="100%"
                height="352"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
                className="block w-full border-0"
              />
            </div>
            <div className="flex items-center justify-between px-1 text-[11px] text-white/55">
              <span className="truncate">
                {activeStation.emoji} {activeStation.name}
              </span>
              <button
                type="button"
                onClick={unloadSpotifyPlayer}
                className="shrink-0 text-white/50 underline-offset-2 transition-colors hover:text-white hover:underline"
              >
                Hide player
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right Column: 3-Column Grid of All 8 Curated Stations */}
      <div
        role="group"
        aria-label="Curated music stations"
        className="grid grid-cols-2 content-start gap-2.5 sm:grid-cols-3"
      >
        {CURATED_STATIONS.map((station) => {
          const isActive = station.id === activeStation.id;
          return (
            <button
              key={station.id}
              type="button"
              aria-pressed={isActive}
              title={station.description}
              onClick={() => selectStation(station.id)}
              className={`group flex min-h-[112px] flex-col items-center justify-center gap-2 rounded-xl border px-3 py-4 text-center transition-all ${
                isActive
                  ? "border-[var(--jf-accent)] bg-[#7432ff]/20 text-white shadow-[0_0_20px_rgba(116,50,255,0.22)]"
                  : "border-white/[0.07] bg-white/[0.035] text-white/85 hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white"
              }`}
            >
              <span
                aria-hidden="true"
                className="text-2xl leading-none select-none transition-transform group-hover:scale-105"
              >
                {station.emoji}
              </span>
              <span className="text-xs font-medium leading-tight">
                {station.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
