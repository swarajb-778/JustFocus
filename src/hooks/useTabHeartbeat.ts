"use client";

import { useEffect, useState } from "react";

export const HEARTBEAT_LOCK_NAME = "justfocus-heartbeat-claim";
export const TIMER_LOCK_PREFIX = "justfocus-timer-";
export const HEARTBEAT_INTERVAL_MS = 30_000;
export const STALE_TIMER_THRESHOLD_MS = 75_000;

export interface ActiveTimerHeartbeatRecord {
  timerId: string;
  updatedAt: number;
}

/**
 * Inspects held Web Locks to determine which persisted running timer records
 * belong to crashed/closed tabs (for partial timer credit recovery).
 * Mirrors Flocus v2.6's `flocus-heartbeat-claim` recovery algorithm.
 */
export async function findOrphanedTimerRecords<
  T extends ActiveTimerHeartbeatRecord,
>(
  records: readonly T[],
  options?: { now?: number; locks?: LockManager | undefined }
): Promise<T[]> {
  if (records.length === 0) return [];
  const now = options?.now ?? Date.now();
  const locks =
    options && "locks" in options
      ? options.locks
      : typeof navigator !== "undefined"
        ? navigator.locks
        : undefined;

  if (!locks || typeof locks.request !== "function") {
    return records.filter(
      (record) =>
        !(
          Number.isFinite(record.updatedAt) &&
          now - record.updatedAt < STALE_TIMER_THRESHOLD_MS
        )
    );
  }

  try {
    return await locks.request(HEARTBEAT_LOCK_NAME, async () => {
      const snapshot = await locks.query();
      const heldNames = new Set(
        (snapshot.held ?? [])
          .map((lock) => lock.name)
          .filter((name): name is string => Boolean(name))
      );
      return records.filter(
        (record) => !heldNames.has(`${TIMER_LOCK_PREFIX}${record.timerId}`)
      );
    });
  } catch {
    return [];
  }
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
