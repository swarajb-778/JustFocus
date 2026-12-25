import type {
  ClockFontConfig,
  ClockFontId,
  ClockScale,
  ClockSizeLabel,
  ClockSizeOption,
} from '@/types';

export type {
  ClockFontConfig,
  ClockFontId,
  ClockScale,
  ClockSizeLabel,
  ClockSizeOption,
};

export const CLOCK_FONTS: readonly ClockFontConfig[] = [
  {
    id: 'Default',
    label: 'Default Bold',
    cssVariable: '--font-clock-default',
    fontFamily:
      'var(--font-clock-default, var(--font-plus-jakarta-sans, "Plus Jakarta Sans")), system-ui, -apple-system, sans-serif',
    fontWeight: 700,
    letterSpacing: '-0.03em',
    lineHeight: 1.05,
    tabularNums: true,
    digitWidth: 0.57,
  },
  {
    id: 'Default Thin',
    label: 'Default Light',
    cssVariable: '--font-clock-default',
    fontFamily:
      'var(--font-clock-default-thin, var(--font-clock-default, var(--font-plus-jakarta-sans, "Plus Jakarta Sans"))), system-ui, -apple-system, sans-serif',
    fontWeight: 300,
    letterSpacing: '-0.02em',
    lineHeight: 1.05,
    tabularNums: true,
    digitWidth: 0.58,
  },
  {
    id: 'Soft',
    label: 'Soft',
    cssVariable: '--font-clock-soft',
    fontFamily: 'var(--font-clock-soft, var(--font-nunito, "Nunito")), system-ui, sans-serif',
    fontWeight: 700,
    letterSpacing: '-0.01em',
    lineHeight: 1.06,
    tabularNums: true,
    digitWidth: 0.59,
  },
  {
    id: 'Bubble',
    label: 'Bubble',
    cssVariable: '--font-clock-bubble',
    fontFamily: 'var(--font-clock-bubble, var(--font-fredoka, "Fredoka")), system-ui, sans-serif',
    fontWeight: 600,
    letterSpacing: '0.01em',
    lineHeight: 1.06,
    tabularNums: true,
    digitWidth: 0.59,
  },
  {
    id: 'Minimal Light',
    label: 'Minimal Light',
    cssVariable: '--font-clock-minimal-light',
    fontFamily:
      'var(--font-clock-minimal-light, var(--font-clock-minimal, var(--font-inter, "Inter"))), system-ui, sans-serif',
    fontWeight: 300,
    letterSpacing: '-0.025em',
    lineHeight: 1.05,
    tabularNums: true,
    digitWidth: 0.62,
  },
  {
    id: 'Minimal',
    label: 'Minimal',
    cssVariable: '--font-clock-minimal',
    fontFamily:
      'var(--font-clock-minimal, var(--font-space-grotesk, "Space Grotesk")), system-ui, sans-serif',
    fontWeight: 600,
    letterSpacing: '-0.03em',
    lineHeight: 1.04,
    tabularNums: true,
    digitWidth: 0.59,
  },
  {
    id: 'Serif',
    label: 'Serif',
    cssVariable: '--font-clock-serif',
    fontFamily:
      'var(--font-clock-serif, var(--font-playfair-display, "Playfair Display")), Georgia, serif',
    fontWeight: 600,
    letterSpacing: '-0.01em',
    lineHeight: 1.06,
    tabularNums: true,
    digitWidth: 0.62,
  },
  {
    id: 'Serif Condensed',
    label: 'Serif Condensed',
    cssVariable: '--font-clock-serif-condensed',
    fontFamily:
      'var(--font-clock-serif-condensed, var(--font-cormorant-garamond, "Cormorant Garamond")), Georgia, serif',
    fontWeight: 600,
    letterSpacing: '0.01em',
    lineHeight: 1.04,
    tabularNums: true,
    digitWidth: 0.5,
  },
  {
    id: 'Sporty',
    label: 'Sporty',
    cssVariable: '--font-clock-sporty',
    fontFamily:
      'var(--font-clock-sporty, var(--font-chakra-petch, "Chakra Petch")), system-ui, sans-serif',
    fontWeight: 600,
    letterSpacing: '0.03em',
    lineHeight: 1.05,
    tabularNums: true,
    digitWidth: 0.67,
  },
  {
    id: 'Heavy Wide',
    label: 'Heavy Wide',
    cssVariable: '--font-clock-heavy-wide',
    fontFamily: 'var(--font-clock-heavy-wide, var(--font-syne, "Syne")), system-ui, sans-serif',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    lineHeight: 1.02,
    tabularNums: true,
    digitWidth: 1.04,
  },
  {
    id: 'Digital',
    label: 'Digital',
    cssVariable: '--font-clock-digital',
    fontFamily: 'var(--font-clock-digital, var(--font-orbitron, "Orbitron")), monospace',
    fontWeight: 700,
    letterSpacing: '0.06em',
    lineHeight: 1.08,
    tabularNums: true,
    digitWidth: 0.89,
  },
  {
    id: 'Handwritten',
    label: 'Handwritten',
    cssVariable: '--font-clock-handwritten',
    fontFamily: 'var(--font-clock-handwritten, var(--font-caveat, "Caveat")), cursive',
    fontWeight: 700,
    letterSpacing: '0.02em',
    lineHeight: 1.02,
    tabularNums: false,
    digitWidth: 0.49,
  },
] as const;

export const CLOCK_FONTS_BY_ID: Readonly<Record<ClockFontId, ClockFontConfig>> =
  Object.fromEntries(CLOCK_FONTS.map((font) => [font.id, font])) as Record<
    ClockFontId,
    ClockFontConfig
  >;

export const CLOCK_SIZES: Readonly<Record<ClockSizeLabel, ClockScale>> = {
  Small: 1,
  Regular: 1.35,
  Huge: 1.8,
} as const;

export const CLOCK_SIZE_OPTIONS: readonly ClockSizeOption[] = [
  { id: 'Small', label: 'Small', scale: 1 },
  { id: 'Regular', label: 'Regular', scale: 1.35 },
  { id: 'Huge', label: 'Huge', scale: 1.8 },
] as const;

export function getClockFont(id: string): ClockFontConfig {
  return CLOCK_FONTS_BY_ID[id as ClockFontId] ?? CLOCK_FONTS[0];
}

/** No clock font has a wider colon than this. */
const COLON_WIDTH = 0.35;
/** In percent; the rest of the row stays free at both sides. */
const MAX_ROW_SHARE = 94;

/** Keeps `size` unless the text would be too wide for its row then, as on phones. */
export function fitClockText(
  size: string,
  text: string,
  { digitWidth }: ClockFontConfig,
): string {
  const colons = text.split(':').length - 1;
  const width = (text.length - colons) * digitWidth + colons * COLON_WIDTH;
  return `min(${size}, ${(MAX_ROW_SHARE / width).toFixed(2)}cqi)`;
}
