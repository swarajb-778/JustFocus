"use client";

import { SettingsClockPanel } from "@/features/clock/SettingsClockPanel";
import { SettingsQuotesPanel } from "@/features/quotes/SettingsQuotesPanel";
import { SettingsDrawer } from "@/features/settings/SettingsDrawer";
import { SettingsStatsPanel } from "@/features/stats/SettingsStatsPanel";

/** Everything behind the settings button. */
export function AppSettings() {
  return (
    <SettingsDrawer
      clockPanel={<SettingsClockPanel />}
      statsPanel={<SettingsStatsPanel />}
      quotesPanel={<SettingsQuotesPanel />}
    />
  );
}
