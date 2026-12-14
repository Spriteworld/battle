import { test as e2e, expect, openGallery, showGallery } from '../e2e/fixtures.js';

// ─── Screenshot fixtures ────────────────────────────────────────────────────
// `theme` comes from the project (playwright.shots.config.js); `gallery` opens the UI gallery in it and takes
// canvas shots into docs/screenshots/, light as `<name>.png` and any other theme as `<name>-<theme>.png`.

export const OUT = 'docs/screenshots';

export const test = e2e.extend({
  theme: ['light', { option: true }],
  gallery: async ({ page, theme }, use) => {
    const suffix = theme === 'light' ? '' : `-${theme}`;
    await use({
      /** Open the gallery on a state, in the project's theme. */
      open: state => openGallery(page, { ...state, theme }),
      /** Show another state (merged over the current one). */
      show: state => showGallery(page, state),
      /** Send a UI action (confirm, cancel, up …) and wait for it to draw. */
      handle: action => page.evaluate(a => window.__gallery.handle(a), action),
      /** Save the canvas as `name`. */
      shot: name => page.locator('canvas').screenshot({ path: `${OUT}/${name}${suffix}.png` }),
    });
  },
});

export { expect };
