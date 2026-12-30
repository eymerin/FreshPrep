import { defineConfig } from '@playwright/test';
import base from './playwright.config';
import { FAKE_HUB_KEY, FAKE_HUB_URL } from './fakeHub';

// The Hub part of the audit. Settings -> Hub only exists in builds with Hub settings, so this runs
// after the main audit with its own dev server and made-up values. Every Hub request is answered
// inside the browser by fakeHub.ts; the .test address can never resolve to a real server.
const PORT = Number(process.env.UX_PORT ?? 5279);

export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: 'hub.spec.ts',
  outputDir: 'results/artifacts-hub',
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    cwd: '..',
    url: `http://localhost:${PORT}`,
    env: { VITE_HUB_URL: FAKE_HUB_URL, VITE_HUB_PUBLISHABLE_KEY: FAKE_HUB_KEY },
    reuseExistingServer: false, // a server already running could hold real Hub settings
    timeout: 60_000,
  },
});
