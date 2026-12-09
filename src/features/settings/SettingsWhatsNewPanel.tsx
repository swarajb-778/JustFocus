"use client";

import { Sparkles } from "lucide-react";

interface ReleaseNoteEntry {
  version: string;
  date: string;
  badge?: string;
  headline: string;
  highlights: readonly string[];
}

const RELEASE_NOTES: readonly ReleaseNoteEntry[] = [
  {
    version: "v2.6",
    date: "December 2026",
    badge: "Latest",
    headline: "Clear Mode 2.0, Soundscape Mixes & Pinned Tasks",
    highlights: [
      "Clear Mode 2.0 fades non-essential UI automatically after 3 seconds of inactivity while your Focus timer runs (press C anytime).",
      "Soundscape Mixes: save, load, rename, and update up to 12 custom multi-layer ambient mixes.",
      "Pin your Task List permanently beside the Focus timer on wide screens, and organize future work in the collapsible Later section.",
      "Refreshed Sounds & Music drawer with sliding pill tabs, category filters, and curated radio embeds.",
      "Inline Home display-name prompt, Today's Focus Total banner on completion, and redesigned Emoji Picker.",
    ],
  },
  {
    version: "v2.5.4",
    date: "November 2026",
    headline: "Global Keyboard Shortcuts & Task Editor Flow",
    highlights: [
      "15 keyboard shortcuts including Space (Start/Pause), R (Reset), S (Skip break), P (PiP), C (Clear mode), H/F/A (Modes), T/N/M (Panels), and ? (Reference).",
      "Automatic shortcut suppression inside text inputs, Notepad, and open dialogs.",
      "Fast task keyboard editing with Enter, Tab (nest subtask), and Shift+Tab (promote).",
    ],
  },
  {
    version: "v2.5.1",
    date: "November 2026",
    headline: "Virtual Guided Tour & Getting Started Checklist",
    highlights: [
      "5-step interactive spotlight tour walking through mode switching, tasks, soundscapes, themes, and your first focus block.",
      "7-item auto-checking Getting Started checklist that tracks your progress automatically.",
      "Safari & iPadOS Video Picture-in-Picture fallback alongside Chromium Document PiP.",
    ],
  },
  {
    version: "v2.5",
    date: "October 2026",
    headline: "Shared Timer Rooms, Share Your Setup & Sessions",
    highlights: [
      "Focus together in live Shared Timer Rooms (/r/:id) with real-time timer sync, participant presence, sound preview, and private tasks/stats.",
      "Share Your Setup (/p/:id) lets you snapshot themes, timer, clock, sounds, music, and quotes into a non-destructive preview link.",
      "Grouped Focus Sessions with automatic 20-minute idle wrap-up, Post-Session Review modal, streak milestones, and session ratings.",
    ],
  },
  {
    version: "v2.4.2",
    date: "September 2026",
    headline: "Visual Timer Styles, Story Tallies & Task ETA Mode",
    highlights: [
      "6 timer visual styles (Default, Flip Clock, Progress Bar, Gauge, Dot Matrix, Pie) + 9 Flip Clock themes.",
      "12 curated Clock & Timer fonts across Small, Regular, and Huge scales.",
      "24 session tallies including 15 evolving story tallies and Task ETA Mode with inter-task breaks.",
    ],
  },
  {
    version: "v2.4",
    date: "August 2026",
    headline: "96 Curated Themes, Focus Score & Focus Calendar",
    highlights: [
      "96 themes across 7 categories (including WebGL simplex noise shaders and animated scenes), custom image uploads, YouTube backgrounds, and Theme Randomizer.",
      "43 synthesized ambient soundscapes (including White/Pink/Brown Noise and Binaural Beats) — layer up to 5 simultaneously.",
      "Full Focus Stats analytics with Focus Score, GitHub-style Focus Calendar, Focus Trend chart, and Rich-Text Notepad.",
    ],
  },
] as const;

export function SettingsWhatsNewPanel() {
  return (
    <div
      data-testid="settings-whats-new-panel"
      className="space-y-5 text-left text-[var(--jf-fg)]"
    >
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          What&apos;s New
        </h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Every feature from v2.4 through v2.6 — unlocked and ready to use.
        </p>
      </header>

      <div className="space-y-4">
        {RELEASE_NOTES.map((release) => (
          <article
            key={release.version}
            className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#7432ff]/22 px-2.5 py-0.5 text-xs font-bold text-[#c4b5fd]">
                  <Sparkles className="size-3" aria-hidden="true" />
                  {release.version}
                </span>
                {release.badge && (
                  <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                    {release.badge}
                  </span>
                )}
              </div>
              <span className="text-xs text-[var(--jf-fg-subtle)]">
                {release.date}
              </span>
            </div>

            <h3 className="mt-3 text-sm font-semibold text-white">
              {release.headline}
            </h3>

            <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[var(--jf-fg-muted)]">
              {release.highlights.map((line) => (
                <li key={line} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#a78bfa]" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
