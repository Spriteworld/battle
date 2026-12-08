import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.js';

// ─── Screenshots (npm run shots) ────────────────────────────────────────────
// Runs shots/*.shots.js: the docs' UI screenshots, taken from the UI gallery (gallery.html) and saved to
// docs/screenshots/ (docs/Testing.md#screenshots). One project per theme, run in parallel: light writes
// `<name>.png`, dark `<name>-dark.png`. Pick shots by tag or project:
//
//   npm run shots                                   # all of them, both themes
//   npm run shots -- --grep @summary --project dark
//
// The same Vite server as the browser tests (port 8089; one already running is reused).

const THEMES = ['light', 'dark'];

export default defineConfig({
  ...base,
  testDir: 'shots',
  testMatch: '**/*.shots.js',
  retries: 0,
  timeout: 120_000,
  outputDir: 'test-results/shots',
  use: { ...base.use, trace: 'off' },
  projects: THEMES.map(theme => ({
    name: theme,
    use: { ...devices['Desktop Chrome'], viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, theme },
  })),
});
