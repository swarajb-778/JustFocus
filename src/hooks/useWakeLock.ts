"use client";

import { useEffect, useRef } from "react";
import { useAppStore } from "@/store/useAppStore";

/**
 * Manages the Screen Wake Lock API (`navigator.wakeLock.request("screen")`)
 * to keep the screen awake while focusing when `extras.wakeLock` is enabled.
 * Automatically re-acquires when the tab returns to visibility and degrades
 * silently on unsupported browsers.
 */
export function useWakeLock(enabled: boolean): {
  active: boolean;
  supported: boolean;
} {
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const wakeLockActive = useAppStore((s) => s.wakeLockActive);
  const wakeLockSupported = useAppStore((s) => s.wakeLockSupported);
  const setWakeLockStatus = useAppStore((s) => s.setWakeLockStatus);

  useEffect(() => {
    if (typeof navigator === "undefined" || typeof document === "undefined") {
      return;
    }

    const wakeLockApi =
      "wakeLock" in navigator ? navigator.wakeLock : undefined;
    const supported = Boolean(
      wakeLockApi && typeof wakeLockApi.request === "function"
    );
    setWakeLockStatus(false, supported);

    if (!supported || !enabled || !wakeLockApi) {
      if (sentinelRef.current && !sentinelRef.current.released) {
        void sentinelRef.current.release().catch(() => {});
        sentinelRef.current = null;
      }
      return;
    }

    let cancelled = false;

    const releaseCurrent = async () => {
      const current = sentinelRef.current;
      sentinelRef.current = null;
      if (current && !current.released) {
        try {
          await current.release();
        } catch {
          // Ignore release errors when browser already dropped the lock
        }
      }
      if (!cancelled) {
        setWakeLockStatus(false, supported);
      }
    };

    const requestLock = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      if (sentinelRef.current && !sentinelRef.current.released) return;

      try {
        const sentinel = await wakeLockApi.request("screen");
        if (cancelled) {
          await sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        setWakeLockStatus(true, supported);

        const handleRelease = () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
          if (!cancelled) {
            setWakeLockStatus(false, supported);
          }
        };
        sentinel.addEventListener("release", handleRelease);
      } catch {
        if (!cancelled) {
          setWakeLockStatus(false, supported);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void requestLock();
      } else {
        void releaseCurrent();
      }
    };

    void requestLock();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void releaseCurrent();
    };
  }, [enabled, setWakeLockStatus]);

  return {
    active: wakeLockActive,
    supported: wakeLockSupported,
  };
}
