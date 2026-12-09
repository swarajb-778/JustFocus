"use client";

import { useEffect } from "react";
import { Check, Compass, RotateCcw, Sparkles } from "lucide-react";
import type { ChecklistItemId } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import {
  GETTING_STARTED_ITEMS,
  useWalkthroughStore,
} from "./useWalkthroughStore";

export function SettingsGettingStartedPanel() {
  const checklist = useWalkthroughStore((s) => s.checklist);
  const syncChecklistFromAppStore = useWalkthroughStore(
    (s) => s.syncChecklistFromAppStore
  );
  const replayTour = useWalkthroughStore((s) => s.replayTour);

  const setDashboardMode = useAppStore((s) => s.setDashboardMode);
  const setActiveDrawer = useAppStore((s) => s.setActiveDrawer);
  const setSettingsTab = useAppStore((s) => s.setSettingsTab);
  const closeSettings = useAppStore((s) => s.closeSettings);

  useEffect(() => {
    syncChecklistFromAppStore();
  }, [syncChecklistFromAppStore]);

  const totalCount = GETTING_STARTED_ITEMS.length;
  const doneCount = GETTING_STARTED_ITEMS.filter(
    (item) => checklist[item.id]
  ).length;
  const percent = Math.round((doneCount / totalCount) * 100);
  const allDone = doneCount === totalCount;

  const handleShowMe = (itemId: ChecklistItemId) => {
    switch (itemId) {
      case "focusMode":
      case "timer":
      case "complete":
        setDashboardMode("focus");
        closeSettings();
        break;
      case "task":
        setDashboardMode("focus");
        setActiveDrawer("tasks");
        closeSettings();
        break;
      case "sound":
        setActiveDrawer("sounds");
        closeSettings();
        break;
      case "theme":
        setSettingsTab("themes");
        break;
      case "ambient":
        setDashboardMode("ambient");
        closeSettings();
        break;
    }
  };

  return (
    <div
      data-testid="settings-getting-started-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          Getting Started
        </h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Quick wins to get the most out of JustFocus.
        </p>
      </header>

      {/* Progress Bar Card */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-[#a78bfa]" aria-hidden="true" />
            <span className="text-sm font-semibold text-white">
              {allDone ? "You're all set!" : `${doneCount} of ${totalCount} done`}
            </span>
          </div>
          <span className="text-xs font-semibold tabular-nums text-[#c4b5fd]">
            {percent}%
          </span>
        </div>

        <div
          role="progressbar"
          aria-label="Getting started progress"
          aria-valuemin={0}
          aria-valuemax={totalCount}
          aria-valuenow={doneCount}
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#7432ff] to-[#a78bfa] transition-all duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      </section>

      {/* 7 Auto-Checking Checklist Items */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-2">
        <ul className="divide-y divide-[var(--jf-border)]">
          {GETTING_STARTED_ITEMS.map((item) => {
            const done = Boolean(checklist[item.id]);
            return (
              <li
                key={item.id}
                data-checklist-item={item.id}
                data-done={done ? "true" : "false"}
                className="flex items-center justify-between gap-3 px-3.5 py-3"
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                      done
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-white/25 bg-white/[0.03] text-transparent"
                    }`}
                  >
                    <Check className="size-3" />
                  </span>
                  <div>
                    <div
                      className={`text-sm font-medium ${
                        done
                          ? "text-[var(--jf-fg-muted)] line-through"
                          : "text-white"
                      }`}
                    >
                      {item.title}
                    </div>
                    <div className="text-xs text-[var(--jf-fg-subtle)]">
                      {item.description}
                    </div>
                  </div>
                </div>

                {!done && (
                  <button
                    type="button"
                    onClick={() => handleShowMe(item.id)}
                    className="shrink-0 rounded-lg border border-[var(--jf-border-hover)] bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.12]"
                  >
                    {item.actionLabel}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Replay Virtual Tour Card */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="flex items-center gap-3">
          <span className="inline-flex size-9 items-center justify-center rounded-xl bg-[#7432ff]/20 text-[#c4b5fd]">
            <Compass className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-white">
              Virtual Guided Tour
            </h3>
            <p className="text-xs text-[var(--jf-fg-muted)]">
              Walk through the 5 core workspace controls anytime.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={replayTour}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--jf-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)]"
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          <span>Take the tour again</span>
        </button>
      </section>
    </div>
  );
}
