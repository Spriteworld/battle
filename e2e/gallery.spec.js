import { test, expect, openGallery, describeFailures } from './fixtures.js';

// ─── UI gallery (gallery.html) ──────────────────────────────────────────────
// The party UI mounted from fixture Pokémon: it opens on the state its URL names, and every row of every screen it
// can show shares one centre line (src/dev/gallery/alignment.js: texts' capitals, icons' art and bars' rects agree
// within a canvas pixel). `npx playwright test --grep @align` runs just these.

const TEAMS = { sizes: 6, status: 6, moves: 4 };
const PAGES = ['moves', 'stats', 'info'];

test('opens on the state its URL names', { tag: '@gallery' }, async ({ page, errors }) => {
  await openGallery(page, { ui: 'summary', team: 'status', mon: 2, page: 'stats', theme: 'light' });
  const shown = await page.evaluate(() => {
    const { party } = window.__gallery;
    return { mode: party.mode, index: party.summary.index, page: party.summary.page, name: party.summary.visible };
  });
  expect(shown).toEqual({ mode: 'summary', index: 2, page: 'stats', name: true });
  await expect(page.locator('canvas')).toHaveJSProperty('width', 1920);
});

test('names a parameter it cannot show', { tag: '@gallery' }, async ({ page }) => {
  await expect(openGallery(page, { team: 'nope' })).rejects.toThrow(/team "nope" is not one of sizes, status, moves/);
});

for (const layout of ['battle', 'character']) {
  for (const theme of ['dark', 'light']) {
    test(`every row lines up: ${layout} layout, ${theme} theme`, { tag: ['@align', '@gallery'] }, async ({ page, errors }) => {
      await openGallery(page, { layout, theme });
      const states = Object.entries(TEAMS).flatMap(([team, size]) => Array.from({ length: size }, (_, mon) => [
        { team, mon, ui: 'party' }, ...PAGES.map(p => ({ team, mon, ui: 'summary', page: p })),
      ]).flat());
      const bad = await page.evaluate(s => window.__gallery.checkAlignment(s), states);
      expect(bad.map(describeFailures), 'rows out of line').toEqual([]);
    });
  }
}
