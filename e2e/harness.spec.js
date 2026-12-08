import { test, expect, tid, openHarness } from './fixtures.js';

// ─── Battle test harness (harness.html) ─────────────────────────────────────

const messages = page => page.locator('[data-testid="messages"] li:not(.hx-turn):not(.hx-note)');
/** FIGHT on the action menu, then the move (`'slot-moveIndex'`). */
const useMove = async (page, id) => {
  await tid(page, 'menu-fight').click();
  await tid(page, `move-${id}`).click();
};

test('plays a wild battle to the end by clicking moves', async ({ page, errors }) => {
  await openHarness(page, 'wild-gen3');
  await tid(page, 'start').click();
  await expect(messages(page)).toContainText(['Wild POOCHYENA appeared!']);
  for (let i = 0; i < 30; i++) {
    if (await tid(page, 'result').isVisible()) break;
    await tid(page, 'force-hit').click();
    await useMove(page, '0-0');
  }
  await expect(tid(page, 'outcome')).toContainText(/Battle over: (win|lose)/);
});

test('battler sprites load from the shared assets', async ({ page, errors }) => {
  await openHarness(page, 'wild-gen3');
  await tid(page, 'start').click();
  for (const i of [0, 1]) {
    const img = tid(page, `battler-${i}`).locator('img');
    await expect.poll(() => img.evaluate(el => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  }
});

test('shiny-gen3: shiny battler sprites and party icons load from the shared assets', async ({ page, errors }) => {
  await openHarness(page, 'shiny-gen3');
  await tid(page, 'start').click();
  await expect(tid(page, 'shiny-0')).toHaveText('★');
  await expect(tid(page, 'sprite-0')).toHaveAttribute('src', /pokemon\/back\/shiny\/252\.png$/);
  await expect(tid(page, 'sprite-1')).toHaveAttribute('src', /pokemon\/front\/shiny\/130\.png$/);
  await tid(page, 'menu-pokemon').click();
  const icons = [0, 1, 2].map(i => tid(page, `party-icon-${i}`));
  await expect(icons[0]).toHaveAttribute('src', /icons\/shiny\/252\.png$/);
  await expect(icons[1]).toHaveAttribute('src', /icons\/255\.png$/);
  await expect(icons[2]).toHaveAttribute('src', /icons\/shiny\/258\.png$/);
  for (const img of [tid(page, 'sprite-0'), tid(page, 'sprite-1'), ...icons]) {
    await expect.poll(() => img.evaluate(el => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  }
});

test('the arena draws its background and both sides inside it; logs switch by tab', async ({ page, errors }) => {
  await openHarness(page, 'wild-gen3');
  await tid(page, 'start').click();
  const arena = tid(page, 'field');
  await expect.poll(() => arena.evaluate(el => getComputedStyle(el).backgroundImage)).toContain('battlescene/field_bg.png');
  const box = await arena.boundingBox();
  for (const i of [0, 1]) {
    const b = await tid(page, `battler-${i}`).boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(box.x);
    expect(b.y).toBeGreaterThanOrEqual(box.y);
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height + 1);
  }
  // Enemy above and to the right of the player, as in the games.
  const sprite = i => tid(page, `battler-${i}`).locator('img').boundingBox();
  const [p, e] = [await sprite(0), await sprite(1)];
  expect(e.y).toBeLessThan(p.y);
  expect(e.x).toBeGreaterThan(p.x);
  await expect(tid(page, 'textbox')).toContainText('Wild POOCHYENA appeared!');
  await expect(tid(page, 'messages')).toBeVisible();
  await tid(page, 'tab-events').click();
  await expect(tid(page, 'events')).toBeVisible();
  await expect(tid(page, 'messages')).toBeHidden();
});

test('forcing a miss is shown and used', async ({ page, errors }) => {
  await openHarness(page, 'wild-gen3');
  await tid(page, 'start').click();
  await tid(page, 'force-miss').click();
  await expect(tid(page, 'pending-forces')).toHaveText('accuracy: 65535');
  await useMove(page, '0-0');
  await expect(page.locator('[data-testid="messages"] li.hx-new')).toContainText(["TREECKO's attack missed!"]);
  await expect(tid(page, 'pending-forces')).toHaveText('Nothing forced.');
});

test('a weather preset: the battle starts in sandstorm, says so, and it chips each turn', async ({ page, errors }) => {
  await openHarness(page, 'weather-sandstorm');
  await expect(tid(page, 'weather')).toHaveValue('SANDSTORM');
  await expect(tid(page, 'preset-description')).toContainText('1/16');
  await tid(page, 'start').click();
  await expect(tid(page, 'field-info')).toContainText('SANDSTORM');
  await expect(messages(page)).toContainText(['A sandstorm is raging.']); // the battle starts in it
  await tid(page, 'force-hit').click();
  await useMove(page, '0-0');
  await expect(messages(page)).toContainText(['The sandstorm rages.', 'PIDGEOT is buffeted by the sandstorm!']);
});

test('doubles: target picking for both slots, then undo', async ({ page, errors }) => {
  await openHarness(page, 'double-gen3');
  await tid(page, 'start').click();
  await useMove(page, '0-0');
  await expect(tid(page, 'target-2')).toHaveText('GARDEVOIR (ally)');
  await tid(page, 'target-1').click();
  await useMove(page, '1-1');
  await expect(tid(page, 'meta')).toContainText('turn 2');
  await expect(messages(page)).toContainText(['BLAZIKEN used BLAZE KICK!']);
  await tid(page, 'undo').click();
  await expect(tid(page, 'meta')).toContainText('turn 1');
});

test('the action menu: FIGHT, BAG, POKéMON and RUN; Back returns to it', async ({ page, errors }) => {
  await openHarness(page, 'wild-gen3');
  await tid(page, 'start').click();
  await expect(tid(page, 'prompt')).toHaveText('What will TREECKO do?');
  await tid(page, 'menu-bag').click();
  await expect(tid(page, 'ball-0-poke_ball')).toBeVisible();
  await tid(page, 'back').click();
  await tid(page, 'menu-pokemon').click();
  await expect(tid(page, 'party')).toBeVisible();
  await tid(page, 'back').click();
  await expect(tid(page, 'run')).toBeEnabled();
});

test('a fainted battler is replaced from the switch request', async ({ page, errors }) => {
  await openHarness(page, 'trainer-gen3');
  await page.selectOption('[data-testid="type"]', 'trainer');
  await tid(page, 'player-party').fill('Bulbasaur\nLevel: 5\nHP: 1\n- Splash\n\nCharmander\nLevel: 20\n- Scratch');
  await tid(page, 'enemy-party').fill('Pidgey\nLevel: 30\n- Tackle');
  await tid(page, 'start').click();
  await tid(page, 'force-hit').click();
  await useMove(page, '0-0');
  await expect(tid(page, 'request')).toHaveAttribute('data-kind', 'switch');
  await tid(page, 'replace-0-1').click();
  await expect(tid(page, 'battler-0')).toContainText('CHARMANDER');
});

test('the battle survives a reload; ?fresh=1 starts over', async ({ page, errors }) => {
  await openHarness(page, 'wild-gen3');
  await tid(page, 'start').click();
  await useMove(page, '0-1');
  const log = await tid(page, 'messages').innerText();
  await page.reload();
  await expect(tid(page, 'meta')).toContainText('turn 2');
  expect(await tid(page, 'messages').innerText()).toBe(log);
  await page.goto('harness.html?fresh=1');
  await expect(tid(page, 'setup')).toBeVisible();
});

test('a downloaded replay loads back to the same log', async ({ page, errors }) => {
  await openHarness(page, 'trainer-gen2');
  await tid(page, 'start').click();
  await tid(page, 'force-crit').click();
  await useMove(page, '0-0');
  await useMove(page, '0-0');
  const log = await tid(page, 'messages').innerText();
  await tid(page, 'tab-replay').click();
  const [download] = await Promise.all([page.waitForEvent('download'), tid(page, 'download-replay').click()]);
  const json = await (await download.createReadStream()).toArray().then(c => Buffer.concat(c).toString());
  expect(JSON.parse(json).steps).toHaveLength(3);
  await tid(page, 'new-battle').click();
  await page.locator('summary', { hasText: 'Load a replay' }).click();
  await tid(page, 'replay-input').fill(json);
  await tid(page, 'load-replay').click();
  expect(await tid(page, 'messages').innerText()).toBe(log);
});

test('errors are shown in the page, not thrown', async ({ page, errors }) => {
  await openHarness(page);
  await tid(page, 'player-party').fill('Pikachu\nNature: none\n- Thunder Shock');
  await tid(page, 'start').click();
  await expect(tid(page, 'error')).toContainText('Line 2');
  await tid(page, 'player-party').fill('Missingno\n- Tackle');
  await tid(page, 'start').click();
  await expect(tid(page, 'error')).toBeVisible();
});
