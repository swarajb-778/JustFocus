"use client";

import { useEffect, useState, type ComponentType } from "react";
import { useAppStore } from "@/store/useAppStore";

type Panel = ComponentType<{ className?: string; onClose?: () => void }>;

/**
 * The panels bring a text editor, charts, drag & drop and big catalogs along. They
 * are split off so the timer is usable long before all of that has downloaded.
 */
const PANEL_LOADERS = {
  tasks: () => import("@/features/tasks/TasksDrawer").then((m) => m.TasksDrawer),
  sounds: () =>
    import("@/features/sounds/SoundsMusicDrawer").then(
      (m) => m.SoundsMusicDrawer
    ),
  notepad: () =>
    import("@/features/notepad/NotepadDrawer").then((m) => m.NotepadDrawer),
  settings: () => import("./AppSettings").then((m) => m.AppSettings),
} satisfies Record<string, () => Promise<Panel>>;

export type PanelId = keyof typeof PANEL_LOADERS;

const PANEL_IDS = Object.keys(PANEL_LOADERS) as PanelId[];
const PRELOAD_FALLBACK_DELAY_MS = 2_000;

const loadedPanels = new Map<PanelId, Panel>();

async function loadPanel(id: PanelId): Promise<Panel> {
  const panel: Panel = await PANEL_LOADERS[id]();
  loadedPanels.set(id, panel);
  return panel;
}

/** Shows a panel as soon as its code is there, which is at once after preloading. */
export function LazyPanel({
  id,
  onClose,
}: {
  id: PanelId;
  onClose?: () => void;
}) {
  const [LoadedPanel, setLoadedPanel] = useState<Panel | null>(
    () => loadedPanels.get(id) ?? null
  );

  useEffect(() => {
    if (LoadedPanel) return;
    let isMounted = true;
    loadPanel(id).then(
      (panel) => {
        if (isMounted) setLoadedPanel(() => panel);
      },
      () => {
        if (!isMounted) return;
        // Opening it again retries the download
        useAppStore
          .getState()
          .pushToast("Couldn't load this panel. Check your connection and try again.", {
            tone: "error",
          });
      }
    );
    return () => {
      isMounted = false;
    };
  }, [id, LoadedPanel]);

  return LoadedPanel ? <LoadedPanel onClose={onClose} /> : null;
}

/** Settings stay mounted once they were opened, so that closing them can animate. */
export function SettingsPanel({ isOpen }: { isOpen: boolean }) {
  const [hasOpened, setHasOpened] = useState(isOpen);
  if (isOpen && !hasOpened) setHasOpened(true);
  // Not before the download worked, though: only a new mount tries it again
  const isKept = hasOpened && loadedPanels.has("settings");
  return isOpen || isKept ? <LazyPanel id="settings" /> : null;
}

/** Downloads the panels while the page is idle, so that opening one is instant. */
export function usePanelPreload(): void {
  useEffect(() => {
    const preload = () => {
      for (const id of PANEL_IDS) {
        loadPanel(id).catch(() => {
          // Not needed yet; LazyPanel tries again and reports it if it still fails
        });
      }
    };
    if (typeof window.requestIdleCallback !== "function") {
      const timeout = window.setTimeout(preload, PRELOAD_FALLBACK_DELAY_MS);
      return () => window.clearTimeout(timeout);
    }
    const handle = window.requestIdleCallback(preload);
    return () => window.cancelIdleCallback(handle);
  }, []);
}
