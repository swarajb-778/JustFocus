"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Award, CheckCircle2, Clock, Flame, Sparkles, Timer, X } from "lucide-react";
import type { SessionReviewData } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import {
  STREAK_MILESTONES,
  getUnlockedMilestones,
  useSessionStore,
} from "@/features/sessions/useSessionManager";
import { formatDurationSummary } from "@/features/timer/timerUtils";

const RATING_OPTIONS: ReadonlyArray<{
  value: number;
  emoji: string;
  label: string;
}> = [
  { value: 1, emoji: "😞", label: "Tough session" },
  { value: 2, emoji: "😕", label: "Distracted" },
  { value: 3, emoji: "🙂", label: "Steady" },
  { value: 4, emoji: "😊", label: "Focused" },
  { value: 5, emoji: "🤩", label: "In the zone" },
];

export interface SessionReviewModalProps {
  /** Optional explicit review payload (defaults to `useAppStore.sessionReviewData`) */
  data?: SessionReviewData | null;
  onClose?: () => void;
  onRate?: (sessionId: string, rating: number) => void | Promise<unknown>;
}

function useAnimatedCount(target: number, active: boolean): number {
  const [displayValue, setDisplayValue] = useState(target);

  useEffect(() => {
    if (!active) {
      setDisplayValue(target);
      return;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion || target <= 0) {
      setDisplayValue(target);
      return;
    }

    let rafId = 0;
    const durationMs = 520;
    const start = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(Math.round(target * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    setDisplayValue(0);
    rafId = window.requestAnimationFrame(step);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [target, active]);

  return displayValue;
}

/**
 * Native `<dialog closedby="any">` Post-Session Review modal compliant with
 * Modern Web Guidance (top-layer modal, native Esc/light-dismiss, `<h1>` title,
 * `<form method="dialog">` primary Done control).
 */
export function SessionReviewModal({
  data: propData,
  onClose,
  onRate,
}: SessionReviewModalProps) {
  const storeData = useAppStore((s) => s.sessionReviewData);
  const setSessionReviewData = useAppStore((s) => s.setSessionReviewData);
  const rateSession = useSessionStore((s) => s.rateSession);

  const reviewData = propData !== undefined ? propData : storeData;
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [selectedRating, setSelectedRating] = useState<number | null>(null);

  const isOpen = reviewData !== null;
  const focusMinutes = reviewData
    ? Math.max(
        reviewData.session.focusSeconds > 0 ? 1 : 0,
        Math.round(reviewData.session.focusSeconds / 60)
      )
    : 0;
  const timersCompleted = reviewData?.session.timersCompleted ?? 0;
  const tasksCompleted = reviewData?.session.tasksCompleted ?? 0;
  const streakLength = reviewData?.streakLength ?? 0;

  const animatedMinutes = useAnimatedCount(focusMinutes, isOpen);
  const animatedTimers = useAnimatedCount(timersCompleted, isOpen);
  const animatedTasks = useAnimatedCount(tasksCompleted, isOpen);

  useEffect(() => {
    setSelectedRating(reviewData?.session.rating ?? null);
  }, [reviewData?.session.id, reviewData?.session.rating]);

  const handleDismiss = useCallback(() => {
    if (onClose) {
      onClose();
    } else {
      setSessionReviewData(null);
    }
  }, [onClose, setSessionReviewData]);

  // Open / close native `<dialog>` cleanly when `reviewData` toggles
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (reviewData) {
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          try {
            dialog.showModal();
          } catch {
            dialog.setAttribute("open", "");
          }
        } else {
          dialog.setAttribute("open", "");
        }
      }
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [reviewData]);

  // Sync native `<dialog>` close events (Esc, backdrop light-dismiss, form submit)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleNativeClose = () => {
      dialog.returnValue = "";
      handleDismiss();
    };

    dialog.addEventListener("close", handleNativeClose);
    return () => {
      dialog.removeEventListener("close", handleNativeClose);
    };
  }, [handleDismiss]);

  const handleSelectRating = async (value: number) => {
    if (!reviewData) return;
    setSelectedRating(value);
    if (onRate) {
      await onRate(reviewData.session.id, value);
    } else {
      await rateSession(reviewData.session.id, value);
    }
  };

  const handleDoneClick = () => {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === "function") {
      dialog.close("done");
    } else {
      handleDismiss();
    }
  };

  const unlockedMilestones = getUnlockedMilestones(streakLength);

  return (
    <dialog
      ref={dialogRef}
      id="sessionReviewModal"
      closedby="any"
      aria-labelledby="session-review-title"
      className="m-auto w-[min(92vw,460px)] overflow-hidden rounded-[22px] border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-0 text-[var(--jf-fg)] shadow-[var(--jf-shadow-drawer)]"
    >
      {reviewData && (
        <div className="relative flex flex-col gap-5 p-6">
          {/* Decorative soft glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-44 w-72 -translate-x-1/2 rounded-full bg-[#7432ff]/25 blur-3xl"
          />

          {/* Header */}
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1 text-left">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#7432ff]/20 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-[#c4a7ff]">
                <Sparkles className="size-3" />
                {reviewData.session.endReason === "idle"
                  ? "Session auto-saved"
                  : "Session complete"}
              </span>
              <h1
                id="session-review-title"
                className="text-xl font-bold tracking-tight text-white"
              >
                Great focus session!
              </h1>
              <p className="text-xs text-[var(--jf-fg-muted)]">
                Today&apos;s focus total:{" "}
                <strong className="font-semibold text-white">
                  {formatDurationSummary(reviewData.todayFocusSeconds)}
                </strong>
              </p>
            </div>

            <button
              type="button"
              aria-label="Close session review"
              onClick={handleDoneClick}
              className="rounded-lg p-1.5 text-[var(--jf-fg-muted)] transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Primary Metrics Grid */}
          <div className="relative grid grid-cols-3 gap-2.5">
            <div className="flex flex-col items-center gap-1 rounded-2xl border border-white/8 bg-white/[0.04] px-3 py-3.5 text-center">
              <Clock className="size-4 text-[#a78bfa]" />
              <span
                className="text-2xl font-bold tabular-nums text-white"
                data-testid="session-review-minutes"
              >
                {animatedMinutes}
              </span>
              <span className="text-[11px] text-[var(--jf-fg-muted)]">
                {focusMinutes === 1 ? "Min focused" : "Mins focused"}
              </span>
            </div>

            <div className="flex flex-col items-center gap-1 rounded-2xl border border-white/8 bg-white/[0.04] px-3 py-3.5 text-center">
              <Timer className="size-4 text-[#38bdf8]" />
              <span
                className="text-2xl font-bold tabular-nums text-white"
                data-testid="session-review-timers"
              >
                {animatedTimers}
              </span>
              <span className="text-[11px] text-[var(--jf-fg-muted)]">
                {timersCompleted === 1 ? "Timer done" : "Timers done"}
              </span>
            </div>

            <div className="flex flex-col items-center gap-1 rounded-2xl border border-white/8 bg-white/[0.04] px-3 py-3.5 text-center">
              <CheckCircle2 className="size-4 text-[#22c55e]" />
              <span
                className="text-2xl font-bold tabular-nums text-white"
                data-testid="session-review-tasks"
              >
                {animatedTasks}
              </span>
              <span className="text-[11px] text-[var(--jf-fg-muted)]">
                {tasksCompleted === 1 ? "Task done" : "Tasks done"}
              </span>
            </div>
          </div>

          {/* Streak & Milestones Card */}
          <div className="relative rounded-2xl border border-white/8 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex size-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                  <Flame className="size-5" />
                </span>
                <div className="text-left">
                  <p className="text-sm font-semibold text-white">
                    {streakLength} {streakLength === 1 ? "day" : "days"} streak
                  </p>
                  <p className="text-xs text-[var(--jf-fg-muted)]">
                    {reviewData.milestoneReached
                      ? `Milestone unlocked: ${reviewData.milestoneReached}-day streak!`
                      : "Keep showing up each day to unlock milestone badges."}
                  </p>
                </div>
              </div>

              {reviewData.milestoneReached && (
                <span
                  data-testid="session-milestone-badge"
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-300"
                >
                  <Award className="size-3.5" />
                  {reviewData.milestoneReached}d
                </span>
              )}
            </div>

            {/* All 6 milestone pills: 3, 7, 14, 30, 50, 100 */}
            <div
              className="mt-3 flex flex-wrap items-center gap-1.5"
              aria-label="Streak milestones"
            >
              {STREAK_MILESTONES.map((milestone) => {
                const unlocked = unlockedMilestones.includes(milestone);
                const isJustReached = reviewData.milestoneReached === milestone;
                return (
                  <span
                    key={milestone}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      isJustReached
                        ? "border border-amber-400/70 bg-amber-500/25 text-amber-200"
                        : unlocked
                          ? "border border-[#7432ff]/50 bg-[#7432ff]/20 text-[#d8c4ff]"
                          : "border border-white/8 bg-white/[0.02] text-[var(--jf-fg-subtle)]"
                    }`}
                  >
                    {milestone}d
                  </span>
                );
              })}
            </div>
          </div>

          {/* 1-5 Rating Selector */}
          <div className="relative flex flex-col gap-2 text-left">
            <p className="text-xs font-medium text-[var(--jf-fg-muted)]">
              How did this session feel?
            </p>
            <div
              className="grid grid-cols-5 gap-2"
              role="group"
              aria-label="Rate this focus session"
            >
              {RATING_OPTIONS.map((opt) => {
                const active = selectedRating === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    aria-label={`${opt.value} out of 5: ${opt.label}`}
                    onClick={() => void handleSelectRating(opt.value)}
                    className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-center transition-all ${
                      active
                        ? "border-[#7432ff] bg-[#7432ff]/25 text-white shadow-[0_0_0_1px_rgba(116,50,255,0.4)]"
                        : "border-white/8 bg-white/[0.03] text-[var(--jf-fg-muted)] hover:border-white/20 hover:bg-white/[0.07]"
                    }`}
                  >
                    <span className="text-xl leading-none" aria-hidden="true">
                      {opt.emoji}
                    </span>
                    <span className="text-[10px] font-medium leading-tight">
                      {opt.value}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Native Dialog Form Footer */}
          <form method="dialog" className="relative flex justify-end pt-1">
            <button
              type="submit"
              value="done"
              autoFocus
              onClick={(event) => {
                const dialog = dialogRef.current;
                if (!dialog || typeof dialog.showModal !== "function") {
                  event.preventDefault();
                  handleDoneClick();
                }
              }}
              className="w-full rounded-xl bg-[var(--jf-accent)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)] active:bg-[var(--jf-accent-active)]"
            >
              Done
            </button>
          </form>
        </div>
      )}
    </dialog>
  );
}
