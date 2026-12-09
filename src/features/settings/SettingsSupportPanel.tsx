"use client";

import { Compass, ExternalLink, HelpCircle, Keyboard, MessageSquare } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { ShortcutsReferenceList } from "@/features/shortcuts";
import { useWalkthroughStore } from "@/features/tour";

export function SettingsSupportPanel() {
  const setShortcutsModalOpen = useAppStore((s) => s.setShortcutsModalOpen);
  const closeSettings = useAppStore((s) => s.closeSettings);
  const replayTour = useWalkthroughStore((s) => s.replayTour);

  return (
    <div
      data-testid="settings-support-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">Support</h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Quick help, keyboard shortcuts, and version details.
        </p>
      </header>

      {/* Version & Quick Links */}
      <section className="space-y-4 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="size-4 text-[#a78bfa]" aria-hidden="true" />
            <span className="text-sm font-semibold text-white">
              Version: v2.6 (JustFocus)
            </span>
          </div>
          <span className="rounded-full bg-[#7432ff]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#c4b5fd]">
            All features unlocked
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <a
            href="https://github.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-white transition-colors hover:border-[var(--jf-border-hover)] hover:bg-white/[0.06]"
          >
            <span className="inline-flex items-center gap-2">
              <HelpCircle className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
              <span>Help Center &amp; Guides</span>
            </span>
            <ExternalLink className="size-3 text-[var(--jf-fg-subtle)]" aria-hidden="true" />
          </a>

          <a
            href="mailto:feedback@justfocus.local?subject=JustFocus%20v2.6%20Feedback"
            className="flex items-center justify-between rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-white transition-colors hover:border-[var(--jf-border-hover)] hover:bg-white/[0.06]"
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquare className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
              <span>Send Feedback</span>
            </span>
            <ExternalLink className="size-3 text-[var(--jf-fg-subtle)]" aria-hidden="true" />
          </a>

          <button
            type="button"
            onClick={replayTour}
            className="flex items-center gap-2 rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-white transition-colors hover:border-[var(--jf-border-hover)] hover:bg-white/[0.06]"
          >
            <Compass className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
            <span>Replay Virtual Guided Tour</span>
          </button>

          <button
            type="button"
            onClick={() => {
              closeSettings();
              setShortcutsModalOpen(true);
            }}
            className="flex items-center gap-2 rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-3.5 py-2.5 text-xs font-medium text-white transition-colors hover:border-[var(--jf-border-hover)] hover:bg-white/[0.06]"
          >
            <Keyboard className="size-3.5 text-[#a78bfa]" aria-hidden="true" />
            <span>Open Shortcuts Modal (?)</span>
          </button>
        </div>
      </section>

      {/* Embedded Keyboard Shortcuts Reference */}
      <section className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-white">
            Keyboard Shortcuts
          </h3>
          <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
            Press <kbd className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white">?</kbd> anytime on the dashboard to view this list.
          </p>
        </div>
        <ShortcutsReferenceList compact />
      </section>
    </div>
  );
}
