import { test, expect, installGamepad, padPress, padStick, PAD } from './fixtures.js';

// ─── Phaser dev harness (index.html) ────────────────────────────────────────

const sceneActive = (page, key) => page.evaluate(k => window.__battleGame?.scene.isActive(k) ?? false, key);

test('the BattleScene boots and draws its background', async ({ page, errors }) => {
  await page.goto('./');
  await expect(page.locator('#game-container canvas')).toBeVisible();
  await expect.poll(() => sceneActive(page, 'BattleScene')).toBe(true);
  const loaded = await page.evaluate(() => window.__battleGame.textures.exists('battle-bg-field'));
  expect(loaded).toBe(true);
});

test('a trainer preset loads its trainer sprite from public/characters (character\'s worlds/_base)', async ({ page, errors }) => {
  await page.goto('./?preset=trainer-gen3&speed=1');
  await expect.poll(() => sceneActive(page, 'BattleScene')).toBe(true);
  const key = 'trainer-characters/trainer/youngster.png';
  await expect.poll(() => page.evaluate(k => window.__battleGame.textures.exists(k), key)).toBe(true);
});

test('the harness offers the trainer sprites from public/characters/trainer', async ({ page, errors }) => {
  await page.goto('./harness.html?fresh=1&preset=trainer-gen3');
  await expect(page.getByTestId('enemy-sprite')).toHaveValue('youngster');
  const names = await page.locator('#hx-trainer-sprites option').evaluateAll(os => os.map(o => o.value));
  expect(names).toEqual(expect.arrayContaining(['brock', 'misty', 'youngster']));
  await expect(page.getByTestId('enemy-sprite-preview')).toBeVisible();
  expect(await page.getByTestId('enemy-sprite-preview').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
});

const evoState = page => page.evaluate(() => window.__battleGame.scene.getScene('EvolutionScene')?.state);

test('?evolve=1,2 loads both sprites, and cancelling reports didEvolve false', async ({ page, errors }) => {
  await page.goto('./?evolve=1,2,quiet');
  await expect.poll(() => sceneActive(page, 'EvolutionScene')).toBe(true);
  const sprites = await page.evaluate(() => {
    const sc = window.__battleGame.scene.getScene('EvolutionScene');
    return [sc.sprites.from.key, sc.sprites.to.key].map(k => window.__battleGame.textures.exists(k) && !sc.failedTextures.has(k));
  });
  expect(sprites).toEqual([true, true]);
  const done = page.evaluate(() => new Promise(r => window.__battleGame.events.once('evolution-complete', r)));
  await expect.poll(() => evoState(page)).toBe('intro');
  await page.keyboard.press('z');
  await expect.poll(() => evoState(page)).toBe('morph');
  await page.keyboard.press('x');
  await expect.poll(() => evoState(page)).toBe('cancelled');
  await page.keyboard.press('z');
  expect(await done).toEqual({ didEvolve: false, fromSpecies: 1, toSpecies: 2 });
});

// ─── BattleScene battles (launcher bar) ─────────────────────────────────────

const battleStatus = page => page.evaluate(() => {
  const s = window.__battleGame?.scene.getScene('BattleScene')?.status;
  return s ? JSON.parse(JSON.stringify(s)) : null;
});

/** Wait until the scene asks for input (or ends); returns its status. */
async function waitForInput(page) {
  await expect.poll(async () => (await battleStatus(page))?.phase, { timeout: 30_000 }).toMatch(/^(input|ended|error)$/);
  return battleStatus(page);
}

/** Press confirm until the battle ends (each turn: FIGHT, the remembered move, its target). */
async function playToEnd(page, { timeout = 90_000, key = 'z' } = {}) {
  const screens = new Set();
  const end = Date.now() + timeout;
  for (;;) {
    const s = await battleStatus(page);
    if (s?.screen) screens.add(s.screen);
    if (s?.phase === 'ended' || s?.phase === 'error') return { ...s, screens };
    if (Date.now() > end) throw new Error(`battle still running: ${JSON.stringify(s)}`);
    await page.keyboard.press(key);
    await page.waitForTimeout(80);
  }
}

test('a wild single battle plays to a win from the keyboard', async ({ page, errors }) => {
  test.setTimeout(120_000);
  await page.goto('./?preset=wild-gen3&speed=20');
  expect((await waitForInput(page)).screen).toBe('command');
  const done = page.evaluate(() => new Promise(r => window.__battleGame.events.once('battle-complete', r)));
  const end = await playToEnd(page);
  expect(end.error).toBeNull();
  expect(end.result.outcome).toBe('win');
  expect([...end.screens]).toEqual(expect.arrayContaining(['command', 'fight']));
  expect((await done).outcome).toBe('win');
  await expect(page.getByTestId('launcher-status')).toHaveText('Done: win');
});

test('BAG → a ball catches the wild Pokémon', async ({ page, errors }) => {
  test.setTimeout(60_000);
  await page.goto('./?preset=catch-gen3&speed=20');
  await waitForInput(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('z');
  await expect.poll(async () => (await battleStatus(page)).screen).toBe('bag');
  await page.keyboard.press('ArrowDown'); // GREAT BALL
  await page.keyboard.press('z');
  const end = await playToEnd(page, { key: 'x' }); // no more input wanted; X only skips text
  expect(end.result.outcome).toBe('caught');
  expect(end.result.caught.ball).toBe('great_ball');
  const ballLoaded = await page.evaluate(() => window.__battleGame.textures.exists('ball-net'));
  expect(ballLoaded).toBe(true); // the bag's balls are preloaded
});

test('shiny-gen3: shiny sprites and icons load, and the party screen shows the shiny icons', async ({ page, errors }) => {
  await page.goto('./?preset=shiny-gen3&speed=20');
  expect((await waitForInput(page)).screen).toBe('command');
  const keys = ['pokemon-back-shiny-252', 'pokemon-front-shiny-130', 'pokemon-icon-shiny-252', 'pokemon-icon-255', 'pokemon-icon-shiny-258'];
  expect(await page.evaluate(ks => ks.filter(k => !window.__battleGame.textures.exists(k)), keys)).toEqual([]);
  await page.keyboard.press('ArrowDown'); // POKéMON
  await page.keyboard.press('z');
  await expect.poll(async () => (await battleStatus(page))?.screen).toBe('party');
  const cards = () => page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').party.list
    .filter(o => o.constructor.name === 'MonCard' && o.visible && o._icon.visible).map(c => c._icon.texture.key));
  await expect.poll(cards).toEqual(['pokemon-icon-shiny-252', 'pokemon-icon-255', 'pokemon-icon-shiny-258']);
  await page.keyboard.press('ArrowDown'); // the shiny Mudkip: the pane shows its ★
  await expect.poll(() => page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').party.index)).toBe(2);
  await page.keyboard.press('x');
  await expect.poll(async () => (await battleStatus(page))?.screen).toBe('command');
});

test('the touch pad drives the battle (?touch=1): A opens FIGHT, B goes back', async ({ page, errors }) => {
  test.setTimeout(60_000);
  await page.goto('./?preset=wild-gen3&speed=20&touch=1');
  await expect(page.getByTestId('touchpad')).toBeVisible();
  expect((await waitForInput(page)).screen).toBe('command');
  await page.getByRole('button', { name: 'A (confirm)' }).click();
  await expect.poll(async () => (await battleStatus(page)).screen).toBe('fight');
  await page.getByRole('button', { name: 'B (cancel)' }).click();
  await expect.poll(async () => (await battleStatus(page)).screen).toBe('command');
  await page.getByRole('button', { name: 'Right' }).click(); // BAG
  await page.getByRole('button', { name: 'A (confirm)' }).click();
  await expect.poll(async () => (await battleStatus(page)).screen).toBe('bag');
});

test('a gamepad drives the battle: A opens FIGHT, B goes back, the stick moves the cursor, A plays to a win', async ({ page, errors }) => {
  test.setTimeout(120_000);
  await installGamepad(page);
  await page.goto('./?preset=wild-gen3&speed=20');
  expect((await waitForInput(page)).screen).toBe('command');
  const screen = async () => (await battleStatus(page)).screen;
  await padPress(page, PAD.A);
  await expect.poll(screen).toBe('fight');
  await padPress(page, PAD.B);
  await expect.poll(screen).toBe('command');
  await padStick(page, 1, 0); // FIGHT → BAG
  await page.waitForTimeout(80);
  await padStick(page, 0, 0);
  await padPress(page, PAD.A);
  await expect.poll(screen).toBe('bag');
  await padPress(page, PAD.B);
  await expect.poll(screen).toBe('command');
  await padPress(page, PAD.LEFT); // back to FIGHT

  const done = page.evaluate(() => new Promise(r => window.__battleGame.events.once('battle-complete', r)));
  const end = Date.now() + 90_000;
  for (;;) {
    const s = await battleStatus(page);
    if (s?.phase === 'ended' || s?.phase === 'error') {
      expect(s.error).toBeNull();
      expect(s.result.outcome).toBe('win');
      break;
    }
    if (Date.now() > end) throw new Error(`battle still running: ${JSON.stringify(s)}`);
    await padPress(page, PAD.A);
  }
  expect((await done).outcome).toBe('win');
});

test('a gamepad drives the evolution scene: A starts it, B cancels, A closes', async ({ page, errors }) => {
  await installGamepad(page);
  await page.goto('./?evolve=1,2,quiet');
  await expect.poll(() => sceneActive(page, 'EvolutionScene')).toBe(true);
  const done = page.evaluate(() => new Promise(r => window.__battleGame.events.once('evolution-complete', r)));
  await expect.poll(() => evoState(page)).toBe('intro');
  await padPress(page, PAD.A);
  await expect.poll(() => evoState(page)).toBe('morph');
  await padPress(page, PAD.B);
  await expect.poll(() => evoState(page)).toBe('cancelled');
  await padPress(page, PAD.A);
  expect(await done).toEqual({ didEvolve: false, fromSpecies: 1, toSpecies: 2 });
});

test('the touch pad is hidden on a desktop pointer', async ({ page, errors }) => {
  await page.goto('./');
  await expect(page.getByTestId('touchpad')).toBeHidden();
});

test('RUN gets away from a wild battle', async ({ page, errors }) => {
  test.setTimeout(90_000);
  await page.goto('./?preset=wild-gen3&speed=20');
  const end = Date.now() + 60_000;
  for (;;) {
    const s = await battleStatus(page);
    if (s?.phase === 'ended') {
      expect(s.result.outcome).toBe('run');
      return;
    }
    if (Date.now() > end) throw new Error(`still battling: ${JSON.stringify(s)}`);
    if (s?.screen === 'command') {
      for (const key of ['ArrowDown', 'ArrowRight', 'z']) await page.keyboard.press(key); // RUN
    } else {
      await page.keyboard.press('x'); // skip text
    }
    await page.waitForTimeout(100);
  }
});

test('a trainer double battle picks targets and plays to the end', async ({ page, errors }) => {
  test.setTimeout(120_000);
  await page.goto('./?preset=double-gen3&speed=20&theme=dark');
  await waitForInput(page);
  await page.keyboard.press('z'); // FIGHT
  await page.keyboard.press('z'); // first move
  await expect.poll(async () => (await battleStatus(page)).screen).toBe('target');
  const end = await playToEnd(page);
  expect(end.error).toBeNull();
  expect(['win', 'lose']).toContain(end.result.outcome);
});

test('the launcher restarts with another preset and seed', async ({ page, errors }) => {
  await page.goto('./?preset=wild-gen3&speed=20');
  await waitForInput(page);
  await page.getByTestId('launcher-preset').selectOption('trainer-gen2');
  await page.getByTestId('launcher-seed').fill('77');
  await page.getByTestId('launcher-start').click();
  await expect.poll(() => page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').driver.config.seed))
    .toBe(77);
  expect((await waitForInput(page)).screen).toBe('command');
  expect(page.url()).toContain('preset=trainer-gen2');
  expect(await page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').generation)).toBe(2);
});

test('the music and SFX sliders change the volume live and are remembered', async ({ page, errors }) => {
  await page.goto('./?preset=wild-gen3&speed=20');
  await waitForInput(page);
  const volume = () => page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').volume);
  expect(await volume()).toEqual({ music: 0.6, sfx: 1 });
  await page.getByTestId('launcher-music').fill('25');
  await page.getByTestId('launcher-sfx').fill('0');
  expect(await volume()).toEqual({ music: 0.25, sfx: 0 });
  await page.reload();
  await waitForInput(page);
  expect(await volume()).toEqual({ music: 0.25, sfx: 0 });
  await expect(page.getByTestId('launcher-music')).toHaveValue('25');
});

test('the FOV slider re-lays the running battle out at once', async ({ page, errors }) => {
  test.setTimeout(90_000); // twelve send-outs before the first menu, slow next to the other workers
  await page.goto('./?preset=sextuple-gen3&speed=20');
  await expect.poll(async () => (await battleStatus(page))?.phase, { timeout: 75_000 }).toMatch(/^(input|ended|error)$/);
  const look = () => page.evaluate(() => {
    const sc = window.__battleGame.scene.getScene('BattleScene');
    return {
      screen: sc.screen,
      message: sc.message.x + sc.message._window.windowWidth,
      command: sc.commandMenu.x + sc.commandMenu._window.windowWidth,
      sprite: sc.field.sprites[1].x,
      layoutSprite: sc.layout.battlers[1].x,
      phase: sc.status.phase,
    };
  });
  const before = await look();
  await page.evaluate(() => { window.__fovDriver = window.__battleGame.scene.getScene('BattleScene').driver; });
  expect(before.screen).toEqual({ width: 384, height: 216 });
  await page.getByTestId('launcher-fov').fill('10');
  const after = await look();
  expect(after.screen).toEqual({ width: 614, height: 346 });
  expect(after.phase).toBe('input');
  expect(after.message).toBe(614); // the bottom row spans the new width
  expect(after.command).toBe(614);
  expect(after.sprite).toBe(after.layoutSprite);
  expect(after.sprite).not.toBe(before.sprite);
  // The same battle, not a restart.
  expect(await page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').driver === window.__fovDriver))
    .toBe(true);
  expect(page.url()).toContain('fov=10');
  await page.getByTestId('launcher-fov').fill('0');
  expect((await look()).screen).toEqual({ width: 384, height: 216 });
  expect((await look()).sprite).toBe(before.sprite);
});

test('"Open in Phaser" on the harness plays the same battle in the scene', async ({ page, context, errors }) => {
  await page.goto('harness.html?fresh=1&preset=double-gen3');
  await page.getByTestId('seed').fill('4242');
  await page.getByTestId('seed').dispatchEvent('input');
  const popupPromise = context.waitForEvent('page');
  await page.getByTestId('open-phaser').click();
  const popup = await popupPromise;
  const popupErrors = [];
  popup.on('pageerror', e => popupErrors.push(e.message));
  await popup.waitForLoadState();
  await expect(popup.getByTestId('launcher-preset')).toHaveValue('harness');
  await expect.poll(() => popup.evaluate(() => window.__battleGame?.scene.getScene('BattleScene')?.driver?.config?.seed))
    .toBe(4242);
  expect(await popup.evaluate(() => window.__battleGame.scene.getScene('BattleScene').driver.format)).toBe('double');
  expect(popupErrors).toEqual([]);
});

test('an ability bar slides in for a passive, tagged PASSIVE', async ({ page, errors }) => {
  await page.goto('./?preset=passives-gen3&speed=2');
  const bar = () => page.evaluate(() => {
    const b = window.__battleGame?.scene.getScene('BattleScene')?.abilityBars?.[0];
    return b?.visible ? { tag: b._tag.text, ability: b._ability.text, owner: b._owner.text } : null;
  });
  await expect.poll(bar, { timeout: 20_000 }).toEqual({ tag: 'PASSIVE', ability: 'INTIMIDATE', owner: "GOLBAT's" });
  expect(errors).toEqual([]);
});

// ─── Mouse ──────────────────────────────────────────────────────────────────

/** The page point at the centre of a scene object (an expression over `scene`, the BattleScene). */
const pointOn = (page, expr) => page.evaluate((src) => {
  const scene = window.__battleGame.scene.getScene('BattleScene');
  const obj = new Function('scene', `return ${src}`)(scene);
  if (!obj) throw new Error(`nothing at ${src}`);
  let x = obj.x - (obj.originX ?? 0) * obj.displayWidth + obj.displayWidth / 2;
  let y = obj.y - (obj.originY ?? 0) * obj.displayHeight + obj.displayHeight / 2;
  for (let o = obj.parentContainer; o; o = o.parentContainer) { x += o.x; y += o.y; }
  const cam = scene.cameras.main;
  const a = cam.getWorldPoint(0, 0);
  const b = cam.getWorldPoint(100, 100);
  const canvas = scene.game.canvas;
  const r = canvas.getBoundingClientRect();
  return { x: r.left + ((x - a.x) * 100 / (b.x - a.x)) * r.width / canvas.width,
    y: r.top + ((y - a.y) * 100 / (b.y - a.y)) * r.height / canvas.height };
}, expr);

/** Move the mouse to, or click, the centre of a scene object (an expression over `scene`). */
const mouseTo = async (page, expr) => { const p = await pointOn(page, expr); await page.mouse.move(p.x, p.y); };
const clickOn = async (page, expr, button = 'left') => {
  const p = await pointOn(page, expr);
  await page.mouse.click(p.x, p.y, { button });
};

const menuEntry = (menu, i) => `scene.${menu}.list.find(o => o.itemIndex === ${i} && o.visible)`;
const tooltipText = page => page.evaluate(() => {
  const t = window.__battleGame.scene.getScene('BattleScene').tooltip;
  return t?.visible ? t.text : null;
});

test('the mouse drives the battle: hover tooltips, click menus, right-click back, click through text', async ({ page, errors }) => {
  test.setTimeout(120_000);
  await page.goto('./?preset=wild-gen3&speed=20');
  expect((await waitForInput(page)).screen).toBe('command');
  const screen = async () => (await battleStatus(page)).screen;
  const move = expr => mouseTo(page, expr);
  const click = (expr, button) => clickOn(page, expr, button);

  // Tooltips: the player's HP bar gives its HP in numbers (an enemy's stays hidden), a gender mark the gender.
  await move('scene.infos[0]._hpHit');
  await expect.poll(() => tooltipText(page)).toMatch(/^HP \d+\/\d+ \(\d+%\)$/);
  const gendered = await page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').infos[1]._genderHit.visible);
  if (gendered) {
    await move('scene.infos[1]._genderHit');
    await expect.poll(() => tooltipText(page)).toMatch(/^(Male|Female)$/);
  }

  // Hovering moves the cursor; a click picks; a right click goes back.
  await move(menuEntry('commandMenu', 1));
  await expect.poll(() => page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').commandMenu.index)).toBe(1);
  await click(menuEntry('commandMenu', 1)); // BAG
  await expect.poll(screen).toBe('bag');
  await click('scene.bag._zones[4]', 'right');
  await expect.poll(screen).toBe('command');
  await click(menuEntry('commandMenu', 0)); // FIGHT
  await expect.poll(screen).toBe('fight');
  await click(menuEntry('fight.menu', 0));
  // Clicks carry the messages on until the next command screen (or the end).
  const end = Date.now() + 60_000;
  for (;;) {
    const s = await battleStatus(page);
    if (s.phase === 'ended' || (s.phase === 'input' && s.screen === 'command')) break;
    if (Date.now() > end) throw new Error(`stuck: ${JSON.stringify(s)}`);
    const r = await page.locator('canvas').boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + 10);
    await page.waitForTimeout(150);
  }
  expect(errors).toEqual([]);
});

test('Up from the moves goes to BACK with the keys, and confirming it leaves the menu', async ({ page, errors }) => {
  await page.goto('./?preset=double-gen3&speed=20');
  expect((await waitForInput(page)).screen).toBe('command');
  const screen = async () => (await battleStatus(page)).screen;
  const lit = () => page.evaluate(() => window.__battleGame.scene.getScene('BattleScene').backButton.lit);
  await page.keyboard.press('KeyZ');
  await expect.poll(screen).toBe('fight');
  await page.keyboard.press('ArrowUp');
  await expect.poll(lit).toBe(true);
  await page.keyboard.press('ArrowDown');
  await expect.poll(lit).toBe(false);
  await page.keyboard.press('ArrowUp');
  await expect.poll(lit).toBe(true);
  await page.keyboard.press('KeyZ');
  await expect.poll(screen).toBe('command');
  expect(errors).toEqual([]);
});

test('in a double battle the mouse picks a target: hover a box to aim, click to pick, right click to go back', async ({ page, errors }) => {
  test.setTimeout(120_000);
  await page.goto('./?preset=double-gen3&speed=20');
  expect((await waitForInput(page)).screen).toBe('command');
  const screen = async () => (await battleStatus(page)).screen;
  const blinking = bi => page.evaluate((i) => {
    const s = window.__battleGame.scene.getScene('BattleScene');
    return !!s.field._blink?.sprites.includes(s.field.sprites[i]);
  }, bi);
  await clickOn(page, menuEntry('commandMenu', 0));
  await expect.poll(screen).toBe('fight');
  for (let i = 0; i < 4 && (await screen()) !== 'target'; i++) {
    await clickOn(page, menuEntry('fight.menu', i));
    await page.waitForTimeout(300);
    if ((await screen()) === 'command') {
      await clickOn(page, menuEntry('commandMenu', 0));
      await expect.poll(screen).toBe('fight');
    }
  }
  expect(await screen()).toBe('target');
  const other = (await blinking(3)) ? 1 : 3;
  await mouseTo(page, `scene.infos[${other}]._hpHit`); // anywhere on its box
  await expect.poll(() => blinking(other)).toBe(true);
  const box = await page.locator('canvas').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + 10, { button: 'right' }); // anywhere on the canvas
  await expect.poll(screen).toBe('fight');
  await clickOn(page, menuEntry('fight.menu', await page.evaluate(() =>
    window.__battleGame.scene.getScene('BattleScene').fight.menu.index)));
  await expect.poll(screen).toBe('target');
  await clickOn(page, `scene.infos[${other}]._hpHit`);
  await expect.poll(screen).not.toBe('target');
  expect(errors).toEqual([]);
});
