/**
 * Design_System tokens: the single source of truth for color, type, spacing,
 * radius, elevation and motion (Req 9.2, 9.4, 10.2, 11.6).
 *
 * Visual concept: "Field Notes for the Planet". Warm paper and ink surfaces,
 * one saturated signal accent reserved for the total footprint and primary
 * actions, four muted topographic-map category tints, and large tabular
 * numerals as the hero element. Motion expresses change in the data, not
 * decoration. No purple-to-blue gradients and no framework default palette.
 */

export type Category = 'electricity' | 'transportation' | 'products' | 'waste';
export type ColorScheme = 'light' | 'dark';

export const CATEGORIES: readonly Category[] = [
  'electricity',
  'transportation',
  'products',
  'waste',
] as const;

export interface ColorTokens {
  bg: string;
  surface: string;
  surfaceRaised: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  /** Text/icon color to place on top of `accent` fills. */
  onAccent: string;
  border: string;
  focusRing: string;
  category: Record<Category, string>;
}

export const colors: Record<ColorScheme, ColorTokens> = {
  dark: {
    bg: '#0E1210',
    surface: '#171D1A',
    surfaceRaised: '#1F2621',
    textPrimary: '#EDEAE0',
    textSecondary: '#A8A89C',
    accent: '#E8FF5B',
    onAccent: '#0E1210',
    border: '#4B5750',
    focusRing: '#E8FF5B',
    category: {
      electricity: '#F2A65A',
      transportation: '#5AA9E6',
      products: '#D97A7A',
      waste: '#7FB069',
    },
  },
  // Paper-toned counterpart, same hues darkened to keep contrast on light surfaces.
  light: {
    bg: '#F7F4EC',
    surface: '#FFFFFF',
    surfaceRaised: '#FBF9F3',
    textPrimary: '#1B211D',
    textSecondary: '#555B52',
    accent: '#4F5F00',
    onAccent: '#F7F4EC',
    border: '#7C8277',
    focusRing: '#3B4700',
    category: {
      electricity: '#A85A0A',
      transportation: '#1F6AA8',
      products: '#A83F3F',
      waste: '#3E7329',
    },
  },
};

/** Spacing scale in px (4px base). */
export const spacing = [4, 8, 12, 16, 24, 32, 48, 64] as const;

/** Corner radius scale in px; the last entry is a pill/circle. */
export const radius = [2, 4, 8, 16, 9999] as const;

/** Named box-shadow values, low to high, per scheme. */
export const elevation: Record<ColorScheme, readonly string[]> = {
  dark: [
    'none',
    '0 1px 2px rgba(0, 0, 0, 0.5)',
    '0 4px 12px rgba(0, 0, 0, 0.5)',
    '0 12px 32px rgba(0, 0, 0, 0.6)',
  ],
  light: [
    'none',
    '0 1px 2px rgba(27, 33, 29, 0.12)',
    '0 4px 12px rgba(27, 33, 29, 0.14)',
    '0 12px 32px rgba(27, 33, 29, 0.18)',
  ],
};

export interface TypeStep {
  name: string;
  /** Size in px. */
  size: number;
  /** Unitless line height. */
  lineHeight: number;
  weight: number;
  family: 'display' | 'text';
}

/** Type scale (8 steps). `body` is 16px / 1.5 (Req 10.4). */
export const typeScale: readonly TypeStep[] = [
  { name: 'caption', size: 14, lineHeight: 1.5, weight: 400, family: 'text' },
  { name: 'body', size: 16, lineHeight: 1.5, weight: 400, family: 'text' },
  { name: 'lead', size: 20, lineHeight: 1.5, weight: 400, family: 'text' },
  { name: 'title', size: 24, lineHeight: 1.3, weight: 600, family: 'display' },
  { name: 'heading', size: 32, lineHeight: 1.2, weight: 600, family: 'display' },
  { name: 'display', size: 48, lineHeight: 1.1, weight: 600, family: 'display' },
  { name: 'figure', size: 72, lineHeight: 1, weight: 600, family: 'display' },
  { name: 'hero', size: 112, lineHeight: 0.95, weight: 600, family: 'display' },
] as const;

export const typography = {
  displayFont: "var(--font-display)",
  textFont: "var(--font-text)",
  scale: typeScale,
  /** Body measure in `ch` (Req 10.5: 45-85 characters). */
  measureCh: 68,
} as const;

/** Durations in milliseconds. */
export const duration = {
  /** Hover/focus feedback; must stay <= 100 ms (Req 11.4). */
  fast: 100,
  base: 240,
  /** Data-change transitions; must stay <= 600 ms (Req 11.2). */
  slow: 480,
  /** Headline count-up; must stay <= 1200 ms (Req 11.1). */
  countUp: 1200,
  /** Max gap between staggered items; must stay <= 80 ms (Req 11.3). */
  stagger: 80,
  /** Reduced-motion fade; must stay <= 150 ms (Req 11.7). */
  reducedFade: 150,
} as const;

export const easing = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  enter: 'cubic-bezier(0, 0, 0.2, 1)',
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  emphasized: 'cubic-bezier(0.16, 1, 0.3, 1)',
} as const;

/** Cubic-bezier control points, for animation libraries that take arrays. */
export const easingPoints: Record<keyof typeof easing, [number, number, number, number]> = {
  standard: [0.2, 0, 0, 1],
  enter: [0, 0, 0.2, 1],
  exit: [0.4, 0, 1, 1],
  emphasized: [0.16, 1, 0.3, 1],
};

export const tokens = {
  color: colors,
  spacing,
  radius,
  elevation,
  typography,
  motion: { duration, easing },
} as const;

// ---------------------------------------------------------------------------
// CSS variable generation
// ---------------------------------------------------------------------------

function kebab(s: string): string {
  return s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

/** CSS custom-property declarations for one color scheme. */
export function schemeDeclarations(scheme: ColorScheme): string {
  const c = colors[scheme];
  const lines: string[] = [`color-scheme: ${scheme};`];
  for (const [key, value] of Object.entries(c)) {
    if (key === 'category') continue;
    lines.push(`--color-${kebab(key)}: ${value as string};`);
  }
  for (const cat of CATEGORIES) lines.push(`--color-category-${cat}: ${c.category[cat]};`);
  elevation[scheme].forEach((v, i) => lines.push(`--elevation-${i}: ${v};`));
  return lines.join('\n  ');
}

/** Scheme-independent declarations (scales, type, motion). */
export function sharedDeclarations(): string {
  const lines: string[] = [];
  spacing.forEach((v, i) => lines.push(`--space-${i + 1}: ${v}px;`));
  radius.forEach((v, i) => lines.push(`--radius-${i + 1}: ${v}px;`));
  for (const step of typeScale) {
    lines.push(`--font-size-${step.name}: ${step.size / 16}rem;`);
    lines.push(`--line-height-${step.name}: ${step.lineHeight};`);
    lines.push(`--font-weight-${step.name}: ${step.weight};`);
  }
  lines.push(`--measure: ${typography.measureCh}ch;`);
  for (const [k, v] of Object.entries(duration)) lines.push(`--duration-${kebab(k)}: ${v}ms;`);
  for (const [k, v] of Object.entries(easing)) lines.push(`--easing-${k}: ${v};`);
  return lines.join('\n  ');
}

/**
 * Full token stylesheet. Dark is the base; the OS preference selects light
 * when the user has not chosen a scheme; `data-theme` on <html> overrides
 * the OS preference (Req 13.6, 13.7).
 */
export function buildTokenCss(): string {
  return `:root {
  ${sharedDeclarations()}
  ${schemeDeclarations('dark')}
}
@media (prefers-color-scheme: light) {
  :root:not([data-theme='dark']) {
  ${schemeDeclarations('light')}
  }
}
:root[data-theme='light'] {
  ${schemeDeclarations('light')}
}
:root[data-theme='dark'] {
  ${schemeDeclarations('dark')}
}
`;
}

const STYLE_ELEMENT_ID = 'design-system-tokens';

/** Inject the generated token stylesheet once. Safe to call repeatedly. */
export function installDesignTokens(doc: Document = document): void {
  if (doc.getElementById(STYLE_ELEMENT_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ELEMENT_ID;
  el.textContent = buildTokenCss();
  doc.head.prepend(el);
}

/** Apply an explicit scheme, or `system` to follow the OS preference. */
export function applyColorScheme(
  scheme: ColorScheme | 'system',
  root: HTMLElement = document.documentElement,
): void {
  if (scheme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', scheme);
}
