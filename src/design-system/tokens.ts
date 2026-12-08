/**
 * Design_System tokens: the single source of truth for color, type, spacing,
 * radius, elevation and motion (Req 9.2, 9.4, 10.2, 11.6).
 *
 * Visual concept: "Carbon Instrument". A calm instrument panel: ink and chalk
 * neutrals with a faint green tint, one lime signal, four data hues for the
 * categories, a modern grotesk (Geist) for headings and figures, and motion
 * that only expresses changes in the data. Light mode fills with ink and
 * lime text; dark mode fills with lime and ink text.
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
  /** Decorative dividers and card outlines; not a control boundary. */
  hairline: string;
  /** Lime brand mark and washes; never body text on light surfaces. */
  signal: string;
  category: Record<Category, string>;
}

export const colors: Record<ColorScheme, ColorTokens> = {
  dark: {
    bg: '#0B0D0B',
    surface: '#141714',
    surfaceRaised: '#1D211D',
    textPrimary: '#ECEFE8',
    textSecondary: '#A1A79D',
    accent: '#CDEB5B',
    onAccent: '#0B0D0B',
    border: '#6E756B',
    focusRing: '#CDEB5B',
    hairline: '#272C27',
    signal: '#CDEB5B',
    category: {
      electricity: '#F0A54A',
      transportation: '#6AAEF0',
      products: '#F08A8F',
      waste: '#4FC3A8',
    },
  },
  // Chalk counterpart: ink accent with lime text, category hues darkened for contrast.
  light: {
    bg: '#F2F3EF',
    surface: '#FCFCFA',
    surfaceRaised: '#EBEDE7',
    textPrimary: '#141714',
    textSecondary: '#575D55',
    accent: '#161A16',
    onAccent: '#CDEB5B',
    border: '#80867D',
    focusRing: '#161A16',
    hairline: '#DDE0D8',
    signal: '#CDEB5B',
    category: {
      electricity: '#B25C00',
      transportation: '#2A62A6',
      products: '#B23A4A',
      waste: '#14806E',
    },
  },
};

/** Spacing scale in px (4px base). */
export const spacing = [4, 8, 12, 16, 24, 32, 48, 64, 96] as const;

/**
 * Corner radius scale in px; the last entry is a pill/circle. Shape lock:
 * controls 12px (--radius-3), cards 20px (--radius-4), chips and pills
 * (--radius-5), small inner marks 4 to 8px.
 */
export const radius = [4, 8, 12, 20, 9999] as const;

/** Named box-shadow values, low to high, per scheme. */
export const elevation: Record<ColorScheme, readonly string[]> = {
  dark: [
    'none',
    '0 1px 2px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.04)',
    '0 8px 24px -6px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.05)',
    '0 24px 56px -12px rgba(0, 0, 0, 0.7)',
  ],
  light: [
    'none',
    '0 1px 2px rgba(20, 23, 20, 0.06), 0 1px 1px rgba(20, 23, 20, 0.04)',
    '0 8px 20px -6px rgba(20, 23, 20, 0.12), 0 2px 4px rgba(20, 23, 20, 0.05)',
    '0 24px 48px -12px rgba(20, 23, 20, 0.18), 0 4px 12px rgba(20, 23, 20, 0.06)',
  ],
};

/** Stacking order shared by sticky rails, dropdowns and popovers. */
export const zIndex = {
  sticky: 10,
  dropdown: 30,
  popover: 40,
} as const;

export interface TypeStep {
  name: string;
  /** Size in px. */
  size: number;
  /** Unitless line height. */
  lineHeight: number;
  weight: number;
  /** Letter spacing in em: negative on large sizes, zero on body. */
  tracking: number;
  family: 'display' | 'text';
}

/** Type scale (8 steps). `body` is 16px / 1.5 (Req 10.4). */
export const typeScale: readonly TypeStep[] = [
  { name: 'caption', size: 14, lineHeight: 1.5, weight: 400, tracking: 0.005, family: 'text' },
  { name: 'body', size: 16, lineHeight: 1.5, weight: 400, tracking: 0, family: 'text' },
  { name: 'lead', size: 20, lineHeight: 1.5, weight: 400, tracking: -0.005, family: 'text' },
  { name: 'title', size: 24, lineHeight: 1.25, weight: 600, tracking: -0.015, family: 'display' },
  { name: 'heading', size: 32, lineHeight: 1.15, weight: 600, tracking: -0.02, family: 'display' },
  { name: 'display', size: 48, lineHeight: 1.05, weight: 600, tracking: -0.03, family: 'display' },
  { name: 'figure', size: 72, lineHeight: 1, weight: 600, tracking: -0.04, family: 'display' },
  { name: 'hero', size: 112, lineHeight: 0.92, weight: 600, tracking: -0.045, family: 'display' },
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
  base: 200,
  /** Data-change transitions; must stay <= 600 ms (Req 11.2). */
  slow: 480,
  /** Headline count-up; must stay <= 1200 ms (Req 11.1). */
  countUp: 1200,
  /** Max gap between staggered items; must stay <= 80 ms (Req 11.3). */
  stagger: 50,
  /** Reduced-motion fade; must stay <= 150 ms (Req 11.7). */
  reducedFade: 150,
} as const;

export const easing = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  enter: 'cubic-bezier(0.23, 1, 0.32, 1)',
  exit: 'cubic-bezier(0.32, 0.72, 0, 1)',
  emphasized: 'cubic-bezier(0.16, 1, 0.3, 1)',
  /** On-screen movement from one place to another (for example a sliding thumb). */
  move: 'cubic-bezier(0.77, 0, 0.175, 1)',
} as const;

/** Cubic-bezier control points, for animation libraries that take arrays. */
export const easingPoints: Record<keyof typeof easing, [number, number, number, number]> = {
  standard: [0.2, 0, 0, 1],
  enter: [0.23, 1, 0.32, 1],
  exit: [0.32, 0.72, 0, 1],
  emphasized: [0.16, 1, 0.3, 1],
  move: [0.77, 0, 0.175, 1],
};

export const tokens = {
  color: colors,
  spacing,
  radius,
  elevation,
  zIndex,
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
    lines.push(`--letter-spacing-${step.name}: ${step.tracking}em;`);
  }
  lines.push(`--measure: ${typography.measureCh}ch;`);
  for (const [k, v] of Object.entries(duration)) lines.push(`--duration-${kebab(k)}: ${v}ms;`);
  for (const [k, v] of Object.entries(easing)) lines.push(`--easing-${k}: ${v};`);
  for (const [k, v] of Object.entries(zIndex)) lines.push(`--z-${k}: ${v};`);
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
