"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  CheckSquare,
  Home,
  Maximize2,
  Minimize2,
  Music,
  NotebookPen,
  Settings,
  Target,
  Trees,
  X,
} from "lucide-react";
import type { DashboardMode, DrawerId } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { useEffectiveSettings } from "@/store/useSettingsStore";
import { installDialogLightDismissFallback } from "@/lib/polyfills";
import { useViewportScale } from "@/hooks/useViewportScale";
import { PINNED_TASKS_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useTabHeartbeat } from "@/hooks/useTabHeartbeat";
import { BackgroundRenderer } from "@/features/themes";
import {
  AmbientMiniTimer,
  FocusTimerHero,
  TimerCompletionToast,
  TimerRuntime,
  useTimerPersistence,
  useTimerStore,
} from "@/features/timer";
import { ClearModeHint, useClearMode } from "@/features/clear-mode";
import { usePictureInPicture } from "@/features/pip";
import { SessionReviewModal, useSessionManager } from "@/features/sessions";
import { getRemainingTaskCount, useTasksStore } from "@/features/tasks";
import { useSoundscapeStore } from "@/features/sounds";
import { useMusicStore } from "@/features/music";
import { StreakBadge, useStatsSync } from "@/features/stats";
import { HomeClockHero } from "@/features/clock";
import { QuoteDisplay } from "@/features/quotes";
import { RoomBanner, RoomJoinModal, useRoomManager } from "@/features/rooms";
import { PresetBanner, usePresetLoader } from "@/features/share";
import { ShortcutsModal, useGlobalShortcuts } from "@/features/shortcuts";
import { VirtualTourOverlay } from "@/features/tour";
import { OnboardingModal } from "@/features/onboarding";
import { useCloudSync } from "@/features/sync";
import { LazyPanel, SettingsPanel, usePanelPreload } from "./panels";
import { useJustFocusWiring } from "./useJustFocusWiring";

export const MODE_ROUTES: Record<DashboardMode, string> = {
  home: "/",
  focus: "/focus",
  ambient: "/ambient",
};

const MODE_LABELS: Record<DashboardMode, string> = {
  ambient: "Ambient",
  home: "Home",
  focus: "Focus",
};

/** Clicks in here belong to the open drawer: its content, its buttons, its popups. */
const DRAWER_CLICK_AREAS =
  '[data-slot="drawers"], [data-drawer-toggle], [data-slot="bottom-left-dock"], [data-testid="global-toast-stack"], [data-testid="virtual-tour-overlay"], dialog';

/** Right above the bottom bar, whose height the shell measures. */
const DRAWER_POSITION =
  "pointer-events-auto fixed bottom-[calc(var(--jf-bottom-bar-height,3.5rem)+1.5rem)] left-6 max-sm:left-[3vw]";

const MODE_CAPTION_DURATION_MS = 5000;

export interface DashboardShellSlots {
  background?: ReactNode;
  topBanner?: ReactNode;
  topBar?: ReactNode;
  hero?: ReactNode;
  bottomLeftDock?: ReactNode;
  bottomRightControls?: ReactNode;
  settingsDrawer?: ReactNode;
  overlays?: ReactNode;
}

export interface DashboardShellProps {
  initialMode?: DashboardMode;
  initialPresetId?: string | null;
  initialRoomId?: string | null;
  /** Backwards-compatible alias for `initialPresetId`. */
  presetId?: string | null;
  /** Backwards-compatible alias for `initialRoomId`. */
  roomId?: string | null;
  slots?: DashboardShellSlots;
}

function getModeFromPath(pathname: string): DashboardMode {
  if (pathname.startsWith("/focus")) return "focus";
  if (pathname.startsWith("/ambient")) return "ambient";
  return "home";
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Auto-dismissing global toast stack bound to `useAppStore.toasts`.
 */
function GlobalToastStack() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);
  const timersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const activeIds = new Set(toasts.map((t) => t.id));
    for (const [id, handle] of timersRef.current.entries()) {
      if (!activeIds.has(id)) {
        window.clearTimeout(handle);
        timersRef.current.delete(id);
      }
    }

    for (const toast of toasts) {
      if (timersRef.current.has(toast.id)) continue;
      const delay = toast.durationMs ?? 4000;
      const handle = window.setTimeout(() => {
        timersRef.current.delete(toast.id);
        dismissToast(toast.id);
      }, delay);
      timersRef.current.set(toast.id, handle);
    }
  }, [toasts, dismissToast]);

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const handle of map.values()) {
        window.clearTimeout(handle);
      }
      map.clear();
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      data-testid="global-toast-stack"
      data-clear-keep="true"
      className="pointer-events-none fixed right-5 top-5 z-[var(--jf-z-toast)] flex max-w-sm flex-col gap-2"
    >
      {toasts.map((toast) => {
        const toneBorder =
          toast.tone === "success"
            ? "border-emerald-400/35"
            : toast.tone === "warning"
              ? "border-amber-400/35"
              : toast.tone === "error"
                ? "border-rose-400/40"
                : "border-[var(--jf-border-hover)]";
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-center gap-2.5 rounded-xl border ${toneBorder} bg-[#111220]/94 px-3.5 py-2.5 text-xs font-medium text-white shadow-[var(--jf-shadow-popover)] backdrop-blur-xl`}
          >
            <span className="flex-1 leading-snug">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onSelect();
                  dismissToast(toast.id);
                }}
                className="rounded-md px-2 py-1 font-semibold text-[#c4b5fd] transition-colors hover:bg-white/10 hover:text-white"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(toast.id)}
              className="rounded-md p-0.5 text-white/55 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function DashboardShell({
  initialMode = "home",
  initialPresetId = null,
  initialRoomId = null,
  presetId = null,
  roomId = null,
  slots,
}: DashboardShellProps) {
  const resolvedPresetId = initialPresetId ?? presetId ?? null;
  const resolvedRoomId = initialRoomId ?? roomId ?? null;

  const bottomBarRef = useRef<HTMLElement | null>(null);
  const modeCaptionTimerRef = useRef<number | null>(null);

  const [mounted, setMounted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [modeCaption, setModeCaption] = useState<string | null>(null);

  // Core App & Settings State
  const dashboardMode = useAppStore((s) => s.dashboardMode);
  const activeDrawer = useAppStore((s) => s.activeDrawer);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const clearModeActive = useAppStore((s) => s.clearModeActive);
  const setDashboardMode = useAppStore((s) => s.setDashboardMode);
  const toggleDrawer = useAppStore((s) => s.toggleDrawer);
  const setActiveDrawer = useAppStore((s) => s.setActiveDrawer);
  const openSettings = useAppStore((s) => s.openSettings);
  const hydrateChecklist = useAppStore((s) => s.hydrateChecklist);

  const effectiveSettings = useEffectiveSettings();

  // Feature indicators for unified bottom-left dock
  const tasks = useTasksStore((s) => s.tasks);
  const remainingTaskCount = useMemo(
    () => getRemainingTaskCount(tasks),
    [tasks]
  );

  const isSoundPlaying = useSoundscapeStore((s) => s.isPlaying);
  const activeSoundCount = useSoundscapeStore((s) => s.activeSounds.length);
  const musicEmbedLoaded = useMusicStore(
    (s) => s.spotifyPlayerLoaded || Boolean(s.activeCustomEmbed)
  );

  const completionBanner = useTimerStore((s) => s.completionBanner);
  const dismissCompletionBanner = useTimerStore(
    (s) => s.dismissCompletionBanner
  );

  // Show fading 5s mode caption above switcher when switching modes
  const flashModeCaption = useCallback((mode: DashboardMode) => {
    setModeCaption(MODE_LABELS[mode]);
    if (modeCaptionTimerRef.current !== null) {
      window.clearTimeout(modeCaptionTimerRef.current);
    }
    modeCaptionTimerRef.current = window.setTimeout(() => {
      modeCaptionTimerRef.current = null;
      setModeCaption(null);
    }, MODE_CAPTION_DURATION_MS);
  }, []);

  const handleModeSwitch = useCallback(
    (nextMode: DashboardMode) => {
      const commitMode = () => {
        setDashboardMode(nextMode);
        flashModeCaption(nextMode);
        if (typeof window !== "undefined") {
          const currentPath = window.location.pathname;
          if (!currentPath.startsWith("/p/") && !currentPath.startsWith("/r/")) {
            const targetPath = MODE_ROUTES[nextMode];
            if (currentPath !== targetPath) {
              window.history.replaceState(
                { mode: nextMode },
                "",
                `${targetPath}${window.location.search}${window.location.hash}`
              );
            }
          }
        }
      };

      if (
        typeof document !== "undefined" &&
        !prefersReducedMotion() &&
        typeof document.startViewTransition === "function"
      ) {
        try {
          document.startViewTransition(commitMode);
          return;
        } catch {
          // Fall through to synchronous update
        }
      }

      commitMode();
    },
    [setDashboardMode, flashModeCaption]
  );

  // Mount-time initialization: route sync, Safari dialog[closedby="any"] polyfill, history listeners
  useEffect(() => {
    setMounted(true);
    setDashboardMode(initialMode);
    hydrateChecklist();

    const uninstallPolyfill = installDialogLightDismissFallback();

    const handlePopState = () => {
      const next = getModeFromPath(window.location.pathname);
      setDashboardMode(next);
    };

    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener("popstate", handlePopState);
    document.addEventListener("fullscreenchange", handleFullscreenChange);

    return () => {
      uninstallPolyfill();
      window.removeEventListener("popstate", handlePopState);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      if (modeCaptionTimerRef.current !== null) {
        window.clearTimeout(modeCaptionTimerRef.current);
      }
    };
  }, [initialMode, setDashboardMode, hydrateChecklist]);

  // Like every other popup, a drawer closes on a click or tap anywhere else.
  // Capture phase: the clicked element may be gone once React has handled it.
  useEffect(() => {
    if (!activeDrawer) return;
    const handlePointerDown = (event: PointerEvent) => {
      const isInside =
        event.target instanceof Element &&
        event.target.closest(DRAWER_CLICK_AREAS) !== null;
      if (!isInside) setActiveDrawer(null);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [activeDrawer, setActiveDrawer]);

  // The bottom bar wraps onto two rows when the window is narrow. A drawer at a
  // fixed height would then cover the very button that closes it.
  useEffect(() => {
    const bottomBar = bottomBarRef.current;
    if (!bottomBar) return;
    const measure = () =>
      document.body.style.setProperty(
        "--jf-bottom-bar-height",
        `${bottomBar.offsetHeight}px`
      );
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(bottomBar);
    return () => observer.disconnect();
  }, []);

  // Mirror shell state onto DOM attributes for Clear Mode & Clock Scale tokens
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.dataset.dashboardMode = dashboardMode;
    document.body.dataset.clear = clearModeActive ? "on" : "off";
    document.documentElement.style.setProperty(
      "--jf-clock-scale",
      String(effectiveSettings.clock.clockScale)
    );
  }, [dashboardMode, clearModeActive, effectiveSettings.clock.clockScale]);

  // Global Platform & Feature Runtime Hooks
  useViewportScale(bottomBarRef, [
    dashboardMode,
    effectiveSettings.clock.clockScale,
    effectiveSettings.pomodorotimer.pinTasks,
  ]);
  useWakeLock(effectiveSettings.extras.wakeLock);
  useTabHeartbeat();
  useTimerPersistence();
  usePanelPreload();
  useClearMode();
  useSessionManager();
  useCloudSync();
  useStatsSync(true);
  useRoomManager({ roomId: resolvedRoomId });
  const presetLoader = usePresetLoader(resolvedPresetId);
  const { togglePip } = usePictureInPicture();
  const { activeFocusTask } = useJustFocusWiring({ onTogglePip: togglePip });
  useGlobalShortcuts({
    onTogglePip: togglePip,
    onSwitchMode: handleModeSwitch,
  });

  const handleToggleFullscreen = useCallback(async () => {
    if (typeof document === "undefined") return;
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by user-agent policy
    }
  }, []);

  const handleOpenSettings = useCallback(() => {
    const defaultTab = effectiveSettings.extras.defaultTab;
    openSettings(defaultTab !== "none" ? defaultTab : undefined);
  }, [effectiveSettings.extras.defaultTab, openSettings]);

  const activeMode: DashboardMode = mounted ? dashboardMode : initialMode;

  const canPinTasks = useMediaQuery(PINNED_TASKS_QUERY, true);
  const pinTasksActive =
    mounted &&
    canPinTasks &&
    activeMode === "focus" &&
    effectiveSettings.pomodorotimer.pinTasks;

  const showTasksDrawer = activeDrawer === "tasks" || pinTasksActive;
  const showSoundsDrawer = activeDrawer === "sounds";
  const keepSoundsMounted = showSoundsDrawer || musicEmbedLoaded;
  const showNotepadDrawer = activeDrawer === "notepad";

  const showTaskCountBadge =
    mounted &&
    effectiveSettings.pomodorotimer.showTaskCount &&
    remainingTaskCount > 0;
  const hasActiveSounds = mounted && isSoundPlaying && activeSoundCount > 0;

  const modeItems: ReadonlyArray<{
    id: DashboardMode;
    label: string;
    icon: ReactNode;
  }> = [
    { id: "ambient", label: "Ambient", icon: <Trees className="size-4" aria-hidden="true" /> },
    { id: "home", label: "Home", icon: <Home className="size-4" aria-hidden="true" /> },
    { id: "focus", label: "Focus", icon: <Target className="size-4" aria-hidden="true" /> },
  ];

  const closeDrawer = useCallback(
    () => setActiveDrawer(null),
    [setActiveDrawer]
  );

  const handleDockClick = useCallback(
    (drawer: DrawerId) => {
      toggleDrawer(drawer);
    },
    [toggleDrawer]
  );

  return (
    <div
      className="relative flex min-h-dvh w-full flex-col overflow-hidden"
      data-dashboard-mode={activeMode}
      data-clear={clearModeActive ? "on" : "off"}
    >
      <TimerRuntime />

      {/* 1. 4-Layer Full-Bleed Background */}
      <div
        data-slot="background"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[var(--jf-z-background)]"
      >
        {slots?.background ?? <BackgroundRenderer modeOverride={activeMode} />}
      </div>

      {/* 2. Top Center Floating Banners (Shared Room & Shared Setup Preset) */}
      <div
        data-slot="top-banner"
        data-clear-keep="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[var(--jf-z-banner)] flex flex-col items-center gap-1 px-4"
      >
        {slots?.topBanner ?? (
          <div className="pointer-events-auto flex flex-col items-center gap-1">
            <RoomBanner />
            <PresetBanner
              onApply={presetLoader.applyToMySetup}
              onReturn={presetLoader.returnToMySetup}
            />
            {presetLoader.error && (
              <div
                role="alert"
                className="mt-3 rounded-full border border-rose-400/35 bg-[#111220]/94 px-4 py-1.5 text-xs font-medium text-rose-200 shadow-[var(--jf-shadow-card)] backdrop-blur-xl"
              >
                {presetLoader.error}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Top Bar: Wordmark (top-left) + QuoteDisplay (Home/Focus) or AmbientMiniTimer (Ambient) */}
      <header
        data-slot="top-bar"
        data-clear-fade=""
        className="relative z-[var(--jf-z-hud)] flex items-start justify-between gap-4 px-6 pt-5"
      >
        {slots?.topBar ?? (
          <>
            <button
              type="button"
              onClick={() => handleModeSwitch("home")}
              aria-label="JustFocus Home"
              className="group inline-flex shrink-0 items-center gap-2.5 rounded-xl px-1.5 py-1 text-left transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--jf-accent)]"
            >
              <img
                src="/logo.svg"
                alt=""
                width={32}
                height={32}
                aria-hidden="true"
                className="size-8 rounded-xl border border-white/15 object-cover shadow-lg shadow-black/40 transition-transform group-hover:scale-105"
              />
              <span
                className="text-lg font-bold tracking-tight"
                style={{
                  color: "var(--jf-stage-fg)",
                  textShadow: "var(--jf-stage-text-shadow)",
                }}
              >
                JustFocus
              </span>
            </button>

            <div className="flex min-w-0 items-start justify-end">
              {activeMode === "ambient" ? (
                <AmbientMiniTimer />
              ) : (
                <QuoteDisplay
                  placement={activeMode === "focus" ? "focus" : "home"}
                />
              )}
            </div>
          </>
        )}
      </header>

      {/* 4. Center Hero Stage (shifts smoothly right when Tasks is pinned in Focus mode).
             A container, because clocks limit their size to its width (`cqi`) */}
      <main
        data-slot="hero"
        className={`@container relative z-[var(--jf-z-stage)] flex flex-1 flex-col items-center justify-center px-6 py-8 transition-[padding] duration-300 ease-[var(--jf-ease-standard)] ${
          pinTasksActive ? "lg:pl-[380px]" : ""
        }`}
      >
        <div className="jf-stage-scalable flex w-full max-w-4xl flex-col items-center justify-center text-center">
          {/* Not on the server: it doesn't know the visitor's clock style, size and name */}
          {slots?.hero ?? (mounted && (
            <>
              {activeMode === "home" && <HomeClockHero />}
              {activeMode === "focus" && (
                <FocusTimerHero
                  activeTask={activeFocusTask}
                  onTogglePip={togglePip}
                  disableInternalClearModeHook
                />
              )}
              {activeMode === "ambient" && (
                <span className="sr-only">Ambient scene active</span>
              )}
            </>
          ))}
        </div>
      </main>

      {/* 5. Workspace Drawers Layer (sibling of fading footer so pinned Tasks stays crisp in Clear Mode) */}
      {!slots?.bottomLeftDock && (
        <div
          data-slot="drawers"
          className="pointer-events-none fixed inset-0 z-[var(--jf-z-drawer)]"
        >
          {showTasksDrawer && (
            <div
              data-clear-keep={pinTasksActive ? "true" : undefined}
              className={
                pinTasksActive
                  ? `${DRAWER_POSITION} lg:static`
                  : DRAWER_POSITION
              }
            >
              <LazyPanel id="tasks" />
            </div>
          )}

          {keepSoundsMounted && (
            <div
              hidden={!showSoundsDrawer}
              aria-hidden={!showSoundsDrawer || undefined}
              className={
                showSoundsDrawer
                  ? DRAWER_POSITION
                  : "hidden"
              }
            >
              <LazyPanel id="sounds" onClose={closeDrawer} />
            </div>
          )}

          {showNotepadDrawer && (
            <div className={DRAWER_POSITION}>
              <LazyPanel id="notepad" />
            </div>
          )}
        </div>
      )}

      {/* 6. Bottom HUD Bar (Unified Bottom-Left Dock + Bottom-Right Controls) */}
      <footer
        id="jf-bottom-bar"
        ref={bottomBarRef}
        data-clear-fade=""
        className="relative z-[var(--jf-z-hud)] flex flex-wrap items-end justify-between gap-4 px-6 pb-5"
      >
        {/* Bottom-Left Unified Dock */}
        <div
          data-slot="bottom-left-dock"
          className="flex flex-col items-start gap-3"
        >
          {slots?.bottomLeftDock ?? (
            <nav
              aria-label="Workspace tools"
              className="flex items-center gap-2"
            >
              {/* Tasks Button */}
              <button
                type="button"
                data-tour-target="tasks-button"
                data-testid="dock-tasks-btn"
                aria-label="Tasks"
                aria-pressed={activeDrawer === "tasks" || pinTasksActive}
                title="Tasks (T)"
                onClick={() => handleDockClick("tasks")}
                className={`jf-glass-pill relative px-3.5 py-2 text-xs font-medium ${
                  activeDrawer === "tasks" || pinTasksActive
                    ? "border-[var(--jf-accent)] bg-[var(--jf-accent)] text-white shadow-md shadow-[#7432ff]/30"
                    : ""
                }`}
              >
                <CheckSquare className="size-4" aria-hidden="true" />
                <span>Tasks</span>
                {showTaskCountBadge && (
                  <span
                    data-testid="dock-tasks-count"
                    className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums ${
                      activeDrawer === "tasks" || pinTasksActive
                        ? "bg-white/20 text-white"
                        : "bg-[var(--jf-accent)] text-white"
                    }`}
                  >
                    {remainingTaskCount}
                  </span>
                )}
              </button>

              {/* Sounds & Music Button */}
              <button
                type="button"
                data-tour-target="sounds-button"
                data-testid="dock-sounds-btn"
                aria-label="Sounds and music"
                aria-pressed={activeDrawer === "sounds"}
                title="Sounds & Music (M)"
                onClick={() => handleDockClick("sounds")}
                className={`jf-glass-pill relative px-3.5 py-2 text-xs font-medium ${
                  activeDrawer === "sounds"
                    ? "border-[var(--jf-accent)] bg-[var(--jf-accent)] text-white shadow-md shadow-[#7432ff]/30"
                    : ""
                }`}
              >
                <Music className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Sounds &amp; Music</span>
                <span className="sm:hidden">Sounds</span>
                {hasActiveSounds && (
                  <span
                    data-testid="dock-sounds-active-dot"
                    aria-label={`${activeSoundCount} ambient sounds playing`}
                    className="inline-flex items-center gap-1"
                  >
                    <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
                  </span>
                )}
              </button>

              {/* Notepad Button */}
              <button
                type="button"
                data-testid="dock-notepad-btn"
                aria-label="Notepad"
                aria-pressed={activeDrawer === "notepad"}
                title="Notepad (N)"
                onClick={() => handleDockClick("notepad")}
                className={`jf-glass-pill px-3.5 py-2 text-xs font-medium ${
                  activeDrawer === "notepad"
                    ? "border-[var(--jf-accent)] bg-[var(--jf-accent)] text-white shadow-md shadow-[#7432ff]/30"
                    : ""
                }`}
              >
                <NotebookPen className="size-4" aria-hidden="true" />
                <span>Notepad</span>
              </button>
            </nav>
          )}
        </div>

        {/* Bottom-Right Controls: StreakBadge + Mode Switcher + Settings + Fullscreen */}
        <div
          data-slot="bottom-right-controls"
          className="flex items-center gap-2"
        >
          {slots?.bottomRightControls ?? (
            <>
              <StreakBadge />

              {/* On narrow screens the bar has two rows, so the caption goes above the bar */}
              <div className="flex flex-col items-center lg:relative">
                {/* 5-second fading mode caption */}
                {modeCaption && (
                  <span
                    role="status"
                    aria-live="polite"
                    data-testid="mode-switcher-caption"
                    className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[var(--jf-stage-border)] bg-[var(--jf-bg-drawer)] px-2.5 py-0.5 text-[11px] font-medium text-white shadow-sm backdrop-blur-md transition-opacity duration-300"
                  >
                    {modeCaption}
                  </span>
                )}

                <div
                  role="tablist"
                  aria-label="Dashboard mode"
                  data-tour-target="mode-switcher"
                  className="jf-glass-pill gap-1 p-1"
                >
                  {modeItems.map((item) => {
                    const active = activeMode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-label={item.label}
                        title={`${item.label} (${item.label[0]})`}
                        onClick={() => handleModeSwitch(item.id)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-full transition-all duration-200 ${
                          active
                            ? "size-8 bg-[#7432ff] text-white shadow-md shadow-[#7432ff]/45 sm:size-auto sm:px-3 sm:py-1.5"
                            : "size-8 hover:bg-white/10 sm:size-auto sm:px-2.5 sm:py-1.5"
                        }`}
                      >
                        {item.icon}
                        <span className="hidden text-xs font-medium sm:inline">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                data-tour-target="settings-button"
                data-testid="open-settings-btn"
                aria-label="Open Settings"
                aria-expanded={settingsOpen}
                title="Settings"
                onClick={handleOpenSettings}
                className="jf-glass-pill size-9"
              >
                <Settings className="size-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="toggle-fullscreen-btn"
                aria-label={
                  isFullscreen ? "Exit fullscreen" : "Toggle fullscreen"
                }
                title={isFullscreen ? "Exit fullscreen" : "Toggle fullscreen"}
                onClick={() => void handleToggleFullscreen()}
                className="jf-glass-pill size-9"
              >
                {isFullscreen ? (
                  <Minimize2 className="size-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="size-4" aria-hidden="true" />
                )}
              </button>
            </>
          )}
        </div>
      </footer>

      {/* 7. Settings Offcanvas Drawer (all 13 tabs wired) */}
      <div data-slot="settings-drawer">
        {slots?.settingsDrawer ?? <SettingsPanel isOpen={settingsOpen} />}
      </div>

      {/* 8. Global Overlays & Dialogs */}
      <div data-slot="overlays">
        {slots?.overlays ?? (
          <>
            <OnboardingModal
              autoShow={!resolvedPresetId && !resolvedRoomId}
            />
            <VirtualTourOverlay />
            <ShortcutsModal />
            <SessionReviewModal />
            <RoomJoinModal />
            <ClearModeHint />
            {activeMode !== "focus" && completionBanner && (
              <div
                data-clear-keep="true"
                className="fixed inset-x-0 top-16 z-[var(--jf-z-toast)] flex justify-center px-4"
              >
                <TimerCompletionToast
                  banner={completionBanner}
                  onDismiss={dismissCompletionBanner}
                />
              </div>
            )}
            <GlobalToastStack />
          </>
        )}
      </div>
    </div>
  );
}
