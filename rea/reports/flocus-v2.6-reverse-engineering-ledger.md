# REA Reverse Engineering Ledger — `https://app.flocus.com` (v2.6)

> **Target:** `https://app.flocus.com/` (Observed `APP_VERSION`: `2.6`, Early December 2026)  
> **Toolchain:** `rea@6.5.0` (Skill v42, 207 MCP tools, 153 CLI commands) on Node `v26.3.1`  
> **Policy:** Evidence-first discipline — direct observations, static bundle facts, inferences, and residual unknowns are strictly separated.

---

## 1. Environment & Repository Initialization Record

| Component | Status | Path / Details |
| :--- | :--- | :--- |
| Global REA CLI | Installed (`6.5.0`) | `/Users/swarajbangar/.nvm/versions/node/v26.3.1/bin/rea` |
| Global Antigravity MCP Config | Aligned & Verified (`healthy: true`, live `binary_session` OK) | `~/.gemini/config/mcp_config.json` (with `env.PATH` pointing to Node `v26.3.1`) |
| Global Antigravity REA Skill | Installed (`v42`, 207 tools) | `~/.gemini/config/skills/reverse-engineer-anything/` |
| Repo-Local REA Skill | Initialized & Tracked | `.agents/skills/reverse-engineer-anything/` |
| Repo-Local MCP Mirror | Initialized | `.mcp.json` |
| Repo Engineering Guidelines | Initialized | `AGENTS.md` |
| Evidence Workspace | Initialized | `rea/{captures,scripts,evidence,reports}/` |

---

## 2. REA Evidence Registry (Provenance Chain)

| Evidence ID | Operation | Scope / Subject | Key Digest / Artifact |
| :--- | :--- | :--- | :--- |
| `ev_e44e4ebf69e5ee2d8acbe00e23b519009735d53677274c7186ba177f437ed86b` | `capture_browser_scenario` | Initial load (`1440×900`, headless Chrome) — 560 events, DOM (434 KB), a11y tree, storage keys, initial screenshot | `rea/captures/flocus-initial-evidence.json` |
| `ev_4f88a5267d86dc44e0462cc3afda515ba7303472a66b1e57322bf67a5d486cb2` | `inspect_web_page` | Passive CDP capture (`include_script_sources`, `include_storage_keys`, `include_accessibility_text`, `include_json_body_shapes`) | `rea/captures/flocus-passive-page.json` (`sha256: 80589e47073d4570c720d2beda4d0e04f69b49bd72437677e082332d58393a98`) |
| `ev_c1c5eef9fc13ac4554809cda2376445aaff9ff6b44ef5c99c123edba478f66c3` | `analyze_web_bundle` | Live bundle analysis + source-map probe (`source_map_url: null` on all 3 first-party bundles) | `rea/evidence/flocus-web-bundle.json` |
| `ev_bc181e93e74e297b2df3147597caacc61b6539f98d32c21aaedcb65c68563cd8` | `export_web_scripts` | Exported verified first-party scripts: `main.a792dc85.js` (924,103 B, `sha256: 233b9e04...`), `vendors.d14db41d.js` (122,335 B, `sha256: fb19d310...`), `runtime.5f231837.js` (4,044 B, `sha256: e665909f...`) | `rea/scripts/flocus-exported/manifest.json` |
| `ev_86117857417f18763b39ebc3ea218d2a7e415082a802e374e07b5cf26403bcfc` | `analyze_javascript_application` | Static AST & JS Application Graph (166,483 AST nodes, 407 graph nodes, 672 edges, 361 JS modules, 31 storage nodes, 2 workers, 0 parse failures) | `rea/evidence/flocus-js-graph.json` (`root_artifact_sha256: 1985bf8bdb28190b7bbb3bdbf413fe19aea6df783e0c20279af3fdb27343f3d5`) |
| `ev_f9cf775d1d3793b738e349567e6b93f83890944a7e4a902445370da17873792e` | `capture_browser_scenario` | 36-step interactive UI walkthrough (all 36 steps succeeded; 15 HD screenshots captured across Home, Focus, View Menu, Tasks, Sounds, Mixes, Playlists, Notepad, Ambient, Settings Themes/Timer/Clock/Tasks/Stats/Rooms/Share) | `rea/captures/screens/*.png` |

---

## 3. Direct Observations — Complete Flocus v2.6 Architecture

### 3.1 Frontend Runtime & Architecture
- **Bundler:** Webpack (`webpackChunkflocus_dash_ext`, shared architecture between web app and Chrome extension), 301 modules in `main.a792dc85.js` + 3 lazy async chunks (`58`, `552`, `686`) + `main.7859ceee.css` + dedicated `time-worker.js` Web Worker.
- **UI Architecture:** 14 Vanilla Custom Elements (`customElements.define`):
  `settings-panel`, `pomodoro-timer`, `onboarding-flow`, `flocus-clock`, `text-quote`, `daily-streaks`, `flocus-listitem`, `flocus-listgroup`, `flocus-priorities`, `plus-badge`, `flocus-notepad`, `flocus-sounds`, `flocus-timedisplay`, `contributions-calendar`.
- **Event Bus (31 Custom Events):** `FlocusAccountsReady`, `FlocusChangeDashboard`, `FlocusClearModeChanged`, `FlocusDashboardReady`, `FlocusLoggedIn`, `FlocusLoggingOut`, `FlocusLoginError`, `FlocusNameChange`, `FlocusPresetCleared`, `FlocusPresetSaved`, `FlocusRegistered`, `FlocusRegistrationError`, `FlocusResetError`, `FlocusResetSent`, `FlocusRoomLeft`, `FlocusSessionChanged`, `FlocusSessionEnded`, `FlocusSettingsDownloadFailed`, `FlocusSettingsDownloaded`, `FlocusSoundsToggled`, `FlocusTaskCompleted`, `FlocusTaskSyncChanged`, `LogUserIn`, `LogUserOut`, `SoundMixesChanged`, `WidgetSettingsChanged`, `heartbeat`, `statsDataReady`, `statsDbReady`, `streakDataReady`, `timerDone`.
- **Key Libraries Observed:** Bootstrap 5 (offcanvas/modals/toasts/tabs), Popper.js, Howler.js (looping ambient audio), Quill (Notepad rich-text editor), Chart.js (Focus Trend), `emoji-picker-element`, ULID (task & stat IDs), WebGL GLSL Simplex Noise (`ashima/webgl-noise`, `stegu/webgl-noise`, `jamieowen/glsl-blend`).
- **Browser APIs Used:** Dedicated Web Worker (`time-worker.js`), IndexedDB (`FlocusSessions` + Stats DB), Web Locks API (`navigator.locks.request("flocus-heartbeat-claim")`), Screen Wake Lock API (`navigator.wakeLock.request("screen")`), Document Picture-in-Picture (`window.documentPictureInPicture`), Safari Video PiP fallback (`canvas.captureStream()` + `webkitSetPresentationMode("picture-in-picture")`), Web Notifications API, Fullscreen API, History API (`/`, `/focus`, `/ambient`, `/p/:id`, `/r/:id`).

### 3.2 Complete Feature Inventory (Including Recent v2.4 → v2.6 Releases)

#### New in v2.6 (Early December 2026)
1. **Clear Mode 2.0 (Free, ON by default):** Class `qa`. Checks every 500ms; activates `document.body.dataset.clear = "on"` after **3,000 ms** of inactivity (`pointermove`, `pointerdown`, `keydown`, `wheel`, `touchstart`) ONLY while `enabled && mode === "focus" && isClockRunning` and no blocking overlay (PiP, View menu, unpinned Tasks, Notepad, Sounds, Settings/Modal) is open. Pinned Tasks stay visible during Clear Mode. Accessible from the new **View button** below timer + `C` shortcut + `Settings → Extras`. First-time hint toast (`flocus-clear-hint`, 7s).
2. **Soundscape Mixes:** Save active layered sounds + individual volumes (`{ id, name, sounds: [{ id, volume }] }`) from the `Mixes` popover in Sounds header. Play, rename, delete, or detect edits (`current` / `edited` / `cleared`) to update in-place or save as new. Limits in Flocus: Free = 1 mix, Plus = 12 mixes.
3. **Pin Your Task List:** Pin toggle in Tasks header (`pinTasks`) keeps the Tasks drawer permanently open alongside the timer on wide screens; Focus hero shifts right cleanly so nothing overlaps.
4. **Later Section (Tasks):** Collapsible `Later` accordion bar (`tasks-later-bar`, persisted open state) at bottom of task list. Tasks with `later: true` are excluded from active focus priority, uncompleted count badge, and total ETA calculation. Supports menu toggle (`Move to Later`) and drag-across-bar between Today and Later.
5. **Tidier Tasks & Unified Bottom-Left Dock:** Dedicated `Settings → Tasks` pane (Display, Breaks, Sync status with relative timestamp + `Sync now` + tab-focus refresh, Clear All confirmation showing exact count). Tasks, Sounds/Music, and Notepad all launch from unified bottom-left dock buttons.
6. **Refreshed Sounds & Music Panel:** Sliding pill tabs (`Sounds`, `My Music`, `Playlist Library`), category filter (`All`, `Weather`, `Nature`, `Lifestyle`, `Interior`, `Focus`, `Niche`), `Load Spotify player` preview label ("Plays Lofi"), last-played favorite resume across Spotify/YouTube/Apple Music/SoundCloud/Amazon Music.
7. **Inline Home Name Prompt (`namePrompt`):** Clickable `"your name"` inline prompt inside Home greeting when `dashboardName` is unset.
8. **Today's Focus Total on Timer Completion + Redesigned Emoji Picker:** Random initial emoji for new tasks + `Random` and `Remove` footer actions in emoji picker.

#### New in v2.5 – v2.5.4 (Oct – Dec 2026)
9. **Keyboard Shortcuts + `?` Reference:** `Space` (Start/Pause), `R` (Reset), `S` (Skip break), `P` (PiP), `C` (Clear mode), `H`/`F`/`A` (Home/Focus/Ambient), `T`/`N`/`M` (Tasks/Notepad/Sounds+Music), `?` (Shortcuts), `Esc` (Close). Task editor shortcuts: `Enter` (new task below; on empty subtask promotes to regular task), `Tab` (nest subtask), `Shift+Tab` (promote subtask). Auto-paused inside text inputs.
10. **Virtual Guided Tour (5 Steps) & Getting Started Checklist (7 Auto-Checking Items):** Spotlight dim tour (`Switch modes`, `Plan with tasks`, `Set the mood`, `Customize your workspace`, `Start your first focus block`) + checklist (`focusMode`, `task`, `timer`, `complete`, `sound`, `theme`, `ambient`).
11. **Safari & iPadOS Picture-in-Picture (`videoPip`):** Offscreen `<canvas>` rendered at timer tick → `canvas.captureStream()` → `<video>` → `webkitSetPresentationMode("picture-in-picture")`, complementing Chromium's live DOM `documentPictureInPicture.requestWindow({ width: 400, height: 250 })`.
12. **Sessions & Post-Session Review (`FlocusSessions` IndexedDB):** Groups sequential focus/break blocks into one Session. Ends manually via `End Session` button or automatically after **20 minutes (`1,200,000 ms`)** idle. Displays Post-Session Review modal (`#sessionReviewModal`) with total minutes focused, timers completed, tasks checked off, streak milestones (`[3, 7, 14, 30, 50, 100]`), and session rating.
13. **Shared Timer Rooms ("Focus together" Beta):** Host creates room (`POST /api/rooms`) with room name, timer mode, and setup options; drives timer state (`POST /api/rooms/:id/state` — `start`, `pause`, `resume`, `skip`, `reset`); guests join via link (free), see `room-join-card` with live participant count (`POST /api/rooms/:id/presence`) & sound preview, and synchronize via top `room-banner` with `Mute sounds` and `Leave room`. Private data (tasks, notes, stats, account) is never shared.
14. **Share Your Setup Presets (`/p/:id`):** Shareable snapshot of selected setting groups (`theme`, `timer`, `clock`, `sounds`, `music`, `quotes`) with `POST/GET/PUT/DELETE /api/presets/:id`. Non-destructive preview/override via `Flocus.preset.effectiveSettings(...)` without wiping visitor's own saved settings.

#### Core Platform Features (v1.0 – v2.4.2)
15. **3 Dashboard Modes + Independent Per-Mode Themes:** `Home` (Clock + Greeting + Inline Name + Quote), `Focus` (Active Task + Timer + Controls + Tally + Quote + Streak), `Ambient` (Full-bleed scene + Compact Top-Right Mini Timer).
16. **96 Curated Themes + Custom Uploads + YouTube Videos:** 7 categories (`Gradients & Colors`: 24, `Abstract`: 12, `Scenic`: 24, `Nature`: 7, `Urban`: 7, `Interior`: 15, `Animated`: 7 [4 WebGL GLSL Noise Gradients + 3 Looping Videos]), custom image upload (JPG/PNG/WEBP/HEIC, max 5 MB, min 800px), up to 5 YouTube Video backgrounds, Theme Randomizer by category, "Apply to all modes", and "Disable animated themes" performance toggle.
17. **5 Timer Modes + Task ETA Mode:** `Pomodoro`, `Countdown`, `Stopwatch (Count-Up)`, `Animedoro` (Focus + "Watch" long break), `52/17` (`fiftytwo`), plus `Task ETA Mode` (drives duration from active task/subtask ETA with optional 5/10/15/20m inter-task breaks & auto-break). Partial timer credit recorded even on early reset/tab close.
18. **6 Visual Timer Styles + 9 Flip Themes + 12 Clock/Timer Fonts + 3 Sizes:** Styles: `Default`, `Flip Clock`, `Progress Bar`, `Gauge`, `Dot Matrix`, `Pie` (with `Show timer numbers` & `Show timer progress bar`). Flip Themes: `black`, `white`, `sakura`, `sky`, `matcha`, `lofi`, `peach`, `honey`, `cream`. Fonts: `Default`, `Default Thin`, `Soft`, `Bubble`, `Minimal Light`, `Minimal`, `Serif`, `Serif Condensed`, `Sporty`, `Heavy Wide`, `Digital`, `Handwritten`. Sizes: `Small` (1×), `Regular`, `Huge` (up to 2.5×).
19. **12 Timer Alert Sounds + Volume + Browser Notifications + Confetti + 24 Session Tallies:** 12 Alerts (`Sparkle`, `Train Arrival`, `Commuter Jingle`, `Game Show`, `Airport`, `Soft`, `Chime`, `Piano`, `Success`, `Level Up`, `Applause`, `No Alert`). 9 Static Tallies + 15 Dynamic Evolving Story Tallies (`Growing Tree`, `Flower Bloom`, `Study Grind`, `Going To Space`, `NYC Vacation`, `Tokyo Vacation`, `Beach Vacation`, `Mountain Climb`, `Self Care Evening`, `Meal Prep`, `Rain to Rainbow`, `STEM`, `Medical`, `Law`, `Art`).
20. **43 Layered Ambient Soundscapes (Max 5 Simultaneous) + 8 Music Radios + 5 Custom Embed Providers:** Individual volume sliders, global Play/Pause & Clear, 5 Free + 38 Plus (incl. White/Pink/Brown Noise & Gamma/Beta/Alpha/Theta/Delta Binaural Beats); 8 Spotify curated playlists + custom embed URLs for Spotify, YouTube, Apple Music, SoundCloud, Amazon Music (up to 5 Favorites).
21. **Focus Priorities (Tasks & Subtasks):** ULID-keyed tasks, max 40-char title, emoji picker, color tags, ETA selector (`5m`, `10m`, `30m`, `45m`, `1h`, `2h`, `3h`, `4h`), subtasks with parent progress (`0/2`) and auto-summed ETA, drag-and-drop reorder, duplicate/delete/later `⋯` menu, progress bar, total remaining time + estimated finish time, confetti on all-done.
22. **Rich-Text Notepad:** Quill toolbar (`B/I/U/S`, `H1/H2`, blockquote, ordered/bullet/checklist, indent `-/+`, clear formatting), live word & character counts, Clear Notepad button.
23. **Focus Stats, Focus Score & Focus Calendar:** 7 timeframes (`Today`, `Week`, `Month`, `3 Months`, `6 Months`, `1 Year`, `All Time`), 6 metric cards (`Current Streak`, `Focus Time`, `Focus Score`, `Tasks Completed`, `Timers`, `Break Time`), GitHub-style `Focus Calendar` (`Hours | Timers`, `6 months | 1 year`), `Focus Trend` chart. Exact Focus Score formula:
    - `base = min(10 * sessions, 40) + min(5 * tasks, 25) + (sessions > 3 ? 10 : 0) + (streak > 2 ? 5 : 0) + (0.15 < breakRatio < 0.35 ? 5 : 0)`
    - `score = min(round((base / 90) * 100 * streakMultiplier), 100)` where `streakMultiplier` is `1.20` (>179d), `1.15` (>89d), `1.10` (>29d), `1.05` (>6d), else `1.0`.
24. **Quotes, Clock, Extras, Accounts & Cloud Sync:** 5 quote categories (`All`, `Motivational`, `Inspirational`, `Self Care`, `Gratitude`), Home/Focus visibility toggles, 12h/24h clock + seconds + dynamic/static/hidden greetings, Screen Wake Lock, Default Settings Shortcut tab, viewport auto-scaling (`--scale-factor`), Google Sign-In + Email/Password Auth, multi-tab heartbeat (`flocus-heartbeat-claim`), and 22 backend REST endpoints under `https://accounts.flocus.com/api/`.

---

## 4. Residual Unknowns & Bounded Limitations

1. **Unauthenticated Backend Response Payloads:** Static analysis recovered all 22 REST routes and client request shapes, but live authenticated responses from `accounts.flocus.com/api/*` (sync conflict resolution rules, exact JSON response fields for `/stats/calendar`, `/rooms/:id` polling payload, and `/tasks` server timestamps) were not observed because no Flocus user credentials were supplied.
2. **Lazy Async Webpack Chunks (`58`, `552`, `686`):** Observed as unresolved chunk references in the initial passive load (`ev_86117857...`). Likely house lazily loaded heavy dependencies (e.g., Chart.js, Quill, emoji-picker-element, confetti).
3. **Server-Side Room Presence TTL & Rate Limits:** Client handles HTTP `429` with a 32-second backoff (`Date.now() + 32e3`) and local stub prunes presence after 60s (`6e4`); exact production server TTL/WebSocket vs polling cadence is server-side.
4. **Proprietary Media Licensing:** Flocus's raster theme wallpapers, custom alert `.mp3`s, and ambient `.mp3` loops are proprietary third-party/Flocus assets. Our clean-room reconstruction must synthesize procedural audio/shaders and supply licensed/royalty-free media rather than redistributing Flocus's copyrighted media files.
