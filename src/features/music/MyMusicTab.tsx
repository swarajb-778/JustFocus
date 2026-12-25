"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, Heart, Link2, Play, Trash2, X } from "lucide-react";
import { expandSoundCloudShortLink, isSoundCloudShortLink } from "@/data/music";
import { useEffectiveSettings } from "@/store/useSettingsStore";
import {
  MAX_FAVORITE_NAME_LENGTH,
  MAX_MUSIC_FAVORITES,
  MUSIC_PLATFORM_META,
  SUPPORTED_MUSIC_PLATFORMS,
  getEmbedHeight,
  isFavoriteUri,
} from "./musicUtils";
import { useMusicStore } from "./useMusicStore";

export function MyMusicTab() {
  const effectiveSettings = useEffectiveSettings();
  const favorites = effectiveSettings.music.favorites;
  const lastFavorite = effectiveSettings.music.lastFavorite;

  const activeCustomEmbed = useMusicStore((s) => s.activeCustomEmbed);
  const customUrlInput = useMusicStore((s) => s.customUrlInput);
  const customUrlError = useMusicStore((s) => s.customUrlError);
  const favoriteFeedback = useMusicStore((s) => s.favoriteFeedback);
  const setCustomUrlInput = useMusicStore((s) => s.setCustomUrlInput);
  const loadCustomUrl = useMusicStore((s) => s.loadCustomUrl);
  const clearActiveCustomEmbed = useMusicStore((s) => s.clearActiveCustomEmbed);
  const saveCurrentAsFavorite = useMusicStore((s) => s.saveCurrentAsFavorite);
  const removeFavorite = useMusicStore((s) => s.removeFavorite);
  const selectFavorite = useMusicStore((s) => s.selectFavorite);
  const resumeLastFavorite = useMusicStore((s) => s.resumeLastFavorite);

  const [isNamingFavorite, setIsNamingFavorite] = useState(false);
  const [favoriteLabelInput, setFavoriteLabelInput] = useState("");

  // v2.6 auto-resume of settings.music.lastFavorite on mount / settings hydration
  useEffect(() => {
    if (!activeCustomEmbed && lastFavorite) {
      resumeLastFavorite();
    }
  }, [activeCustomEmbed, lastFavorite, resumeLastFavorite]);

  const currentIsFavorited = activeCustomEmbed
    ? isFavoriteUri(
        favorites,
        activeCustomEmbed.originalUri,
        activeCustomEmbed.embedUrl
      )
    : false;

  const handleSubmitUrl = async (event: FormEvent) => {
    event.preventDefault();
    const fullLink = isSoundCloudShortLink(customUrlInput)
      ? await expandSoundCloudShortLink(customUrlInput)
      : null;
    // Something else was typed or chosen while SoundCloud was looking the link up
    if (useMusicStore.getState().customUrlInput !== customUrlInput) return;
    const resolved = loadCustomUrl(fullLink ?? customUrlInput);
    if (resolved) {
      setIsNamingFavorite(false);
    }
  };

  const handleOpenFavoriteForm = () => {
    if (!activeCustomEmbed) return;
    if (currentIsFavorited) {
      removeFavorite(activeCustomEmbed.originalUri);
      setIsNamingFavorite(false);
      return;
    }
    setFavoriteLabelInput(activeCustomEmbed.displayName);
    setIsNamingFavorite(true);
  };

  const handleConfirmSaveFavorite = (event: FormEvent) => {
    event.preventDefault();
    const result = saveCurrentAsFavorite(favoriteLabelInput);
    if (result.ok) {
      setIsNamingFavorite(false);
      setFavoriteLabelInput("");
    }
  };

  const activePlatformMeta = activeCustomEmbed
    ? MUSIC_PLATFORM_META[activeCustomEmbed.platform]
    : null;

  return (
    <div className="flex flex-col gap-4 pt-4">
      {/* Custom URL Input Form */}
      <form onSubmit={handleSubmitUrl} className="flex flex-col gap-2" noValidate>
        <label
          htmlFor="jf-custom-music-url"
          className="text-xs font-medium text-white/80"
        >
          Playlist or video link
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Link2
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-white/40"
            />
            <input
              id="jf-custom-music-url"
              type="url"
              value={customUrlInput}
              onChange={(e) => setCustomUrlInput(e.target.value)}
              placeholder="Paste a Spotify, YouTube, Apple Music, SoundCloud, or Amazon Music link"
              aria-invalid={customUrlError ? "true" : undefined}
              aria-describedby={
                customUrlError ? "jf-custom-music-error" : "jf-custom-music-hint"
              }
              className="h-10 w-full rounded-xl border border-white/10 bg-white/[0.04] pr-9 pl-9 text-xs text-white placeholder:text-white/35 transition-colors focus:border-[var(--jf-accent)] focus:bg-white/[0.06] focus:outline-none"
            />
            {customUrlInput && (
              <button
                type="button"
                onClick={() => setCustomUrlInput("")}
                aria-label="Clear link input"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-white/45 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--jf-accent)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)]"
          >
            <Play className="size-3.5 fill-current" />
            <span>Load</span>
          </button>
        </div>

        {customUrlError ? (
          <p
            id="jf-custom-music-error"
            role="alert"
            className="text-xs text-red-400"
          >
            {customUrlError}
          </p>
        ) : (
          <div
            id="jf-custom-music-hint"
            className="flex flex-wrap items-center gap-1.5 pt-0.5"
          >
            <span className="text-[11px] text-white/45">Supports:</span>
            {SUPPORTED_MUSIC_PLATFORMS.map((platform) => (
              <span
                key={platform.id}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${platform.badgeClass}`}
              >
                {platform.label}
              </span>
            ))}
          </div>
        )}
      </form>

      {/* Main Content Grid: Embedded Player + Favorites List */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_250px]">
        {/* Embedded Player Card */}
        <div className="flex flex-col gap-2.5">
          {activeCustomEmbed && activePlatformMeta ? (
            <div className="flex flex-col gap-2.5 rounded-xl border border-white/10 bg-black/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${activePlatformMeta.badgeClass}`}
                  >
                    {activePlatformMeta.label}
                  </span>
                  <span className="truncate text-xs font-medium text-white">
                    {activeCustomEmbed.displayName}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleOpenFavoriteForm}
                    aria-pressed={currentIsFavorited}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      currentIsFavorited
                        ? "border-pink-500/40 bg-pink-500/15 text-pink-300 hover:bg-pink-500/25"
                        : "border-white/10 bg-white/[0.05] text-white/80 hover:border-white/20 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Heart
                      className={`size-3 ${currentIsFavorited ? "fill-current" : ""}`}
                    />
                    <span>{currentIsFavorited ? "Favorited" : "Favorite"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearActiveCustomEmbed}
                    aria-label="Unload custom player"
                    className="rounded-lg p-1.5 text-white/45 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              </div>

              {isNamingFavorite && (
                <form
                  onSubmit={handleConfirmSaveFavorite}
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] p-1.5"
                >
                  <input
                    type="text"
                    value={favoriteLabelInput}
                    onChange={(e) => setFavoriteLabelInput(e.target.value)}
                    maxLength={MAX_FAVORITE_NAME_LENGTH}
                    aria-label="Favorite label"
                    placeholder="Custom label"
                    autoFocus
                    className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-2 text-xs text-white placeholder:text-white/40 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-[var(--jf-accent)] px-2.5 text-[11px] font-medium text-white hover:bg-[var(--jf-accent-hover)]"
                  >
                    <Check className="size-3" />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsNamingFavorite(false)}
                    aria-label="Cancel saving favorite"
                    className="rounded-md p-1 text-white/50 hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-3.5" />
                  </button>
                </form>
              )}

              {favoriteFeedback && (
                <p role="status" className="text-[11px] text-amber-300">
                  {favoriteFeedback}
                </p>
              )}

              <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-black/50">
                <iframe
                  key={activeCustomEmbed.embedUrl}
                  src={activeCustomEmbed.embedUrl}
                  title={`${activeCustomEmbed.displayName} — ${activePlatformMeta.label} player`}
                  width="100%"
                  height={getEmbedHeight(activeCustomEmbed)}
                  allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                  loading="lazy"
                  className="block w-full border-0"
                />
              </div>
            </div>
          ) : (
            <div className="flex min-h-[210px] flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-8 text-center">
              <p className="text-sm font-medium text-white/85">
                Play your own focus soundtrack
              </p>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-white/50">
                Paste any Spotify, YouTube, Apple Music, SoundCloud, or Amazon
                Music link above to embed it right here.
              </p>
            </div>
          )}
        </div>

        {/* Favorites Column (Up to 5 Saved Links) */}
        <div className="flex flex-col gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-white">Favorites</h3>
            <span className="text-[11px] text-white/45">
              {favorites.length}/{MAX_MUSIC_FAVORITES}
            </span>
          </div>

          {favorites.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-white/10 px-3 py-6 text-center">
              <p className="text-[11px] leading-relaxed text-white/50">
                Save up to {MAX_MUSIC_FAVORITES} favorite playlists or videos
                for instant auto-resume.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-1.5" aria-label="Saved music favorites">
              {favorites.map((fav) => {
                const meta = MUSIC_PLATFORM_META[fav.type];
                const isActive =
                  activeCustomEmbed?.originalUri === fav.uri ||
                  (fav.embedUrl !== undefined &&
                    activeCustomEmbed?.embedUrl === fav.embedUrl);
                return (
                  <li
                    key={fav.uri}
                    className={`group flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition-colors ${
                      isActive
                        ? "border-[var(--jf-accent)] bg-[#7432ff]/18"
                        : "border-white/[0.06] bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.06]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectFavorite(fav)}
                      className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-left"
                    >
                      <span className="w-full truncate text-xs font-medium text-white">
                        {fav.name}
                      </span>
                      <span
                        className={`rounded-full border px-1.5 py-px text-[9px] font-medium ${meta.badgeClass}`}
                      >
                        {meta.shortLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFavorite(fav.uri)}
                      aria-label={`Remove ${fav.name} from favorites`}
                      className="shrink-0 rounded-md p-1 text-white/40 transition-colors hover:bg-red-500/15 hover:text-red-300"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
