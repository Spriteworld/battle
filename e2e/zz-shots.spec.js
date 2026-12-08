// Temporary: regenerate the docs/screenshots/*.png that docs/Scene.md links to. Canvas only, 1920×1080.
// THEME picks the theme; a theme other than light adds `-<theme>` to each file name.
import { test } from './fixtures.js';

const OUT = 'docs/screenshots';
const THEME = process.env.THEME || 'dark';
const SUF = THEME === 'light' ? '' : `-${THEME}`;
const T = `&theme=${THEME}`;

test.use({ viewport: { width: 1920, height: 1080 } });
test.setTimeout(300_000);

const status = page => page.evaluate(() => {
  const s = window.__battleGame?.scene.getScene('BattleScenePR');
  if (!s?.status) return null;
  const down = Object.values(s.infos ?? {}).filter(i => !i.visible).length;
  return { ...JSON.parse(JSON.stringify(s.status)), down };
});

async function waitCommand(page) {
  await page.waitForFunction(() => {
    const s = window.__battleGame?.scene.getScene('BattleScenePR')?.status;
    return s?.phase === 'input' && s.screen === 'command';
  }, null, { timeout: 150_000, polling: 500 });
}

const shot = (page, name) => page.locator('canvas').screenshot({ path: `${OUT}/${name}${SUF}.png` });

/** Hand the Phaser page a harness config (from a preset, edited) and open it. */
async function openConfig(page, preset, edit, query = '') {
  await page.goto('./?preset=wild-gen3&speed=20', { timeout: 60_000 });
  await page.evaluate(async ({ preset, edit }) => {
    const { configFromSetup, PHASER_CONFIG_KEY } = await import('/src/dev/harness/HarnessApp.js');
    const { presetById } = await import('/src/dev/harness/presets.js');
    const setup = { ...presetById(preset) };
    const fn = new Function('setup', 'config', edit);
    fn(setup, null);
    const config = configFromSetup(setup);
    fn(null, config);
    localStorage.setItem(PHASER_CONFIG_KEY, JSON.stringify(config));
  }, { preset, edit });
  await page.goto(`./?from=harness${query}${T}`, { timeout: 60_000 });
}

/** FIGHT, then the move named, then play on to the next command screen. */
async function useMove(page, name) {
  await page.keyboard.press('z');
  await page.waitForFunction(() => {
    const s = window.__battleGame.scene.getScene('BattleScenePR');
    return s.status.screen === 'fight' && s.fight.menu.visible && s.fight.menu.items.length > 0;
  }, null, { polling: 200 });
  await page.waitForTimeout(400);
  const menu = () => page.evaluate(() => {
    const m = window.__battleGame.scene.getScene('BattleScenePR').fight.menu;
    return { index: m.index, labels: m.items.map(i => i.label.toUpperCase()) };
  });
  const target = (await menu()).labels.findIndex(l => l.includes(name));
  if (target < 0) throw new Error(`no move ${name}`);
  for (let i = 0; i < 8; i++) {
    const { index } = await menu();
    if (index === target) break;
    const key = target % 2 > index % 2 ? 'ArrowRight' : target % 2 < index % 2 ? 'ArrowLeft'
      : target > index ? 'ArrowDown' : 'ArrowUp';
    await page.keyboard.press(key);
    await page.waitForTimeout(400);
  }
  if ((await menu()).index !== target) throw new Error(`could not reach ${name}`);
  await page.keyboard.press('z');
  await page.waitForTimeout(500);
  for (let n = 0; n < 200; n++) {
    const s = await status(page);
    if (s.phase === 'input' && s.screen === 'command') return;
    if (s.phase === 'input') await page.keyboard.press('z');
    await page.waitForTimeout(300);
  }
}

/** Point the mouse at a game object's centre (an expression over `scene`). */
async function hover(page, getter) {
  const pt = await page.evaluate((src) => {
    const scene = window.__battleGame.scene.getScene('BattleScenePR');
    const obj = new Function('scene', 'return ' + src)(scene);
    let x = obj.x - (obj.originX ?? 0) * obj.displayWidth + obj.displayWidth / 2;
    let y = obj.y - (obj.originY ?? 0) * obj.displayHeight + obj.displayHeight / 2;
    for (let o = obj.parentContainer; o; o = o.parentContainer) { x += o.x; y += o.y; }
    const cam = scene.cameras.main;
    const a = cam.getWorldPoint(0, 0); const b = cam.getWorldPoint(100, 100);
    const sx = (x - a.x) * 100 / (b.x - a.x); const sy = (y - a.y) * 100 / (b.y - a.y);
    const c = scene.game.canvas.getBoundingClientRect();
    return { x: c.left + sx * c.width / scene.game.canvas.width, y: c.top + sy * c.height / scene.game.canvas.height };
  }, getter);
  await page.mouse.move(pt.x, pt.y);
  await page.waitForTimeout(400);
}

// ─── Layouts at the first command screen ───────────────────────────────────

const LAYOUTS = [
  ['single', 'wild-gen3'], ['double', 'double-gen3'], ['triple', 'triple-gen3'], ['horde', 'horde-gen3'],
  ['boss', 'boss-gen3'], ['raid', 'raid-gen3'], ['sextuple', 'sextuple-gen3'],
];
const FOV10 = ['single', 'triple', 'sextuple'];

for (const [name, preset] of LAYOUTS) {
  test(name, async ({ page }) => {
    await page.goto(`./?preset=${preset}&speed=20${T}`, { timeout: 60_000 });
    await waitCommand(page);
    await page.waitForTimeout(1500);
    await shot(page, name);
  });
  if (FOV10.includes(name)) {
    test(`${name}-fov10`, async ({ page }) => {
      await page.goto(`./?preset=${preset}&speed=20&fov=10${T}`, { timeout: 60_000 });
      await waitCommand(page);
      await page.waitForTimeout(1500);
      await shot(page, `${name}-fov10`);
    });
  }
}

// ─── Mid-fight: chosen Pokémon start at 1 HP, poisoned, and parties are trimmed so nobody replaces them ───

const MIDFIGHT = [
  // name, preset, player party size, enemy party size, doomed player indexes, doomed enemy indexes
  ['double-midfight', 'double-gen3', 2, 2, [], [1]],
  ['triple-midfight', 'triple-gen3', 3, 3, [2], [0]],
  ['horde-midfight', 'horde-gen3', 1, 5, [], [1, 3]],
  ['boss-midfight', 'boss-gen3', 2, 1, [1], []],
  ['raid-midfight', 'raid-gen3', 4, 1, [1, 3], []],
  ['sextuple-midfight', 'sextuple-gen3', 6, 6, [1], [0, 4]],
];

for (const [name, preset, np, ne, doomP, doomE] of MIDFIGHT) {
  test(name, async ({ page }) => {
    // The horde's Swampert keeps only Protect, so poison alone takes out the two doomed.
    const edit = `if (setup && '${name}' === 'horde-midfight') setup.player = setup.player.replace('- Surf\\n- Thunderbolt\\n- Earthquake\\n', '');
      if (!config) return;
      const doomP = ${JSON.stringify(doomP)}, doomE = ${JSON.stringify(doomE)};
      const doom = (party, idx) => idx.forEach(i => Object.assign(party[i], { hp: 1, status: 'POISONED' }));
      if (config.player.trainers) {
        config.player.trainers = config.player.trainers.slice(0, ${np}).map(t => ({ ...t, party: t.party.slice(0, 1) }));
        config.player.trainers.forEach((t, i) => { if (doomP.includes(i)) doom(t.party, [0]); });
      } else {
        config.player.party = config.player.party.slice(0, ${np});
        doom(config.player.party, doomP);
      }
      config.enemy.party = config.enemy.party.slice(0, ${ne});
      doom(config.enemy.party, doomE);`;
    await openConfig(page, preset, edit, '&speed=20');
    const want = doomP.length + doomE.length;
    const end = Date.now() + 260_000;
    let s;
    for (;;) {
      s = await status(page);
      if (s?.phase === 'ended' || s?.phase === 'error' || Date.now() > end) break;
      if (s?.phase === 'input' && s.screen === 'command' && s.down >= want) break;
      if (s?.phase === 'input') await page.keyboard.press('z');
      await page.waitForTimeout(250);
    }
    console.log(name, JSON.stringify({ phase: s?.phase, screen: s?.screen, down: s?.down }));
    await page.waitForTimeout(1500);
    await shot(page, name);
  });
}

// ─── Ability bar ────────────────────────────────────────────────────────────

test('ability-bar-passive', async ({ page }) => {
  await page.goto(`./?preset=passives-gen3&speed=1${T}`, { timeout: 60_000 });
  await page.waitForFunction(() => {
    const b = window.__battleGame?.scene.getScene('BattleScenePR')?.abilityBars;
    return b?.[1]?.visible && b[1].x === b[1]._spot.x;
  }, null, { timeout: 150_000, polling: 100 });
  await shot(page, 'ability-bar-passive');
});

// ─── Field indicators ───────────────────────────────────────────────────────

test('indicators-rain', async ({ page }) => {
  await page.goto(`./?preset=weather-rain&speed=2${T}`, { timeout: 60_000 });
  await waitCommand(page);
  await page.waitForTimeout(1200);
  await hover(page, 'scene.huds[1]._ballHits[0]');
  await shot(page, 'indicators-rain');
});

test('indicators-screens', async ({ page }) => {
  await page.goto(`./?preset=field-screens&speed=4${T}`, { timeout: 60_000 });
  await waitCommand(page);
  await useMove(page, 'REFLECT');
  await useMove(page, 'LIGHT SCREEN');
  await page.waitForTimeout(1200);
  console.log('FX', JSON.stringify(await page.evaluate(() => window.__battleGame.scene.getScene('BattleScenePR').sideFx.ids)));
  await shot(page, 'indicators-screens');
});

test('indicators-seed', async ({ page }) => {
  // Venusaur leads and knows Spikes, so one Pokémon lays Spikes and seeds Arbok (whose Wrap traps it).
  const edit = `if (!setup) return;
    setup.player = 'Venusaur\\nLevel: 45\\n- Leech Seed\\n- Spikes\\n- Razor Leaf\\n\\nForretress\\nLevel: 45\\n- Rapid Spin\\n- Spikes';`;
  await openConfig(page, 'volatile-seed-bind', edit, '&speed=4');
  await waitCommand(page);
  await useMove(page, 'SPIKES');
  await useMove(page, 'LEECH SEED');
  await page.waitForTimeout(1200);
  console.log('PILLS', JSON.stringify(await page.evaluate(() => Object.values(window.__battleGame.scene.getScene('BattleScenePR').infos).map(i => i.pills.map(p => p.label)))));
  await shot(page, 'indicators-seed');
});

test('indicators-sextuple', async ({ page }) => {
  await page.goto(`./?preset=sextuple-gen3&speed=4${T}`, { timeout: 60_000 });
  await waitCommand(page);
  await page.waitForTimeout(1500);
  await shot(page, 'indicators-sextuple');
});

for (const w of ['sandstorm', 'hail', 'sun']) {
  test(`indicators-${w}`, async ({ page }) => {
    await page.goto(`./?preset=weather-${w}&speed=2${T}`, { timeout: 60_000 });
    await waitCommand(page);
    await page.waitForTimeout(1500);
    await shot(page, `indicators-${w}`);
  });
}

// ─── Trainer nameplate ──────────────────────────────────────────────────────

for (const [preset, name] of [['weather-rain', 'single'], ['triple-gen3', 'triple'], ['boss-trainer-gen3', 'boss'], ['sextuple-gen3', 'sextuple']]) {
  test(`trainer-header-${name}`, async ({ page }) => {
    await page.goto(`./?preset=${preset}&speed=4${T}`, { timeout: 60_000 });
    await waitCommand(page);
    await page.waitForTimeout(1500);
    await shot(page, `trainer-header-${name}`);
  });
}
