/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Requirements 10.1, 10.6, 10.7: self-hosted display + text typefaces with
// size-adjusted fallbacks and no third-party font host.

// Read from disk: Vitest stubs CSS imports (including ?raw) by default.
const fontsCssUrl = new URL('./fonts.css', import.meta.url);
const fontsCss = readFileSync(fontsCssUrl, 'utf8');

function fontFaceBlocks(css: string): string[] {
  return css.match(/@font-face\s*{[^}]*}/g) ?? [];
}

describe('self-hosted fonts', () => {
  it('declares no remote font URLs or imports', () => {
    expect(fontsCss).not.toMatch(/url\(\s*['"]?(https?:)?\/\//i);
    expect(fontsCss).not.toMatch(/@import/i);
    expect(fontsCss).not.toMatch(/fonts\.(googleapis|gstatic)\.com|use\.typekit|fonts\.bunny/i);
  });

  it('points every web font src at a font file that exists in the project', () => {
    const referenced = [...fontsCss.matchAll(/url\(\s*['"]?([^'")]+\.woff2)['"]?\s*\)/g)].map(
      (m) => m[1],
    );
    expect(referenced.length).toBeGreaterThan(0);
    for (const ref of referenced) {
      expect(existsSync(new URL(ref as string, fontsCssUrl)), `missing font file ${ref}`).toBe(true);
    }
  });

  it('defines distinct display and text families, each with non-system web fonts first', () => {
    const display = fontsCss.match(/--font-display:\s*([^;]+);/)?.[1] ?? '';
    const text = fontsCss.match(/--font-text:\s*([^;]+);/)?.[1] ?? '';
    expect(display.startsWith("'Fraunces'")).toBe(true);
    expect(text.startsWith("'IBM Plex Sans'")).toBe(true);
    expect(display).not.toEqual(text);
  });

  it('gives each web family a local, size-adjusted fallback listed in its stack', () => {
    const fallbacks = fontFaceBlocks(fontsCss).filter((b) => /src:\s*local\(/.test(b));
    expect(fallbacks.length).toBeGreaterThanOrEqual(2);
    for (const block of fallbacks) {
      expect(block).toMatch(/size-adjust:\s*[\d.]+%/);
      expect(block).toMatch(/ascent-override:\s*[\d.]+%/);
      expect(block).toMatch(/descent-override:\s*[\d.]+%/);
    }
    expect(fontsCss).toMatch(/--font-display:[^;]*'Fraunces Fallback'/);
    expect(fontsCss).toMatch(/--font-text:[^;]*'IBM Plex Sans Fallback'/);
  });

  it('uses font-display: swap on every web font face', () => {
    const webFaces = fontFaceBlocks(fontsCss).filter((b) => /url\(/.test(b));
    expect(webFaces.length).toBeGreaterThan(0);
    for (const block of webFaces) {
      expect(block).toMatch(/font-display:\s*swap/);
    }
  });
});
