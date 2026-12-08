import { defineConfig, devices } from '@playwright/test';

// ─── Browser tests (npm run test:e2e) ───────────────────────────────────────
// Runs e2e/*.spec.js in headless Chromium against the Vite dev server on port 8089
// (8087 stays free for `npm run dev`). E2E_PREVIEW=1 builds and tests dist/ instead.
// E2E_BASE_URL=http://host:8089/ tests a server that is already running elsewhere and starts none, so another
// machine can run the browsers (e.g. Windows over a share whose node_modules hold Linux-only Vite binaries).

const PORT = 8089;
const preview = !!process.env.E2E_PREVIEW;
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'line' : [['list']],
  use: {
    baseURL: external || `http://localhost:${PORT}/`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: external ? undefined : {
    command: preview
      ? `npx vite build && npx vite preview --port ${PORT} --strictPort`
      : `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/harness.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
