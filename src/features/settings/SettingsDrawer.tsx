"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  BarChart3,
  CheckSquare,
  Clock,
  Compass,
  HelpCircle,
  Menu,
  Palette,
  Quote,
  Rocket,
  Share2,
  Sliders,
  Timer,
  User,
  Users,
  X,
} from "lucide-react";
import type { SettingsTabId } from "@/types";
import { useAppStore } from "@/store/useAppStore";
import { SettingsThemesPanel } from "@/features/themes";
import { SettingsTimerPanel } from "@/features/timer";
import { SettingsTasksPanel } from "@/features/tasks";
import { SettingsRoomsPanel } from "@/features/rooms";
import { SettingsSharePanel } from "@/features/share";
import { SettingsAccountPanel } from "@/features/onboarding";
import {
  GETTING_STARTED_ITEMS,
  SettingsGettingStartedPanel,
  useWalkthroughStore,
} from "@/features/tour";
import { SettingsExtrasPanel } from "./SettingsExtrasPanel";
import { SettingsSupportPanel } from "./SettingsSupportPanel";
import { SettingsWhatsNewPanel } from "./SettingsWhatsNewPanel";

interface SettingsNavItem {
  id: SettingsTabId;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

export const SETTINGS_NAV_ITEMS: readonly SettingsNavItem[] = [
  { id: "themes", label: "Themes", icon: Palette },
  { id: "clock", label: "Clock", icon: Clock },
  { id: "timer", label: "Focus Timer", icon: Timer },
  { id: "tasks", label: "Tasks", icon: CheckSquare },
  { id: "stats", label: "Stats", icon: BarChart3 },
  { id: "quotes", label: "Quotes", icon: Quote },
  { id: "extras", label: "Extras", icon: Sliders },
  { id: "rooms", label: "Rooms", icon: Users },
  { id: "share", label: "Share", icon: Share2 },
  { id: "account", label: "Account", icon: User },
  { id: "support", label: "Support", icon: HelpCircle },
  { id: "whats-new", label: "What's New", icon: Rocket },
  { id: "getting-started", label: "Getting Started", icon: Compass },
] as const;

export interface SettingsDrawerProps {
  /** Wave 2A Clock settings panel slot (wired during Wave 3 shell integration). */
  clockPanel?: ReactNode;
  /** Wave 2A Stats settings panel slot (wired during Wave 3 shell integration). */
  statsPanel?: ReactNode;
  /** Wave 2A Quotes settings panel slot (wired during Wave 3 shell integration). */
  quotesPanel?: ReactNode;
  /** Optional controlled open state; defaults to `useAppStore().settingsOpen`. */
  open?: boolean;
  /** Optional controlled close callback; defaults to `useAppStore().closeSettings`. */
  onClose?: () => void;
}

function PanelPlaceholder({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="space-y-4 text-left">
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">
          {title}
        </h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">{description}</p>
      </header>
      <div className="rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5 text-xs text-[var(--jf-fg-muted)]">
        Connect the {title} module via{" "}
        <code className="rounded bg-white/10 px-1.5 py-0.5 text-white">
          SettingsDrawer
        </code>{" "}
        props to render live controls here.
      </div>
    </div>
  );
}

/**
 * Unified right-side offcanvas Settings drawer using native `<dialog closedby="any">`,
 * faithfully matching Flocus v2.6's 2-pane dark design (`#0C0B17` sidebar + `#050509`
 * scrollable pane) with mobile responsive tab switcher.
 */
export function SettingsDrawer({
  clockPanel,
  statsPanel,
  quotesPanel,
  open: openProp,
  onClose,
}: SettingsDrawerProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const storeOpen = useAppStore((s) => s.settingsOpen);
  const settingsTab = useAppStore((s) => s.settingsTab);
  const setSettingsTab = useAppStore((s) => s.setSettingsTab);
  const closeSettings = useAppStore((s) => s.closeSettings);
  const auth = useAppStore((s) => s.auth);

  const checklist = useWalkthroughStore((s) => s.checklist);

  const isOpen = openProp !== undefined ? openProp : storeOpen;
  const isSignedIn = auth.status === "authenticated" && auth.user !== null;
  const gettingStartedIncomplete = GETTING_STARTED_ITEMS.some(
    (item) => !checklist[item.id]
  );

  const activeNavItem =
    SETTINGS_NAV_ITEMS.find((item) => item.id === settingsTab) ??
    SETTINGS_NAV_ITEMS[0];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (typeof dialog.showModal === "function") {
        if (!dialog.open) {
          dialog.showModal();
        }
      } else {
        dialog.setAttribute("open", "");
      }
    } else if (dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [isOpen]);

  // Reset scroll position when switching tabs
  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [settingsTab]);

  const dismiss = () => {
    setMobileNavOpen(false);
    if (onClose) {
      onClose();
    } else {
      closeSettings();
    }
  };

  const handleCloseEvent = () => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.returnValue = "";
    }
    if (isOpen) {
      dismiss();
    }
  };

  const handleSelectTab = (tab: SettingsTabId) => {
    setSettingsTab(tab);
    setMobileNavOpen(false);
  };

  const renderActivePane = () => {
    switch (settingsTab) {
      case "themes":
        return <SettingsThemesPanel />;
      case "clock":
        return (
          clockPanel ?? (
            <PanelPlaceholder
              title="Clock"
              description="Customize clock format, greetings, fonts, and display scale."
            />
          )
        );
      case "timer":
        return <SettingsTimerPanel />;
      case "tasks":
        return <SettingsTasksPanel />;
      case "stats":
        return (
          statsPanel ?? (
            <PanelPlaceholder
              title="Stats"
              description="Focus score, daily streaks, focus calendar, and trends."
            />
          )
        );
      case "quotes":
        return (
          quotesPanel ?? (
            <PanelPlaceholder
              title="Quotes"
              description="Choose quote categories, visibility, and typography."
            />
          )
        );
      case "extras":
        return <SettingsExtrasPanel />;
      case "rooms":
        return <SettingsRoomsPanel />;
      case "share":
        return <SettingsSharePanel />;
      case "account":
        return <SettingsAccountPanel />;
      case "support":
        return <SettingsSupportPanel />;
      case "whats-new":
        return <SettingsWhatsNewPanel />;
      case "getting-started":
        return <SettingsGettingStartedPanel />;
      default:
        return <SettingsThemesPanel />;
    }
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby={titleId}
      onClose={handleCloseEvent}
      data-testid="settings-drawer"
      className="m-0 ml-auto h-dvh w-full border-y-0 border-r-0 border-l border-[var(--jf-border)] bg-[#050509] p-0 text-[var(--jf-fg)] shadow-[var(--jf-shadow-drawer)] [&:modal]:max-h-dvh [&:modal]:max-w-[min(100vw,940px)] [&:modal]:rounded-none"
    >
      {/* Inner wrapper holds flex layout so closed `<dialog>` remains hidden natively */}
      <div className="flex h-full w-full flex-col sm:flex-row">
        <h1 id={titleId} className="sr-only">
          Settings
        </h1>

        {/* Mobile Header Bar (< 640px) */}
        <div className="flex items-center justify-between border-b border-[var(--jf-border)] bg-[#0C0B17] px-4 py-3 sm:hidden">
          <button
            type="button"
            aria-expanded={mobileNavOpen}
            aria-controls="jf-settings-sidebar-nav"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--jf-border)] bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Menu className="size-4" aria-hidden="true" />
            <span>{activeNavItem.label}</span>
          </button>

          <button
            type="button"
            aria-label="Close Settings"
            onClick={dismiss}
            className="rounded-lg p-1.5 text-[var(--jf-fg-muted)] hover:bg-white/10 hover:text-white"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {/* Left Sidebar (#0C0B17) */}
        <aside
          id="jf-settings-sidebar-nav"
          className={`${
            mobileNavOpen ? "flex" : "hidden"
          } jf-scroll w-full shrink-0 flex-col border-b border-[var(--jf-border)] bg-[#0C0B17] sm:flex sm:h-full sm:w-[232px] sm:border-b-0 sm:border-r`}
        >
          {/* Desktop Close Button */}
          <div className="hidden items-center justify-between px-4 pt-4 pb-2 sm:flex">
            <button
              type="button"
              autoFocus
              aria-label="Close Settings"
              onClick={dismiss}
              className="rounded-lg p-1.5 text-[var(--jf-fg-muted)] transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          {/* 13 Navigation Tabs */}
          <nav
            aria-label="Settings sections"
            className="jf-scroll flex-1 overflow-y-auto px-3 py-2"
          >
            <ul className="space-y-0.5">
              {SETTINGS_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = settingsTab === item.id;
                const showAccountDot = item.id === "account" && !isSignedIn;
                const showGettingStartedDot =
                  item.id === "getting-started" && gettingStartedIncomplete;

                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => handleSelectTab(item.id)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${
                        active
                          ? "bg-white/[0.1] text-white"
                          : "text-[var(--jf-fg-muted)] hover:bg-white/[0.05] hover:text-white"
                      }`}
                    >
                      <Icon
                        className={`size-4 shrink-0 ${
                          active ? "text-[#a78bfa]" : "text-[#8b7ec8]"
                        }`}
                      />
                      <span className="flex-1 truncate">{item.label}</span>
                      {showAccountDot && (
                        <span
                          aria-label="Signed out"
                          className="size-2 rounded-full bg-orange-400"
                        />
                      )}
                      {showGettingStartedDot && (
                        <span
                          aria-label="Checklist items remaining"
                          className="size-2 rounded-full bg-emerald-400"
                        />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Sidebar Footer Account Quick Card (no Plus paywall — all unlocked!) */}
          <div className="border-t border-[var(--jf-border)] p-3">
            {isSignedIn && auth.user ? (
              <button
                type="button"
                onClick={() => handleSelectTab("account")}
                className="flex w-full items-center gap-2.5 rounded-xl border border-[var(--jf-border)] bg-white/[0.03] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.06]"
              >
                <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#7432ff]/25 text-[11px] font-bold text-[#c4b5fd]">
                  {auth.user.email.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">
                    {auth.user.email}
                  </div>
                  <div className="text-[10px] text-emerald-300">
                    Cloud sync active
                  </div>
                </div>
              </button>
            ) : (
              <div className="rounded-xl border border-[var(--jf-border)] bg-white/[0.03] p-3 text-center">
                <div className="text-xs font-semibold text-white">
                  You&apos;re signed out!
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[var(--jf-fg-muted)]">
                  Keep your layout, stats, and more.
                </p>
                <button
                  type="button"
                  onClick={() => handleSelectTab("account")}
                  className="mt-2.5 w-full rounded-lg border border-[#7432ff]/45 bg-[#7432ff]/15 px-3 py-1.5 text-xs font-semibold text-[#e9d5ff] transition-colors hover:bg-[#7432ff]/25"
                >
                  Account &amp; Sync
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Right Scrollable Content Pane (#050509) */}
        <section
          ref={contentScrollRef}
          aria-label={activeNavItem.label}
          className="jf-scroll min-h-0 flex-1 overflow-y-auto bg-[#050509] px-5 py-6 sm:px-8 sm:py-7"
        >
          <div className="mx-auto max-w-2xl">
            {isOpen ? renderActivePane() : null}
          </div>
        </section>
      </div>
    </dialog>
  );
}
