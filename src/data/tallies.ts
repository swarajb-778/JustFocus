export type StaticTallyId =
  | 'dots'
  | 'hearts'
  | 'stars'
  | 'tomatoes'
  | 'bolts'
  | 'graduation'
  | 'snowflake'
  | 'snowman'
  | 'christmasTree';

export type DynamicTallyId =
  | 'growingTree'
  | 'flowerBloom'
  | 'studyGrind'
  | 'goingToSpace'
  | 'nycVacation'
  | 'tokyoVacation'
  | 'beachVacation'
  | 'mountainClimb'
  | 'selfCareEve'
  | 'mealPrep'
  | 'rainRainbow'
  | 'stem'
  | 'medical'
  | 'law'
  | 'art';

export type TallyId = StaticTallyId | DynamicTallyId;

export type FlipThemeId =
  | 'black'
  | 'white'
  | 'sakura'
  | 'sky'
  | 'matcha'
  | 'lofi'
  | 'peach'
  | 'honey'
  | 'cream';

export interface StaticTallyItem {
  id: StaticTallyId;
  name: string;
  group: 'static';
  symbol: string;
  emoji?: string;
  svgPath?: string;
  preview: string;
}

export interface DynamicTallyItem {
  id: DynamicTallyId;
  name: string;
  group: 'dynamic';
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

export const STATIC_TALLIES: readonly StaticTallyItem[] = [
  {
    id: 'dots',
    name: 'Dots',
    group: 'static',
    symbol: '●',
    svgPath: 'M4 0a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
    preview: '● ● ● ●',
  },
  {
    id: 'hearts',
    name: 'Hearts',
    group: 'static',
    symbol: '♥',
    svgPath:
      'M10.362 2.978C10.332 1.938 9.851 1.083 9.172.561 8.297-.112 7.092-.235 6.09.499 5.759.742 5.45 1.078 5.182 1.52 4.914 1.078 4.605.742 4.274.499 3.272-.235 2.067-.112 1.192.561.512 1.084.032 1.938.002 2.978c-.016.552.068 1.168.371 1.792.476.978 2.711 3.153 4.792 5.032l.017.018.018-.018c2.08-1.878 4.315-4.054 4.791-5.032.303-.624.387-1.24.371-1.792Z',
    preview: '♥ ♥ ♥ ♥',
  },
  {
    id: 'stars',
    name: 'Stars',
    group: 'static',
    symbol: '⭐️',
    emoji: '⭐️',
    preview: '⭐️ ⭐️ ⭐️ ⭐️',
  },
  {
    id: 'tomatoes',
    name: 'Tomatoes',
    group: 'static',
    symbol: '🍅',
    emoji: '🍅',
    preview: '🍅 🍅 🍅 🍅',
  },
  {
    id: 'bolts',
    name: 'Bolts',
    group: 'static',
    symbol: '⚡️',
    emoji: '⚡️',
    preview: '⚡️ ⚡️ ⚡️ ⚡️',
  },
  {
    id: 'graduation',
    name: 'Graduation',
    group: 'static',
    symbol: '🎓',
    emoji: '🎓',
    preview: '🎓 🎓 🎓 🎓',
  },
  {
    id: 'snowflake',
    name: 'Snowflake',
    group: 'static',
    symbol: '❄️',
    emoji: '❄️',
    preview: '❄️ ❄️ ❄️ ❄️',
  },
  {
    id: 'snowman',
    name: 'Snowman',
    group: 'static',
    symbol: '☃️',
    emoji: '☃️',
    preview: '☃️ ☃️ ☃️ ☃️',
  },
  {
    id: 'christmasTree',
    name: 'Christmas Tree',
    group: 'static',
    symbol: '🎄',
    emoji: '🎄',
    preview: '🎄 🎄 🎄 🎄',
  },
] as const;

export const DYNAMIC_TALLIES: readonly DynamicTallyItem[] = [
  {
    id: 'growingTree',
    name: 'Growing Tree',
    group: 'dynamic',
    stages: ['🌰', '🌱', '🌿', '🌳'],
    preview: '🌰 🌱 🌿 🌳',
  },
  {
    id: 'flowerBloom',
    name: 'Flower Bloom',
    group: 'dynamic',
    stages: ['🌱', '🌞', '🌷', '🌸'],
    preview: '🌱 🌞 🌷 🌸',
  },
  {
    id: 'studyGrind',
    name: 'Study Grind',
    group: 'dynamic',
    stages: ['📚', '✏️', '🎓', '💼'],
    preview: '📚 ✏️ 🎓 💼',
  },
  {
    id: 'goingToSpace',
    name: 'Going To Space',
    group: 'dynamic',
    stages: ['🧑‍🚀', '🚀', '🌌', '🪐'],
    preview: '🧑‍🚀 🚀 🌌 🪐',
  },
  {
    id: 'nycVacation',
    name: 'NYC Vacation',
    group: 'dynamic',
    stages: ['🧳', '🛫', '🗽', '🍕'],
    preview: '🧳 🛫 🗽 🍕',
  },
  {
    id: 'tokyoVacation',
    name: 'Tokyo Vacation',
    group: 'dynamic',
    stages: ['🧳', '🛫', '🗼', '🍣'],
    preview: '🧳 🛫 🗼 🍣',
  },
  {
    id: 'beachVacation',
    name: 'Beach Vacation',
    group: 'dynamic',
    stages: ['🧳', '🛫', '🛬', '🏖️'],
    preview: '🧳 🛫 🛬 🏖️',
  },
  {
    id: 'mountainClimb',
    name: 'Mountain Climb',
    group: 'dynamic',
    stages: ['🥾', '⛺️', '🧗', '⛰️'],
    preview: '🥾 ⛺️ 🧗 ⛰️',
  },
  {
    id: 'selfCareEve',
    name: 'Self Care Evening',
    group: 'dynamic',
    stages: ['🛁', '🧴', '🍵', '🛌'],
    preview: '🛁 🧴 🍵 🛌',
  },
  {
    id: 'mealPrep',
    name: 'Meal Prep',
    group: 'dynamic',
    stages: ['🥕', '🍣', '🍚', '🍱'],
    preview: '🥕 🍣 🍚 🍱',
  },
  {
    id: 'rainRainbow',
    name: 'Rain to Rainbow',
    group: 'dynamic',
    stages: ['☁️', '🌧️', '☀️', '🌈'],
    preview: '☁️ 🌧️ ☀️ 🌈',
  },
  {
    id: 'stem',
    name: 'STEM',
    group: 'dynamic',
    stages: ['🧬', '💻', '⚙️', '📐'],
    preview: '🧬 💻 ⚙️ 📐',
  },
  {
    id: 'medical',
    name: 'Medical',
    group: 'dynamic',
    stages: ['🥼', '🧠', '🏥', '🩺'],
    preview: '🥼 🧠 🏥 🩺',
  },
  {
    id: 'law',
    name: 'Law',
    group: 'dynamic',
    stages: ['📚', '⚖️', '🧾', '🧑‍⚖️'],
    preview: '📚 ⚖️ 🧾 🧑‍⚖️',
  },
  {
    id: 'art',
    name: 'Art',
    group: 'dynamic',
    stages: ['🎧', '🎨', '✏️', '🌸'],
    preview: '🎧 🎨 ✏️ 🌸',
  },
] as const;

export const ALL_TALLIES: readonly TallyItem[] = [...STATIC_TALLIES, ...DYNAMIC_TALLIES];

export const TALLIES_BY_ID: Readonly<Record<string, TallyItem>> = Object.fromEntries(
  ALL_TALLIES.map((item) => [item.id, item]),
);

const TALLY_ALIASES: Readonly<Record<string, TallyId>> = {
  xmasTree: 'christmasTree',
};

export function getTallyById(id: string): TallyItem {
  const normalized = TALLY_ALIASES[id] ?? id;
  return TALLIES_BY_ID[normalized] ?? STATIC_TALLIES[0];
}

export function getTallySymbolsForCycle(id: string, completedCount: number, cycleSize = 4): string[] {
  const tally = getTallyById(id);
  const clamped = Math.max(0, Math.min(completedCount, cycleSize));
  if (tally.group === 'dynamic') {
    return Array.from({ length: clamped }, (_, i) => tally.stages[i % tally.stages.length]);
  }
  return Array.from({ length: clamped }, () => tally.symbol);
}

export const FLIP_CLOCK_THEMES: readonly FlipClockTheme[] = [
  {
    id: 'black',
    name: 'Black',
    bg: '#0b0b0f',
    cardBg: '#1c1c22',
    cardBottomBg: '#141419',
    text: '#f5f5f7',
    divider: '#07070a',
    accent: '#9ca3af',
    isLight: false,
  },
  {
    id: 'white',
    name: 'White',
    bg: '#f4f4f6',
    cardBg: '#ffffff',
    cardBottomBg: '#eceef2',
    text: '#14141b',
    divider: '#d8dce3',
    accent: '#6b7280',
    isLight: true,
  },
  {
    id: 'sakura',
    name: 'Sakura',
    bg: '#fbeded',
    cardBg: '#f9d8d8',
    cardBottomBg: '#f4c4c4',
    text: '#7a2e3a',
    divider: '#eba8b0',
    accent: '#f6b3b3',
    isLight: true,
  },
  {
    id: 'sky',
    name: 'Sky',
    bg: '#e5f2f8',
    cardBg: '#cde6f3',
    cardBottomBg: '#b8dceb',
    text: '#1b4965',
    divider: '#91cce5',
    accent: '#91cce5',
    isLight: true,
  },
  {
    id: 'matcha',
    name: 'Matcha',
    bg: '#eff4e9',
    cardBg: '#dce8cf',
    cardBottomBg: '#cedebb',
    text: '#2d4a22',
    divider: '#bed89f',
    accent: '#bed89f',
    isLight: true,
  },
  {
    id: 'lofi',
    name: 'Lofi',
    bg: '#f2eaf8',
    cardBg: '#e2d0f2',
    cardBottomBg: '#d4bce9',
    text: '#462666',
    divider: '#c39edd',
    accent: '#c39edd',
    isLight: true,
  },
  {
    id: 'peach',
    name: 'Peach',
    bg: '#fbeae1',
    cardBg: '#f8d4c1',
    cardBottomBg: '#f3c3aa',
    text: '#6e3418',
    divider: '#f0b89a',
    accent: '#f0b89a',
    isLight: true,
  },
  {
    id: 'honey',
    name: 'Honey',
    bg: '#f8f2dc',
    cardBg: '#f5e4b2',
    cardBottomBg: '#f0d897',
    text: '#61460f',
    divider: '#eecc83',
    accent: '#eecc83',
    isLight: true,
  },
  {
    id: 'cream',
    name: 'Cream',
    bg: '#f2ede5',
    cardBg: '#e6dccb',
    cardBottomBg: '#dbceb8',
    text: '#4c3e2a',
    divider: '#cebb9a',
    accent: '#cebb9a',
    isLight: true,
  },
] as const;

export const FLIP_CLOCK_THEMES_BY_ID: Readonly<Record<FlipThemeId, FlipClockTheme>> =
  Object.fromEntries(FLIP_CLOCK_THEMES.map((t) => [t.id, t])) as Record<
    FlipThemeId,
    FlipClockTheme
  >;

export const TASK_TAG_COLORS: readonly TaskTagColor[] = [
  { id: 'pink', name: 'Pink', hex: '#FF3DB1', softBg: 'rgba(255, 61, 177, 0.16)' },
  { id: 'green', name: 'Green', hex: '#1CDA51', softBg: 'rgba(28, 218, 81, 0.16)' },
  { id: 'blue', name: 'Blue', hex: '#1DAEFF', softBg: 'rgba(29, 174, 255, 0.16)' },
  { id: 'purple', name: 'Purple', hex: '#9D3BFF', softBg: 'rgba(157, 59, 255, 0.18)' },
  { id: 'orange', name: 'Orange', hex: '#FF7714', softBg: 'rgba(255, 119, 20, 0.16)' },
  { id: 'yellow', name: 'Yellow', hex: '#FFB800', softBg: 'rgba(255, 184, 0, 0.16)' },
  { id: 'neutral', name: 'Sand', hex: '#CCA56A', softBg: 'rgba(204, 165, 106, 0.18)' },
  { id: 'red', name: 'Red', hex: '#D91C1C', softBg: 'rgba(217, 28, 28, 0.18)' },
] as const;

export const TASK_DURATION_OPTIONS: readonly TaskDurationOption[] = [
  { label: '5m', seconds: 300 },
  { label: '10m', seconds: 600 },
  { label: '15m', seconds: 900 },
  { label: '30m', seconds: 1800 },
  { label: '45m', seconds: 2700 },
  { label: '1h', seconds: 3600 },
  { label: '2h', seconds: 7200 },
  { label: '3h', seconds: 10800 },
  { label: '4h', seconds: 14400 },
] as const;

export const RANDOM_TASK_EMOJIS: readonly string[] = [
  '✨',
  '🌱',
  '📚',
  '💡',
  '🎯',
  '🧠',
  '🚀',
  '☕',
  '🌿',
  '🍵',
  '📝',
  '🎨',
  '🌸',
  '⭐',
  '🌙',
  '🧩',
  '🎧',
  '💪',
  '🌈',
  '🍀',
  '🪴',
  '📌',
  '🗂️',
  '💼',
  '🧘',
  '☀️',
  '🌻',
  '🦋',
  '💻',
  '🫧',
  '⚡',
  '🔥',
  '📐',
  '🧪',
  '🎹',
  '✍️',
  '📖',
  '🗓️',
  '🔖',
  '🧭',
  '🕊️',
  '🌊',
  '🏔️',
  '🎓',
  '🛠️',
  '📊',
  '🎸',
  '🎵',
] as const;

export function getRandomTaskEmoji(exclude?: string | null): string {
  const pool = exclude
    ? RANDOM_TASK_EMOJIS.filter((emoji) => emoji !== exclude)
    : RANDOM_TASK_EMOJIS;
  const list = pool.length > 0 ? pool : RANDOM_TASK_EMOJIS;
  return list[Math.floor(Math.random() * list.length)];
}
