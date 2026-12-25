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

export type ClockSizeLabel = "Small" | "Regular" | "Huge";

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

// ----------------------------------------------------------------------------
// Themes Catalog Contracts (aligned with `src/data/themes.ts`)
// ----------------------------------------------------------------------------

export type ThemeCategory =
  | "gradients"
  | "abstract"
  | "scenic"
  | "nature"
  | "urban"
  | "interior"
  | "animated";

export type ThemeType =
  | "gradient"
  | "color"
  | "abstract"
  | "image"
  | "animated"
  | "animated-scene";

export type ThemeRenderType = ThemeType;

export type AnimatedSceneEffect = "rain" | "embers" | "snow";

export interface ThemeCategoryMeta {
  id: ThemeCategory;
  label: string;
  description: string;
}

export interface ThemeFilters {
  type: string;
  environment?: string;
  brightness: "Light" | "Dark";
  color: string;
}

export interface ThemeColorPalette {
  background: string;
  foreground: string;
  accent?: string;
  buttonBg?: string;
  buttonText?: string;
}

export interface ThemeItem {
  id: string;
  name: string;
  category: ThemeCategory;
  type: ThemeType;
  gradient?: string;
  background?: string;
  foreground?: string;
  fallbackGradient: string;
  grain?: boolean;
  patternStyle?: string;
  imageUrl?: string;
  thumbUrl?: string;
  shaderColors?: readonly [string, string, string, string];
  effect?: AnimatedSceneEffect;
  colors?: ThemeColorPalette;
  filters: ThemeFilters;
  showOnAmbient: boolean;
  overlayOpacity: number;
  isLight?: boolean;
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

// ----------------------------------------------------------------------------
// Sounds & Alerts Contracts (aligned with `src/data/sounds.ts`)
// ----------------------------------------------------------------------------

export type SoundCategoryFilter =
  | "All"
  | "Weather"
  | "Nature"
  | "Lifestyle"
  | "Interior"
  | "Focus"
  | "Niche";

export type SoundCategory = Exclude<SoundCategoryFilter, "All">;

export type NoiseColor = "white" | "pink" | "brown";

export interface SynthFilterConfig {
  type: "lowpass" | "highpass" | "bandpass" | "peaking" | "notch";
  frequency: number;
  Q?: number;
  gain?: number;
}

export interface SynthLfoConfig {
  rateHz: number;
  depth: number;
  target: "gain" | "frequency";
  waveform?: "sine" | "triangle";
}

export type SynthImpulseKind =
  | "raindrops"
  | "crackle"
  | "thunder"
  | "birds"
  | "crickets"
  | "chime"
  | "keys"
  | "clock"
  | "bubbles"
  | "chatter"
  | "whale"
  | "pins"
  | "vinyl"
  | "purr"
  | "trainRhythm"
  | "utensils";

export interface SynthImpulseConfig {
  kind: SynthImpulseKind;
  ratePerSec: number;
  gain: number;
  minFreq: number;
  maxFreq: number;
  decaySec: number;
}

export interface SynthBinauralConfig {
  carrierHz: number;
  beatHz: number;
  padGain: number;
}

export interface SynthDroneLayer {
  waveform: "sine" | "triangle" | "sawtooth";
  frequency: number;
  gain: number;
  detune?: number;
}

export interface SoundSynthProfile {
  noise?: {
    color: NoiseColor;
    gain: number;
    filters: SynthFilterConfig[];
  };
  secondaryNoise?: {
    color: NoiseColor;
    gain: number;
    filters: SynthFilterConfig[];
  };
  lfo?: SynthLfoConfig;
  impulses?: SynthImpulseConfig[];
  binaural?: SynthBinauralConfig;
  drones?: SynthDroneLayer[];
  masterGain: number;
  stereoWidth?: number;
}

export interface SoundItem {
  id: string;
  name: string;
  emoji: string;
  tags: SoundCategory[];
  categories: SoundCategory[];
  description?: string;
  defaultVolume: number;
  synthProfile: SoundSynthProfile;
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

export interface AlertNote {
  frequency: number;
  startSec: number;
  durationSec: number;
  waveform: "sine" | "triangle" | "square" | "sawtooth" | "noise";
  gain: number;
  attackSec?: number;
  releaseSec?: number;
  filterFreq?: number;
}

export type AlertNoteSpec = AlertNote;

export interface AlertSoundItem {
  id: AlertSoundId;
  label: string;
  name: string;
  emoji: string;
  notes: AlertNote[];
}

// ----------------------------------------------------------------------------
// Music Contracts (aligned with `src/data/music.ts`)
// ----------------------------------------------------------------------------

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
  spotifyUri: string;
  uri: string;
  embedUrl: string;
  platform: MusicPlatform;
}

export interface ParsedMusicEmbed {
  platform: MusicPlatform;
  embedUrl: string;
  title: string;
  originalUri: string;
}

export interface MusicFavorite {
  name: string;
  uri: string;
  type: MusicPlatform;
  embedUrl?: string;
}

// ----------------------------------------------------------------------------
// Tasks, Stats & Sessions Contracts
// ----------------------------------------------------------------------------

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

// ----------------------------------------------------------------------------
// Quotes, Tallies & Fonts Contracts (aligned with `src/data/*`)
// ----------------------------------------------------------------------------

export type QuoteCategoryFilter =
  | "All"
  | "Motivational"
  | "Inspirational"
  | "Self Care"
  | "Gratitude";

export type QuoteCategory = Exclude<QuoteCategoryFilter, "All">;

export interface QuoteItem {
  id: string;
  text: string;
  author?: string;
  category: QuoteCategory;
}

export type GreetingPeriod =
  | "morning"
  | "afternoon"
  | "evening"
  | "night"
  | "generic";

export interface DynamicGreetingsPool {
  morning: readonly string[];
  afternoon: readonly string[];
  evening: readonly string[];
  night: readonly string[];
  generic: readonly string[];
}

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

export interface StaticTallyItem {
  id: StaticTallyId;
  name: string;
  group: "static";
  symbol: string;
  emoji?: string;
  svgPath?: string;
  preview: string;
}

export interface DynamicTallyItem {
  id: DynamicTallyId;
  name: string;
  group: "dynamic";
  stages: readonly [string, string, string, string];
  preview: string;
}

export type TallyItem = StaticTallyItem | DynamicTallyItem;

export interface FlipClockTheme {
  id: FlipThemeId;
  name: string;
  bg: string;
  cardBg: string;
  cardBottomBg: string;
  text: string;
  divider: string;
  accent: string;
  isLight: boolean;
}

export type FlipClockThemePalette = FlipClockTheme;

export interface TaskTagColor {
  id: string;
  name: string;
  hex: string;
  softBg: string;
}

export interface TaskDurationOption {
  label: string;
  seconds: number;
}

export interface ClockFontConfig {
  id: ClockFontId;
  label: string;
  cssVariable: string;
  fontFamily: string;
  fontWeight: number;
  letterSpacing: string;
  lineHeight: number;
  tabularNums: boolean;
  /** Width of the widest digit in `em`, measured in the browser. */
  digitWidth: number;
}

export interface ClockSizeOption {
  id: ClockSizeLabel;
  label: ClockSizeLabel;
  scale: ClockScale;
}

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
  tags: QuoteCategoryFilter;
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
  /** Server time when the response was sent, to cancel out clock differences. */
  serverNow?: number;
  /** Only present in the response to the creator. */
  ownerToken?: string;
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
