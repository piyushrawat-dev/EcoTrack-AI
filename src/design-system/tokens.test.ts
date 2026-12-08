/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { selectPreset } from './motion';
import {
  CATEGORIES,
  buildTokenCss,
  colors,
  duration,
  easing,
  typeScale,
} from './tokens';

const globalCss = readFileSync(new URL('./global.css', import.meta.url), 'utf8');

describe('design tokens', () => {
  it('defines core and per-category colors for both schemes (Req 9.2)', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const c = colors[scheme];
      for (const v of [c.bg, c.surface, c.textPrimary, c.textSecondary, c.accent]) {
        expect(v).toMatch(/^#[0-9A-F]{6}$/i);
      }
      for (const cat of CATEGORIES) expect(c.category[cat]).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('has a type scale of >= 6 sizes with weight and line height; body is 16px/1.5+', () => {
    expect(typeScale.length).toBeGreaterThanOrEqual(6);
    for (const s of typeScale) {
      expect(s.weight).toBeGreaterThan(0);
      expect(s.lineHeight).toBeGreaterThan(0);
    }
    const body = typeScale.find((s) => s.name === 'body')!;
    expect(body.size).toBeGreaterThanOrEqual(16);
    expect(body.lineHeight).toBeGreaterThanOrEqual(1.5);
  });

  it('keeps motion tokens within requirement limits', () => {
    expect(duration.fast).toBeLessThanOrEqual(100);
    expect(duration.slow).toBeLessThanOrEqual(600);
    expect(duration.countUp).toBeLessThanOrEqual(1200);
    expect(duration.stagger).toBeLessThanOrEqual(80);
    expect(duration.reducedFade).toBeLessThanOrEqual(150);
    expect(Object.keys(easing).length).toBeGreaterThan(0);
  });

  it('generates variables for dark base, OS light preference, and explicit overrides', () => {
    const css = buildTokenCss();
    expect(css).toMatch(/:root \{[\s\S]*--color-bg: #0B0D0B;/);
    expect(css).toContain('@media (prefers-color-scheme: light)');
    expect(css).toContain("[data-theme='light']");
    for (const cat of CATEGORIES) expect(css).toContain(`--color-category-${cat}:`);
    expect(css).toContain('--duration-reduced-fade: 150ms;');
    expect(css).toContain('--space-1: 4px;');
  });
});

describe('motion presets', () => {
  it('falls back to a 150ms opacity-only fade under reduced motion (Req 11.7)', () => {
    const v = selectPreset('fadeUp', true);
    expect(v['hidden']).toEqual({ opacity: 0 });
    const visible = v['visible'] as { opacity: number; transition: { duration: number } };
    expect(visible.opacity).toBe(1);
    expect(visible.transition.duration).toBeCloseTo(0.15);
    expect(Object.keys(visible).filter((k) => k !== 'transition')).toEqual(['opacity']);
  });

  it('keeps movement presets when motion is allowed', () => {
    expect(selectPreset('fadeUp', false)['hidden']).toMatchObject({ y: 16 });
  });
});

describe('global styles', () => {
  it('sets readable body text, measure, and tabular figures (Req 10.3-10.5)', () => {
    const body = globalCss.match(/body\s*{[^}]*}/)![0];
    expect(body).toMatch(/font-size:\s*max\(16px/);
    expect(body).toMatch(/line-height:[^;]*1\.5/);
    expect(body).toMatch(/tabular-nums/);
    expect(globalCss).toMatch(/max-width:\s*var\(--measure/);
    expect(buildTokenCss()).toMatch(/--measure: (4[5-9]|[5-7]\d|8[0-5])ch;/);
  });
});
