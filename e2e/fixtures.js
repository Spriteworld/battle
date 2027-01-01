import { test as base, expect } from '@playwright/test';

// ─── Shared fixtures ────────────────────────────────────────────────────────
// `errors` collects uncaught page errors and console errors; every test asserts it is empty
// at the end, so a broken page fails even when the assertions it makes still pass.

export const test = base.extend({
  errors: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await use(errors);
    expect(errors, 'page errors').toEqual([]);
  },
});

export { expect };

/** Locator for a `data-testid`. */
export const tid = (page, id) => page.getByTestId(id);

/** Open the harness with a preset and no autosave. */
export async function openHarness(page, preset = 'wild-gen3') {
  await page.goto(`harness.html?fresh=1&preset=${preset}`);
  await expect(tid(page, 'setup')).toBeVisible();
}

// ─── Gamepad ────────────────────────────────────────────────────────────────
// Headless Chromium has no gamepads: `installGamepad` (before `page.goto`) replaces navigator.getGamepads with one
// virtual standard-mapping pad. Phaser's gamepad plugin polls getGamepads every frame, so setting a button here is
// what a real pad does. The page's Phaser config needs `input: { gamepad: true }` (src/dev/main.js has it).

/** Standard-mapping button indices. */
export const PAD = { A: 0, B: 1, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

/** Give the page one connected virtual gamepad. */
export async function installGamepad(page) {
  await page.addInitScript(() => {
    const pad = {
      id: 'Virtual pad (STANDARD GAMEPAD Vendor: 0000 Product: 0000)', index: 0, connected: true, mapping: 'standard',
      timestamp: 0, axes: [0, 0, 0, 0], vibrationActuator: null,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    Object.defineProperty(Navigator.prototype, 'getGamepads', { configurable: true, value: () => [pad, null, null, null] });
    // Phaser skips a pad whose input is older than its Gamepad object, so the timestamp is performance.now().
    window.__pad = {
      button(i, down) {
        Object.assign(pad.buttons[i], { pressed: down, touched: down, value: down ? 1 : 0 });
        pad.timestamp = performance.now();
      },
      stick(x, y) { pad.axes[0] = x; pad.axes[1] = y; pad.timestamp = performance.now(); },
    };
  });
}

/** Hold a pad button for a few frames, then let go. */
export async function padPress(page, button, holdMs = 80) {
  await page.evaluate(i => window.__pad.button(i, true), button);
  await page.waitForTimeout(holdMs);
  await page.evaluate(i => window.__pad.button(i, false), button);
  await page.waitForTimeout(40);
}

/** Lean the left stick (-1…1 each way; 0, 0 lets go). */
export const padStick = (page, x, y) => page.evaluate(([x, y]) => window.__pad.stick(x, y), [x, y]);

// ─── UI gallery ─────────────────────────────────────────────────────────────
// gallery.html mounts the party UI from fixture Pokémon (src/dev/gallery, docs/TestHarness.md#ui-gallery). The
// state is the page's URL parameters: ui, team, mon, page, theme, layout (and gen, URL only).

/** Open the gallery on a state and wait until it has drawn (textures, font and all). */
export async function openGallery(page, state = {}) {
  const query = new URLSearchParams(Object.entries(state).map(([k, v]) => [k, String(v)]));
  await page.goto(`gallery.html?${query}`);
  await page.waitForFunction(() => window.__galleryReady || window.__galleryError, null, { timeout: 60_000 });
  const error = await page.evaluate(() => window.__galleryError ?? null);
  if (error) throw new Error(error);
}

/** Show another state (merged over the current one) without reloading; resolves with the state shown. */
export const showGallery = (page, state) => page.evaluate(s => window.__gallery.show(s), state);

/** A row out of line as `region spread: item@centre …`. */
export const describeRow = f => `${f.region} ${f.spread.toFixed(2)}px: ${f.items.map(i => `${i.label}@${i.centre.toFixed(1)}`).join(' ')}`;

/** One `checkAlignment` result (a state and its rows out of line) as text. */
export const describeFailures = ({ state, failures }) => {
  const { team, mon, ui, page, theme, layout } = state;
  return `${layout}/${theme} ${team} #${mon} ${ui}${ui === 'summary' ? `/${page}` : ''}:\n  ${failures.map(describeRow).join('\n  ')}`;
};
