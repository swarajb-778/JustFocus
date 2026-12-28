"use client";

import { useEffect, useState } from "react";

export const HEARTBEAT_LOCK_NAME = "justfocus-heartbeat-claim";
export const TIMER_LOCK_PREFIX = "justfocus-timer-";
export const HEARTBEAT_INTERVAL_MS = 30_000;
/** How long a reloading page gets to let go of its timer before giving up. */
const CLAIM_TIMEOUT_MS = 2_000;

/**
 * Takes over the timer of a tab that was closed, reloaded or discarded. Resolves to
 * a release callback, or to `null` while another open tab still owns the timer.
 */
export function claimTimerLock(timerId: string): Promise<(() => void) | null> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks || typeof locks.request !== "function") {
    return Promise.resolve(() => {});
  }
  return new Promise((resolve) => {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), CLAIM_TIMEOUT_MS);
    locks
      .request(
        `${TIMER_LOCK_PREFIX}${timerId}`,
        { signal: abort.signal },
        () => {
          clearTimeout(timeout);
          return new Promise<void>((release) => resolve(release));
        }
      )
      .catch(() => resolve(null));
  });
}

/**
 * Acquires a per-timer Web Lock so sibling tabs know this timer is actively owned.
 * Returns a release callback to invoke when the timer pauses, completes, or resets.
 */
export function holdTimerLock(timerId: string): () => void {
  if (
    typeof navigator === "undefined" ||
    !navigator.locks ||
    typeof navigator.locks.request !== "function"
  ) {
    return () => {};
  }

  let releaseResolve: (() => void) | null = null;
  const released = new Promise<void>((resolve) => {
    releaseResolve = resolve;
  });

  void navigator.locks
    .request(`${TIMER_LOCK_PREFIX}${timerId}`, () => released)
    .catch(() => {});

  return () => {
    releaseResolve?.();
    releaseResolve = null;
  };
}

/** Long enough for all tabs to notice that a block is over. */
const SOUND_CLAIM_MS = 5_000;
const UNUSED_TAB_DELAY_MS = 300;

/** All open tabs finish the same block. Resolves to `true` in the one that may ring. */
export async function claimSound(timerId: string): Promise<boolean> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (!locks || typeof locks.request !== "function") return true;
  if (navigator.userActivation?.hasBeenActive === false) {
    // The browser may keep a tab silent that nobody has clicked yet
    await new Promise((resolve) => setTimeout(resolve, UNUSED_TAB_DELAY_MS));
  }
  return new Promise((resolve) => {
    locks
      .request(
        `justfocus-sound-${timerId}`,
        { ifAvailable: true },
        (lock): Promise<void> | void => {
          resolve(lock !== null);
          if (lock) {
            return new Promise((release) => setTimeout(release, SOUND_CLAIM_MS));
          }
        }
      )
      .catch(() => resolve(true));
  });
}

/**
 * Multi-tab Web Locks leader election & periodic heartbeat hook.
 * One tab acquires `justfocus-heartbeat-claim` as leader and dispatches a
 * `justfocus:heartbeat` event every 30s; if that tab closes, another tab
 * seamlessly assumes leadership.
 */
export function useTabHeartbeat(): { isLeader: boolean } {
  const [isLeader, setIsLeader] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let cancelled = false;
    let releaseLeader: (() => void) | null = null;
    let intervalId: number | null = null;

    const startHeartbeat = () => {
      if (cancelled) return;
      setIsLeader(true);
      window.dispatchEvent(new CustomEvent("justfocus:heartbeat"));
      intervalId = window.setInterval(() => {
        window.dispatchEvent(new CustomEvent("justfocus:heartbeat"));
      }, HEARTBEAT_INTERVAL_MS);
    };

    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;

    if (locks && typeof locks.request === "function") {
      const abortController = new AbortController();

      void locks
        .request(
          HEARTBEAT_LOCK_NAME,
          { signal: abortController.signal },
          () =>
            new Promise<void>((resolve) => {
              releaseLeader = resolve;
              startHeartbeat();
            })
        )
        .catch(() => {
          // AbortError expected on cleanup when waiting for leadership
        });

      return () => {
        cancelled = true;
        abortController.abort();
        if (intervalId !== null) {
          window.clearInterval(intervalId);
        }
        releaseLeader?.();
        setIsLeader(false);
      };
    }

    // Fallback when Web Locks API is unavailable
    startHeartbeat();
    return () => {
      cancelled = true;
      if (intervalId !== null) {
        window.clearInterval(intervalId);
      }
      setIsLeader(false);
    };
  }, []);

  return { isLeader };
}
