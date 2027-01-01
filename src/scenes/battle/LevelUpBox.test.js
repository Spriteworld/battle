import LevelUpBox, { levelUpRows } from './LevelUpBox.js';
import InputController from '../input/InputController.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene, textsIn, flush } from '../testing/fakeScene.testUtil.js';

const OLD = { hp: 20, attack: 10, defense: 9, spAttack: 11, spDefense: 12, speed: 13 };
const NEW = { hp: 23, attack: 12, defense: 9, spAttack: 12, spDefense: 13, speed: 15 };

function make(opts = {}) {
  const f = fakeScene();
  const input = new InputController();
  const box = new LevelUpBox(f.scene, { width: 384, bottom: 168 }, { theme: getTheme('dark'), input, ...opts });
  return { ...f, input, box };
}

describe('LevelUpBox', () => {
  test('rows: the gains and the new stats; Gen 1 has one Special', () => {
    expect(levelUpRows(OLD, NEW).map(r => [r.label, r.gain, r.total])).toEqual([
      ['MAX. HP', '+3', '23'], ['ATTACK', '+2', '12'], ['DEFENSE', '+0', '9'],
      ['SP. ATK', '+1', '12'], ['SP. DEF', '+1', '13'], ['SPEED', '+2', '15'],
    ]);
    expect(levelUpRows({ ...OLD, special: 5 }, { ...NEW, special: 7 }).map(r => r.label))
      .toEqual(['MAX. HP', 'ATTACK', 'DEFENSE', 'SPECIAL', 'SPEED']);
  });

  test('a press turns to the new stats, another closes it', async () => {
    const onPage = jest.fn();
    const { box, input } = make({ onPage });
    const done = box.show({ oldStats: OLD, stats: NEW });
    await flush();
    expect(textsIn(box._box)).toContain('+3');
    expect(box._banner).toBeNull();
    input.dispatch('up');
    input.dispatch('confirm');
    await flush();
    expect(textsIn(box._box)).toEqual(expect.arrayContaining(['MAX. HP', '23']));
    box.setTheme(getTheme('light'));
    box.setSpot({ width: 400, bottom: 180 });
    expect(box._box.x + box._box.windowWidth).toBe(400);
    input.dispatch('cancel');
    await done;
    expect(box.visible).toBe(false);
    expect(onPage).toHaveBeenCalledTimes(2);
  });

  test('a benched member slides in a banner; with autoAdvance nothing waits on a press', async () => {
    const { box, clock } = make();
    const member = { name: 'PIDGEY', species: 16, gender: 'FEMALE', level: 7 };
    const done = box.show({ oldStats: OLD, stats: NEW, member, level: 8, autoAdvance: 1000 });
    await clock.run({ until: () => !!box._box });
    expect(textsIn(box._banner)).toEqual(['PIDGEY', 'Lv. 8 ♀']);
    expect(box._banner.y + box._banner.windowHeight).toBeLessThanOrEqual(box._box.y);
    await clock.run();
    await done;
    expect(box.visible).toBe(false);
  });
});
