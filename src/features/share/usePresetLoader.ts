"use client";

import { useCallback, useEffect, useState } from "react";
import type { PresetPayload } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";

export interface UsePresetLoaderResult {
  preset: PresetPayload | null;
  isLoading: boolean;
  error: string | null;
  applyToMySetup: () => void;
  returnToMySetup: () => void;
}

/**
 * Loads `/p/:id` shared setup payloads non-destructively into
 * `useSettingsStore.presetOverlay`, never mutating the visitor's own saved settings
 * unless they explicitly click "Apply to my setup".
 */
export function usePresetLoader(
  presetId?: string | null
): UsePresetLoaderResult {
  const [preset, setPreset] = useState<PresetPayload | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPresetOverlay = useSettingsStore((s) => s.applyPresetOverlay);
  const clearPresetOverlay = useSettingsStore((s) => s.clearPresetOverlay);
  const savePresetOverlayToSaved = useSettingsStore(
    (s) => s.savePresetOverlayToSaved
  );
  const pushToast = useAppStore((s) => s.pushToast);

  useEffect(() => {
    if (!presetId) return;
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/presets/${encodeURIComponent(presetId)}`);
        if (!res.ok) {
          if (!cancelled) {
            setError(
              res.status === 404
                ? "This shared setup link could not be found."
                : "Could not load shared setup."
            );
            setIsLoading(false);
          }
          return;
        }
        const data = (await res.json()) as PresetPayload;
        if (cancelled) return;

        setPreset(data);
        applyPresetOverlay(data.options, {
          id: data.id,
          name: data.name,
          source: "preset",
        });
        setIsLoading(false);
      } catch {
        if (!cancelled) {
          setError("Network error while loading shared setup.");
          setIsLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [presetId, applyPresetOverlay]);

  const applyToMySetup = useCallback(() => {
    const meta = useSettingsStore.getState().presetMeta;
    savePresetOverlayToSaved();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("FlocusPresetSaved", { detail: { id: meta?.id } })
      );
      if (window.location.pathname.startsWith("/p/")) {
        window.history.replaceState({}, "", "/focus");
      }
    }
    pushToast(
      meta
        ? `Applied "${meta.name}" to your setup.`
        : "Applied shared setup to your workspace.",
      { tone: "success" }
    );
  }, [savePresetOverlayToSaved, pushToast]);

  const returnToMySetup = useCallback(() => {
    const meta = useSettingsStore.getState().presetMeta;
    clearPresetOverlay();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("FlocusPresetCleared", { detail: { id: meta?.id } })
      );
      if (window.location.pathname.startsWith("/p/")) {
        window.history.replaceState({}, "", "/");
      }
    }
    pushToast("Returned to your own setup.", { tone: "info" });
  }, [clearPresetOverlay, pushToast]);

  return {
    preset,
    isLoading,
    error,
    applyToMySetup,
    returnToMySetup,
  };
}
