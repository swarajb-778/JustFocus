# JustFocus

A calm, customizable, local-first & cloud-capable focus dashboard and Pomodoro workspace — clean-room engineered with **Next.js 15 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Web Audio**, **WebGL2**, and optional **Supabase** sync. All productivity, audio, theme, analytics, and multiplayer room features are unlocked out of the box.

---

## Features

### Dashboard Modes & 4-Layer Theme Engine
- **3 Dashboard Modes:** **Home** (live clock, warm time-of-day greetings with inline `"your name"` prompt, and motivational quotes), **Focus** (active priority task, timer stage, session tallies, streak badge, and pinned tasks), and **Ambient** (full-bleed calming backdrop with a compact frosted top-right mini timer).
- **96 Curated Themes + Custom Uploads + YouTube Videos:** 7 categories (`Gradients & Colors`, `Abstract`, `Scenic`, `Nature`, `Urban`, `Interior`, `Animated`), including **4 real-time WebGL2 3D Simplex Noise shader gradients** (`Lava Lamp`, `JustFocus Violet`, `Pastel Lofi`, `Sakura`) and **3 animated 2D Canvas ambient worlds** (`Rainy Lofi Cafe`, `Flickering Fireplace`, `Snowy Winter Cabin`), plus offline-capable custom image uploads (IndexedDB, up to 5 MB) and up to 5 YouTube video backgrounds.
- **Independent Per-Mode Themes & Theme Randomizer:** Separate themes for Home, Focus, and Ambient, one-click `"Apply to all modes"`, light-theme adaptive typography (`Minimalist White`, `Pastel Lofi`), and performance/reduced-motion controls.

### Focus Timer, Visual Styles, PiP & Clear Mode 2.0
- **6 Timer Modes:** **Pomodoro** (4-cycle with short/long breaks), **Countdown**, **Stopwatch (Count-Up)** with laps, **Animedoro** (Focus + Watch), **52/17**, and **Task ETA Mode** (auto-synced to your top task/subtask duration with optional inter-task breaks).
- **Drift-Free Wall-Clock Engine:** Dedicated Web Worker (`time-worker.ts`) using `Date.now()` wall-clock deltas, live browser tab title updates (`⚡ 24:59 · Focus`), Web Locks multi-tab leader heartbeat (`justfocus-heartbeat-claim`), and automatic **Partial Timer Credit** saved every 30s and on early reset/tab unload.
- **6 Visual Timer Styles & 12 Fonts:** `Default`, `Flip Clock` (9 color palettes), `Progress Bar`, `Gauge`, `Dot Matrix`, and `Pie`, paired with 12 Google Fonts, 3 size scales (`Small`, `Regular`, `Huge`), 12 synthesized Web Audio alert chimes, confetti celebrations, and 24 Session Tallies (9 static + 15 evolving 4-stage story tallies).
- **Clear Mode 2.0:** Automatically fades dashboard chrome after 3 seconds of inactivity while a Focus timer runs (keeping the timer and pinned Tasks visible); press `C` or open the View popover to toggle.
- **Dual Picture-in-Picture:** Chromium interactive Document Picture-in-Picture (`400×250` live React window) plus Safari/Firefox canvas-to-video PiP fallback (`P`).
- **Sessions & Post-Session Review:** Groups sequential focus and break blocks into sessions (manual end or 20-minute idle auto-end) with a recap modal, streak milestones (`3, 7, 14, 30, 50, 100` days), and 1–5 session rating.

### Ambient Soundscapes & Music Player
- **43 Synthesized Web Audio Soundscapes:** Layer up to 5 simultaneous procedural soundscapes (Weather, Nature, Lifestyle, Interior, Focus noise colors, and stereo Binaural Beats — Gamma 40 Hz, Beta 18 Hz, Alpha 10 Hz, Theta 6 Hz, Delta 2 Hz) with per-sound volume sliders and zero external MP3 dependencies.
- **Soundscape Mixes:** Save, play, update in-place, rename, or delete up to 12 custom sound mixes.
- **Music Player:** 8 curated lo-fi/study stations plus custom embeds & up to 5 favorites across **Spotify**, **YouTube**, **Apple Music**, **SoundCloud**, and **Amazon Music**, with last-favorite auto-resume.

### Focus Priorities (Tasks), Rich-Text Notepad & Stats
- **Tasks & Subtasks:** ULID-keyed tasks with emojis, color tags, ETA presets (`5m`–`4h`), nested subtasks with parent progress (`0/2`) and auto-summed ETA, drag-and-drop reordering (`@dnd-kit`), collapsible **Later** section, Focus-mode **Pin** rail, and keyboard task editing (`Enter`, `Tab`, `Shift+Tab`).
- **Rich-Text Notepad:** TipTap v3 editor with full formatting toolbar (`B/I/U/S`, `H1/H2`, blockquote, ordered/bullet/checklist, indent `-/+`, clear formatting), live word & character counts, and debounced persistence.
- **Focus Stats, Focus Score & Activity Calendar:** 7 timeframes (`Today` through `All Time`), 6 KPI cards, 0–100 Focus Score with streak multipliers, GitHub-style purple Focus Calendar (`Hours | Timers`, `6 months | 1 year`), and interactive Recharts Focus Trend graph.

### Collaboration, Sharing & Accessibility
- **Shared Timer Rooms (`/r/:id`):** Host synchronized group focus rooms and invite guests via link. Supports Supabase Realtime Broadcast + Presence when configured, and automatic 3-second polling + `BroadcastChannel` sync locally.
- **Share Your Setup (`/p/:id`):** Share selected setting groups (`Theme`, `Timer`, `Clock`, `Sounds`, `Music`, `Quotes`) as non-destructive preview links without ever overwriting visitors' saved settings or exposing private tasks/notes/stats.
- **Keyboard Shortcuts & Guided Walkthrough:** Full shortcut set (`Space`, `R`, `S`, `P`, `C`, `H`/`F`/`A`, `T`/`N`/`M`, `?`, `Esc`), 5-step interactive spotlight tour, and 7-item auto-checking Getting Started checklist.

---

## Local Development (Offline / Local-First)

JustFocus runs **100% locally with zero API keys required** using `localStorage`, IndexedDB (`JustFocusDB`), and process-scoped in-memory fallbacks for `/api/presets` and `/api/rooms`.

```bash
# 1. Install dependencies (Node 20+ / 22+ / 26+)
npm install

# 2. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Scripts

```bash
npm run dev        # Start Next.js 15 dev server
npm run typecheck  # Run strict TypeScript check (tsc --noEmit)
npm test           # Run full Vitest unit & integration test suite
npm run build      # Create optimized production build
npm run start      # Serve production build
```

---

## Optional Cloud Sync & Persistence (Supabase)

To enable Google/Email authentication, cross-device settings/tasks/stats sync, persistent `/p/:id` share links, and Supabase Realtime Broadcast + Presence for `/r/:id` Shared Rooms:

1. Create a [Supabase](https://supabase.com/) project.
2. Run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor to create all Row-Level Security (RLS) tables (`profiles`, `user_settings`, `tasks`, `focus_stats`, `focus_sessions`, `streaks`, `active_timers`, `presets`, `rooms`) and triggers.
3. Copy `.env.example` to `.env.local` and fill in your project credentials:

```bash
cp .env.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

   `SUPABASE_SERVICE_ROLE_KEY` is required for rooms and share links: they are only readable by link through the server, and it signs the token that lets the creator edit or close them.

4. In Supabase → Authentication → URL Configuration, set the Site URL to your deployed origin and add `https://<your-domain>/auth/callback` (and `http://localhost:3000/auth/callback`) to the redirect allow list.
5. Restart `npm run dev`. When Supabase variables are absent, JustFocus gracefully degrades all clients to `null` and operates seamlessly offline.

### How sync works

While signed in, settings, tasks, notes, focus stats, sessions and uploaded wallpapers sync two ways: on sign-in, about two seconds after a change, when the app regains focus or connectivity, and once a minute while visible. Changes are merged per field against the last synced state, so two devices don't overwrite each other. Streaks are computed from the synced stats. Google and email sign-in with the same address open the same account; Google users can add a password under Settings → Account. The code lives in `src/features/sync`.

The running timer is shared as well: all devices of an account show one timer and can start, pause or end it. Each button writes the timer to `active_timers` at once, and Supabase Realtime tells the other devices, which then count down by themselves. Whatever somebody pressed last wins. A device that slept asks the cloud before it rings or counts the time in between, and since a block has the same ID everywhere, its focus time counts once. Signed-out visitors, and projects without that table, keep a separate timer per device.

---

## Architecture Overview

```text
src/
├── app/                   # Next.js 15 App Router pages (/, /focus, /ambient, /p/[id], /r/[id]) & /api/* routes
├── components/shell/      # DashboardShell & useJustFocusWiring cross-store integration hub
├── data/                  # Clean-room catalogs (96 themes, 43 sounds, 12 alerts, 8 radios, 24 tallies, 12 fonts, 84 quotes)
├── db/                    # Native IndexedDB wrapper (sessions, stats, customThemes) w/ in-memory fallback
├── features/              # 12 modular feature domains (themes, timer, clear-mode, pip, sessions, tasks, notepad, sounds, music, stats, clock, quotes, rooms, share, shortcuts, tour, onboarding, settings)
├── hooks/                 # Viewport --scale-factor, Screen Wake Lock, Web Locks multi-tab heartbeat
├── lib/                   # Graceful Supabase clients & Safari dialog[closedby="any"] polyfill
├── store/                 # Zustand stores (useSettingsStore w/ non-destructive presetOverlay, useAppStore)
├── styles/                # Dark-glass & adaptive light-theme design tokens
├── types/                 # Shared TypeScript contracts
└── workers/               # Dedicated wall-clock Web Worker (time-worker.ts)
```
