import { test } from './fixtures.js';

// ─── Party screen and summary (docs/SharedPartyUI.md) ───────────────────────
// Each test opens the gallery once and shoots several states. Teams: src/dev/gallery/fixtures.js (`sizes`: tiny and
// huge Pokémon, Wailord and Natu shiny; `status`: badges and Pokérus; `moves`: full move sets, PP colours).

test('party list: small, large and shiny Pokémon', { tag: '@party' }, async ({ gallery, errors }) => {
  await gallery.open({ team: 'sizes' });
  for (const [mon, name] of [[0, 'party-sizes-small'], [5, 'party-sizes-large'], [1, 'party-sizes-shiny']]) {
    await gallery.show({ mon });
    await gallery.shot(name);
  }
});

test('party list: status badges and Pokérus', { tag: '@party' }, async ({ gallery, errors }) => {
  await gallery.open({ team: 'status' });
  for (const [mon, name] of [[1, 'party-status-infected'], [2, 'party-status-cured']]) {
    await gallery.show({ mon });
    await gallery.shot(name);
  }
});

test('party list: move rows and PP colours', { tag: '@party' }, async ({ gallery, errors }) => {
  await gallery.open({ team: 'moves' });
  await gallery.shot('party-moves');
});

test('party list in character\'s 400×300 rect', { tag: ['@party', '@character'] }, async ({ gallery, errors }) => {
  await gallery.open({ team: 'sizes', layout: 'character', mon: 1 });
  await gallery.shot('party-character');
});

// A preview, not the game's look: each card's icon swapped for the Pokémon's front battle sprite (preloaded by the
// gallery), fitted to `scale` × the card's height. 1: inside its card; 1.25: the large Pokémon run over the edges.
test('party list with front sprites for icons (preview)', { tag: '@party' }, async ({ page, gallery, errors }) => {
  await gallery.open({ team: 'sizes', mon: 1 });
  for (const [scale, name] of [[1, 'party-front-sprites'], [1.25, 'party-front-sprites-big']]) {
    await page.evaluate(async (scale) => {
      for (const card of window.__gallery.party._cards) {
        const mon = card.mon;
        const key = mon && `pokemon-front-${mon.shiny ? 'shiny-' : ''}${mon.species}`;
        if (!key || !card.scene.textures.exists(key)) continue;
        const src = card.scene.textures.get(key).getSourceImage();
        card._icon.setTexture(key).setVisible(true).setScale((card._h * scale) / Math.max(src.width, src.height));
      }
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, scale);
    await gallery.shot(name);
  }
});

test('summary: info page of small, large and shiny Pokémon', { tag: '@summary' }, async ({ gallery, errors }) => {
  await gallery.open({ ui: 'summary', team: 'sizes' });
  for (const [mon, name] of [[0, 'summary-small'], [1, 'summary-large-shiny'], [5, 'summary-large'], [4, 'summary-small-shiny']]) {
    await gallery.show({ mon });
    await gallery.shot(name);
  }
});

test('summary: status badges and Pokérus', { tag: '@summary' }, async ({ gallery, errors }) => {
  await gallery.open({ ui: 'summary', team: 'status' });
  for (const [mon, name] of [[1, 'summary-status-infected'], [2, 'summary-status-cured']]) {
    await gallery.show({ mon });
    await gallery.shot(name);
  }
});

test('summary: info, stats and moves pages', { tag: '@summary' }, async ({ gallery, errors }) => {
  await gallery.open({ ui: 'summary', team: 'moves' });
  for (const page of ['info', 'stats', 'moves']) {
    await gallery.show({ page });
    await gallery.shot(`summary-${page}-page`);
  }
});

test('summary: the IV and EV views, and a picked move', { tag: '@summary' }, async ({ gallery, errors }) => {
  await gallery.open({ ui: 'summary', team: 'moves', page: 'stats' });
  for (const view of ['iv', 'ev']) {
    await gallery.handle('confirm');
    await gallery.shot(`summary-stats-${view}`);
  }
  await gallery.show({ page: 'moves' });
  await gallery.handle('confirm');
  await gallery.handle('down');
  await gallery.shot('summary-moves-detail');
  await gallery.handle('confirm');
  await gallery.handle('down');
  await gallery.shot('summary-moves-swap');
});

test('summary in character\'s 400×300 rect', { tag: ['@summary', '@character'] }, async ({ gallery, errors }) => {
  await gallery.open({ ui: 'summary', team: 'sizes', layout: 'character', mon: 1 });
  await gallery.shot('summary-character');
  await gallery.show({ page: 'moves' });
  await gallery.handle('confirm');
  await gallery.shot('summary-character-moves');
});
