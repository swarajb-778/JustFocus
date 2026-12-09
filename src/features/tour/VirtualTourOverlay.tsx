"use client";

import { useCallback, useEffect, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { TOUR_STEPS, useWalkthroughStore } from "./useWalkthroughStore";

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface VirtualTourOverlayProps {
  /** Optional override to force visibility in tests or previews. */
  forceActive?: boolean;
}

/**
 * 5-step interactive spotlight tour overlay targeting `[data-tour-target="..."]`
 * elements, modeled directly on Flocus v2.6 (`03-home-view.png`).
 */
export function VirtualTourOverlay({
  forceActive,
}: VirtualTourOverlayProps) {
  const tourActive = useWalkthroughStore((s) => s.tourActive);
  const tourIndex = useWalkthroughStore((s) => s.tourIndex);
  const nextStep = useWalkthroughStore((s) => s.nextStep);
  const goToStep = useWalkthroughStore((s) => s.goToStep);
  const skipTour = useWalkthroughStore((s) => s.skipTour);
  const completeTour = useWalkthroughStore((s) => s.completeTour);

  const setDashboardMode = useAppStore((s) => s.setDashboardMode);

  const active = forceActive !== undefined ? forceActive : tourActive;
  const step = TOUR_STEPS[tourIndex] ?? TOUR_STEPS[0];
  const isLastStep = tourIndex >= TOUR_STEPS.length - 1;

  const [targetRect, setTargetRect] = useState<RectBox | null>(null);

  const measureTarget = useCallback(() => {
    if (typeof document === "undefined" || !active) {
      setTargetRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(
      `[data-tour-target="${step.target}"]`
    );
    if (!el) {
      setTargetRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setTargetRect(null);
      return;
    }
    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [active, step.target]);

  // Step 5 targets `timer-start` in Focus mode — ensure Focus mode is visible
  useEffect(() => {
    if (!active) return;
    if (step.id === "start-focus-block") {
      setDashboardMode("focus");
    }
  }, [active, step.id, setDashboardMode]);

  useEffect(() => {
    if (!active) return;
    measureTarget();
    const raf = window.requestAnimationFrame(measureTarget);
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [active, measureTarget]);

  if (!active) return null;

  // Compute safe card coordinates relative to viewport & target
  const cardWidth = 316;
  const pad = 16;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;

  let cardStyle: React.CSSProperties;
  if (targetRect) {
    const centerX = targetRect.left + targetRect.width / 2;
    const clampedLeft = Math.max(
      pad,
      Math.min(vw - cardWidth - pad, centerX - cardWidth / 2)
    );
    const placeAbove =
      step.placement === "top" || targetRect.top > vh * 0.55;

    if (placeAbove) {
      const bottomOffset = Math.max(pad, vh - targetRect.top + 16);
      cardStyle = {
        left: clampedLeft,
        bottom: Math.min(vh - 210, bottomOffset),
        width: `min(calc(100vw - 32px), ${cardWidth}px)`,
      };
    } else {
      const topOffset = Math.min(vh - 220, targetRect.top + targetRect.height + 16);
      cardStyle = {
        left: clampedLeft,
        top: Math.max(pad, topOffset),
        width: `min(calc(100vw - 32px), ${cardWidth}px)`,
      };
    }
  } else {
    cardStyle = {
      left: "50%",
      bottom: 88,
      transform: "translateX(-50%)",
      width: `min(calc(100vw - 32px), ${cardWidth}px)`,
    };
  }

  const handlePrimaryAction = () => {
    if (isLastStep) {
      setDashboardMode("focus");
      completeTour();
      return;
    }
    if (step.id === "switch-modes") {
      setDashboardMode("focus");
    }
    nextStep();
  };

  return (
    <div
      data-testid="virtual-tour-overlay"
      role="region"
      aria-label={`Guided tour step ${tourIndex + 1} of ${TOUR_STEPS.length}: ${step.title}`}
      className="pointer-events-none fixed inset-0 z-[var(--jf-z-modal)]"
    >
      {/* Target spotlight halo */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-full border-2 border-[#a78bfa] shadow-[0_0_0_9999px_rgba(5,5,9,0.52),0_0_24px_rgba(116,50,255,0.65)] transition-all duration-300"
          style={{
            top: targetRect.top - 6,
            left: targetRect.left - 6,
            width: targetRect.width + 12,
            height: targetRect.height + 12,
          }}
        />
      )}

      {/* Subtle scrim when target is not found */}
      {!targetRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-black/45"
        />
      )}

      {/* Floating Tour Card */}
      <div
        style={cardStyle}
        className="pointer-events-auto fixed rounded-2xl border border-[#7432ff]/35 bg-[#111220]/96 p-5 text-left text-white shadow-[0_24px_64px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all duration-300"
      >
        <div className="text-[11px] font-bold uppercase tracking-widest text-[#a78bfa]">
          {tourIndex + 1} of {TOUR_STEPS.length}
        </div>

        <h2 className="mt-1.5 text-base font-bold tracking-tight text-white">
          {step.title}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
          {step.description}
        </p>

        {/* Footer: Skip / Maybe later + 5 dots + Next / Start focusing */}
        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={skipTour}
            className="text-xs font-medium text-[var(--jf-fg-muted)] transition-colors hover:text-white"
          >
            {isLastStep ? "Maybe later" : "Skip tour"}
          </button>

          <div
            className="flex items-center gap-1.5"
            role="tablist"
            aria-label="Tour progress"
          >
            {TOUR_STEPS.map((s) => {
              const isCurrent = s.index === tourIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`Step ${s.index + 1}: ${s.title}`}
                  onClick={() => goToStep(s.index)}
                  className={`h-1.5 rounded-full transition-all ${
                    isCurrent
                      ? "w-4 bg-[#a78bfa]"
                      : s.index < tourIndex
                        ? "w-1.5 bg-[#7432ff]/70"
                        : "w-1.5 bg-white/25 hover:bg-white/45"
                  }`}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={handlePrimaryAction}
            className="rounded-full bg-[var(--jf-accent)] px-4 py-1.5 text-xs font-semibold text-white shadow-md shadow-[#7432ff]/30 transition-colors hover:bg-[var(--jf-accent-hover)]"
          >
            {isLastStep ? "Start focusing" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
