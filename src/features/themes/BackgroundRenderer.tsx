"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { DashboardMode } from "@/types";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAppStore } from "@/store/useAppStore";
import { useEffectiveSettings, useSettingsStore } from "@/store/useSettingsStore";
import { justFocusDb } from "@/db/indexedDb";
import { PLAIN_BACKDROP, getFirstPaint, saveFirstPaint } from "./firstPaint";
import {
  GRAIN_OVERLAY_DATA_URI,
  getPhotoUrl,
  getPlainBackground,
  getScrim,
  resolveEffectiveTheme,
} from "./themeUtils";
import { WebGLGradientCanvas } from "./WebGLGradientCanvas";
import { AnimatedSceneCanvas } from "./AnimatedSceneCanvas";

const FADE_MS = 500;
const noSubscription = () => () => {};

export interface BackgroundRendererProps {
  /** Optional mode override (defaults to active `useAppStore().dashboardMode`). */
  modeOverride?: DashboardMode;
  /** Optional explicit theme ID override (useful for isolated previews). */
  themeIdOverride?: string;
  /** When true, omits global DOM IDs (`#bg-image`, `#bg-canvas`, `#bg-youtube`) and skips mutating `document.documentElement.dataset.themeTone`. */
  previewMode?: boolean;
  /** Optional className for the outer container. */
  className?: string;
}

export function BackgroundRenderer({
  modeOverride,
  themeIdOverride,
  previewMode = false,
  className = "",
}: BackgroundRendererProps) {
  const storeMode = useAppStore((s) => s.dashboardMode);
  const effectiveSettings = useEffectiveSettings();
  // False on the server and while React takes over its page: the visitor's theme isn't
  // known then, and only the backdrop is drawn, which the page head has already set.
  const isLoaded = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false
  );

  const activeMode = modeOverride ?? storeMode;
  const noAnimatedThemes = effectiveSettings.extras.noAnimatedThemes;
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  const resolved = useMemo(
    () =>
      resolveEffectiveTheme(activeMode, effectiveSettings, {
        explicitThemeId: themeIdOverride,
        respectFlipOverride: false,
        respectRandomizer: !previewMode,
      }),
    [activeMode, effectiveSettings, themeIdOverride, previewMode]
  );

  // Resolve binary/dataUrl for custom uploaded themes (`upload|<id>`) from IndexedDB
  const [uploadImageSrc, setUploadImageSrc] = useState<string | null>(null);

  // Plain values, because `resolved` is a new object after every settings change
  const uploadId = resolved.kind === "upload" ? resolved.uploadId : null;
  const uploadThumb =
    resolved.kind === "upload" ? resolved.uploadMeta?.thumbDataUrl : undefined;

  useEffect(() => {
    if (uploadId === null) {
      setUploadImageSrc(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    // Immediately show thumbnail preview if available while IndexedDB resolves
    setUploadImageSrc(uploadThumb ?? null);

    void justFocusDb
      .getCustomTheme(uploadId)
      .then((record) => {
        if (cancelled) return;
        if (!record) {
          setImageFailed(!uploadThumb);
          return;
        }
        if (record.blob && typeof URL.createObjectURL === "function") {
          objectUrl = URL.createObjectURL(record.blob);
          setUploadImageSrc(objectUrl);
        } else if (record.dataUrl) {
          setUploadImageSrc(record.dataUrl);
        }
      })
      .catch(() => {
        // Keep thumbDataUrl or fallbackGradient cleanly
      });

    return () => {
      cancelled = true;
      if (objectUrl && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [uploadId, uploadThumb]);

  // Synchronize light/dark stage foreground tone onto <html>
  useEffect(() => {
    if (previewMode || !isLoaded) return;
    document.documentElement.dataset.themeTone = resolved.isLight
      ? "light"
      : "dark";
  }, [previewMode, isLoaded, resolved.isLight]);

  // The page head of the next visit shows this before any of our code has loaded. Only
  // the user's own settings count, not those of a shared room or setup.
  const { homeTheme, focusTheme, ambientTheme, themes, customBackgrounds } =
    useSettingsStore((s) => s.settings);
  const randomTheme = useSettingsStore((s) => s.settings.extras.randomTheme);
  useEffect(() => {
    if (previewMode || !isLoaded) return;
    saveFirstPaint(useSettingsStore.getState().settings);
  }, [
    previewMode,
    isLoaded,
    homeTheme,
    focusTheme,
    ambientTheme,
    themes,
    customBackgrounds,
    randomTheme,
  ]);

  const activeImageUrl =
    resolved.kind === "upload" ? uploadImageSrc : getPhotoUrl(resolved);
  const isPhotoTheme = resolved.kind === "upload" || activeImageUrl !== null;

  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const showPlainBackground = !isPhotoTheme || imageFailed;

  useEffect(() => {
    setImageFailed(false);
    const el = imgRef.current;
    if (activeImageUrl && el && el.complete && el.naturalWidth > 0) {
      setImageLoaded(true);
    } else {
      setImageLoaded(false);
    }
  }, [activeImageUrl]);

  // What is on screen now is what the next theme's photo will fade in over
  const { backdrop, scrim: backdropScrim } = useMemo(
    () => getFirstPaint(resolved),
    [resolved]
  );
  const nextBackdrop = imageFailed ? getPlainBackground(resolved) : backdrop;
  const isSettled = isLoaded && (showPlainBackground || imageLoaded);
  useEffect(() => {
    if (previewMode || !isSettled) return;
    const timer = window.setTimeout(() => {
      document.documentElement.style.setProperty("--jf-backdrop", nextBackdrop);
    }, FADE_MS);
    return () => window.clearTimeout(timer);
  }, [previewMode, isSettled, nextBackdrop]);

  const showGrain = resolved.kind === "catalog" && Boolean(resolved.theme.grain);
  const showWebGL =
    resolved.kind === "catalog" &&
    resolved.theme.type === "animated" &&
    Boolean(resolved.theme.shaderColors);
  const showAnimatedScene =
    resolved.kind === "catalog" &&
    resolved.theme.type === "animated-scene" &&
    Boolean(resolved.theme.effect);
  const showYouTube =
    resolved.kind === "youtube" && !noAnimatedThemes && !prefersReducedMotion;

  const scrimBackground = getScrim(resolved);

  return (
    <div
      data-testid={previewMode ? "background-preview" : "background-renderer"}
      data-active-theme={resolved.rawId}
      data-theme-kind={resolved.kind}
      data-theme-tone={resolved.isLight ? "light" : "dark"}
      aria-hidden="true"
      className={`pointer-events-none relative h-full w-full overflow-hidden select-none ${className}`}
    >
      {/* Layer 0: what was on screen last, on this visit or the one before */}
      <div
        data-layer="backdrop"
        className="absolute inset-0"
        style={{
          background: previewMode
            ? PLAIN_BACKDROP
            : `var(--jf-backdrop, ${backdrop})`,
        }}
      />
      {!isLoaded && (
        <div
          className="absolute inset-0"
          style={{
            backgroundColor: `var(--jf-backdrop-scrim, ${backdropScrim})`,
          }}
        />
      )}

      {isLoaded && (
        <>
          {/* Layer 1: #bg-image — color, gradient or photo + grain. A photo's substitute gradient
              looks like another theme, so it is only shown when the photo can't be loaded. */}
          <div
            id={previewMode ? undefined : "bg-image"}
            className="absolute inset-0 h-full w-full transition-[background] duration-500"
            style={{
              background: showPlainBackground
                ? getPlainBackground(resolved)
                : undefined,
            }}
          >
            {activeImageUrl && !imageFailed && (
              <img
                ref={imgRef}
                src={activeImageUrl}
                alt=""
                decoding="async"
                fetchPriority={previewMode ? "auto" : "high"}
                onLoad={() => setImageLoaded(true)}
                onError={() => {
                  setImageFailed(true);
                  setImageLoaded(false);
                }}
                // No fade in the settings: iPhones draw a photo in the wrong place that is still
                // fading when the dialog around it has finished opening
                className={`h-full w-full object-cover object-center ${
                  previewMode
                    ? ""
                    : `transition-opacity duration-500 ${
                        imageLoaded ? "opacity-100" : "opacity-0"
                      }`
                }`}
              />
            )}

            {showGrain && (
              <div
                className="absolute inset-0 opacity-[0.08] mix-blend-overlay"
                style={{ backgroundImage: GRAIN_OVERLAY_DATA_URI }}
              />
            )}
          </div>

          {/* Layer 2: #bg-canvas — WebGL2/WebGL1 Simplex Noise Mesh OR 2D Particle Scene */}
          {showWebGL && resolved.kind === "catalog" && resolved.theme.shaderColors && (
            <div
              id={previewMode ? undefined : "bg-canvas"}
              className="absolute inset-0 h-full w-full"
            >
              <WebGLGradientCanvas
                colors={resolved.theme.shaderColors}
                fallbackGradient={
                  resolved.theme.gradient ?? resolved.theme.fallbackGradient
                }
                paused={noAnimatedThemes}
              />
            </div>
          )}

          {showAnimatedScene &&
            resolved.kind === "catalog" &&
            resolved.theme.effect && (
              <div
                id={previewMode ? undefined : "bg-canvas"}
                className="absolute inset-0 h-full w-full"
              >
                <AnimatedSceneCanvas
                  effect={resolved.theme.effect}
                  paused={noAnimatedThemes}
                />
              </div>
            )}

          {/* Layer 3: #bg-youtube — Muted looping non-interactive YouTube backdrop */}
          {showYouTube && resolved.kind === "youtube" && !previewMode && (
            <div
              id="bg-youtube"
              className="pointer-events-none absolute inset-0 overflow-hidden"
            >
              <iframe
                src={resolved.embedUrl}
                title={`${resolved.displayName} background video`}
                tabIndex={-1}
                aria-hidden="true"
                allow="autoplay; encrypted-media; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                className="pointer-events-none absolute top-1/2 left-1/2 aspect-video min-h-[112%] min-w-[112%] -translate-x-1/2 -translate-y-1/2 border-0"
              />
            </div>
          )}

          {/* Layer 4: Calibrated Dark / Light Scrim Overlay */}
          {scrimBackground && (
            <div
              data-layer="scrim"
              className="absolute inset-0 transition-colors duration-300"
              style={{ backgroundColor: scrimBackground }}
            />
          )}
        </>
      )}
    </div>
  );
}
