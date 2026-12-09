// ============================================================================
// JustFocus — Shared Domain Contracts & Type Definitions
// Clean-room replication of Flocus v2.6 (all features unlocked by default)
// ============================================================================

export type DashboardMode = "home" | "focus" | "ambient";

export type TimerMode =
  | "pomodoro"
  | "countdown"
  | "stopwatch"
  | "animedoro"
  | "fiftytwo"
  | "task";

export type TimerPhase =
  | "pomodoro"
  | "shortBreak"
  | "longBreak"
  | "countdown"
  | "stopwatch"
  | "task";

export type TimerStyle =
  | "default"
  | "flip"
  | "bar"
  | "gauge"
  | "dotmatrix"
  | "pie";

export type FlipThemeId =
  | "black"
  | "white"
  | "sakura"
  | "sky"
  | "matcha"
  | "lofi"
  | "peach"
  | "honey"
  | "cream";

export type ClockFontId =
  | "Default"
  | "Default Thin"
  | "Soft"
  | "Bubble"
  | "Minimal Light"
  | "Minimal"
  | "Serif"
  | "Serif Condensed"
  | "Sporty"
  | "Heavy Wide"
  | "Digital"
  | "Handwritten";

export type ClockScale = 1 | 1.35 | 1.8;

export type ClockFormat = "12h" | "24h";

export type AlertSoundId =
  | "sparkle"
  | "TrainArrival"
  | "CommuterJingle"
  | "gameShow"
  | "airport"
  | "soft"
  | "chime"
  | "piano"
  | "success"
  | "levelUp"
  | "applause"
  | "none";

export type ThemeCategory =
  | "gradients"
  | "abstract"
  | "scenic"
  | "nature"
  | "urban"
  | "interior"
  | "animated";

export type ThemeRenderType =
  | "gradient"
  | "color"
  | "abstract"
  | "photo"
  | "animated"
  | "animated-scene";

export type AnimatedSceneEffect = "rain" | "embers" | "snow";

export interface ThemeFilters {
  type?: string;
  environment?: string;
  brightness: "Light" | "Dark";
  color?: string;
}

export interface ThemeItem {
  id: string;
  name: string;
  category: ThemeCategory;
  type: ThemeRenderType;
  gradient?: string;
  background?: string;
  fallbackGradient?: string;
  imageUrl?: string;
  thumbUrl?: string;
  shaderColors?: readonly [string, string, string, string] | string[];
  effect?: AnimatedSceneEffect;
  grain?: boolean;
  isLight?: boolean;
  showOnAmbient: boolean;
  overlayOpacity: number;
  filters?: ThemeFilters;
}

export interface CustomUploadTheme {
  id: string;
  name: string;
  mimeType: string;
  createdAt: number;
  width?: number;
  height?: number;
  sizeBytes?: number;
  /** Optional inline preview thumbnail data URL; full binary lives in IndexedDB `customThemes`. */
  thumbDataUrl?: string;
  /** Optional remote Supabase Storage object path when cloud sync is enabled. */
  storagePath?: string;
}

export interface YouTubeTheme {
  id: string;
  videoId: string;
  url: string;
  title: string;
  thumbnailUrl?: string;
  createdAt?: number;
}

export type SoundCategory =
  | "Weather"
  | "Nature"
  | "Lifestyle"
  | "Interior"
  | "Focus"
  | "Niche";

export type NoiseColor = "white" | "pink" | "brown";

export interface SoundSynthProfile {
  noise?: NoiseColor;
  gain?: number;
  filterType?: BiquadFilterType;
  filterFreq?: number;
  filterQ?: number;
  secondaryFilterType?: BiquadFilterType;
  secondaryFilterFreq?: number;
  secondaryFilterQ?: number;
  lfoRate?: number;
  lfoDepth?: number;
  lfoTarget?: "gain" | "frequency";
  binaural?: {
    carrierHz: number;
    beatHz: number;
  };
  impulses?: {
    kind: "raindrop" | "crackle" | "chime" | "tick" | "key" | "bird" | "purr" | "whale" | "rumble";
    rateHz: number;
    intensity: number;
  };
  droneHz?: number[];
}

export interface SoundItem {
  id: string;
  name: string;
  emoji: string;
  tags: readonly SoundCategory[] | SoundCategory[];
  description?: string;
  synthProfile?: SoundSynthProfile;
}

export interface ActiveSound {
  id: string;
  volume: number;
}

export interface SoundMix {
  id: string;
  name: string;
  sounds: ActiveSound[];
}

export type MusicPlatform =
  | "spotify"
  | "youtube"
  | "apple"
  | "soundcloud"
  | "amazon";

export interface MusicStation {
  id: string;
  name: string;
  emoji: string;
  description: string;
  uri: string;
  embedUrl: string;
}

export interface MusicFavorite {
  name: string;
  uri: string;
  type: MusicPlatform;
  embedUrl?: string;
}

export interface TaskItem {
  ulid: string;
  name: string;
  emoji: string;
  tagColor: string | null;
  durationSec: number;
  completed: boolean;
  order: number;
  parentUlid: string | null;
  later: boolean;
  updatedAt: number;
}

export type FocusStatType =
  | "pomodoro"
  | "shortBreak"
  | "longBreak"
  | "countdown"
  | "stopwatch"
  | "taskEta"
  | "tasks";

export interface FocusStatRecord {
  id: string;
  /** YYYY-MM-DD local date string (Intl en-CA format) */
  date: string;
  /** Unix epoch milliseconds */
  timestamp: number;
  /** Duration in seconds (or 1 for type === 'tasks') */
  duration: number;
  /** Optional planned/expected duration in seconds */
  expected?: number;
  type: FocusStatType;
}

export interface FocusSessionRecord {
  id: string;
  startedAt: number;
  endedAt: number;
  focusSeconds: number;
  breakSeconds: number;
  timersCompleted: number;
  tasksCompleted: number;
  endReason: "manual" | "idle";
  rating?: number;
}

export type ShareGroupId =
  | "theme"
  | "timer"
  | "clock"
  | "sounds"
  | "music"
  | "quotes";

export type QuoteCategory =
  | "All"
  | "Motivational"
  | "Inspirational"
  | "Self Care"
  | "Gratitude";

export type StaticTallyId =
  | "dots"
  | "hearts"
  | "stars"
  | "tomatoes"
  | "bolts"
  | "graduation"
  | "snowflake"
  | "snowman"
  | "christmasTree";

export type DynamicTallyId =
  | "growingTree"
  | "flowerBloom"
  | "studyGrind"
  | "goingToSpace"
  | "nycVacation"
  | "tokyoVacation"
  | "beachVacation"
  | "mountainClimb"
  | "selfCareEve"
  | "mealPrep"
  | "rainRainbow"
  | "stem"
  | "medical"
  | "law"
  | "art";

export type TallyId = StaticTallyId | DynamicTallyId;

export type SettingsTabId =
  | "themes"
  | "timer"
  | "clock"
  | "tasks"
  | "quotes"
  | "stats"
  | "rooms"
  | "share"
  | "extras"
  | "getting-started"
  | "whats-new"
  | "account"
  | "support";

export type DrawerId = "tasks" | "sounds" | "notepad";

export type RandomThemeScope = "disabled" | "all" | ThemeCategory;

// ----------------------------------------------------------------------------
// Flocus v2.6 Exact Settings Schema
// ----------------------------------------------------------------------------

export interface ClockSettings {
  clockStyle: ClockFormat;
  showDynamicGreetings: boolean;
  showGreetings: boolean;
  showSeconds: boolean;
  useFlip: boolean;
  flipClockTheme: FlipThemeId;
  clockFont: ClockFontId;
  clockScale: ClockScale;
}

export interface AppearanceSettings {
  accentColor: string | null;
}

export interface ExtrasSettings {
  autoClear: boolean;
  noAnimatedThemes: boolean;
  dashboardName: string | null;
  randomTheme: RandomThemeScope;
  wakeLock: boolean;
  defaultTab: "none" | SettingsTabId;
}

export interface QuotesSettings {
  font: string;
  tags: QuoteCategory;
  quoteShowFocus: boolean;
  quoteShowHome: boolean;
}

export interface PomodoroTimerSettings {
  mode: TimerMode;
  pomodoroDuration: number;
  shortBreakDuration: number;
  longBreakDuration: number;
  countdownDuration: number;
  playSound: boolean;
  alertSound: AlertSoundId;
  alertVolume: number;
  continuousTimer: boolean;
  celebrate: boolean;
  pomodoroIndicators: TallyId;
  showNotification: boolean;
  showStreaks: boolean;
  showPipTask: boolean;
  taskMode: boolean;
  taskBreak: boolean;
  taskProgress: boolean;
  taskAutoBreak: boolean;
  taskBreakLength: number;
  showProgress: boolean;
  showTaskCount: boolean;
  hideTasks: boolean;
  pinTasks: boolean;
  useFlip: boolean;
  flipTimerTheme: FlipThemeId;
  timerStyle: TimerStyle;
  showNumericTimer: boolean;
}

export interface ThemesSettings {
  videos: YouTubeTheme[];
}

export interface CustomBackgroundsSettings {
  uploads: CustomUploadTheme[];
}

export interface HomeThemeSettings {
  homeTheme: string;
}

export interface FocusThemeSettings {
  focusTheme: string;
}

export interface AmbientThemeSettings {
  ambientTheme: string;
}

export interface MusicSettings {
  showSpotify: boolean;
  playlist: string;
  favorites: MusicFavorite[];
  lastFavorite: string;
  spotifyNoteClosed: boolean;
}

export interface SoundsSettings {
  active: ActiveSound[];
}

export interface SoundMixesSettings {
  mixes: SoundMix[];
}

export interface StatsSettings {
  showStreaks: boolean;
}

export interface AllSettings {
  clock: ClockSettings;
  appearance: AppearanceSettings;
  extras: ExtrasSettings;
  quotes: QuotesSettings;
  pomodorotimer: PomodoroTimerSettings;
  themes: ThemesSettings;
  customBackgrounds: CustomBackgroundsSettings;
  homeTheme: HomeThemeSettings;
  focusTheme: FocusThemeSettings;
  ambientTheme: AmbientThemeSettings;
  music: MusicSettings;
  sounds: SoundsSettings;
  soundMixes: SoundMixesSettings;
  stats: StatsSettings;
}

export type SettingsGroupKey = keyof AllSettings;

export type PartialSettingsOverlay = {
  [K in SettingsGroupKey]?: Partial<AllSettings[K]>;
};

// ----------------------------------------------------------------------------
// Share Setup Presets (/p/:id) & Shared Timer Rooms (/r/:id)
// ----------------------------------------------------------------------------

export interface PresetPayload {
  id: string;
  name: string;
  groups: ShareGroupId[];
  options: PartialSettingsOverlay;
  openCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type RoomTimerAction =
  | "idle"
  | "start"
  | "pause"
  | "resume"
  | "skip"
  | "reset";

export interface RoomState {
  action: RoomTimerAction;
  phase: TimerPhase;
  mode: TimerMode;
  durationSec: number;
  remainingSec: number;
  isRunning: boolean;
  startedAt: number | null;
  updatedAt: number;
  cycleCount: number;
}

export interface RoomRecord {
  id: string;
  name: string;
  mode: TimerMode;
  hostId?: string | null;
  isHost?: boolean;
  options: PartialSettingsOverlay;
  state: RoomState;
  participantsCount: number;
  createdAt?: string;
  updatedAt?: string;
}

// ----------------------------------------------------------------------------
// App Runtime State, Auth, Sessions, Checklist & Storage Records
// ----------------------------------------------------------------------------

export interface UserProfile {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  dashboardName?: string | null;
  timezone?: string;
  avatarUrl?: string | null;
}

export interface AuthState {
  status: "anonymous" | "loading" | "authenticated";
  user: UserProfile | null;
  cloudEnabled: boolean;
}

export interface SessionReviewData {
  session: FocusSessionRecord;
  streakLength: number;
  milestoneReached: number | null;
  todayFocusSeconds: number;
}

export type ChecklistItemId =
  | "focusMode"
  | "task"
  | "timer"
  | "complete"
  | "sound"
  | "theme"
  | "ambient";

export interface StreakData {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
}

export interface CustomThemeBlobRecord {
  id: string;
  name: string;
  mimeType: string;
  blob?: Blob;
  dataUrl: string;
  width?: number;
  height?: number;
  sizeBytes: number;
  createdAt: number;
}

export interface FlipClockThemePalette {
  id: FlipThemeId;
  name: string;
  bg: string;
  cardBg: string;
  cardBottomBg: string;
  text: string;
  divider: string;
  accent: string;
}

export interface ClockFontConfig {
  id: ClockFontId;
  label: string;
  cssVariable: string;
  fontFamily: string;
  fontWeight: number;
  letterSpacing: string;
}

export interface AlertNoteSpec {
  freq: number;
  startSec: number;
  durationSec: number;
  gain?: number;
  type?: OscillatorType;
}

export interface AlertSoundItem {
  id: AlertSoundId;
  name: string;
  emoji: string;
  notes: AlertNoteSpec[];
}

export interface StaticTallyItem {
  id: StaticTallyId;
  name: string;
  emoji: string;
  group: "static";
}

export interface DynamicTallyItem {
  id: DynamicTallyId;
  name: string;
  stages: readonly [string, string, string, string];
  group: "dynamic";
}

export interface QuoteItem {
  id: string;
  text: string;
  author?: string;
  category: Exclude<QuoteCategory, "All">;
}
