"use client";

import { useEffect, useState, type RefObject } from "react";

const MIN_SCALE = 0.25;
const SCALE_STEP = 0.05;
const OVERFLOW_TOLERANCE_PX = 20;

/**
 * Dynamically calculates and applies `--scale-factor` on `document.body`
 * (mirroring Flocus v2.6's responsive `resizeWindow()` logic) so the center
 * stage and bottom bar always fit cleanly inside short viewports or when
 * Huge clock scale is selected.
 */
export function useViewportScale(
  bottomAnchorRef?: RefObject<HTMLElement | null>,
  deps: readonly unknown[] = []
): number {
  const [scaleFactor, setScaleFactor] = useState(1);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    let rafId = 0;

    const compute = () => {
      const body = document.body;
      const bottomEl =
        bottomAnchorRef?.current ?? document.getElementById("jf-bottom-bar");

      body.removeAttribute("data-scaled");
      body.style.removeProperty("--scale-factor");

      if (!bottomEl) {
        setScaleFactor(1);
        return;
      }

      const viewportH = window.innerHeight;
      const rect = bottomEl.getBoundingClientRect();

      if (rect.bottom <= viewportH + OVERFLOW_TOLERANCE_PX) {
        body.style.setProperty("--scale-factor", "1");
        setScaleFactor(1);
        return;
      }

      let scale = 1;
      body.dataset.scaled = "true";
      body.style.setProperty("--scale-factor", String(scale));

      while (
        bottomEl.getBoundingClientRect().bottom > viewportH &&
        scale > MIN_SCALE
      ) {
        scale = Math.max(MIN_SCALE, Number((scale - SCALE_STEP).toFixed(2)));
        body.style.setProperty("--scale-factor", String(scale));
      }

      setScaleFactor(scale);
    };

    const scheduleCompute = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(compute);
    };

    scheduleCompute();
    window.addEventListener("resize", scheduleCompute, { passive: true });
    window.addEventListener("orientationchange", scheduleCompute, {
      passive: true,
    });

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", scheduleCompute);
      window.removeEventListener("orientationchange", scheduleCompute);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bottomAnchorRef, ...deps]);

  return scaleFactor;
}
