"use client";

import { Check, RotateCcw, Sparkles } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useSettingsStore } from "@/store/useSettingsStore";

export interface PresetBannerProps {
  onApply?: () => void;
  onReturn?: () => void;
  className?: string;
}

/**
 * Non-destructive floating top banner shown while viewing a shared setup (`/p/:id`).
 * Lets the visitor either permanently apply the preset or return to their own setup.
 */
export function PresetBanner({
  onApply,
  onReturn,
  className = "",
}: PresetBannerProps) {
  const presetMeta = useSettingsStore((s) => s.presetMeta);
  const savePresetOverlayToSaved = useSettingsStore(
    (s) => s.savePresetOverlayToSaved
  );
  const clearPresetOverlay = useSettingsStore((s) => s.clearPresetOverlay);
  const pushToast = useAppStore((s) => s.pushToast);

  if (!presetMeta || presetMeta.source !== "preset") {
    return null;
  }

  const handleApply = () => {
    if (onApply) {
      onApply();
      return;
    }
    const name = presetMeta.name;
    savePresetOverlayToSaved();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("FlocusPresetSaved", { detail: { id: presetMeta.id } })
      );
      if (window.location.pathname.startsWith("/p/")) {
        window.history.replaceState({}, "", "/focus");
      }
    }
    pushToast(`Applied "${name}" to your setup.`, { tone: "success" });
  };

  const handleReturn = () => {
    if (onReturn) {
      onReturn();
      return;
    }
    clearPresetOverlay();
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("FlocusPresetCleared", {
          detail: { id: presetMeta.id },
        })
      );
      if (window.location.pathname.startsWith("/p/")) {
        window.history.replaceState({}, "", "/");
      }
    }
    pushToast("Returned to your own setup.", { tone: "info" });
  };

  return (
    <div
      data-testid="preset-banner"
      role="region"
      aria-label="Shared setup preview"
      className={`mx-auto mt-3 flex w-fit max-w-[94vw] flex-wrap items-center justify-center gap-2.5 rounded-full border border-[var(--jf-border-hover)] bg-[var(--jf-bg-drawer)] px-4 py-1.5 text-xs text-[var(--jf-fg)] shadow-[var(--jf-shadow-card)] backdrop-blur-xl ${className}`}
    >
      <div className="flex items-center gap-2">
        <Sparkles className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
        <span className="text-[var(--jf-fg-muted)]">Viewing setup:</span>
        <span className="max-w-[200px] truncate font-semibold text-white">
          {presetMeta.name}
        </span>
      </div>

      <span
        aria-hidden="true"
        className="hidden h-3.5 w-px bg-white/15 sm:inline-block"
      />

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleApply}
          className="inline-flex items-center gap-1 rounded-full bg-[var(--jf-accent)] px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)]"
        >
          <Check className="size-3" aria-hidden="true" />
          <span>Apply to my setup</span>
        </button>

        <button
          type="button"
          onClick={handleReturn}
          className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-white/18"
        >
          <RotateCcw className="size-3" aria-hidden="true" />
          <span>Return to my setup</span>
        </button>
      </div>
    </div>
  );
}
