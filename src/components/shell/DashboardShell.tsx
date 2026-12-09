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
  Flame,
  Home,
  Maximize2,
  Minimize2,
  Music,
  NotebookPen,
  Settings,
  Sparkles,
  Target,
  Trees,
  X,
} from "lucide-react";
import type { DashboardMode, DrawerId } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { installDialogClosedByPolyfill } from "@/lib/polyfills";
import { getThemeById } from "@/data/themes";
import { useViewportScale } from "@/hooks/useViewportScale";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useTabHeartbeat } from "@/hooks/useTabHeartbeat";

export const MODE_ROUTES: Record<DashboardMode, string> = {
  home: "/",
  focus: "/focus",
  ambient: "/ambient",
};

const LIGHT_THEME_IDS = new Set([
  "white",
  "MinimalistWhite",
  "Minimalist White",
  "PastelLofi",
  "Pastel Lofi",
]);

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
  presetId?: string | null;
  roomId?: string | null;
  slots?: DashboardShellSlots;
}

function getModeFromPath(pathname: string): DashboardMode {
  if (pathname.startsWith("/focus")) return "focus";
  if (pathname.startsWith("/ambient")) return "ambient";
  return "home";
}

function formatPreviewTime(date: Date, is24h: boolean, showSeconds: boolean): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: is24h ? "2-digit" : "numeric",
    minute: "2-digit",
    ...(showSeconds ? { second: "2-digit" } : {}),
    hour12: !is24h,
  }).format(date);
}

export function DashboardShell({
  initialMode = "home",
  presetId = null,
  roomId = null,
  slots,
}: DashboardShellProps) {
  const bottomBarRef = useRef<HTMLElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const dashboardMode = useAppStore((s) => s.dashboardMode);
  const activeDrawer = useAppStore((s) => s.activeDrawer);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const clearModeActive = useAppStore((s) => s.clearModeActive);
  const setDashboardMode = useAppStore((s) => s.setDashboardMode);
  const toggleDrawer = useAppStore((s) => s.toggleDrawer);
  const setActiveDrawer = useAppStore((s) => s.setActiveDrawer);
  const openSettings = useAppStore((s) => s.openSettings);
  const closeSettings = useAppStore((s) => s.closeSettings);
  const hydrateChecklist = useAppStore((s) => s.hydrateChecklist);

  const effectiveSettings = useEffectiveSettings();
  const presetMeta = useSettingsStore((s) => s.presetMeta);
  const clearPresetOverlay = useSettingsStore((s) => s.clearPresetOverlay);

  // Sync initial route mode on mount and install progressive-enhancement polyfills
  useEffect(() => {
    setMounted(true);
    setNow(new Date());
    setDashboardMode(initialMode);
    hydrateChecklist();

    const uninstallPolyfill = installDialogClosedByPolyfill();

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
    };
  }, [initialMode, setDashboardMode, hydrateChecklist]);

  // Lightweight preview clock tick when using default hero slot
  useEffect(() => {
    if (slots?.hero) return;
    const interval = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [slots?.hero]);

  // Resolve current mode's active theme ID to determine light/dark stage tone
  const activeThemeId = useMemo(() => {
    if (dashboardMode === "home") return effectiveSettings.homeTheme.homeTheme;
    if (dashboardMode === "focus") return effectiveSettings.focusTheme.focusTheme;
    return effectiveSettings.ambientTheme.ambientTheme;
  }, [
    dashboardMode,
    effectiveSettings.homeTheme.homeTheme,
    effectiveSettings.focusTheme.focusTheme,
    effectiveSettings.ambientTheme.ambientTheme,
  ]);

  // Resolve current mode's active theme object from catalog
  const activeTheme = useMemo(
    () => getThemeById(activeThemeId),
    [activeThemeId]
  );

  // Mirror shell state onto DOM data attributes for CSS tokens & Clear Mode
  useEffect(() => {
    if (typeof document === "undefined") return;
    const isLightTheme =
      activeTheme?.isLight ?? LIGHT_THEME_IDS.has(activeThemeId);
    document.body.dataset.dashboardMode = dashboardMode;
    document.body.dataset.clear = clearModeActive ? "on" : "off";
    document.documentElement.dataset.themeTone = isLightTheme
      ? "light"
      : "dark";
    document.documentElement.style.setProperty(
      "--jf-clock-scale",
      String(effectiveSettings.clock.clockScale)
    );
  }, [
    dashboardMode,
    clearModeActive,
    activeTheme,
    activeThemeId,
    effectiveSettings.clock.clockScale,
  ]);

  // Platform runtime hooks: viewport scaling, wake lock, and Web Locks leader heartbeat
  useViewportScale(bottomBarRef, [
    dashboardMode,
    effectiveSettings.clock.clockScale,
    effectiveSettings.pomodorotimer.pinTasks,
  ]);
  useWakeLock(effectiveSettings.extras.wakeLock);
  useTabHeartbeat();

  const handleModeSwitch = useCallback(
    (nextMode: DashboardMode) => {
      setDashboardMode(nextMode);
      if (typeof window !== "undefined") {
        const currentPath = window.location.pathname;
        // Preserve /p/:id and /r/:id deep-link URLs while switching views inside them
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
    },
    [setDashboardMode]
  );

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

  const pinTasksActive =
    dashboardMode === "focus" && effectiveSettings.pomodorotimer.pinTasks;

  const dockItems: Array<{ id: DrawerId; label: string; icon: ReactNode }> = [
    { id: "tasks", label: "Tasks", icon: <CheckSquare className="size-4" /> },
    { id: "sounds", label: "Sounds", icon: <Music className="size-4" /> },
    { id: "notepad", label: "Notepad", icon: <NotebookPen className="size-4" /> },
  ];

  const modeItems: Array<{ id: DashboardMode; label: string; icon: ReactNode }> =
    [
      { id: "home", label: "Home", icon: <Home className="size-4" /> },
      { id: "focus", label: "Focus", icon: <Target className="size-4" /> },
      { id: "ambient", label: "Ambient", icon: <Trees className="size-4" /> },
    ];

  return (
    <div
      className="relative flex min-h-dvh w-full flex-col overflow-hidden"
      data-dashboard-mode={dashboardMode}
      data-clear={clearModeActive ? "on" : "off"}
    >
      {/* Slot 1: Full-Bleed Background Layer */}
      <div
        data-slot="background"
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[var(--jf-z-background)]"
      >
        {slots?.background ?? (
          <div
            className="h-full w-full transition-[background] duration-500"
            style={{
              background:
                activeTheme?.gradient ??
                activeTheme?.background ??
                activeTheme?.fallbackGradient ??
                "radial-gradient(circle at 20% 20%, #ff7b54 0%, rgba(255, 123, 84, 0) 48%), radial-gradient(circle at 82% 28%, #8f3dff 0%, rgba(143, 61, 255, 0) 52%), radial-gradient(circle at 52% 85%, #232559 0%, #090913 78%)",
            }}
          />
        )}
      </div>

      {/* Slot 2: Optional Top Banner (Shared Room / Shared Preset Overlay) */}
      <div data-slot="top-banner" className="relative z-[var(--jf-z-banner)]">
        {slots?.topBanner ??
          ((presetId || roomId || presetMeta) && (
            <div className="mx-auto mt-3 flex w-fit items-center gap-3 rounded-full border border-[var(--jf-border)] bg-[var(--jf-bg-drawer)] px-4 py-1.5 text-xs text-[var(--jf-fg)] shadow-[var(--jf-shadow-card)] backdrop-blur-xl">
              <Sparkles className="size-3.5 text-[var(--jf-accent)]" />
              <span>
                {roomId
                  ? `Shared Room: ${roomId}`
                  : presetMeta
                    ? `Previewing setup: ${presetMeta.name}`
                    : `Shared Setup: ${presetId}`}
              </span>
              {presetMeta && (
                <button
                  type="button"
                  onClick={clearPresetOverlay}
                  className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium hover:bg-white/20"
                >
                  Exit preview
                </button>
              )}
            </div>
          ))}
      </div>

      {/* Slot 3: Top Bar (Brand + Streak + Ambient Mini Timer) */}
      <header
        data-slot="top-bar"
        data-clear-fade=""
        className="relative z-[var(--jf-z-hud)] flex items-center justify-between px-6 pt-5"
      >
        {slots?.topBar ?? (
          <>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex size-8 items-center justify-center rounded-xl bg-[var(--jf-accent)] text-sm font-bold text-white shadow-lg shadow-[#7432ff]/30">
                JF
              </span>
              <span
                className="text-lg font-bold tracking-tight"
                style={{
                  color: "var(--jf-stage-fg)",
                  textShadow: "var(--jf-stage-text-shadow)",
                }}
              >
                JustFocus
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {effectiveSettings.stats.showStreaks && (
                <div
                  className="jf-glass-pill px-3 py-1.5 text-xs font-medium"
                  title="Daily focus streak"
                >
                  <Flame className="size-3.5 text-amber-400" />
                  <span>0 day streak</span>
                </div>
              )}
            </div>
          </>
        )}
      </header>

      {/* Slot 4: Central Hero Stage */}
      <main
        data-slot="hero"
        className={`relative z-[var(--jf-z-stage)] flex flex-1 flex-col items-center justify-center px-6 py-8 transition-[padding] duration-300 ${
          pinTasksActive ? "lg:pl-[380px]" : ""
        }`}
      >
        <div className="jf-stage-scalable flex w-full max-w-4xl flex-col items-center justify-center text-center">
          {slots?.hero ?? (
            <div className="flex flex-col items-center gap-4">
              {dashboardMode === "home" && (
                <>
                  <p
                    className="text-xl font-medium opacity-90 sm:text-2xl"
                    style={{ textShadow: "var(--jf-stage-text-shadow)" }}
                  >
                    {effectiveSettings.extras.dashboardName
                      ? `Welcome back, ${effectiveSettings.extras.dashboardName}.`
                      : "Ready for a calm focus session?"}
                  </p>
                  <div
                    className="text-6xl font-bold tracking-tight tabular-nums sm:text-8xl"
                    style={{
                      fontFamily: "var(--jf-clock-font-default)",
                      textShadow: "var(--jf-stage-text-shadow)",
                    }}
                    suppressHydrationWarning
                  >
                    {mounted && now
                      ? formatPreviewTime(
                          now,
                          effectiveSettings.clock.clockStyle === "24h",
                          effectiveSettings.clock.showSeconds
                        )
                      : "--:--"}
                  </div>
                </>
              )}

              {dashboardMode === "focus" && (
                <div className="flex flex-col items-center gap-3">
                  <span className="jf-glass-pill px-4 py-1 text-xs font-semibold uppercase tracking-widest">
                    Focus Timer · {effectiveSettings.pomodorotimer.mode}
                  </span>
                  <div
                    className="text-7xl font-bold tracking-tight tabular-nums sm:text-8xl"
                    style={{
                      fontFamily: "var(--jf-clock-font-default)",
                      textShadow: "var(--jf-stage-text-shadow)",
                    }}
                  >
                    25:00
                  </div>
                </div>
              )}

              {dashboardMode === "ambient" && (
                <p
                  className="text-sm font-medium tracking-wide opacity-75"
                  style={{ textShadow: "var(--jf-stage-text-shadow)" }}
                >
                  Ambient Mode
                </p>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Bottom HUD Bar (Slots 5 & 6) */}
      <footer
        id="jf-bottom-bar"
        ref={bottomBarRef}
        data-clear-fade=""
        className="relative z-[var(--jf-z-hud)] flex flex-wrap items-end justify-between gap-4 px-6 pb-5"
      >
        {/* Slot 5: Bottom-Left Dock (Tasks, Sounds & Music, Notepad) */}
        <div
          data-slot="bottom-left-dock"
          data-clear-keep={pinTasksActive ? "true" : undefined}
          className="flex flex-col items-start gap-3"
        >
          {slots?.bottomLeftDock ?? (
            <>
              {activeDrawer && (
                <section
                  aria-label={`${activeDrawer} panel`}
                  className="jf-glass-panel w-[min(92vw,340px)] p-4 text-left"
                >
                  <div className="flex items-center justify-between pb-2">
                    <h2 className="text-sm font-semibold capitalize">
                      {activeDrawer}
                    </h2>
                    <button
                      type="button"
                      aria-label={`Close ${activeDrawer}`}
                      onClick={() => setActiveDrawer(null)}
                      className="rounded-lg p-1 text-[var(--jf-fg-muted)] hover:bg-white/10 hover:text-white"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <p className="text-xs text-[var(--jf-fg-muted)]">
                    Slot ready for the {activeDrawer} widget module.
                  </p>
                </section>
              )}

              <nav
                aria-label="Workspace tools"
                className="flex items-center gap-2"
              >
                {dockItems.map((item) => {
                  const isOpen = activeDrawer === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={isOpen}
                      onClick={() => toggleDrawer(item.id)}
                      className={`jf-glass-pill px-3.5 py-2 text-xs font-medium ${
                        isOpen
                          ? "border-[var(--jf-accent)] bg-[var(--jf-accent)] text-white"
                          : ""
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </>
          )}
        </div>

        {/* Slot 6: Bottom-Right Controls (Mode Switcher + Settings + Fullscreen) */}
        <div
          data-slot="bottom-right-controls"
          className="flex items-center gap-2"
        >
          {slots?.bottomRightControls ?? (
            <>
              <div
                role="tablist"
                aria-label="Dashboard mode"
                className="jf-glass-pill p-1"
              >
                {modeItems.map((item) => {
                  const active = dashboardMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleModeSwitch(item.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "bg-white text-[#0c0b17] shadow-sm"
                          : "hover:bg-white/10"
                      }`}
                    >
                      {item.icon}
                      <span className="hidden sm:inline">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                aria-label="Open Settings"
                aria-expanded={settingsOpen}
                onClick={handleOpenSettings}
                className="jf-glass-pill size-9"
              >
                <Settings className="size-4" />
              </button>

              <button
                type="button"
                aria-label={
                  isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"
                }
                onClick={() => void handleToggleFullscreen()}
                className="jf-glass-pill size-9"
              >
                {isFullscreen ? (
                  <Minimize2 className="size-4" />
                ) : (
                  <Maximize2 className="size-4" />
                )}
              </button>
            </>
          )}
        </div>
      </footer>

      {/* Slot 7: Settings Drawer / Offcanvas */}
      <div data-slot="settings-drawer">
        {slots?.settingsDrawer ??
          (settingsOpen && (
            <div
              role="presentation"
              onClick={closeSettings}
              className="fixed inset-0 z-[var(--jf-z-modal)] flex justify-end bg-black/50 backdrop-blur-xs"
            >
              <aside
                aria-label="Settings"
                onClick={(e) => e.stopPropagation()}
                className="flex h-full w-full max-w-2xl flex-col border-l border-[var(--jf-border)] bg-[var(--jf-bg-content)] text-[var(--jf-fg)] shadow-[var(--jf-shadow-drawer)]"
              >
                <div className="flex items-center justify-between border-b border-[var(--jf-border)] px-6 py-4">
                  <h2 className="text-base font-semibold">Settings</h2>
                  <button
                    type="button"
                    aria-label="Close Settings"
                    onClick={closeSettings}
                    className="rounded-lg p-1.5 text-[var(--jf-fg-muted)] hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <div className="p-6 text-sm text-[var(--jf-fg-muted)]">
                  Settings drawer slot ready for Wave 2 panes.
                </div>
              </aside>
            </div>
          ))}
      </div>

      {/* Slot 8: Global Overlays (Tour, Shortcuts, Session Review, Join Cards, Toasts) */}
      <div data-slot="overlays">{slots?.overlays ?? null}</div>
    </div>
  );
}
