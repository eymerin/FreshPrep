// Draws every PNG that comes from icon.svg, and the web favicon. Run after changing it:
//   node brand/render.mjs            (needs Playwright's Chromium; PLAYWRIGHT=<path> to use another install)
// The adaptive icon, the opening-screen icon on Android 12+ and the widget header icon are vector drawables
// with the same paths: res/drawable/ic_launcher_foreground.xml and ic_brand.xml.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? '@playwright/test');
const root = fileURLToPath(new URL('..', import.meta.url));
const res = `${root}/android/app/src/main/res`;
const art = readFileSync(`${root}/brand/icon.svg`, 'utf8').replace(/^<svg[^>]*><rect[^>]*>|<\/svg>$/g, '');
const GREEN = '#193B2D';
const SPLASH = '#101211';
const svg = (w, h, box, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${box}">${body}</svg>`;

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72"><rect x="18" y="18" width="72" height="72" rx="16" fill="${GREEN}"/>${art}</svg>`;
writeFileSync(`${root}/public/favicon.svg`, `${favicon}\n`);

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(file, w, h, markup) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>${markup}`);
  await page.screenshot({ path: `${res}/${file}`, omitBackground: true });
}

const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, d] of Object.entries(DENSITY)) {
  const n = 48 * d;
  // The middle 72 of the 108 canvas is what an adaptive icon shows.
  await png(`mipmap-${name}/ic_launcher.png`, n, n, svg(n, n, '18 18 72 72', `<rect x="20" y="20" width="68" height="68" rx="14" fill="${GREEN}"/>${art}`));
  await png(`mipmap-${name}/ic_launcher_round.png`, n, n, svg(n, n, '18 18 72 72', `<circle cx="54" cy="54" r="34.5" fill="${GREEN}"/>${art}`));
}

// The icon is as large as Android 12+ draws it: a 288dp canvas.
const SIZES = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
async function splash(file, w, h, d) {
  const n = 288 * d;
  await png(file, w, h, svg(w, h, `0 0 ${w} ${h}`,
    `<rect width="${w}" height="${h}" fill="${SPLASH}"/><g transform="translate(${(w - n) / 2} ${(h - n) / 2}) scale(${n / 108})">${art}</g>`));
}
await splash('drawable/splash.png', 480, 320, 1);
for (const [name, [short, long]] of Object.entries(SIZES)) {
  await splash(`drawable-port-${name}/splash.png`, short, long, DENSITY[name]);
  await splash(`drawable-land-${name}/splash.png`, long, short, DENSITY[name]);
}
await browser.close();
