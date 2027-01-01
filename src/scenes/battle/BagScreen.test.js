import BagScreen, { BATTLE_POCKETS, pocketItems } from './BagScreen.js';
import { getTheme } from '../ui/themes.js';
import { fakeScene, textsIn } from '../testing/fakeScene.testUtil.js';

const ITEMS = [
  { item: 'poke_ball', count: 5, use: 'ball' },
  { item: 'potion', count: 2, use: 'medicine' },
  { item: 'ether', count: 1, use: 'pp' },
  { item: 'x_attack', count: 3, use: 'stat' },
];

/** The bag open on `items`, driven by `handle`. */
function bag(items = ITEMS) {
  const { scene } = fakeScene();
  const screen = new BagScreen(scene, { theme: getTheme('light') });
  const picks = [];
  screen.open(items, item => picks.push(item));
  const texts = () => textsIn(screen);
  return { screen, picks, texts };
}

describe('pocketItems', () => {
  test('balls, medicine (PP items too) and the rest, each in bag order', () => {
    expect(pocketItems(ITEMS).map(p => p.map(e => e.item))).toEqual([['x_attack'], ['potion', 'ether'], ['poke_ball']]);
  });
});

describe('BagScreen', () => {
  test('shows the pocket, its items with counts, and the cursor item\'s description', () => {
    const { screen, texts } = bag();
    expect(screen.pocket).toBe('items');
    screen.handle('right');
    expect(texts()).toEqual(expect.arrayContaining(['MEDICINE', 'POTION', '×2', 'ETHER', 'IN BAG  ×2']));
    expect(texts().join('\n')).toMatch(/restores/i);
  });

  test('◄ ► change the pocket, wrapping, and so do ▲ ▼', () => {
    const { screen } = bag();
    screen.handle('left');
    expect(screen.pocket).toBe('balls');
    screen.handle('left');
    expect(screen.pocket).toBe('medicine');
    expect(screen.selected.item).toBe('potion');
    screen.handle('up');
    expect(screen.selected.item).toBe('ether');
    screen.handle('down');
    expect(screen.selected.item).toBe('potion');
    screen.handle('tabLeft'); // L and R turn it too
    expect(screen.pocket).toBe('items');
    screen.handle('tabRight');
    expect(screen.pocket).toBe('medicine');
  });

  test('confirm picks the item, cancel nothing, and an empty pocket has nothing to pick', () => {
    const { screen, picks, texts } = bag([ITEMS[0]]);
    expect(screen.pocket).toBe('balls'); // the first with something in it
    screen.handle('confirm');
    screen.handle('right');
    expect(texts()).toContain('NO ITEMS');
    screen.handle('confirm');
    screen.handle('cancel');
    expect(picks).toEqual(['poke_ball', null]);
  });

  test('opens again where it was left, or on another pocket once that one is used up', () => {
    const { screen } = bag();
    screen.handle('right');
    screen.handle('down');
    screen.hide();
    screen.open(ITEMS);
    expect(screen.selected.item).toBe('ether');
    screen.open(ITEMS.filter(e => e.item !== 'ether'));
    expect(screen.selected.item).toBe('potion');
    screen.open([ITEMS[0]]);
    expect(screen.selected.item).toBe('poke_ball');
  });

  test('the mouse: hover a row, turn the pocket, go back by its keys box or a right click', () => {
    const { screen, picks } = bag();
    const [all, left, right, keys] = [0, 1, 2, 3].map(i => () => screen._zones[i]);
    const [first, second] = [0, 1].map(i => () => screen._zones[4 + BATTLE_POCKETS.length + i]);
    right().emit('pointerdown', { button: 0 });
    expect(screen.pocket).toBe('medicine');
    second().emit('pointerover');
    expect(screen.selected.item).toBe('ether');
    all().emit('wheel', {}, 0, -100);
    expect(screen.selected.item).toBe('potion');
    second().emit('pointerdown', { button: 0 });
    left().emit('pointerdown', { button: 0 });
    expect(second().visible).toBe(false);
    first().emit('pointerdown', { button: 0 });
    keys().emit('pointerdown', { button: 0 });
    all().emit('pointerdown', { button: 2, rightButtonDown: () => true });
    expect(picks).toEqual(['ether', 'x_attack', null, null]);
  });

  test('the mouse marks the spots without a cursor, across a redraw', () => {
    const { screen } = bag();
    const marked = () => screen._wash && [screen._wash.x, screen.list.includes(screen._wash)];
    const [left, right] = [1, 2].map(i => screen._zones[i]);
    right.emit('pointerover', {});
    expect(marked()).toEqual([right.x + 2, true]);
    right.emit('pointerdown', { button: 0 });
    expect(marked()).toEqual([right.x + 2, true]);
    right.emit('pointerout');
    expect(marked()).toBeNull();
    left.emit('pointerover', { wasTouch: true });
    expect(marked()).toBeNull();
    screen._zones[4 + BATTLE_POCKETS.length].emit('pointerover', {});
    expect(marked()).toBeNull();
  });

  test('a click on a pocket\'s icon opens it', () => {
    const { screen } = bag();
    const icon = i => screen._zones[4 + i];
    BATTLE_POCKETS.forEach((pocket, i) => {
      icon(i).emit('pointerdown', { button: 0 });
      expect(screen.pocket).toBe(pocket.key);
    });
  });

  test('a long pocket scrolls with the cursor', () => {
    const { screen, texts } = bag(['potion', 'super_potion', 'hyper_potion', 'max_potion', 'full_restore', 'revive', 'max_revive',
      'antidote', 'burn_heal', 'ice_heal', 'awakening', 'full_heal'].map(item => ({ item, count: 1, use: 'medicine' })));
    for (let i = 0; i < 11; i++) screen.handle('down');
    expect(screen.selected.item).toBe('full_heal');
    expect(texts()).toContain('FULL HEAL');
    expect(texts()).not.toContain('POTION');
  });
});
