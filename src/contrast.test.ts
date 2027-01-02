/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// WCAG 2.2 AA for the color tokens in index.css: 4.5:1 for text, 3:1 for icons and the edges of controls.

type RGB = [number, number, number];
const css = readFileSync('src/index.css', 'utf8');
const tokens = (block: string) => Object.fromEntries(
  [...block.matchAll(/--brand-([\w-]+):\s*(\d+) (\d+) (\d+);/g)].map(([, name, r, g, b]) => [name, [+r, +g, +b] as RGB]),
);
const [light, dark] = [...css.matchAll(/:root \{([^}]*)\}/g)].map((m) => tokens(m[1]));
const white: RGB = [255, 255, 255];

const over = (top: RGB, alpha: number, under: RGB) => top.map((v, i) => v * alpha + under[i] * (1 - alpha)) as RGB;
const luminance = (c: RGB) => {
  const [r, g, b] = c.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe.each([['light', light], ['dark', dark]])('colors in %s mode', (mode, t) => {
  const bars = mode === 'light' ? t.fill : t.raised; // the top bar and the tab bar

  it.each<[string, RGB, RGB]>([
    ['white on the green fill', white, t.fill],
    ['white on the green fill, hovered', white, t['fill-hover']],
    ['white on the slate fill', white, t['slate-fill']],
    ['white on the bars', white, bars],
    ['green text on a card', t['accent-text'], t.surface],
    ['green text on the tint', t['accent-text'], t.raised],
    ['amber text on a card', t['warm-text'], t.surface],
    ['slate text on its tint', t['slate-text'], over(t.slate, 0.2, t.surface)],
    ['quiet text on the page', over(t.muted, 0.75, t.bg), t.bg],
    ['quiet text on a card', over(t.muted, 0.75, t.surface), t.surface],
  ])('%s is readable', (_, text, back) => expect(contrast(text, back)).toBeGreaterThanOrEqual(4.5));

  it.each<[string, RGB, RGB]>([
    ['the check in a ticked box', white, t.accent],
    ['a green bar or border on a card', t.accent, t.surface],
    ['an empty tick box on a card', over(t.muted, 0.6, t.surface), t.surface],
    ['the open tab\'s icon', white, over(white, 0.2, bars)],
  ])('%s can be seen', (_, mark, back) => expect(contrast(mark, back)).toBeGreaterThanOrEqual(3));
});

it('never puts white text on the lighter green', () => {
  const wrong = readdirSync('src/components').filter((f) => f.endsWith('.tsx')).flatMap((f) =>
    readFileSync(`src/components/${f}`, 'utf8').split('\n')
      .filter((line) => /(?<![\w:-])bg-brand-(accent|slate)(?![\w/-])/.test(line) && line.includes('text-white'))
      .map((line) => `${f}: ${line.trim()}`));
  expect(wrong).toEqual([]);
});
