import AbilityBar from './AbilityBar.js';
import { battleLayout } from './layout.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene, textsIn } from '../testing/fakeScene.testUtil.js';

const theme = getTheme('dark');
const { abilityBars } = battleLayout('single', { player: 1, enemy: 1 });

function makeBar(side = 1, opts = {}) {
  const fake = fakeScene();
  const bar = new AbilityBar(fake.scene, abilityBars[side], { theme, ...opts });
  return { ...fake, bar, spot: abilityBars[side] };
}

describe('AbilityBar', () => {
  test('starts hidden over the info boxes', () => {
    const { bar } = makeBar();
    expect([bar.visible, bar.depth]).toEqual([false, 55]);
  });

  test('slides in from its own edge with the owner and the ability, then out after a while', async () => {
    const { bar, spot, clock } = makeBar(1);
    const p = bar.show({ name: 'Foe ZUBAT', ability: 'INNER_FOCUS' });
    expect(bar.x).toBe(spot.x + spot.width + 4);
    expect(bar.visible).toBe(true);
    await clock.run({ until: () => bar.x === spot.x });
    await p;
    expect(textsIn(bar)).toEqual(['Foe ZUBAT\'s', 'INNER FOCUS', '']);
    await clock.run();
    expect(bar.visible).toBe(false);
    expect(bar.x).toBe(spot.x + spot.width + 4);
  });

  test('the player side comes from the left; a passive is tagged', async () => {
    const { bar, spot, clock } = makeBar(0);
    const p = bar.show({ name: 'TREECKO', ability: 'OVERGROW', passive: true });
    expect(bar.x).toBe(spot.x - spot.width - 4);
    await clock.run({ until: () => bar.x === spot.x });
    await p;
    expect(textsIn(bar)).toContain('PASSIVE');
  });

  test('a second show while it is out restarts the hold without sliding back', async () => {
    const { bar, spot, clock } = makeBar(1);
    bar.show({ name: 'A', ability: 'STATIC' });
    await clock.run({ until: () => bar.x === spot.x });
    const slidIn = clock.now;
    let shown = false;
    bar.show({ name: 'B', ability: 'LEVITATE' }).then(() => { shown = true; });
    expect(bar.x).toBe(spot.x);
    expect(await clock.run({ until: () => shown })).toBe(true);
    expect(textsIn(bar)[0]).toBe('B\'s');
    await clock.run();
    expect(bar.visible).toBe(false);
    expect(clock.now).toBe(slidIn + 150 + 1800 + 150); // the hold restarted from the second show
  });

  test('place mid-slide stops the tween and the show still resolves', async () => {
    const { bar, clock } = makeBar(1);
    const p = bar.show({ name: 'A', ability: 'STATIC' });
    const moved = { ...abilityBars[1], x: 300, y: 10 };
    bar.place(moved);
    await p;
    expect([bar.x, bar.y]).toEqual([300, 10]);
    bar.hide();
    await clock.run();
    expect(bar.visible).toBe(false);
    bar.place(abilityBars[1]); // hidden: it waits off-screen
    expect(bar.x).toBe(abilityBars[1].x + abilityBars[1].width + 4);
  });

  test('hide when hidden does nothing', () => {
    const { bar, scene } = makeBar();
    bar.hide();
    expect(scene.tweens.active.size).toBe(0);
  });

  test('speed shortens the slide and the hold', async () => {
    const { bar, clock } = makeBar(1, { speed: 2 });
    bar.show({ name: 'A', ability: 'STATIC' });
    await clock.run();
    expect(clock.now).toBe(75 + 900 + 75);
  });

  test('setTheme re-skins the window and the text', () => {
    const { bar } = makeBar();
    const light = getTheme('light');
    bar.setTheme(light);
    expect(bar._window.theme).toBe(light);
    expect(bar._owner.style.fontFamily).toBe(light.font.family);
  });
});
