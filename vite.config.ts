/// <reference types="vitest/config" />
import { configDefaults } from 'vitest/config'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Vite's own default moved up to Chrome 111. Older phones still run this app.
  build: { target: 'chrome87' },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
  },
  // ux-audit/ holds Playwright specs, run with `npm run ux:audit`, not Vitest.
  test: {
    exclude: [...configDefaults.exclude, 'ux-audit/**'],
  },
})
