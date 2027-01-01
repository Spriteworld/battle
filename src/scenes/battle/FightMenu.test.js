import FightMenu from './FightMenu.js';
import InputController from '../input/InputController.js';
import { battleLayout } from './layout.js';
import { ppColor } from './labels.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene, textsIn } from '../testing/fakeScene.testUtil.js';

const theme = getTheme('dark');
const layout = battleLayout('single', { player: 1, enemy: 1 });

const MOVES = [
  { id: 'tackle', name: 'Tackle', type: 'NORMAL', pp: 35, maxPp: 35 },
  { id: 'growl', name: 'Growl', type: 'NORMAL', pp: 0, maxPp: 40, disabled: true },
  { id: 'absorb', name: 'Absorb', type: 'GRASS', pp: 5, maxPp: 20 },
];

function makeFight(fake = {}) {
  const f = fakeScene(fake);
  const input = new InputController();
  const fight = new FightMenu(f.scene, layout, { theme, input, generation: 3 });
  return { ...f, input, fight };
}

describe('FightMenu', () => {
  test('starts hidden, with the move list and the info pane', () => {
    const { fight } = makeFight();
    expect([fight.menu.visible, fight.info.visible]).toEqual([false, false]);
    expect([fight.info.x, fight.info.y]).toEqual([layout.moveInfo.x, layout.moveInfo.y]);
  });

  test('lists the moves (dimming the ones that can\'t be picked) and details the highlighted one', async () => {
    const { fight, input } = makeFight();
    const picked = fight.select(MOVES);
    expect([fight.menu.visible, fight.info.visible]).toEqual([true, true]);
    expect(textsIn(fight.menu)).toEqual(expect.arrayContaining(['TACKLE', 'GROWL', 'ABSORB']));
    expect(fight.menu.items[1].disabled).toBe(true);
    expect(textsIn(fight.info)).toEqual(expect.arrayContaining(['PP', '35/35', 'POWER', '35', 'ACC', '95']));
    expect(fight._type.texture.key).toBe('type-normal-outline-8'); // the outlined copy (every texture counts as loaded)
    expect(fight._category.texture.key).toBe('category-physical');
    input.dispatch('down'); // Absorb
    expect(textsIn(fight.info)).toEqual(expect.arrayContaining(['5/20', '20', '100']));
    expect(fight._pp.style.color).toBe(ppColor(5, 20));
    expect(fight._category.texture.key).toBe('category-special');
    input.dispatch('confirm');
    await expect(picked).resolves.toBe(2);
  });

  test('the moveInfo pills start clear of the BACK button', () => {
    const f = fakeScene({});
    const fight = new FightMenu(f.scene, layout, { theme, input: new InputController(), generation: 3, moveInfo: true });
    expect(fight.extras.x).toBeGreaterThan(layout.back.x + layout.back.width);
  });

  test('with moveInfo, pills say more about the highlighted move', () => {
    expect(makeFight().fight.extras).toBeNull();
    const f = fakeScene({});
    const input = new InputController();
    const fight = new FightMenu(f.scene, layout, { theme, input, generation: 3, moveInfo: true });
    expect(fight.extras.visible).toBe(false);
    fight.select(MOVES);
    expect(fight.extras.visible).toBe(true);
    const shown = () => fight._pills.filter(p => p.visible);
    expect(shown().map(p => p.desc.label)).toEqual(['PRIORITY 0', 'CONTACT']);
    expect(shown()[1].x).toBeGreaterThanOrEqual(shown()[0].pillWidth); // side by side
    input.dispatch('right'); // Growl touches nobody
    expect(shown().map(p => p.desc.label)).toEqual(['PRIORITY 0', 'HITS ALL FOES']);
    fight.hide();
    expect(fight.extras.visible).toBe(false);
  });

  test('Hidden Power shows as Normal, with its own type and power in a pill', () => {
    const f = fakeScene({});
    const fight = new FightMenu(f.scene, layout, { theme, input: new InputController(), generation: 3, moveInfo: true });
    fight.select([{ id: 'hidden_power', type: 'NORMAL', pp: 15, maxPp: 15, hiddenPower: { type: 'ICE', power: 64 } }]);
    expect(fight._type.texture.key).toBe('type-normal-outline-8');
    expect(fight._pills[0].desc.label).toBe('ICE 64');
  });

  test('Hidden Power\'s category icon is its own type\'s with moveInfo, and the move\'s without', () => {
    const move = { id: 'hidden_power', type: 'NORMAL', category: 'PHYSICAL', pp: 15, maxPp: 15, hiddenPower: { type: 'ICE', power: 64, category: 'SPECIAL' } };
    const icon = (moveInfo) => {
      const fight = new FightMenu(fakeScene({}).scene, layout, { theme, input: new InputController(), generation: 3, moveInfo });
      fight.select([move]);
      return fight._details[0].category;
    };
    expect(icon(true)).toBe('special');
    expect(icon(false)).toBe('physical');
  });

  test('says beside each move how it does against the foes', () => {
    const { fight } = makeFight();
    fight.select(MOVES, [{ types: ['WATER', 'GROUND'] }]);
    expect(textsIn(fight.menu)).toContain('Super');
    fight.menu.hide();
    fight.select(MOVES, [{ types: ['GHOST'] }]);
    expect(textsIn(fight.menu)).toContain('No effect');
    expect(fight.menu.items.map(i => i.detail)).toEqual(['No effect', undefined, undefined]); // not the status move
    fight.select(MOVES);
    expect(fight.menu.items.every(i => !i.detail)).toBe(true);
  });

  test('a status move shows --- for power; cancel resolves null', async () => {
    const { fight, input } = makeFight();
    const picked = fight.select(MOVES);
    input.dispatch('right'); // Growl
    expect(textsIn(fight.info)).toContain('---');
    expect(fight._category.texture.key).toBe('category-status');
    input.dispatch('cancel');
    await expect(picked).resolves.toBeNull();
  });

  test('the cursor stays on the last move, within a shorter list', async () => {
    const { fight, input } = makeFight();
    const first = fight.select(MOVES);
    input.dispatch('down');
    input.dispatch('confirm');
    await first;
    const second = fight.select(MOVES.slice(0, 2));
    expect(fight.menu.index).toBe(1);
    input.dispatch('confirm');
    await expect(second).resolves.toBe(1);
  });

  test('icons hide when their textures are missing; an unknown move still shows', async () => {
    const { fight } = makeFight({ textures: k => !k.startsWith('type-') && !k.startsWith('category-') });
    fight.select([{ id: 'nope', name: 'Mystery', pp: 1, maxPp: 1 }]);
    expect([fight._type.visible, fight._category.visible]).toEqual([false, false]);
    expect(textsIn(fight.menu)).toContain('MYSTERY');
    fight._showInfo(5); // no such move: nothing changes
  });

  test('hide, setLayout and destroy', () => {
    const { fight } = makeFight();
    fight.select(MOVES);
    fight.hide();
    expect([fight.menu.visible, fight.info.visible]).toEqual([false, false]);
    const wide = battleLayout('single', { player: 1, enemy: 1 }, { width: 512, height: 216 });
    fight.setLayout(wide);
    expect(fight.menu.x).toBe(wide.moves.x);
    expect(fight.info.x).toBe(wide.moveInfo.x);
    fight.destroy();
    expect([fight.menu.destroyed, fight.info.destroyed]).toEqual([true, true]);
  });
});
