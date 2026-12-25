import type {
  AllSettings,
  CustomUploadTheme,
  DashboardMode,
  FlipClockTheme,
  FlipThemeId,
  RandomThemeScope,
  ThemeCategory,
  ThemeItem,
  YouTubeTheme,
} from "@/types";
import { THEMES_CATALOG, getThemeById } from "@/data/themes";
import { FLIP_CLOCK_THEMES_BY_ID } from "@/data/tallies";

// ----------------------------------------------------------------------------
// Constants & Filter Vocabularies
// ----------------------------------------------------------------------------

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_UPLOAD_DIMENSION_PX = 800; // minimum 800px on longer side
export const MAX_CUSTOM_UPLOADS = 5;
export const MAX_YOUTUBE_VIDEOS = 5;

export const ALLOWED_UPLOAD_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export const ALLOWED_UPLOAD_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
  ".heif",
] as const;

export const ALLOWED_UPLOAD_ACCEPT = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".heic",
  ".heif",
].join(",");

export type ThemeLibraryTabId = "all" | "custom" | ThemeCategory;

export interface ThemeLibraryTabMeta {
  id: ThemeLibraryTabId;
  label: string;
}

export const THEME_LIBRARY_TABS: readonly ThemeLibraryTabMeta[] = [
  { id: "all", label: "All" },
  { id: "custom", label: "Custom" },
  { id: "gradients", label: "Gradients & Colors" },
  { id: "abstract", label: "Abstract" },
  { id: "scenic", label: "Scenic" },
  { id: "nature", label: "Nature" },
  { id: "urban", label: "Urban" },
  { id: "interior", label: "Interior" },
  { id: "animated", label: "Animated" },
] as const;

export const THEME_BRIGHTNESS_OPTIONS = ["All", "Dark", "Light"] as const;
export type ThemeBrightnessFilter = (typeof THEME_BRIGHTNESS_OPTIONS)[number];

export const THEME_COLOR_OPTIONS = [
  "All",
  "Blue",
  "Green",
  "Monochrome",
  "Orange/Yellow",
  "Pink",
  "Purple",
] as const;
export type ThemeColorFilter = (typeof THEME_COLOR_OPTIONS)[number];

export const THEME_TYPE_OPTIONS = [
  "All",
  "Gradient",
  "Solid Color",
  "Abstract",
  "World",
  "Animated",
] as const;
export type ThemeTypeFilter = (typeof THEME_TYPE_OPTIONS)[number];

export interface ThemeAttributeFilterState {
  brightness: ThemeBrightnessFilter;
  color: ThemeColorFilter;
  type: ThemeTypeFilter;
}

export const DEFAULT_THEME_FILTERS: ThemeAttributeFilterState = {
  brightness: "All",
  color: "All",
  type: "All",
};

/** Subtle procedural film grain SVG data URI for themes with `grain: true`. */
export const GRAIN_OVERLAY_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")";

// ----------------------------------------------------------------------------
// Resolved Theme Discriminated Union
// ----------------------------------------------------------------------------

export type ResolvedTheme =
  | {
      kind: "catalog";
      rawId: string;
      theme: ThemeItem;
      isLight: boolean;
      overlayOpacity: number;
      fallbackGradient: string;
      displayName: string;
      isRandomized: boolean;
    }
  | {
      kind: "flip";
      rawId: `custom|${FlipThemeId}`;
      flipTheme: FlipClockTheme;
      isLight: boolean;
      overlayOpacity: number;
      fallbackGradient: string;
      displayName: string;
      isRandomized: false;
    }
  | {
      kind: "upload";
      rawId: `upload|${string}`;
      uploadId: string;
      uploadMeta?: CustomUploadTheme;
      isLight: boolean;
      overlayOpacity: number;
      fallbackGradient: string;
      displayName: string;
      isRandomized: false;
    }
  | {
      kind: "youtube";
      rawId: `youtube|${string}`;
      videoId: string;
      videoMeta?: YouTubeTheme;
      embedUrl: string;
      thumbnailUrl: string;
      isLight: boolean;
      overlayOpacity: number;
      fallbackGradient: string;
      displayName: string;
      isRandomized: false;
    };

/** The picture of a photo, scene, video or uploaded theme; `null` for all others. */
export function getPhotoUrl(resolved: ResolvedTheme): string | null {
  switch (resolved.kind) {
    case "upload":
      return resolved.uploadMeta?.thumbDataUrl ?? null;
    case "youtube":
      return resolved.thumbnailUrl;
    case "catalog":
      return resolved.theme.type === "image" ||
        resolved.theme.type === "animated-scene"
        ? (resolved.theme.imageUrl ?? null)
        : null;
    default:
      return null;
  }
}

/** The theme without a picture: its color or gradient, or a substitute for its photo. */
export function getPlainBackground(resolved: ResolvedTheme): string {
  if (resolved.kind === "flip") return resolved.flipTheme.bg;
  if (resolved.kind === "catalog") {
    const { gradient, background, fallbackGradient } = resolved.theme;
    return gradient ?? background ?? fallbackGradient;
  }
  return resolved.fallbackGradient;
}

/** Calibrated contrast veil: dark for dark and photo themes, soft white for pastels. */
export function getScrim(resolved: ResolvedTheme): string | null {
  if (resolved.overlayOpacity <= 0) return null;
  if (resolved.isLight) {
    const softAlpha = Math.min(0.28, resolved.overlayOpacity * 0.45);
    return `rgba(255, 255, 255, ${softAlpha.toFixed(3)})`;
  }
  return `rgba(5, 5, 12, ${resolved.overlayOpacity.toFixed(3)})`;
}

// ----------------------------------------------------------------------------
// Prefix Parsers & Mode Theme Accessors
// ----------------------------------------------------------------------------

const YOUTUBE_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function getModeRawThemeId(
  mode: DashboardMode,
  settings: AllSettings
): string {
  if (mode === "home") return settings.homeTheme.homeTheme;
  if (mode === "focus") return settings.focusTheme.focusTheme;
  return settings.ambientTheme.ambientTheme;
}

export function getModeFallbackTheme(mode: DashboardMode): ThemeItem {
  if (mode === "ambient") {
    return getThemeById("TotoForest") ?? THEMES_CATALOG[0];
  }
  return getThemeById("Thermal") ?? THEMES_CATALOG[0];
}

export function parseFlipThemeId(rawId: string): FlipThemeId | null {
  if (!rawId.startsWith("custom|")) return null;
  const candidate = rawId.slice("custom|".length) as FlipThemeId;
  return FLIP_CLOCK_THEMES_BY_ID[candidate] ? candidate : null;
}

export function parseUploadThemeId(rawId: string): string | null {
  if (!rawId.startsWith("upload|")) return null;
  const id = rawId.slice("upload|".length).trim();
  return id.length > 0 ? id : null;
}

export function parseYouTubeThemeId(rawId: string): string | null {
  if (!rawId.startsWith("youtube|")) return null;
  const videoId = rawId.slice("youtube|".length).trim();
  return YOUTUBE_VIDEO_ID_RE.test(videoId) ? videoId : null;
}

/**
 * Returns the active Flip Clock / Flip Timer solid theme override for a mode,
 * or `null` when Flip mode is not active.
 */
export function isFlipThemeOverrideActive(
  mode: DashboardMode,
  settings: AllSettings
): FlipThemeId | null {
  if (mode === "home" && settings.clock.useFlip) {
    return settings.clock.flipClockTheme;
  }
  if (
    mode === "focus" &&
    (settings.pomodorotimer.useFlip ||
      settings.pomodorotimer.timerStyle === "flip")
  ) {
    return settings.pomodorotimer.flipTimerTheme;
  }
  return null;
}

// ----------------------------------------------------------------------------
// Session-Stable Theme Randomizer
// ----------------------------------------------------------------------------

const RANDOM_SESSION_KEY_PREFIX = "justfocus_random_theme_v1:";
const sessionRandomCache = new Map<string, string>();

function readSessionRandomId(cacheKey: string): string | null {
  const fromMemory = sessionRandomCache.get(cacheKey);
  if (fromMemory) return fromMemory;
  if (typeof window === "undefined") return null;
  try {
    const stored = window.sessionStorage.getItem(
      `${RANDOM_SESSION_KEY_PREFIX}${cacheKey}`
    );
    if (stored) {
      sessionRandomCache.set(cacheKey, stored);
      return stored;
    }
  } catch {
    // Ignore restricted sessionStorage access
  }
  return null;
}

function writeSessionRandomId(cacheKey: string, themeId: string): void {
  sessionRandomCache.set(cacheKey, themeId);
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${RANDOM_SESSION_KEY_PREFIX}${cacheKey}`,
      themeId
    );
  } catch {
    // Ignore quota or privacy mode errors
  }
}

export function resetRandomThemeSessionCache(): void {
  sessionRandomCache.clear();
  if (typeof window === "undefined") return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (key && key.startsWith(RANDOM_SESSION_KEY_PREFIX)) {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getRandomThemePool(
  scope: Exclude<RandomThemeScope, "disabled">
): readonly ThemeItem[] {
  if (scope === "all") {
    return THEMES_CATALOG;
  }
  return THEMES_CATALOG.filter((theme) => theme.category === scope);
}

/**
 * Picks a session-stable random theme for a given `(mode, scope)` pair.
 * Subsequent calls within the same session return the exact same theme
 * unless `forceRepick` is passed or `resetRandomThemeSessionCache()` is called.
 */
export function pickSessionRandomTheme(
  mode: DashboardMode,
  scope: Exclude<RandomThemeScope, "disabled">,
  options?: {
    rng?: () => number;
    excludeId?: string;
    forceRepick?: boolean;
  }
): ThemeItem {
  const pool = getRandomThemePool(scope);
  const safePool = pool.length > 0 ? pool : THEMES_CATALOG;
  const cacheKey = `${mode}:${scope}`;

  if (!options?.forceRepick) {
    const cachedId = readSessionRandomId(cacheKey);
    if (cachedId) {
      const cachedTheme = safePool.find((theme) => theme.id === cachedId);
      if (cachedTheme) {
        return cachedTheme;
      }
    }
  }

  const filtered =
    options?.excludeId && safePool.length > 1
      ? safePool.filter((theme) => theme.id !== options.excludeId)
      : safePool;
  const candidates = filtered.length > 0 ? filtered : safePool;
  const rng = options?.rng ?? Math.random;
  const rawRoll = rng();
  const clampedRoll = Number.isFinite(rawRoll)
    ? Math.min(Math.max(rawRoll, 0), 0.9999999)
    : 0;
  const picked = candidates[Math.floor(clampedRoll * candidates.length)];

  writeSessionRandomId(cacheKey, picked.id);
  return picked;
}

// ----------------------------------------------------------------------------
// Effective Theme Resolver
// ----------------------------------------------------------------------------

function buildFlipResolved(flipId: FlipThemeId): ResolvedTheme {
  const flipTheme =
    FLIP_CLOCK_THEMES_BY_ID[flipId] ?? FLIP_CLOCK_THEMES_BY_ID.black;
  return {
    kind: "flip",
    rawId: `custom|${flipTheme.id}`,
    flipTheme,
    isLight: flipTheme.isLight,
    overlayOpacity: 0,
    fallbackGradient: `linear-gradient(180deg, ${flipTheme.bg} 0%, ${flipTheme.bg} 100%)`,
    displayName: `Flip · ${flipTheme.name}`,
    isRandomized: false,
  };
}

export interface ResolveThemeOptions {
  /** Apply Flip Clock / Flip Timer solid backdrop override when explicitly requested (default false, preserving the selected background image/theme). */
  respectFlipOverride?: boolean;
  /** Apply `extras.randomTheme` session-stable randomizer when enabled (default true). */
  respectRandomizer?: boolean;
  /** Optional explicit theme ID override (bypasses stored mode theme & randomizer). */
  explicitThemeId?: string;
  /** Optional deterministic RNG for tests. */
  rng?: () => number;
}

export function resolveEffectiveTheme(
  mode: DashboardMode,
  settings: AllSettings,
  options?: ResolveThemeOptions
): ResolvedTheme {
  const respectFlipOverride = options?.respectFlipOverride ?? false;
  const respectRandomizer = options?.respectRandomizer ?? true;

  // 1. Flip Clock / Flip Timer solid backdrop override (Home / Focus)
  if (!options?.explicitThemeId && respectFlipOverride) {
    const flipOverride = isFlipThemeOverrideActive(mode, settings);
    if (flipOverride) {
      return buildFlipResolved(flipOverride);
    }
  }

  // 2. Session-stable Theme Randomizer (`extras.randomTheme`)
  if (
    !options?.explicitThemeId &&
    respectRandomizer &&
    settings.extras.randomTheme !== "disabled"
  ) {
    const picked = pickSessionRandomTheme(mode, settings.extras.randomTheme, {
      rng: options?.rng,
    });
    return {
      kind: "catalog",
      rawId: picked.id,
      theme: picked,
      isLight: Boolean(picked.isLight),
      overlayOpacity: picked.overlayOpacity,
      fallbackGradient: picked.fallbackGradient,
      displayName: picked.name,
      isRandomized: true,
    };
  }

  // 3. Explicit / Stored Mode Theme Resolution
  const rawId = (
    options?.explicitThemeId ?? getModeRawThemeId(mode, settings)
  ).trim();

  // 3a. Direct `custom|<flipThemeId>` theme ID
  const directFlipId = parseFlipThemeId(rawId);
  if (directFlipId) {
    return buildFlipResolved(directFlipId);
  }

  // 3b. Custom Uploaded Image (`upload|<id>`)
  const uploadId = parseUploadThemeId(rawId);
  if (uploadId) {
    const uploadMeta = settings.customBackgrounds.uploads.find(
      (item) => item.id === uploadId
    );
    return {
      kind: "upload",
      rawId: `upload|${uploadId}`,
      uploadId,
      uploadMeta,
      isLight: false,
      overlayOpacity: 0.28,
      fallbackGradient:
        "linear-gradient(160deg, #0b0a18 0%, #17142d 55%, #0c0b17 100%)",
      displayName: uploadMeta?.name ?? "Custom Background",
      isRandomized: false,
    };
  }

  // 3c. YouTube Video Background (`youtube|<videoId>`)
  const videoId = parseYouTubeThemeId(rawId);
  if (videoId) {
    const videoMeta = settings.themes.videos.find(
      (item) => item.videoId === videoId || item.id === videoId
    );
    return {
      kind: "youtube",
      rawId: `youtube|${videoId}`,
      videoId,
      videoMeta,
      embedUrl: buildYouTubeBackgroundEmbedUrl(videoId),
      thumbnailUrl: videoMeta?.thumbnailUrl ?? buildYouTubeThumbnailUrl(videoId),
      isLight: false,
      overlayOpacity: 0.32,
      fallbackGradient:
        "linear-gradient(160deg, #090814 0%, #191534 55%, #090814 100%)",
      displayName: videoMeta?.title ?? "YouTube Video",
      isRandomized: false,
    };
  }

  // 3d. Curated Catalog Theme (supports Flocus legacy aliases)
  const theme = getThemeById(rawId) ?? getModeFallbackTheme(mode);
  return {
    kind: "catalog",
    rawId: theme.id,
    theme,
    isLight: Boolean(theme.isLight),
    overlayOpacity: theme.overlayOpacity,
    fallbackGradient: theme.fallbackGradient,
    displayName: theme.name,
    isRandomized: false,
  };
}

// ----------------------------------------------------------------------------
// YouTube URL Extraction & Embed Builders
// ----------------------------------------------------------------------------

const ALLOWED_YOUTUBE_HOSTS: ReadonlySet<string> = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

/**
 * Extracts a validated 11-character YouTube video ID from standard watch,
 * share (`youtu.be`), embed, shorts, live, or YouTube Music URLs.
 */
export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const candidateUrl =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^(?:(?:www|m|music)\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)\//i.test(
            trimmed
          )
        ? `https://${trimmed}`
        : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  // 1. youtu.be/<videoId>
  if (host === "youtu.be" || host === "www.youtu.be") {
    const firstSeg = parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
    return YOUTUBE_VIDEO_ID_RE.test(firstSeg) ? firstSeg : null;
  }

  // 2. ?v=<videoId>
  const queryVideo = parsed.searchParams.get("v");
  if (queryVideo && YOUTUBE_VIDEO_ID_RE.test(queryVideo)) {
    return queryVideo;
  }

  // 3. /embed/<id>, /shorts/<id>, /live/<id>, /v/<id>
  const pathMatch = /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(
    parsed.pathname
  );
  if (pathMatch && YOUTUBE_VIDEO_ID_RE.test(pathMatch[1])) {
    return pathMatch[1];
  }

  return null;
}

export function buildYouTubeBackgroundEmbedUrl(videoId: string): string {
  const safeId = encodeURIComponent(videoId);
  return (
    `https://www.youtube-nocookie.com/embed/${safeId}` +
    `?autoplay=1&mute=1&controls=0&loop=1&playlist=${safeId}` +
    "&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0"
  );
}

export function buildYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}

// ----------------------------------------------------------------------------
// Custom Image Upload Validation
// ----------------------------------------------------------------------------

export type UploadValidationErrorCode =
  | "unsupported-format"
  | "empty-file"
  | "file-too-large"
  | "dimensions-too-small"
  | "limit-reached"
  | "read-error";

export type UploadValidationResult =
  | { ok: true }
  | { ok: false; code: UploadValidationErrorCode; message: string };

export function hasAllowedImageExtension(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  return ALLOWED_UPLOAD_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function isHeicFile(file: Pick<File, "name" | "type">): boolean {
  const type = file.type.trim().toLowerCase();
  const name = file.name.trim().toLowerCase();
  return (
    type === "image/heic" ||
    type === "image/heif" ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

/**
 * Validates file format (JPG, PNG, WEBP, HEIC) and size (<= 5 MB, > 0 bytes).
 */
export function validateCustomBackgroundFile(
  file: Pick<File, "name" | "type" | "size">,
  existingUploadCount = 0
): UploadValidationResult {
  if (existingUploadCount >= MAX_CUSTOM_UPLOADS) {
    return {
      ok: false,
      code: "limit-reached",
      message: `You can save up to ${MAX_CUSTOM_UPLOADS} custom images — remove one first.`,
    };
  }

  const normalizedType = file.type.trim().toLowerCase();
  const mimeAllowed =
    normalizedType.length > 0 && ALLOWED_UPLOAD_MIME_TYPES.has(normalizedType);
  const extAllowed = hasAllowedImageExtension(file.name);

  if (!mimeAllowed && !extAllowed) {
    return {
      ok: false,
      code: "unsupported-format",
      message:
        "Unsupported format. Please upload a JPG, PNG, WEBP, or HEIC image.",
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      code: "empty-file",
      message: "The selected file is empty.",
    };
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return {
      ok: false,
      code: "file-too-large",
      message: "Image exceeds the 5 MB file size limit.",
    };
  }

  return { ok: true };
}

/**
 * Validates minimum image resolution (>= 800px on the longer side, matching Flocus v2.6).
 */
export function validateImageDimensions(
  width: number,
  height: number
): UploadValidationResult {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return {
      ok: false,
      code: "read-error",
      message: "Could not read image dimensions.",
    };
  }

  if (Math.max(width, height) < MIN_UPLOAD_DIMENSION_PX) {
    return {
      ok: false,
      code: "dimensions-too-small",
      message: `Please use an image at least ${MIN_UPLOAD_DIMENSION_PX}px on its longer side.`,
    };
  }

  return { ok: true };
}

// ----------------------------------------------------------------------------
// Theme Library Attribute Filtering
// ----------------------------------------------------------------------------

function matchesTokenList(csv: string | undefined, target: string): boolean {
  if (!csv) return false;
  const normalizedTarget = target.trim().toLowerCase();
  return csv
    .split(",")
    .some((part) => part.trim().toLowerCase() === normalizedTarget);
}

export function matchesThemeFilters(
  theme: ThemeItem,
  filters: ThemeAttributeFilterState
): boolean {
  if (
    filters.brightness !== "All" &&
    theme.filters.brightness.toLowerCase() !== filters.brightness.toLowerCase()
  ) {
    return false;
  }

  if (
    filters.color !== "All" &&
    !matchesTokenList(theme.filters.color, filters.color)
  ) {
    return false;
  }

  if (
    filters.type !== "All" &&
    !matchesTokenList(theme.filters.type, filters.type)
  ) {
    return false;
  }

  return true;
}

export function filterThemesCatalog(
  themes: readonly ThemeItem[],
  filters: ThemeAttributeFilterState,
  category?: ThemeCategory
): ThemeItem[] {
  return themes.filter((theme) => {
    if (category && theme.category !== category) return false;
    return matchesThemeFilters(theme, filters);
  });
}

// ----------------------------------------------------------------------------
// Color Utilities (for WebGL shader uniform conversion)
// ----------------------------------------------------------------------------

export function hexToRgbNormalized(hex: string): [number, number, number] {
  const cleaned = hex.trim().replace(/^#/, "");
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16) / 255;
    const g = parseInt(cleaned[1] + cleaned[1], 16) / 255;
    const b = parseInt(cleaned[2] + cleaned[2], 16) / 255;
    return [r, g, b];
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16) / 255;
    const g = parseInt(cleaned.slice(2, 4), 16) / 255;
    const b = parseInt(cleaned.slice(4, 6), 16) / 255;
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return [r, g, b];
    }
  }
  return [0.45, 0.2, 1.0];
}

export function buildCssMeshFromShaderColors(
  colors: readonly [string, string, string, string]
): string {
  const [c0, c1, c2, c3] = colors;
  return [
    `radial-gradient(circle at 22% 26%, ${c0} 0%, transparent 56%)`,
    `radial-gradient(circle at 78% 28%, ${c1} 0%, transparent 58%)`,
    `radial-gradient(circle at 72% 78%, ${c2} 0%, transparent 58%)`,
    `radial-gradient(circle at 24% 80%, ${c3} 0%, transparent 56%)`,
    `linear-gradient(135deg, ${c1} 0%, ${c2} 50%, ${c0} 100%)`,
  ].join(", ");
}

export function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
