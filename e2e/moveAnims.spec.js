import fs from 'node:fs';
import { test, expect } from './fixtures.js';

// Move animations with the real files: the loader, the spritesheets and the player's cleanup (docs/Scene.md).

/** The spritesheet an animation file names. */
const GRAPHIC = name => JSON.parse(fs.readFileSync(new URL(`../public/battlescene/anims/data/${name}.json`, import.meta.url), 'utf8'))[0].graphic;

test('moves play their own animation, and Fly keeps its user out of sight until it strikes', async ({ page, errors }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const party = (species, move) => ({ party: [{ species, level: 50, moves: [move] }] });
    localStorage.setItem('battle:phaser:config', JSON.stringify({
      seed: 5, generation: 3, format: 'single', type: 'wild', player: party('charizard', 'fly'), enemy: party('blastoise', 'swords-dance'),
    }));
    window.__anims = [];
    const timer = setInterval(() => {
      const field = window.__battleGame?.scene.getScene('BattleScene')?.field;
      if (!field) return;
      clearInterval(timer);
      const play = field.moveAnim.bind(field);
      field.moveAnim = async (anims, opts) => {
        const played = await play(anims, opts);
        window.__anims.push({ user: opts.user, graphic: anims[0].graphic, played, userShown: field.sprites[opts.user].visible });
        return played;
      };
    }, 20);
  });
  await page.goto('./?from=harness&seed=5&speed=2');
  const anims = () => page.evaluate(() => window.__anims);
  await expect.poll(async () => {
    await page.keyboard.press('z');
    return (await anims()).length;
  }, { timeout: 100_000, intervals: [150] }).toBeGreaterThanOrEqual(3);
  expect((await anims()).slice(0, 3)).toEqual([
    { user: 0, graphic: 'PRAS- Fly', played: true, userShown: false },
    { user: 1, graphic: 'PRAS- Swords Dance + Signal Beam', played: true, userShown: true },
    { user: 0, graphic: 'PRAS- Fly', played: true, userShown: true },
  ]);
});

test('the Gen 9 moves play theirs, and Snowscape plays Hail\'s', async ({ page, errors }) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const party = (species, move) => ({ party: [{ species, level: 50, moves: [move] }] });
    localStorage.setItem('battle:phaser:config', JSON.stringify({
      seed: 5, generation: 9, format: 'single', type: 'wild', player: party('charizard', 'snowscape'), enemy: party('blastoise', 'wave-crash'),
    }));
    window.__anims = [];
    const timer = setInterval(() => {
      const field = window.__battleGame?.scene.getScene('BattleScene')?.field;
      if (!field) return;
      clearInterval(timer);
      const play = field.moveAnim.bind(field);
      field.moveAnim = async (anims, opts) => {
        const played = await play(anims, opts);
        window.__anims.push({ user: opts.user, graphic: anims[0].graphic, played });
        return played;
      };
    }, 20);
  });
  await page.goto('./?from=harness&seed=5&speed=2');
  const anims = () => page.evaluate(() => window.__anims);
  await expect.poll(async () => {
    await page.keyboard.press('z');
    return (await anims()).length;
  }, { timeout: 50_000, intervals: [150] }).toBeGreaterThanOrEqual(2);
  const [snow, crash] = await anims();
  expect(snow).toMatchObject({ user: 0, graphic: GRAPHIC('hail'), played: true });
  expect(crash).toMatchObject({ user: 1, graphic: GRAPHIC('wave-crash'), played: true });
});
