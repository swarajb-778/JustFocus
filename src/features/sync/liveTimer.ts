"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { ulid } from "ulid";
import {
  parseSession,
  useSessionStore,
  type ActiveSessionState,
} from "@/features/sessions/useSessionManager";
import { notifyStatsUpdated } from "@/features/stats/useStatsStore";
import {
  followTimer,
  hasRunOut,
  parseTimer,
  restoreTimer,
  takeSnapshot,
  type TimerSnapshot,
} from "@/features/timer/timerPersistence";
import { getInitialPhaseForMode } from "@/features/timer/timerUtils";
import {
  FINISH_TOLERANCE_SEC,
  useTimerStore,
  whenCompleted,
  type TimerStoreState,
} from "@/features/timer/useTimerStore";
import { setOtherDevices } from "@/lib/otherDevices";
import { toLocalTime, toServerTime } from "@/lib/serverClock";
import { writeOwnRow } from "@/lib/supabase/rows";
import { readSyncMeta } from "./localWorkspace";

const TABLE = "active_timers";
/** PostgREST's answer while the table has not been created yet. */
const MISSING_TABLE_CODE = "PGRST205";
const MAX_ATTEMPTS = 4;
/** With several tabs open, restoring a timer can wait for one of them for seconds. */
const RESTORE_LIMIT_MS = 500;
/** How long a device that wakes up looks for a connection before it decides alone. */
const WAKE_LIMIT_MS = 10_000;
const WAKE_RETRY_MS = 1_000;
const MAX_RETRY_SEC = 60;

/**
 * The one timer that all devices of an account show, and the focus session it belongs
 * to. `savedAt` and `changedAt` are in server time.
 */
interface SharedTimer extends TimerSnapshot {
  session: ActiveSessionState | null;
}

interface CloudCopy {
  /** `updated_at` of the row, or `null` if there is none. */
  version: string | null;
  timer: SharedTimer | null;
}

interface Account {
  supabase: SupabaseClient;
  userId: string;
}

/** What this tab last read from the cloud or wrote there, and whose it is. */
let known: { userId: string; version: string | null; changedAt: number } = {
  userId: "",
  version: null,
  changedAt: 0,
};
/** Something changed here since, by a person or because a block ended. */
let hasLocalChange = false;
/** Set while the other devices' timer is shown, which is no change of our own. */
let isFollowing = false;
/** This project has no table for timers (yet). */
let isUnavailable = false;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function parseSharedTimer(value: unknown): SharedTimer | null {
  const timer = parseTimer<SharedTimer>(value);
  return timer && { ...timer, session: parseSession(timer.session) };
}

function toLocalTimer(timer: SharedTimer): TimerSnapshot {
  return { ...timer, savedAt: toLocalTime(timer.savedAt) };
}

function takeSharedSnapshot(): SharedTimer {
  const { roomControlled } = useTimerStore.getState();
  const snapshot = takeSnapshot();
  const shared = {
    ...snapshot,
    savedAt: toServerTime(snapshot.savedAt),
    session: useSessionStore.getState().activeSession,
  };
  if (!roomControlled) return shared;
  // Following somebody else's room ended the own timer, on every device
  return {
    ...shared,
    phase: getInitialPhaseForMode(snapshot.mode),
    cycleCount: 0,
    elapsedSec: 0,
    isRunning: false,
    hasStartedSegment: false,
    activeStatId: null,
    segmentStartedAt: null,
    creditedSecInSegment: 0,
    creditOffsetSec: 0,
  };
}

async function readCloud({ supabase, userId }: Account): Promise<CloudCopy | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select("timer, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  isUnavailable = error?.code === MISSING_TABLE_CODE;
  if (isUnavailable) return null;
  if (error) throw error;
  return {
    version: data?.updated_at ?? null,
    timer: parseSharedTimer(data?.timer),
  };
}

/** Resolves to `false` if another device was faster than the version we know. */
async function push(account: Account, seenVersion: string | null): Promise<boolean> {
  const { supabase, userId } = account;
  // Before the request: whatever changes from now on needs another one
  hasLocalChange = false;
  const values = { timer: takeSharedSnapshot() };
  let version: string | null = null;
  try {
    version = await writeOwnRow(supabase, TABLE, userId, values, seenVersion);
  } finally {
    if (version === null) hasLocalChange = true;
  }
  if (version === null) return false;
  known = { userId, version, changedAt: values.timer.changedAt };
  useTimerStore.setState({ unconfirmed: null });
  return true;
}

/**
 * Takes back time that was counted while this device slept, although another one had
 * stopped the block. What was really spent comes with the next sync of the statistics.
 */
async function settleUnconfirmed(
  unconfirmed: TimerStoreState["unconfirmed"],
  followedStatId: string | null
): Promise<void> {
  if (!unconfirmed) return;
  useTimerStore.setState({ unconfirmed: null });
  if (unconfirmed.statId === followedStatId) return;

  const { db } = useTimerStore.getState();
  const stat = await db.getStat(unconfirmed.statId);
  if (!stat || stat.duration <= unconfirmed.sec) return;
  useTimerStore.setState({ completionBanner: null });
  if (unconfirmed.sec > 0) {
    await db.putStat({ ...stat, duration: unconfirmed.sec });
  } else {
    await db.deleteStat(stat.id);
  }
  notifyStatsUpdated();
}

/** Whether this device has counted time that is missing in the session of the others. */
function hasMoreTime({ activeStatId, session }: SharedTimer): boolean {
  const own = useSessionStore.getState().activeSession;
  if (!session || own?.id !== session.id) return false;
  return Object.entries(own.blocks ?? {}).some(
    ([id, { sec }]) =>
      // The current block goes on everywhere, so nobody has to be told
      id !== activeStatId && sec > (session.blocks?.[id]?.sec ?? 0)
  );
}

/** Shows the timer of the other devices. The screen changes at once. */
async function follow(timer: SharedTimer): Promise<void> {
  const before = useTimerStore.getState();
  const { unconfirmed } = before;
  const isOtherBlock =
    before.hasStartedSegment && before.activeStatId !== timer.activeStatId;
  isFollowing = true;
  let recorded: Promise<unknown> | null = null;
  let followed: Promise<void>;
  try {
    // The time of the block here belongs to the session it was spent in
    if (isOtherBlock) recorded = before.flushPartialCredit();
    useSessionStore
      .getState()
      .adoptSession(
        timer.session,
        unconfirmed ? { id: unconfirmed.statId, atSec: unconfirmed.atSec } : undefined
      );
    hasLocalChange = hasMoreTime(timer);
    followed = followTimer(toLocalTimer(timer));
  } finally {
    isFollowing = false;
  }
  await Promise.all([recorded, followed]);
  await settleUnconfirmed(unconfirmed, timer.activeStatId);
}

/** The block ends here in a moment, and has just done so on a faster device. */
function isAboutToFinish(local: TimerStoreState, remote: SharedTimer): boolean {
  const sleptThroughIt = local.unconfirmed?.statId === local.activeStatId;
  return (
    local.isRunning &&
    local.durationSec > 0 &&
    local.remainingSec <= FINISH_TOLERANCE_SEC &&
    local.activeStatId !== remote.activeStatId &&
    !sleptThroughIt
  );
}

/**
 * Brings this tab and the cloud together. Whatever a person did last wins, on whichever
 * device. Without that, e.g. when a block ended by itself, the cloud wins: a device that
 * slept or had no connection is behind the others.
 */
async function reconcile(account: Account): Promise<void> {
  const { userId } = account;
  const { ownerId, isRestoring } = readSyncMeta();
  if (ownerId !== userId || isRestoring) return;
  if (known.userId !== userId) known = { userId, version: null, changedAt: 0 };
  await Promise.race([restoreTimer(), sleep(RESTORE_LIMIT_MS)]);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    // Older than what is known: an old timer was restored after the cloud was asked
    const isOutdated = useTimerStore.getState().changedAt < known.changedAt;
    const seenVersion = isOutdated ? null : known.version;
    if (hasLocalChange && seenVersion !== null) {
      if (await push(account, seenVersion)) return;
    }

    const cloud = await readCloud(account);
    if (!cloud) return;
    await whenCompleted();
    const local = useTimerStore.getState();
    const remote = cloud.timer;
    // That block has already ended here, maybe a moment too early
    const isPastRemoteEnd =
      remote !== null &&
      hasRunOut(toLocalTimer(remote), Date.now() + FINISH_TOLERANCE_SEC * 1000) &&
      (hasLocalChange || local.unconfirmed?.statId === remote.activeStatId);

    if (
      remote !== null &&
      cloud.version !== seenVersion &&
      remote.changedAt >= local.changedAt &&
      !isPastRemoteEnd
    ) {
      if (local.roomControlled) {
        hasLocalChange = false;
        return;
      }
      if (isAboutToFinish(local, remote)) {
        await local.completeCurrentSegment();
        continue;
      }
      known = { userId, version: cloud.version, changedAt: remote.changedAt };
      await follow(remote);
      if (!hasLocalChange) return;
      continue;
    }

    const isNewer = local.changedAt > (remote?.changedAt ?? 0);
    if (!hasLocalChange && !isNewer && !isPastRemoteEnd) {
      known = { userId, version: cloud.version, changedAt: remote?.changedAt ?? 0 };
      if (local.unconfirmed) useTimerStore.setState({ unconfirmed: null });
      return;
    }
    if (await push(account, cloud.version)) return;
  }
}

let account: Account | null = null;
let inFlight: Promise<void> | null = null;
let shouldRerun = false;
let onContact: (() => void) | null = null;

/** Safe to call at any time; calls during a run are answered by one more run. */
export function syncTimer(supabase: SupabaseClient, userId: string): Promise<void> {
  account = { supabase, userId };
  if (inFlight) {
    shouldRerun = true;
    return inFlight;
  }
  const run = async () => {
    do {
      shouldRerun = false;
      if (account) await reconcile(account);
    } while (shouldRerun);
    if (known.userId === userId) onContact?.();
  };
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

const SHARED_FIELDS = [
  "mode",
  "phase",
  "isRunning",
  "hasStartedSegment",
  "cycleCount",
  "activeStatId",
  "changedAt",
] as const satisfies ReadonlyArray<keyof TimerStoreState>;

function isWorthSharing(state: TimerStoreState, previous: TimerStoreState): boolean {
  // The timer of a room stays on this device; only that it replaced the own one matters
  if (state.roomControlled) {
    return !previous.roomControlled && state.changedAt !== previous.changedAt;
  }
  // A stopwatch has no end that shows whether it is still running or was forgotten
  const isSignOfLife =
    state.mode === "stopwatch" &&
    state.creditedSecInSegment !== previous.creditedSecInSegment;
  return (
    isSignOfLife || SHARED_FIELDS.some((field) => state[field] !== previous[field])
  );
}

/**
 * Keeps the timer of this tab and of the account's other devices the same while somebody
 * is signed in. Returns a function that stops it.
 */
export function startLiveTimer(supabase: SupabaseClient, userId: string): () => void {
  let channel: RealtimeChannel | null = null;
  let isStopped = false;
  let failures = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    clearTimeout(retry);
    syncTimer(supabase, userId).then(
      () => {
        failures = 0;
      },
      () => {
        if (isStopped) return;
        // The next regular sync is up to a minute away, or longer in a hidden tab
        failures += 1;
        retry = setTimeout(update, Math.min(2 ** failures, MAX_RETRY_SEC) * 1000);
      }
    );
  };
  const share = () => {
    if (isFollowing) return;
    hasLocalChange = true;
    update();
  };

  const stopWatchingTimer = useTimerStore.subscribe((state, previous) => {
    if (previous.roomControlled && !state.roomControlled) {
      // Whatever the other devices show, this one has not looked at it for a while
      known = { userId, version: null, changedAt: 0 };
      update();
    } else if (isWorthSharing(state, previous)) {
      share();
    }
  });
  const stopWatchingSession = useSessionStore.subscribe((state, previous) => {
    const now = state.activeSession;
    const before = previous.activeSession;
    const isNoteworthy =
      now?.id !== before?.id || now?.tasksCompleted !== before?.tasksCompleted;
    if (isNoteworthy && !useTimerStore.getState().roomControlled) share();
  });

  // Only once the table is known to exist
  onContact = () => {
    if (channel || isUnavailable) return;
    channel = supabase
      .channel(`active-timer-${ulid()}`, {
        // Otherwise it reports success before changes are really being sent
        config: { postgres_changes_options: { wait: true } },
      })
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: TABLE,
          filter: `user_id=eq.${userId}`,
        },
        update
      )
      // Also after a lost connection, during which changes went unnoticed
      .subscribe((status) => {
        if (status === "SUBSCRIBED") update();
      });
  };
  setOtherDevices(async () => {
    const giveUpAt = Date.now() + WAKE_LIMIT_MS;
    const askUntilAnswered = async () => {
      while (Date.now() < giveUpAt) {
        try {
          await syncTimer(supabase, userId);
          return true;
        } catch {
          await sleep(WAKE_RETRY_MS);
        }
      }
      return false;
    };
    return Promise.race([
      askUntilAnswered(),
      sleep(WAKE_LIMIT_MS).then(() => false),
    ]);
  });
  update();

  return () => {
    isStopped = true;
    clearTimeout(retry);
    stopWatchingTimer();
    stopWatchingSession();
    setOtherDevices(null);
    onContact = null;
    if (channel) void supabase.removeChannel(channel);
  };
}
