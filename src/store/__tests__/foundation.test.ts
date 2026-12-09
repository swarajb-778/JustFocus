import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  computeEffectiveSettings,
  extractShareGroups,
  mergeWithDefaultSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { useAppStore } from "@/store/useAppStore";
import { createJustFocusDb } from "@/db/indexedDb";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import { getSupabaseServiceClient } from "@/lib/supabase/server";
import {
  TIMER_LOCK_PREFIX,
  findOrphanedTimerRecords,
} from "@/hooks/useTabHeartbeat";
import { attachDialogClosedByFallback } from "@/lib/polyfills";
import { THEMES_CATALOG, getThemeById } from "@/data/themes";
import { ALERT_SOUNDS, SOUNDS_CATALOG } from "@/data/sounds";
import { CURATED_STATIONS, parseMusicEmbedUrl } from "@/data/music";
import {
  DYNAMIC_TALLIES,
  FLIP_CLOCK_THEMES,
  STATIC_TALLIES,
} from "@/data/tallies";
import { CLOCK_FONTS } from "@/data/fonts";
import { QUOTES_LIBRARY } from "@/data/quotes";

describe("JustFocus Wave 0 Foundation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useSettingsStore.getState().resetSettings();
    useSettingsStore.getState().clearPresetOverlay();
    useAppStore.setState({
      dashboardMode: "home",
      activeDrawer: null,
      settingsOpen: false,
      settingsTab: "themes",
      clearModeActive: false,
      roomState: null,
      tourStep: null,
      shortcutsModalOpen: false,
      sessionReviewData: null,
      toasts: [],
    });
  });

  describe("useSettingsStore & Non-Destructive Preset Overlay", () => {
    it("initializes with exact Flocus v2.6 defaults", () => {
      const s = useSettingsStore.getState().effectiveSettings();
      expect(s.extras.autoClear).toBe(true);
      expect(s.homeTheme.homeTheme).toBe("Thermal");
      expect(s.focusTheme.focusTheme).toBe("Thermal");
      expect(s.ambientTheme.ambientTheme).toBe("totoforest");
      expect(s.clock.clockStyle).toBe("12h");
      expect(s.clock.clockFont).toBe("Default");
      expect(s.clock.clockScale).toBe(1);
      expect(s.pomodorotimer.mode).toBe("pomodoro");
      expect(s.pomodorotimer.pomodoroDuration).toBe(1500);
      expect(s.pomodorotimer.shortBreakDuration).toBe(300);
      expect(s.pomodorotimer.longBreakDuration).toBe(600);
      expect(s.pomodorotimer.alertSound).toBe("sparkle");
      expect(s.pomodorotimer.timerStyle).toBe("default");
    });

    it("applies preset overlay non-destructively without overwriting saved settings or localStorage", () => {
      const store = useSettingsStore.getState();
      store.setModeTheme("focus", "MinimalistBlack");
      store.setSetting("pomodorotimer", "pomodoroDuration", 1800);

      store.applyPresetOverlay(
        {
          focusTheme: { focusTheme: "LofiCafe" },
          pomodorotimer: { pomodoroDuration: 3000, timerStyle: "flip" },
        },
        { id: "preset_123", name: "Deep Study", source: "preset" }
      );

      const effective = useSettingsStore.getState().effectiveSettings();
      expect(effective.focusTheme.focusTheme).toBe("LofiCafe");
      expect(effective.pomodorotimer.pomodoroDuration).toBe(3000);
      expect(effective.pomodorotimer.timerStyle).toBe("flip");
      // Untouched settings inside the same group stay preserved
      expect(effective.pomodorotimer.shortBreakDuration).toBe(300);

      // Saved state & localStorage remain completely untouched
      expect(useSettingsStore.getState().settings.focusTheme.focusTheme).toBe(
        "MinimalistBlack"
      );
      expect(
        useSettingsStore.getState().settings.pomodorotimer.pomodoroDuration
      ).toBe(1800);

      const persistedRaw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      expect(persistedRaw).toBeTruthy();
      expect(persistedRaw).not.toContain("LofiCafe");
      expect(persistedRaw).not.toContain("preset_123");

      // Clearing overlay immediately restores saved settings
      useSettingsStore.getState().clearPresetOverlay();
      expect(
        useSettingsStore.getState().effectiveSettings().focusTheme.focusTheme
      ).toBe("MinimalistBlack");
    });

    it("commits overlay to saved settings when savePresetOverlayToSaved is invoked", () => {
      useSettingsStore.getState().applyPresetOverlay(
        {
          clock: { clockStyle: "24h", showSeconds: true },
        },
        { id: "p_abc", name: "24h Minimal", source: "preset" }
      );

      useSettingsStore.getState().savePresetOverlayToSaved();

      const state = useSettingsStore.getState();
      expect(state.presetOverlay).toBeNull();
      expect(state.settings.clock.clockStyle).toBe("24h");
      expect(state.settings.clock.showSeconds).toBe(true);
    });

    it("extracts only selected share groups and never leaks private extras/uploads", () => {
      const custom = mergeWithDefaultSettings({
        extras: { dashboardName: "SecretName" },
        customBackgrounds: {
          uploads: [
            {
              id: "u1",
              name: "private.png",
              mimeType: "image/png",
              createdAt: 1,
            },
          ],
        },
        focusTheme: { focusTheme: "SakuraStreet" },
        clock: { clockFont: "Serif" },
      });

      const shared = extractShareGroups(custom, ["theme", "clock"]);
      expect(shared.focusTheme?.focusTheme).toBe("SakuraStreet");
      expect(shared.clock?.clockFont).toBe("Serif");
      expect(shared.extras).toBeUndefined();
      expect(shared.customBackgrounds).toBeUndefined();
      expect(shared.sounds).toBeUndefined();
      expect(computeEffectiveSettings(DEFAULT_SETTINGS, shared).clock.clockFont).toBe(
        "Serif"
      );
    });
  });

  describe("useAppStore", () => {
    it("tracks dashboard mode, checklist auto-completion, drawers, and settings", () => {
      const store = useAppStore.getState();
      store.setDashboardMode("focus");
      expect(useAppStore.getState().dashboardMode).toBe("focus");
      expect(useAppStore.getState().checklist.focusMode).toBe(true);

      store.toggleDrawer("tasks");
      expect(useAppStore.getState().activeDrawer).toBe("tasks");
      store.toggleDrawer("tasks");
      expect(useAppStore.getState().activeDrawer).toBeNull();

      store.openSettings("stats");
      expect(useAppStore.getState().settingsOpen).toBe(true);
      expect(useAppStore.getState().settingsTab).toBe("stats");
      store.closeSettings();
      expect(useAppStore.getState().settingsOpen).toBe(false);
    });
  });

  describe("IndexedDB Layer (in-memory fallback)", () => {
    it("supports full CRUD for sessions, stats, and customThemes", async () => {
      const db = createJustFocusDb({ forceMemory: true });
      expect(db.isMemoryFallback).toBe(true);

      await db.putSession({
        id: "sess_1",
        startedAt: 1000,
        endedAt: 2500,
        focusSeconds: 1500,
        breakSeconds: 300,
        timersCompleted: 1,
        tasksCompleted: 2,
        endReason: "manual",
      });
      await db.updateSession("sess_1", { rating: 5 });
      const sess = await db.getSession("sess_1");
      expect(sess?.rating).toBe(5);
      expect((await db.getAllSessions()).length).toBe(1);

      await db.bulkPutStats([
        {
          id: "st_1",
          date: "2026-12-01",
          timestamp: 100,
          duration: 1500,
          type: "pomodoro",
        },
        {
          id: "st_2",
          date: "2026-12-09",
          timestamp: 200,
          duration: 1,
          type: "tasks",
        },
      ]);
      const ranged = await db.getStatsByDateRange("2026-12-05", "2026-12-10");
      expect(ranged).toHaveLength(1);
      expect(ranged[0].id).toBe("st_2");

      await db.putCustomTheme({
        id: "upload_1",
        name: "Desk.webp",
        mimeType: "image/webp",
        dataUrl: "data:image/webp;base64,AAAA",
        sizeBytes: 1024,
        createdAt: 5000,
      });
      const theme = await db.getCustomTheme("upload_1");
      expect(theme?.name).toBe("Desk.webp");

      await db.clearAll();
      expect(await db.getAllSessions()).toHaveLength(0);
      expect(await db.getAllStats()).toHaveLength(0);
      expect(await db.getAllCustomThemes()).toHaveLength(0);
    });
  });

  describe("Supabase Graceful Offline Degradation", () => {
    it("returns null clients when Supabase env vars are not configured", () => {
      expect(isSupabaseConfigured()).toBe(false);
      expect(getSupabaseBrowserClient()).toBeNull();
      expect(getSupabaseServiceClient()).toBeNull();
    });
  });

  describe("Multi-Tab Heartbeat Orphan Detection", () => {
    it("identifies orphaned timer records via Web Locks query or stale timestamp fallback", async () => {
      const records = [
        { timerId: "active-1", updatedAt: 100_000 },
        { timerId: "crashed-2", updatedAt: 10_000 },
      ];

      // Fallback mode (no Web Locks)
      const stale = await findOrphanedTimerRecords(records, {
        now: 120_000,
        locks: undefined,
      });
      expect(stale.map((r) => r.timerId)).toEqual(["crashed-2"]);

      // Mocked Web Locks mode
      const mockLocks = {
        request: async (
          _name: string,
          cb: () => Promise<typeof records>
        ) => cb(),
        query: async () => ({
          held: [{ name: `${TIMER_LOCK_PREFIX}active-1` }],
          pending: [],
        }),
      } as unknown as LockManager;

      const orphaned = await findOrphanedTimerRecords(records, {
        locks: mockLocks,
      });
      expect(orphaned.map((r) => r.timerId)).toEqual(["crashed-2"]);
    });
  });

  describe("Safari dialog[closedby='any'] Polyfill", () => {
    it("closes open dialog only when both pointerdown and pointerup occur outside bounds", () => {
      const dialog = document.createElement("dialog");
      dialog.setAttribute("closedby", "any");
      let isOpen = true;
      Object.defineProperty(dialog, "open", {
        get: () => isOpen,
        configurable: true,
      });
      dialog.close = () => {
        isOpen = false;
      };
      dialog.getBoundingClientRect = () =>
        ({
          left: 100,
          right: 300,
          top: 100,
          bottom: 300,
          width: 200,
          height: 200,
          x: 100,
          y: 100,
          toJSON: () => {},
        }) as DOMRect;

      const detach = attachDialogClosedByFallback(dialog);

      // Drag starting inside and releasing outside MUST NOT close
      dialog.dispatchEvent(
        new MouseEvent("pointerdown", { clientX: 150, clientY: 150 })
      );
      dialog.dispatchEvent(
        new MouseEvent("pointerup", { clientX: 20, clientY: 20 })
      );
      expect(isOpen).toBe(true);

      // Click starting and releasing outside MUST close
      dialog.dispatchEvent(
        new MouseEvent("pointerdown", { clientX: 20, clientY: 20 })
      );
      dialog.dispatchEvent(
        new MouseEvent("pointerup", { clientX: 25, clientY: 25 })
      );
      expect(isOpen).toBe(false);

      detach();
    });
  });

  describe("Merged Wave 0B Clean-Room Catalogs Alignment", () => {
    it("exposes expected catalog counts and resolves legacy theme aliases", () => {
      expect(THEMES_CATALOG).toHaveLength(96);
      expect(SOUNDS_CATALOG).toHaveLength(43);
      expect(ALERT_SOUNDS).toHaveLength(12);
      expect(CURATED_STATIONS).toHaveLength(8);
      expect(STATIC_TALLIES).toHaveLength(9);
      expect(DYNAMIC_TALLIES).toHaveLength(15);
      expect(FLIP_CLOCK_THEMES).toHaveLength(9);
      expect(CLOCK_FONTS).toHaveLength(12);
      expect(QUOTES_LIBRARY.length).toBeGreaterThanOrEqual(80);

      expect(getThemeById("Thermal")?.id).toBe("Thermal");
      expect(getThemeById("totoforest")?.id).toBe("TotoForest");
      expect(getThemeById("white")?.isLight).toBe(true);
      expect(
        parseMusicEmbedUrl("https://youtu.be/jfKfPfyJRdk")?.platform
      ).toBe("youtube");
    });
  });
});
