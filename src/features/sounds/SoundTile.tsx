"use client";

import { useEffect, useId, useState } from "react";
import { Info } from "lucide-react";
import type { SoundItem } from "@/types";

export interface SoundTileProps {
  sound: SoundItem;
  isActive: boolean;
  volume: number;
  tooltipPlacement?: "top" | "bottom";
  onToggle: (id: string) => void;
  onVolumeChange: (id: string, volume: number) => void;
}

export function SoundTile({
  sound,
  isActive,
  volume,
  tooltipPlacement = "top",
  onToggle,
  onVolumeChange,
}: SoundTileProps) {
  const tooltipId = useId();
  const [tooltipVisible, setTooltipVisible] = useState(false);

  useEffect(() => {
    if (!tooltipVisible) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setTooltipVisible(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [tooltipVisible]);

  const volumePercent = Math.round(volume * 100);

  return (
    <div
      onMouseEnter={() => {
        if (sound.description) setTooltipVisible(true);
      }}
      onMouseLeave={() => setTooltipVisible(false)}
      className={`group relative flex min-h-[108px] flex-col rounded-xl border transition-all duration-150 ${
        isActive
          ? "border-[var(--jf-accent)] bg-[#7432ff]/18 shadow-[0_0_22px_rgba(116,50,255,0.22)]"
          : "border-white/[0.06] bg-white/[0.035] hover:border-white/[0.15] hover:bg-white/[0.07]"
      }`}
    >
      {sound.description && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2 right-2 text-white/30 transition-colors group-hover:text-white/65"
        >
          <Info className="size-3" />
        </span>
      )}

      <button
        type="button"
        aria-pressed={isActive}
        aria-describedby={sound.description ? tooltipId : undefined}
        onClick={() => onToggle(sound.id)}
        onFocus={() => {
          if (sound.description) setTooltipVisible(true);
        }}
        onBlur={() => setTooltipVisible(false)}
        className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl px-2.5 pt-3 pb-2.5 text-center"
      >
        <span
          aria-hidden="true"
          className="text-2xl leading-none select-none transition-transform duration-150 group-hover:scale-105"
        >
          {sound.emoji}
        </span>
        <span className="line-clamp-2 text-[11px] font-medium leading-tight text-white/90">
          {sound.name}
        </span>
      </button>

      {/* Accessible hoverable & Escape-dismissible description tooltip for Focus / Binaural tiles */}
      {sound.description && (
        <div
          id={tooltipId}
          role="tooltip"
          className={`absolute left-1/2 z-30 w-44 -translate-x-1/2 rounded-lg border border-white/15 bg-[#121324]/95 px-2.5 py-1.5 text-center text-[11px] leading-snug text-white/90 shadow-lg backdrop-blur-md transition-opacity duration-150 ${
            tooltipPlacement === "bottom" ? "top-full mt-1.5" : "bottom-full mb-1.5"
          } ${
            tooltipVisible
              ? "pointer-events-auto opacity-100"
              : "pointer-events-none opacity-0"
          }`}
        >
          {sound.description}
        </div>
      )}

      {/* Sleek inline native range volume slider revealed when sound is active */}
      {isActive && (
        <div
          className="px-2.5 pt-0.5 pb-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={volumePercent}
            aria-label={`${sound.name} volume`}
            aria-valuetext={`${volumePercent}%`}
            onChange={(e) =>
              onVolumeChange(sound.id, Number(e.target.value) / 100)
            }
            style={{
              background: `linear-gradient(to right, var(--jf-accent) ${volumePercent}%, rgba(255,255,255,0.18) ${volumePercent}%)`,
            }}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full accent-[var(--jf-accent)] [&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow"
          />
        </div>
      )}
    </div>
  );
}
