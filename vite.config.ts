/// <reference types="vitest/config" />
import { configDefaults } from 'vitest/config'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
