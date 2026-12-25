// @vitest-environment node
// Node, not jsdom: Vitest stubs CSS imports, so the stylesheet is read from disk.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEMES } from './ThemePicker';

// :root is the dark theme; each [data-theme] block overrides it.
const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
  const body = css.split(`${selector} {`)[1]?.split('}')[0];
  if (!body) throw new Error(`no CSS block for ${selector}`);
  const vars: Record<string, string> = {};
  for (const [, name, hex] of body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{3,6});/gi)) {
    if (name && hex) vars[name] = hex;
  }
  return vars;
}

function luminance(hex: string): number {
  const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  return [0, 2, 4]
    .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const base = block(':root');
const palettes = Object.keys(THEMES)
  .filter((t) => t !== 'system')
  .map(
    (t) => [t, t === 'dark' ? base : { ...base, ...block(`:root[data-theme='${t}']`) }] as const,
  );

// [foreground, background, WCAG AA minimum]: 4.5 for text, 3 for marks like the right/wrong icons.
const PAIRS: [string, string, number][] = [
  ['text', 'bg', 4.5],
  ['text-2', 'surface', 4.5],
  ['muted', 'surface', 4.5],
  ['muted', 'raised', 4.5],
  ['accent-text', 'bg', 4.5],
  ['on-accent', 'accent', 4.5],
  ['ink', 'paper', 4.5],
  ['ink-2', 'paper', 4.5],
  ['ink-2', 'paper-raised', 4.5],
  ['paper', 'ink', 4.5],
  ['error', 'surface', 4.5],
  ['positive', 'surface', 3],
  ['negative', 'surface', 3],
];

describe.each(palettes)('%s theme', (_theme, palette) => {
  it.each(PAIRS)('%s on %s meets %d:1', (fg, bg, min) => {
    const [a, b] = [palette[fg], palette[bg]];
    if (!a || !b) throw new Error(`missing --${a ? bg : fg}`);
    expect(contrast(a, b)).toBeGreaterThanOrEqual(min);
  });
});

// A data URL can't read a CSS variable, so each theme carries its own arrow colour.
describe.each(['', "[data-theme='light']", "[data-theme='midnight']", "[data-theme='contrast']"])(
  ':root%s dropdown arrow',
  (selector) => {
    it('is drawn in that theme’s --muted', () => {
      const body = css.split(`:root${selector} {`)[1]?.split('\n}')[0] ?? '';
      const muted = /--muted: #([0-9a-f]+);/.exec(body)?.[1];
      const stroke = /--chevron: url\(.*stroke='%23([0-9a-f]+)'/.exec(body)?.[1];
      expect(muted).toBeDefined();
      expect(stroke).toBe(muted);
    });
  },
);
