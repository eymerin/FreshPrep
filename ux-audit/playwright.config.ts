import { defineConfig, devices } from '@playwright/test';

// UX audit: walks FreshPrep's core journeys and screens, recording the effort
// each one takes (taps, fields, typing, scrolling), screenshots of every step,
// accessibility (axe, WCAG 2.2 AA) and touch-target sizes.
//
// Run:  npm run ux:audit      → results in ux-audit/results/ (REPORT.md + screenshots)
// 5199 is taken by UserBase's Brobot server; reuseExistingServer would silently test the wrong app.
const PORT = Number(process.env.UX_PORT ?? 5279);

export default defineConfig({
  testDir: '.',
  testIgnore: 'hub.spec.ts', // needs a build with Hub settings: see hub.config.ts
  outputDir: 'results/artifacts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [['list']],
  use: {
    baseURL: process.env.UX_BASE_URL ?? `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'off',
    colorScheme: process.env.UX_COLOR_SCHEME === 'light' ? 'light' : 'dark',
  },
  projects: [
    // Mobile is the primary target (FreshPrep is mobile-first and ships on Android).
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: process.env.UX_BASE_URL ? undefined : {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    cwd: '..',
    // Audit what the public site ships: no Hub settings, even if .env.local has them.
    env: { VITE_HUB_URL: '', VITE_HUB_PUBLISHABLE_KEY: '' },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
