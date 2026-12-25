"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DashboardMode } from "@/types";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useAppStore } from "@/store/useAppStore";
import { useEffectiveSettings } from "@/store/useSettingsStore";
import { justFocusDb } from "@/db/indexedDb";
import {
  GRAIN_OVERLAY_DATA_URI,
  resolveEffectiveTheme,
} from "./themeUtils";
import { WebGLGradientCanvas } from "./WebGLGradientCanvas";
import { AnimatedSceneCanvas } from "./AnimatedSceneCanvas";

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
        if (cancelled || !record) return;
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
    if (previewMode || typeof document === "undefined") return;
    document.documentElement.dataset.themeTone = resolved.isLight
      ? "light"
      : "dark";
  }, [previewMode, resolved.isLight]);

  // Determine Layer 1 (`#bg-image`) CSS background & optional raster image URL
  const baseBackdropStyle = useMemo<string>(() => {
    if (resolved.kind === "flip") {
      return resolved.flipTheme.bg;
    }
    if (resolved.kind === "catalog") {
      return (
        resolved.theme.gradient ??
        resolved.theme.background ??
        resolved.theme.fallbackGradient
      );
    }
    return resolved.fallbackGradient;
  }, [resolved]);

  const activeImageUrl = useMemo<string | null>(() => {
    if (resolved.kind === "upload") {
      return uploadImageSrc;
    }
    if (resolved.kind === "youtube") {
      return resolved.thumbnailUrl;
    }
    if (resolved.kind === "catalog") {
      if (
        resolved.theme.type === "image" ||
        resolved.theme.type === "animated-scene"
      ) {
        return resolved.theme.imageUrl ?? null;
      }
    }
    return null;
  }, [resolved, uploadImageSrc]);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
    const el = imgRef.current;
    if (activeImageUrl && el && el.complete && el.naturalWidth > 0) {
      setImageLoaded(true);
    } else {
      setImageLoaded(false);
    }
  }, [activeImageUrl]);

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

  // Calibrated contrast scrim: dark veil for dark/photo themes, airy soft veil for bright pastels
  const scrimBackground = useMemo<string | null>(() => {
    if (resolved.overlayOpacity <= 0) return null;
    if (resolved.isLight) {
      const softAlpha = Math.min(0.28, resolved.overlayOpacity * 0.45);
      return `rgba(255, 255, 255, ${softAlpha.toFixed(3)})`;
    }
    return `rgba(5, 5, 12, ${resolved.overlayOpacity.toFixed(3)})`;
  }, [resolved.isLight, resolved.overlayOpacity]);

  return (
    <div
      data-testid={previewMode ? "background-preview" : "background-renderer"}
      data-active-theme={resolved.rawId}
      data-theme-kind={resolved.kind}
      data-theme-tone={resolved.isLight ? "light" : "dark"}
      aria-hidden="true"
      className={`pointer-events-none relative h-full w-full overflow-hidden select-none ${className}`}
    >
      {/* Layer 1: #bg-image — Instant CSS/fallbackGradient backdrop + async raster photo + grain */}
      <div
        id={previewMode ? undefined : "bg-image"}
        className="absolute inset-0 h-full w-full transition-[background] duration-500"
        style={{ background: baseBackdropStyle }}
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
            className={`h-full w-full object-cover object-center transition-opacity duration-500 ${
              imageLoaded ? "opacity-100" : "opacity-0"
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
    </div>
  );
}
