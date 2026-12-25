"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Film,
  ImagePlus,
  Layers,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import { ulid } from "ulid";
import type {
  CustomUploadTheme,
  DashboardMode,
  ThemeCategory,
  ThemeItem,
  YouTubeTheme,
} from "@/types";
import { THEME_CATEGORIES, THEMES_CATALOG } from "@/data/themes";
import { getClockFont } from "@/data/fonts";
import { useAppStore } from "@/store/useAppStore";
import {
  useEffectiveSettings,
  useSettingsStore,
} from "@/store/useSettingsStore";
import { justFocusDb } from "@/db/indexedDb";
import { BackgroundRenderer } from "./BackgroundRenderer";
import {
  ALLOWED_UPLOAD_ACCEPT,
  DEFAULT_THEME_FILTERS,
  GRAIN_OVERLAY_DATA_URI,
  MAX_CUSTOM_UPLOADS,
  MAX_YOUTUBE_VIDEOS,
  THEME_BRIGHTNESS_OPTIONS,
  THEME_COLOR_OPTIONS,
  THEME_LIBRARY_TABS,
  THEME_TYPE_OPTIONS,
  buildYouTubeThumbnailUrl,
  extractYouTubeVideoId,
  filterThemesCatalog,
  formatBytes,
  getModeRawThemeId,
  isHeicFile,
  resolveEffectiveTheme,
  validateCustomBackgroundFile,
  validateImageDimensions,
  type ThemeAttributeFilterState,
  type ThemeBrightnessFilter,
  type ThemeColorFilter,
  type ThemeLibraryTabId,
  type ThemeTypeFilter,
} from "./themeUtils";

const MODE_OPTIONS: ReadonlyArray<{ id: DashboardMode; label: string }> = [
  { id: "home", label: "Home" },
  { id: "focus", label: "Focus" },
  { id: "ambient", label: "Ambient" },
];

const PREVIEW_ROW_LIMIT = 3;

function formatHeroClock(date: Date, is24h: boolean): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: is24h ? "2-digit" : "numeric",
    minute: "2-digit",
    hour12: !is24h,
  }).format(date);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read file contents."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

function decodeImageInfo(
  dataUrl: string
): Promise<{ width: number; height: number; thumbDataUrl?: string } | null> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      let thumbDataUrl: string | undefined;
      try {
        const maxThumbWidth = 480;
        const scale = Math.min(1, maxThumbWidth / Math.max(width, 1));
        const tw = Math.max(1, Math.round(width * scale));
        const th = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, tw, th);
          thumbDataUrl = canvas.toDataURL("image/jpeg", 0.78);
        }
      } catch {
        // No thumbnail: the full image is too big to keep inside the settings
      }
      resolve({ width, height, thumbDataUrl });
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

interface CatalogThemeCardProps {
  theme: ThemeItem;
  isActive: boolean;
  onSelect: (themeId: string) => void;
  onApplyAll: (themeId: string, label: string) => void;
}

function CatalogThemeCard({
  theme,
  isActive,
  onSelect,
  onApplyAll,
}: CatalogThemeCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const backdropStyle =
    theme.gradient ?? theme.background ?? theme.fallbackGradient;
  const thumbSrc =
    theme.type === "image" || theme.type === "animated-scene"
      ? (theme.thumbUrl ?? theme.imageUrl ?? null)
      : null;

  return (
    <div className="group flex flex-col gap-1.5">
      <div className="relative">
        <button
          type="button"
          aria-pressed={isActive}
          onClick={() => onSelect(theme.id)}
          className={`relative block aspect-video w-full overflow-hidden rounded-xl border text-left transition-all duration-150 ${
            isActive
              ? "border-[var(--jf-accent)] ring-2 ring-[var(--jf-accent)]/75"
              : "border-[var(--jf-border)] hover:border-[var(--jf-border-strong)]"
          }`}
          style={{ background: backdropStyle }}
        >
          {thumbSrc && !imgFailed && (
            <img
              src={thumbSrc}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.03]"
            />
          )}

          {theme.grain && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.09] mix-blend-overlay"
              style={{ backgroundImage: GRAIN_OVERLAY_DATA_URI }}
            />
          )}

          {(theme.type === "animated" || theme.type === "animated-scene") && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-white backdrop-blur-md"
            >
              {theme.type === "animated" ? (
                <Sparkles className="size-2.5" />
              ) : (
                <Play className="size-2.5 fill-current" />
              )}
              <span>Animated</span>
            </span>
          )}

          {isActive && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-2 right-2 inline-flex size-5 items-center justify-center rounded-full bg-[var(--jf-accent)] text-white shadow-md"
            >
              <Check className="size-3 stroke-[2.5]" />
            </span>
          )}

          <span className="sr-only">{theme.name}</span>
        </button>

        <button
          type="button"
          onClick={() => onApplyAll(theme.id, theme.name)}
          aria-label={`Apply ${theme.name} to all modes`}
          className="absolute right-2 bottom-2 z-10 rounded-full border border-white/20 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:border-[var(--jf-accent)] hover:bg-[var(--jf-accent)] focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        >
          Apply to all modes
        </button>
      </div>

      <span
        className={`truncate text-center text-xs font-medium ${
          isActive ? "text-white" : "text-[var(--jf-fg-muted)]"
        }`}
      >
        {theme.name}
      </span>
    </div>
  );
}

export interface SettingsThemesPanelProps {
  /** Optional initial mode tab (defaults to active `useAppStore().dashboardMode`). */
  initialMode?: DashboardMode;
  className?: string;
}

export function SettingsThemesPanel({
  initialMode,
  className = "",
}: SettingsThemesPanelProps) {
  const activeDashboardMode = useAppStore((s) => s.dashboardMode);
  const completeChecklistItem = useAppStore((s) => s.completeChecklistItem);
  const pushToast = useAppStore((s) => s.pushToast);

  const effectiveSettings = useEffectiveSettings();
  const setModeTheme = useSettingsStore((s) => s.setModeTheme);
  const applyThemeToAllModes = useSettingsStore((s) => s.applyThemeToAllModes);
  const updateGroup = useSettingsStore((s) => s.updateGroup);

  const [selectedMode, setSelectedMode] = useState<DashboardMode>(
    initialMode ?? activeDashboardMode
  );
  const [now, setNow] = useState<Date>(() => new Date());
  const [appliedAllFeedback, setAppliedAllFeedback] = useState(false);

  // Custom Background accordion & upload / video states
  const [customExpanded, setCustomExpanded] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [youtubeInput, setYoutubeInput] = useState("");
  const [youtubeTitleInput, setYoutubeTitleInput] = useState("");
  const [youtubeError, setYoutubeError] = useState<string | null>(null);
  const [dbThumbMap, setDbThumbMap] = useState<Record<string, string>>({});

  // Theme Library tab, attribute filters & per-category expansion
  const [activeCategoryTab, setActiveCategoryTab] =
    useState<ThemeLibraryTabId>("all");
  const [filters, setFilters] = useState<ThemeAttributeFilterState>(
    DEFAULT_THEME_FILTERS
  );
  const [expandedCategories, setExpandedCategories] = useState<
    Record<string, boolean>
  >({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const customSectionRef = useRef<HTMLElement | null>(null);
  const appliedTimerRef = useRef<number | null>(null);

  const customPanelId = useId();
  const fileInputId = useId();
  const youtubeInputId = useId();
  const youtubeTitleId = useId();
  const brightnessFilterId = useId();
  const colorFilterId = useId();
  const typeFilterId = useId();

  // Live clock tick for Hero Preview Card
  useEffect(() => {
    const interval = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  // Cleanup feedback timer on unmount
  useEffect(() => {
    return () => {
      if (appliedTimerRef.current !== null) {
        window.clearTimeout(appliedTimerRef.current);
      }
    };
  }, []);

  // Load any stored custom image previews from IndexedDB when metadata lacks inline thumbDataUrl
  const uploads = effectiveSettings.customBackgrounds.uploads;
  const videos = effectiveSettings.themes.videos;

  useEffect(() => {
    const missingIds = uploads
      .filter((u) => !u.thumbDataUrl && !dbThumbMap[u.id])
      .map((u) => u.id);
    if (missingIds.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missingIds.map(async (id) => {
        const rec = await justFocusDb.getCustomTheme(id);
        return rec?.dataUrl ? ([id, rec.dataUrl] as const) : null;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const updates: Record<string, string> = {};
      for (const pair of pairs) {
        if (pair) updates[pair[0]] = pair[1];
      }
      if (Object.keys(updates).length > 0) {
        setDbThumbMap((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [uploads, dbThumbMap]);

  const currentModeRawThemeId = getModeRawThemeId(
    selectedMode,
    effectiveSettings
  );

  const previewResolved = useMemo(
    () =>
      resolveEffectiveTheme(selectedMode, effectiveSettings, {
        respectFlipOverride: false,
        respectRandomizer: false,
      }),
    [selectedMode, effectiveSettings]
  );

  const activeClockFont = useMemo(
    () => getClockFont(effectiveSettings.clock.clockFont),
    [effectiveSettings.clock.clockFont]
  );

  const hasActiveAttributeFilters =
    filters.brightness !== "All" ||
    filters.color !== "All" ||
    filters.type !== "All";

  const customItemsCount = uploads.length + videos.length;

  // The randomizer overrides saved themes, so an explicit pick turns it off
  const stopRandomizer = useCallback(() => {
    if (useSettingsStore.getState().settings.extras.randomTheme !== "disabled") {
      updateGroup("extras", { randomTheme: "disabled" });
    }
  }, [updateGroup]);

  const handleSelectTheme = useCallback(
    (themeId: string) => {
      stopRandomizer();
      setModeTheme(selectedMode, themeId);
      completeChecklistItem("theme");
    },
    [selectedMode, setModeTheme, completeChecklistItem, stopRandomizer]
  );

  const handleApplyAllModes = useCallback(
    (themeId: string, label?: string) => {
      stopRandomizer();
      applyThemeToAllModes(themeId);
      completeChecklistItem("theme");
      setAppliedAllFeedback(true);
      if (appliedTimerRef.current !== null) {
        window.clearTimeout(appliedTimerRef.current);
      }
      appliedTimerRef.current = window.setTimeout(() => {
        setAppliedAllFeedback(false);
      }, 1800);
      pushToast(
        label
          ? `Applied "${label}" to Home, Focus, and Ambient.`
          : "Applied theme to all modes.",
        { tone: "success", durationMs: 2600 }
      );
    },
    [applyThemeToAllModes, completeChecklistItem, pushToast, stopRandomizer]
  );

  const handleModeTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % MODE_OPTIONS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + MODE_OPTIONS.length) % MODE_OPTIONS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = MODE_OPTIONS.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      setSelectedMode(MODE_OPTIONS[nextIndex].id);
    }
  };

  // Custom image upload pipeline
  const processUploadFile = useCallback(
    async (file: File) => {
      setUploadError(null);

      const fileCheck = validateCustomBackgroundFile(file, uploads.length);
      if (!fileCheck.ok) {
        setUploadError(fileCheck.message);
        return;
      }

      setIsUploading(true);
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const decoded = await decodeImageInfo(dataUrl);

        if (decoded) {
          const dimCheck = validateImageDimensions(
            decoded.width,
            decoded.height
          );
          if (!dimCheck.ok) {
            setUploadError(dimCheck.message);
            return;
          }
        } else {
          setUploadError(
            isHeicFile(file)
              ? "This browser can't show HEIC photos. Please convert it to JPG first."
              : "Unable to decode this image. Please try another JPG, PNG, or WEBP file."
          );
          return;
        }

        const id = ulid();
        const createdAt = Date.now();
        const displayName = file.name.replace(/\.[^.]+$/, "") || "Custom Image";
        const mimeType = file.type || "image/jpeg";

        await justFocusDb.putCustomTheme({
          id,
          name: displayName,
          mimeType,
          blob: file,
          dataUrl,
          width: decoded.width,
          height: decoded.height,
          sizeBytes: file.size,
          createdAt,
        });

        const nextMeta: CustomUploadTheme = {
          id,
          name: displayName,
          mimeType,
          createdAt,
          width: decoded.width,
          height: decoded.height,
          sizeBytes: file.size,
          thumbDataUrl: decoded.thumbDataUrl,
        };

        const latestUploads =
          useSettingsStore.getState().settings.customBackgrounds.uploads;
        updateGroup("customBackgrounds", {
          uploads: [nextMeta, ...latestUploads],
        });

        handleSelectTheme(`upload|${id}`);
        pushToast(`Uploaded "${displayName}"`, {
          tone: "success",
          durationMs: 2600,
        });
      } catch {
        setUploadError("Upload failed. Please try again.");
      } finally {
        setIsUploading(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      }
    },
    [uploads.length, updateGroup, handleSelectTheme, pushToast]
  );

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void processUploadFile(file);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processUploadFile(file);
    }
  };

  const handleDeleteUpload = useCallback(
    async (upload: CustomUploadTheme) => {
      if (!window.confirm(`Delete "${upload.name}" from all your devices?`)) return;
      await justFocusDb.deleteCustomTheme(upload.id);
      const currentSettings = useSettingsStore.getState().settings;
      const remaining = currentSettings.customBackgrounds.uploads.filter(
        (item) => item.id !== upload.id
      );
      updateGroup("customBackgrounds", { uploads: remaining });

      const targetKey = `upload|${upload.id}`;
      if (currentSettings.homeTheme.homeTheme === targetKey) {
        setModeTheme("home", "Thermal");
      }
      if (currentSettings.focusTheme.focusTheme === targetKey) {
        setModeTheme("focus", "Thermal");
      }
      if (currentSettings.ambientTheme.ambientTheme === targetKey) {
        setModeTheme("ambient", "TotoForest");
      }
    },
    [updateGroup, setModeTheme]
  );

  // YouTube Video Background pipeline
  const handleAddYouTubeVideo = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setYoutubeError(null);

    if (videos.length >= MAX_YOUTUBE_VIDEOS) {
      setYoutubeError(
        `You can save up to ${MAX_YOUTUBE_VIDEOS} video backgrounds — remove one first.`
      );
      return;
    }

    const videoId = extractYouTubeVideoId(youtubeInput);
    if (!videoId) {
      setYoutubeError(
        "Please paste a valid YouTube video URL (youtube.com or youtu.be)."
      );
      return;
    }

    if (videos.some((item) => item.videoId === videoId)) {
      setYoutubeError("This YouTube video is already saved.");
      return;
    }

    const trimmedTitle = youtubeTitleInput.trim();
    const newVideo: YouTubeTheme = {
      id: videoId,
      videoId,
      url: youtubeInput.trim(),
      title: trimmedTitle || `YouTube Video (${videoId.slice(0, 6)})`,
      thumbnailUrl: buildYouTubeThumbnailUrl(videoId),
      createdAt: Date.now(),
    };

    const latestVideos = useSettingsStore.getState().settings.themes.videos;
    updateGroup("themes", {
      videos: [newVideo, ...latestVideos],
    });

    setYoutubeInput("");
    setYoutubeTitleInput("");
    handleSelectTheme(`youtube|${videoId}`);
    pushToast("Saved YouTube video background.", {
      tone: "success",
      durationMs: 2600,
    });
  };

  const handleDeleteYouTubeVideo = useCallback(
    (video: YouTubeTheme) => {
      const currentSettings = useSettingsStore.getState().settings;
      const remaining = currentSettings.themes.videos.filter(
        (item) => item.videoId !== video.videoId
      );
      updateGroup("themes", { videos: remaining });

      const targetKey = `youtube|${video.videoId}`;
      if (currentSettings.homeTheme.homeTheme === targetKey) {
        setModeTheme("home", "Thermal");
      }
      if (currentSettings.focusTheme.focusTheme === targetKey) {
        setModeTheme("focus", "Thermal");
      }
      if (currentSettings.ambientTheme.ambientTheme === targetKey) {
        setModeTheme("ambient", "TotoForest");
      }
    },
    [updateGroup, setModeTheme]
  );

  const toggleCategoryExpanded = (categoryKey: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [categoryKey]: !prev[categoryKey],
    }));
  };

  // Filtered catalog sections for Theme Library
  const filteredCategorySections = useMemo(() => {
    const categoriesToShow: readonly (typeof THEME_CATEGORIES)[number][] =
      activeCategoryTab === "all"
        ? THEME_CATEGORIES
        : activeCategoryTab === "custom"
          ? []
          : THEME_CATEGORIES.filter((c) => c.id === activeCategoryTab);

    return categoriesToShow
      .map((category) => ({
        category,
        items: filterThemesCatalog(
          THEMES_CATALOG,
          filters,
          category.id as ThemeCategory
        ),
      }))
      .filter((section) => section.items.length > 0);
  }, [activeCategoryTab, filters]);

  const isThemeActiveForSelectedMode = useCallback(
    (candidateId: string): boolean => {
      return (
        previewResolved.rawId.toLowerCase() === candidateId.toLowerCase() ||
        currentModeRawThemeId.toLowerCase() === candidateId.toLowerCase()
      );
    },
    [previewResolved.rawId, currentModeRawThemeId]
  );

  const openCustomUploader = () => {
    setCustomExpanded(true);
    customSectionRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  };

  const renderCustomCards = (limit?: number) => {
    type CombinedCustomItem =
      | { kind: "upload"; item: CustomUploadTheme }
      | { kind: "youtube"; item: YouTubeTheme };

    const combined: CombinedCustomItem[] = [
      ...uploads.map((item) => ({ kind: "upload" as const, item })),
      ...videos.map((item) => ({ kind: "youtube" as const, item })),
    ];

    const visible =
      typeof limit === "number" ? combined.slice(0, limit) : combined;

    return (
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        {visible.map((entry) => {
          if (entry.kind === "upload") {
            const upload = entry.item;
            const themeKey = `upload|${upload.id}`;
            const isActive = isThemeActiveForSelectedMode(themeKey);
            const previewSrc = upload.thumbDataUrl ?? dbThumbMap[upload.id];

            return (
              <div key={themeKey} className="group flex flex-col gap-1.5">
                <div className="relative">
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleSelectTheme(themeKey)}
                    className={`relative block aspect-video w-full overflow-hidden rounded-xl border bg-[#151521] text-left transition-all duration-150 ${
                      isActive
                        ? "border-[var(--jf-accent)] ring-2 ring-[var(--jf-accent)]/75"
                        : "border-[var(--jf-border)] hover:border-[var(--jf-border-strong)]"
                    }`}
                  >
                    {previewSrc ? (
                      <img
                        src={previewSrc}
                        alt=""
                        className="h-full w-full object-cover object-center"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--jf-fg-subtle)]">
                        <ImagePlus className="size-5" />
                      </div>
                    )}

                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md"
                    >
                      Image
                    </span>

                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute bottom-2 left-2 inline-flex size-5 items-center justify-center rounded-full bg-[var(--jf-accent)] text-white shadow-md"
                      >
                        <Check className="size-3 stroke-[2.5]" />
                      </span>
                    )}
                    <span className="sr-only">{upload.name}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleDeleteUpload(upload)}
                    aria-label={`Delete custom image ${upload.name}`}
                    className="absolute top-2 right-2 z-10 inline-flex size-6 items-center justify-center rounded-full bg-black/75 text-white/80 opacity-0 backdrop-blur-md transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-red-500 hover:text-white focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleApplyAllModes(themeKey, upload.name)}
                    aria-label={`Apply ${upload.name} to all modes`}
                    className="absolute right-2 bottom-2 z-10 rounded-full border border-white/20 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:border-[var(--jf-accent)] hover:bg-[var(--jf-accent)] focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    Apply to all modes
                  </button>
                </div>

                <span
                  className={`truncate text-center text-xs font-medium ${
                    isActive ? "text-white" : "text-[var(--jf-fg-muted)]"
                  }`}
                >
                  {upload.name}
                </span>
              </div>
            );
          }

          const video = entry.item;
          const themeKey = `youtube|${video.videoId}`;
          const isActive = isThemeActiveForSelectedMode(themeKey);
          const thumbUrl =
            video.thumbnailUrl ?? buildYouTubeThumbnailUrl(video.videoId);

          return (
            <div key={themeKey} className="group flex flex-col gap-1.5">
              <div className="relative">
                <button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleSelectTheme(themeKey)}
                  className={`relative block aspect-video w-full overflow-hidden rounded-xl border bg-[#151521] text-left transition-all duration-150 ${
                    isActive
                      ? "border-[var(--jf-accent)] ring-2 ring-[var(--jf-accent)]/75"
                      : "border-[var(--jf-border)] hover:border-[var(--jf-border-strong)]"
                  }`}
                >
                  <img
                    src={thumbUrl}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-cover object-center"
                  />

                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md"
                  >
                    <Film className="size-2.5" />
                    <span>Video</span>
                  </span>

                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-2 left-2 inline-flex size-5 items-center justify-center rounded-full bg-[var(--jf-accent)] text-white shadow-md"
                    >
                      <Check className="size-3 stroke-[2.5]" />
                    </span>
                  )}
                  <span className="sr-only">{video.title}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteYouTubeVideo(video)}
                  aria-label={`Delete video ${video.title}`}
                  className="absolute top-2 right-2 z-10 inline-flex size-6 items-center justify-center rounded-full bg-black/75 text-white/80 opacity-0 backdrop-blur-md transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-red-500 hover:text-white focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleApplyAllModes(themeKey, video.title)}
                  aria-label={`Apply ${video.title} to all modes`}
                  className="absolute right-2 bottom-2 z-10 rounded-full border border-white/20 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 hover:border-[var(--jf-accent)] hover:bg-[var(--jf-accent)] focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  Apply to all modes
                </button>
              </div>

              <span
                className={`truncate text-center text-xs font-medium ${
                  isActive ? "text-white" : "text-[var(--jf-fg-muted)]"
                }`}
              >
                {video.title}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className={`flex flex-col gap-5 text-[var(--jf-fg)] ${className}`}>
      {/* Header */}
      <header>
        <h2 className="text-2xl font-bold tracking-tight text-white">Themes</h2>
        <p className="mt-1 text-sm text-[var(--jf-fg-muted)]">
          Pick your theme for each mode.
        </p>
      </header>

      {/* Top Mode Segmented Pill (Home | Focus | Ambient) */}
      <div
        role="tablist"
        aria-label="Theme mode"
        className="inline-flex w-fit items-center gap-1 rounded-xl border border-[var(--jf-border)] bg-[var(--jf-bg-card-elevated)] p-1"
      >
        {MODE_OPTIONS.map((modeOption, index) => {
          const isSelected = selectedMode === modeOption.id;
          return (
            <button
              key={modeOption.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setSelectedMode(modeOption.id)}
              onKeyDown={(e) => handleModeTabKeyDown(e, index)}
              className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors duration-150 ${
                isSelected
                  ? "bg-[var(--jf-accent)] text-white shadow-sm"
                  : "text-[var(--jf-fg-muted)] hover:bg-white/6 hover:text-white"
              }`}
            >
              {modeOption.label}
            </button>
          );
        })}
      </div>

      {/* Live 16:9 Hero Preview Card */}
      <div
        data-testid="theme-hero-preview"
        className="group relative aspect-video w-full overflow-hidden rounded-2xl border border-[var(--jf-border)] shadow-[var(--jf-shadow-card)]"
      >
        <BackgroundRenderer
          modeOverride={selectedMode}
          themeIdOverride={currentModeRawThemeId}
          previewMode
          className="absolute inset-0"
        />

        {/* Centered Live Clock Time */}
        <div className="pointer-events-none relative z-10 flex h-full w-full items-center justify-center">
          <span
            suppressHydrationWarning
            className={`text-4xl tracking-tight tabular-nums sm:text-5xl ${
              previewResolved.isLight
                ? "text-[#111118]"
                : "text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.45)]"
            }`}
            style={{
              fontFamily: activeClockFont.fontFamily,
              fontWeight: activeClockFont.fontWeight,
              letterSpacing: activeClockFont.letterSpacing,
            }}
          >
            {formatHeroClock(now, effectiveSettings.clock.clockStyle === "24h")}
          </span>
        </div>

        {/* Bottom-left Theme Name Badge (+ optional override badges) */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-1.5">
          <span
            data-testid="hero-theme-name"
            className="rounded-full border border-white/15 bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur-md"
          >
            {previewResolved.displayName}
          </span>

          {effectiveSettings.extras.randomTheme !== "disabled" && (
            <span className="rounded-full border border-[var(--jf-accent)]/50 bg-[var(--jf-accent)]/80 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
              Randomizer on
            </span>
          )}
        </div>

        {/* Hover / Focus-Within "Apply to all modes" shortcut */}
        <button
          type="button"
          onClick={() =>
            handleApplyAllModes(
              currentModeRawThemeId,
              previewResolved.displayName
            )
          }
          className={`absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition-all duration-150 focus-visible:opacity-100 ${
            appliedAllFeedback
              ? "border-emerald-400/60 bg-emerald-600/90 text-white opacity-100"
              : "border-white/20 bg-black/65 text-white opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:border-[var(--jf-accent)] hover:bg-[var(--jf-accent)]"
          }`}
        >
          {appliedAllFeedback ? (
            <>
              <Check className="size-3.5" />
              <span>Applied to all modes</span>
            </>
          ) : (
            <>
              <Layers className="size-3.5" />
              <span>Apply to all modes</span>
            </>
          )}
        </button>
      </div>

      {/* Expandable Custom Background Card */}
      <section
        ref={customSectionRef}
        className="overflow-hidden rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)]"
      >
        <h3 className="m-0">
          <button
            type="button"
            aria-expanded={customExpanded}
            aria-controls={customPanelId}
            onClick={() => setCustomExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-white/[0.03]"
          >
            <span className="flex items-center gap-2.5">
              <span className="text-base font-semibold text-white">
                Custom Background
              </span>
              {customItemsCount > 0 && (
                <span className="rounded-full bg-[var(--jf-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[#c4a5ff]">
                  {customItemsCount} saved
                </span>
              )}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`size-4 text-[var(--jf-fg-muted)] transition-transform duration-200 ${
                customExpanded ? "rotate-180" : ""
              }`}
            />
          </button>
        </h3>

        {customExpanded && (
          <div
            id={customPanelId}
            className="flex flex-col gap-6 border-t border-[var(--jf-border)] px-5 py-5"
          >
            {/* Drag-and-Drop Image Upload */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">
                  Upload Image
                </span>
                <span className="text-xs text-[var(--jf-fg-subtle)]">
                  {uploads.length} / {MAX_CUSTOM_UPLOADS} saved
                </span>
              </div>

              <div
                onDragEnter={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDrop}
                className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
                  isDragOver
                    ? "border-[var(--jf-accent)] bg-[var(--jf-accent-soft)]"
                    : "border-[var(--jf-border-strong)] bg-white/[0.02] hover:border-white/30"
                }`}
              >
                <div className="flex size-10 items-center justify-center rounded-full bg-white/[0.06] text-[var(--jf-fg-muted)]">
                  <Upload className="size-5" aria-hidden="true" />
                </div>

                <div className="text-sm text-[var(--jf-fg-muted)]">
                  Drag and drop an image, or{" "}
                  <label
                    htmlFor={fileInputId}
                    className="cursor-pointer font-medium text-[#b88cff] underline underline-offset-2 hover:text-white"
                  >
                    browse
                  </label>
                </div>

                <p className="text-xs text-[var(--jf-fg-subtle)]">
                  JPG, PNG, WEBP, HEIC (max 5MB, min 800px)
                </p>

                <input
                  ref={fileInputRef}
                  id={fileInputId}
                  type="file"
                  accept={ALLOWED_UPLOAD_ACCEPT}
                  disabled={isUploading}
                  onChange={handleFileInputChange}
                  className="sr-only"
                />

                {isUploading && (
                  <p className="text-xs font-medium text-[#b88cff]">
                    Processing image…
                  </p>
                )}
              </div>

              {uploadError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                >
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0 text-red-400"
                    aria-hidden="true"
                  />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploads.length > 0 && (
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {uploads.map((upload) => {
                    const themeKey = `upload|${upload.id}`;
                    const isActive = isThemeActiveForSelectedMode(themeKey);
                    const previewSrc =
                      upload.thumbDataUrl ?? dbThumbMap[upload.id];
                    return (
                      <li
                        key={upload.id}
                        className={`flex items-center gap-3 rounded-xl border p-2 transition-colors ${
                          isActive
                            ? "border-[var(--jf-accent)] bg-[var(--jf-accent-soft)]"
                            : "border-[var(--jf-border)] bg-white/[0.02]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectTheme(themeKey)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <div className="h-10 w-16 shrink-0 overflow-hidden rounded-lg bg-[#151521]">
                            {previewSrc && (
                              <img
                                src={previewSrc}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-white">
                              {upload.name}
                            </p>
                            <p className="text-[11px] text-[var(--jf-fg-subtle)]">
                              {[
                                upload.width && upload.height
                                  ? `${upload.width}×${upload.height}`
                                  : null,
                                formatBytes(upload.sizeBytes),
                              ]
                                .filter(Boolean)
                                .join(" · ") || "Custom image"}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteUpload(upload)}
                          aria-label={`Remove ${upload.name}`}
                          className="rounded-lg p-1.5 text-[var(--jf-fg-subtle)] hover:bg-red-500/20 hover:text-red-300"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Divider */}
            <div className="h-px bg-[var(--jf-border)]" />

            {/* Video Backgrounds (YouTube) */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Video
                    className="size-4 text-[var(--jf-accent)]"
                    aria-hidden="true"
                  />
                  <h4 className="text-sm font-semibold text-white">
                    Video Backgrounds
                  </h4>
                </div>
                <span className="text-xs text-[var(--jf-fg-subtle)]">
                  {videos.length} / {MAX_YOUTUBE_VIDEOS} saved
                </span>
              </div>

              <p className="text-xs text-[var(--jf-fg-muted)]">
                Save up to {MAX_YOUTUBE_VIDEOS} YouTube videos for muted looping
                backgrounds.
              </p>

              <form
                onSubmit={handleAddYouTubeVideo}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                  <div className="flex-1">
                    <label htmlFor={youtubeInputId} className="sr-only">
                      YouTube video URL
                    </label>
                    <input
                      id={youtubeInputId}
                      type="text"
                      value={youtubeInput}
                      onChange={(e) => {
                        setYoutubeInput(e.target.value);
                        if (youtubeError) setYoutubeError(null);
                      }}
                      placeholder="Paste YouTube video link (youtube.com or youtu.be)…"
                      aria-invalid={youtubeError ? "true" : undefined}
                      className="w-full rounded-xl border border-[var(--jf-border-hover)] bg-[#151521] px-3 py-2 text-xs text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
                    />
                  </div>
                  <div className="sm:w-36">
                    <label htmlFor={youtubeTitleId} className="sr-only">
                      Optional video label
                    </label>
                    <input
                      id={youtubeTitleId}
                      type="text"
                      maxLength={32}
                      value={youtubeTitleInput}
                      onChange={(e) => setYoutubeTitleInput(e.target.value)}
                      placeholder="Label (optional)"
                      className="w-full rounded-xl border border-[var(--jf-border-hover)] bg-[#151521] px-3 py-2 text-xs text-white placeholder:text-[var(--jf-fg-subtle)] focus:border-[var(--jf-accent)] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="shrink-0 rounded-xl bg-[var(--jf-accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--jf-accent-hover)] disabled:opacity-50"
                >
                  Save Video
                </button>
              </form>

              {youtubeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                >
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0 text-red-400"
                    aria-hidden="true"
                  />
                  <span>{youtubeError}</span>
                </div>
              )}

              {videos.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {videos.map((video) => {
                    const themeKey = `youtube|${video.videoId}`;
                    const isActive = isThemeActiveForSelectedMode(themeKey);
                    const thumbUrl =
                      video.thumbnailUrl ??
                      buildYouTubeThumbnailUrl(video.videoId);
                    return (
                      <div
                        key={video.videoId}
                        className={`group relative overflow-hidden rounded-xl border transition-all ${
                          isActive
                            ? "border-[var(--jf-accent)] ring-2 ring-[var(--jf-accent)]/70"
                            : "border-[var(--jf-border)] hover:border-[var(--jf-border-strong)]"
                        }`}
                      >
                        <button
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => handleSelectTheme(themeKey)}
                          className="block w-full text-left"
                        >
                          <div className="relative aspect-video w-full bg-[#151521]">
                            <img
                              src={thumbUrl}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                            <span
                              aria-hidden="true"
                              className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-md"
                            >
                              <Play className="size-2.5 fill-current" />
                              <span>YouTube</span>
                            </span>
                          </div>
                          <div className="bg-[#11111b] px-2.5 py-1.5">
                            <p className="truncate text-xs font-medium text-white">
                              {video.title}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteYouTubeVideo(video)}
                          aria-label={`Delete YouTube video ${video.title}`}
                          className="absolute top-1.5 right-1.5 inline-flex size-6 items-center justify-center rounded-full bg-black/75 text-white/85 opacity-0 backdrop-blur-md transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-red-500 hover:text-white focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Theme Library Card */}
      <section className="flex flex-col gap-5 rounded-2xl border border-[var(--jf-border)] bg-[var(--jf-bg-card)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-white">Theme Library</h3>
          {hasActiveAttributeFilters && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_THEME_FILTERS)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--jf-border)] bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-[var(--jf-fg-muted)] hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="size-3" />
              <span>Reset filters</span>
            </button>
          )}
        </div>

        {/* Category Filter Pills */}
        <div
          role="group"
          aria-label="Theme categories"
          className="flex flex-wrap gap-1.5"
        >
          {THEME_LIBRARY_TABS.map((tab) => {
            const isSelected = activeCategoryTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setActiveCategoryTab(tab.id)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                  isSelected
                    ? "bg-[var(--jf-accent)] text-white"
                    : "bg-white/[0.06] text-[var(--jf-fg-muted)] hover:bg-white/[0.12] hover:text-white"
                }`}
              >
                {tab.label}
                {tab.id === "custom" && customItemsCount > 0
                  ? ` (${customItemsCount})`
                  : ""}
              </button>
            );
          })}
        </div>

        {/* Attribute Filter Dropdowns (Brightness, Color, Type) */}
        {activeCategoryTab !== "custom" && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <label
                htmlFor={brightnessFilterId}
                className="text-[11px] font-medium text-[var(--jf-fg-subtle)]"
              >
                Brightness
              </label>
              <select
                id={brightnessFilterId}
                value={filters.brightness}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    brightness: e.target.value as ThemeBrightnessFilter,
                  }))
                }
                className="rounded-xl border border-[var(--jf-border-hover)] bg-[#151521] px-3 py-1.5 text-xs text-white [color-scheme:dark] focus:border-[var(--jf-accent)] focus:outline-none"
              >
                {THEME_BRIGHTNESS_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option === "All" ? "All Brightness" : option}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor={colorFilterId}
                className="text-[11px] font-medium text-[var(--jf-fg-subtle)]"
              >
                Color
              </label>
              <select
                id={colorFilterId}
                value={filters.color}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    color: e.target.value as ThemeColorFilter,
                  }))
                }
                className="rounded-xl border border-[var(--jf-border-hover)] bg-[#151521] px-3 py-1.5 text-xs text-white [color-scheme:dark] focus:border-[var(--jf-accent)] focus:outline-none"
              >
                {THEME_COLOR_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option === "All" ? "All Colors" : option}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor={typeFilterId}
                className="text-[11px] font-medium text-[var(--jf-fg-subtle)]"
              >
                Type
              </label>
              <select
                id={typeFilterId}
                value={filters.type}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    type: e.target.value as ThemeTypeFilter,
                  }))
                }
                className="rounded-xl border border-[var(--jf-border-hover)] bg-[#151521] px-3 py-1.5 text-xs text-white [color-scheme:dark] focus:border-[var(--jf-accent)] focus:outline-none"
              >
                {THEME_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option === "All" ? "All Types" : option}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Custom Tab Content */}
        {activeCategoryTab === "custom" ? (
          customItemsCount > 0 ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-white">
                  Your Custom Backgrounds
                </h4>
                <button
                  type="button"
                  onClick={openCustomUploader}
                  className="text-xs font-medium text-[#b88cff] hover:text-white"
                >
                  + Add image or video
                </button>
              </div>
              {renderCustomCards()}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--jf-border-hover)] px-4 py-8 text-center">
              <ImagePlus
                className="size-6 text-[var(--jf-fg-subtle)]"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-white">
                  No custom backgrounds yet
                </p>
                <p className="mt-0.5 text-xs text-[var(--jf-fg-muted)]">
                  Upload your own wallpapers or save looping YouTube videos.
                </p>
              </div>
              <button
                type="button"
                onClick={openCustomUploader}
                className="rounded-full bg-[var(--jf-accent)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--jf-accent-hover)]"
              >
                Add Custom Background
              </button>
            </div>
          )
        ) : (
          <div className="flex flex-col gap-6">
            {/* Show user's Custom row at top of "All" view when items exist & filters are clear */}
            {activeCategoryTab === "all" &&
              !hasActiveAttributeFilters &&
              customItemsCount > 0 && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">Custom</h4>
                    {customItemsCount > PREVIEW_ROW_LIMIT && (
                      <button
                        type="button"
                        aria-expanded={Boolean(expandedCategories.custom)}
                        onClick={() => toggleCategoryExpanded("custom")}
                        className="text-xs font-medium text-[var(--jf-fg-muted)] transition-colors hover:text-white"
                      >
                        {expandedCategories.custom
                          ? "Show less"
                          : `See all (${customItemsCount})`}
                      </button>
                    )}
                  </div>
                  {renderCustomCards(
                    expandedCategories.custom ? undefined : PREVIEW_ROW_LIMIT
                  )}
                </div>
              )}

            {/* Catalog Category Sections */}
            {filteredCategorySections.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--jf-border-hover)] px-4 py-8 text-center">
                <p className="text-sm font-medium text-white">
                  No themes match these filters
                </p>
                <p className="text-xs text-[var(--jf-fg-muted)]">
                  Try widening your Brightness, Color, or Type filter.
                </p>
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_THEME_FILTERS)}
                  className="rounded-full bg-white/10 px-4 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              filteredCategorySections.map(({ category, items }) => {
                const isSingleCategoryMode = activeCategoryTab !== "all";
                const isExpanded =
                  isSingleCategoryMode || Boolean(expandedCategories[category.id]);
                const visibleItems = isExpanded
                  ? items
                  : items.slice(0, PREVIEW_ROW_LIMIT);

                return (
                  <div
                    key={category.id}
                    data-category-section={category.id}
                    className="flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-semibold text-white">
                        {category.label}
                      </h4>

                      {!isSingleCategoryMode &&
                        items.length > PREVIEW_ROW_LIMIT && (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleCategoryExpanded(category.id)}
                            className="text-xs font-medium text-[var(--jf-fg-muted)] transition-colors hover:text-white"
                          >
                            {isExpanded
                              ? "Show less"
                              : `See all (${items.length})`}
                          </button>
                        )}

                      {isSingleCategoryMode && (
                        <span className="text-xs text-[var(--jf-fg-subtle)]">
                          {items.length} themes
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                      {visibleItems.map((theme) => (
                        <CatalogThemeCard
                          key={theme.id}
                          theme={theme}
                          isActive={isThemeActiveForSelectedMode(theme.id)}
                          onSelect={handleSelectTheme}
                          onApplyAll={handleApplyAllModes}
                        />
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </section>
    </div>
  );
}
