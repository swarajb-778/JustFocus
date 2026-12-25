import type { AllSettings, DashboardMode } from "@/types";
import {
  getPhotoUrl,
  getPlainBackground,
  getScrim,
  resolveEffectiveTheme,
  type ResolvedTheme,
} from "./themeUtils";

const FIRST_PAINT_KEY = "justfocus_first_paint_v1";
const MODES: readonly DashboardMode[] = ["home", "focus", "ambient"];

/** On screen as long as nothing better is known. */
export const PLAIN_BACKDROP = "#050509";

/** A theme as plain CSS, for while its picture, video or canvas isn't there yet. */
export interface FirstPaint {
  backdrop: string;
  scrim: string;
  tone: "light" | "dark";
}

export function getFirstPaint(resolved: ResolvedTheme): FirstPaint {
  const photo = getPhotoUrl(resolved);
  return {
    backdrop: photo
      ? `url("${photo}") center / cover no-repeat ${PLAIN_BACKDROP}`
      : getPlainBackground(resolved),
    scrim: getScrim(resolved) ?? "transparent",
    tone: resolved.isLight ? "light" : "dark",
  };
}

/** Remembers what every page looks like, for the script below on the next visit. */
export function saveFirstPaint(settings: AllSettings): void {
  // A random theme is picked anew for every visit, so there is nothing to remember
  const isRandom = settings.extras.randomTheme !== "disabled";
  const looks = isRandom
    ? {}
    : Object.fromEntries(
        MODES.map((mode) => [
          mode,
          getFirstPaint(resolveEffectiveTheme(mode, settings)),
        ])
      );
  try {
    window.localStorage.setItem(FIRST_PAINT_KEY, JSON.stringify(looks));
  } catch {
    // Storage full or blocked: the next visit starts with the plain backdrop
  }
}

/**
 * Runs in the page head, before anything is drawn. The server can't know which theme a
 * visitor has chosen, so the default one would otherwise flash up on every visit.
 * Shared rooms (/r) and setups (/p) open in focus mode.
 */
export const FIRST_PAINT_SCRIPT = `try {
  const page = location.pathname.split("/")[1];
  const mode = page === "" || page === "ambient" ? page || "home" : "focus";
  const look = JSON.parse(localStorage.getItem("${FIRST_PAINT_KEY}"))?.[mode];
  const root = document.documentElement;
  if (look || localStorage.getItem("justfocus_settings_v1")) {
    root.style.setProperty("--jf-backdrop", look?.backdrop ?? "${PLAIN_BACKDROP}");
    root.style.setProperty("--jf-backdrop-scrim", look?.scrim ?? "transparent");
  }
  if (look) root.dataset.themeTone = look.tone;
} catch {}`;
