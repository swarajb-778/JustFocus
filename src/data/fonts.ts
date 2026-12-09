export type ClockFontId =
  | 'Default'
  | 'Default Thin'
  | 'Soft'
  | 'Bubble'
  | 'Minimal Light'
  | 'Minimal'
  | 'Serif'
  | 'Serif Condensed'
  | 'Sporty'
  | 'Heavy Wide'
  | 'Digital'
  | 'Handwritten';

export type ClockScale = 1 | 1.35 | 1.8;
export type ClockSizeLabel = 'Small' | 'Regular' | 'Huge';

export interface ClockFontConfig {
  id: ClockFontId;
  label: string;
  cssVariable: string;
  fontFamily: string;
  fontWeight: number;
  letterSpacing: string;
  lineHeight: number;
  tabularNums: boolean;
}

export interface ClockSizeOption {
  id: ClockSizeLabel;
  label: ClockSizeLabel;
  scale: ClockScale;
}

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
