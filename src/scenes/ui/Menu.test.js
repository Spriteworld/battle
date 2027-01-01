import Menu from './Menu.js';
import BackButton from './BackButton.js';
import InputController from '../input/InputController.js';
import { getTheme } from './themes.js';
import { fakeScene, textsIn, flush } from '../testing/fakeScene.testUtil.js';

const theme = getTheme('dark');
const items = labels => labels.map((label, i) => ({ label, value: i }));

function makeMenu(opts = {}, rect = { x: 200, y: 130, width: 120, height: 48 }) {
  const { scene } = fakeScene();
  const input = new InputController();
  const menu = new Menu(scene, rect, { theme, input, ...opts });
  return { scene, input, menu };
}

/** The labels drawn, without the cursor. */
const labels = menu => textsIn(menu).filter(t => t !== theme.cursor.char);

describe('Menu', () => {
  test('draws its items and puts the cursor on the selected one', () => {
    const { menu } = makeMenu({ columns: 2, items: items(['FIGHT', 'BAG', 'POKéMON', 'RUN']) });
    expect(labels(menu)).toEqual(['FIGHT', 'BAG', 'POKéMON', 'RUN']);
    expect(menu.depth).toBe(110);
    const fight = menu.list.find(o => o.text === 'FIGHT');
    const cursor = menu.list.find(o => o.text === theme.cursor.char);
    expect(cursor.x).toBe(fight.x - 8);
    expect(cursor.visible).toBe(true);
  });

  test('centres its rows in the window: as much room above the first as below the last', () => {
    const { menu } = makeMenu({ columns: 2, rowHeight: 14, items: items(['FIGHT', 'BAG', 'POKéMON', 'RUN']) });
    const zones = menu.list.filter(o => o.itemIndex != null);
    const above = zones[0].y;
    const below = 48 - (zones[3].y + 14);
    expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
    const label = menu.list.find(o => o.text === 'FIGHT');
    const middle = label.y + label.displayHeight * (0.5 - label.originY);
    expect(middle).toBeCloseTo(zones[0].y + 7);
  });

  test('select resolves the confirmed entry after moving through the grid', async () => {
    const { menu, input } = makeMenu({ columns: 2, items: items(['FIGHT', 'BAG', 'POKéMON', 'RUN']) });
    const picked = menu.select();
    input.dispatch('right');
    input.dispatch('down');
    expect(menu.index).toBe(3);
    input.dispatch('confirm');
    await expect(picked).resolves.toEqual({ index: 3, item: { label: 'RUN', value: 3 } });
    expect(input.dispatch('confirm')).toBe(false); // the handler is gone
  });

  describe('with a BACK button above', () => {
    const make = () => {
      const { scene } = fakeScene();
      const input = new InputController();
      const back = new BackButton(scene, { x: 4, y: 100, width: 36, height: 14 }, { theme, input });
      const menu = new Menu(scene, { x: 0, y: 130, width: 200, height: 48 }, { theme, input, columns: 2, items: items(['A', 'B', 'C', 'D']), above: back });
      back.setVisible(true);
      return { input, back, menu };
    };
    const keys = (input, ...actions) => actions.forEach(a => input.dispatch(a));

    test('Up from the top row goes to it, and Confirm there goes back', async () => {
      const { input, back, menu } = make();
      const picked = menu.select();
      keys(input, 'right', 'down', 'up');
      expect(back.lit).toBe(false);
      keys(input, 'up');
      expect(back.lit).toBe(true);
      expect(menu._cursor.visible).toBe(false);
      keys(input, 'confirm');
      await expect(picked).resolves.toBeNull();
      expect(back.lit).toBe(false);
    });

    test('Down comes back to the entry it left, and so does the mouse', async () => {
      const { input, back, menu } = make();
      const picked = menu.select();
      keys(input, 'right', 'up', 'left', 'down');
      expect([back.lit, menu.index, menu._cursor.visible]).toEqual([false, 1, true]);
      keys(input, 'up');
      menu._hits[1].emit('pointerover');
      expect(back.lit).toBe(false);
      keys(input, 'up');
      menu._hits[1].emit('pointerdown', { button: 0 });
      expect((await picked).index).toBe(1);
    });

    test('Up stays put while the button is hidden; destroying the menu on it is safe', () => {
      const { input, back, menu } = make();
      back.setVisible(false);
      menu.select();
      keys(input, 'up');
      expect([back.lit, menu._cursor.visible]).toEqual([false, true]);
      back.setVisible(true);
      keys(input, 'up');
      back.destroy();
      expect(() => menu.destroy()).not.toThrow();
    });
  });

  test('cancel resolves null, unless the menu has cancel off', async () => {
    const { menu, input } = makeMenu({ items: items(['YES', 'NO']) });
    const picked = menu.select();
    input.dispatch('cancel');
    await expect(picked).resolves.toBeNull();

    const strict = makeMenu({ cancel: false, items: items(['YES', 'NO']) });
    const p2 = strict.menu.select();
    let done = false;
    p2.then(() => { done = true; });
    strict.input.dispatch('cancel');
    await flush();
    expect(done).toBe(false);
    strict.input.dispatch('confirm');
    await expect(p2).resolves.toEqual({ index: 0, item: { label: 'YES', value: 0 } });
  });

  test('onMove follows the cursor (and fires when select starts)', async () => {
    const onMove = jest.fn();
    const { menu, input } = makeMenu({ onMove, items: items(['A', 'B']) });
    menu.select();
    expect(onMove).toHaveBeenLastCalledWith(0, { label: 'A', value: 0 });
    input.dispatch('down');
    expect(onMove).toHaveBeenLastCalledWith(1, { label: 'B', value: 1 });
    input.dispatch('left'); // nowhere to go in one column
    expect(onMove).toHaveBeenCalledTimes(2);
  });

  test('a single column wraps and scrolls, with a scroll bar beside it', () => {
    const { menu, input } = makeMenu({ rows: 3, items: items(['A', 'B', 'C', 'D', 'E']) }, { x: 0, y: 0, width: 100, height: 60 });
    menu.select();
    expect(labels(menu)).toEqual(['A', 'B', 'C']);
    input.dispatch('up'); // wraps to the last
    expect(menu.index).toBe(4);
    expect(labels(menu)).toEqual(['C', 'D', 'E']);
    menu.setIndex(2);
    expect(labels(menu)).toEqual(['C', 'D', 'E']);
    menu.setIndex(1);
    expect(labels(menu)).toEqual(['B', 'C', 'D']);
  });

  test('disabled, selected and plain entries get their text styles; details sit on the right', () => {
    const { menu } = makeMenu({ items: [{ label: 'TACKLE', detail: '35/35' }, { label: 'GROWL', disabled: true }] });
    const tackle = menu.list.find(o => o.text === 'TACKLE');
    const growl = menu.list.find(o => o.text === 'GROWL');
    const detail = menu.list.find(o => o.text === '35/35');
    expect(tackle.getData('uiStyle').styleName).toBe('windowSelected');
    expect(growl.getData('uiStyle').styleName).toBe('windowDim');
    expect(detail.originX).toBe(1);
    menu.setIndex(1);
    expect(menu.list.find(o => o.text === 'TACKLE').getData('uiStyle').styleName).toBe('window');
  });

  test('columnWidths place the columns; setItems keeps the index when it still exists', () => {
    const { menu } = makeMenu({ columns: 2, columnWidths: [58], items: items(['A', 'B']) });
    const a = menu.list.find(o => o.text === 'A');
    const b = menu.list.find(o => o.text === 'B');
    expect(b.x - a.x).toBe(58);
    menu.setIndex(1);
    menu.setItems(items(['X', 'Y', 'Z']));
    expect(menu.index).toBe(1);
    menu.setItems(items(['only']));
    expect(menu.index).toBe(0);
    expect(menu.items).toEqual(items(['only']));
  });

  test('an empty menu hides the cursor', () => {
    const { menu } = makeMenu();
    expect(menu.list.find(o => o.text === theme.cursor.char).visible).toBe(false);
  });

  test('hide releases the input and hides; a second select replaces the first handler', async () => {
    const { menu, input } = makeMenu({ items: items(['A']) });
    menu.select();
    menu.select();
    expect(input._stack).toHaveLength(1);
    menu.hide();
    expect(menu.visible).toBe(false);
    expect(input._stack).toHaveLength(0);
  });

  test('setRect moves and resizes; setTheme re-skins the window and the cursor', () => {
    const { menu } = makeMenu({ items: items(['A']) });
    menu.setRect({ x: 10, y: 20, width: 200, height: 60 });
    expect([menu.x, menu.y, menu.list[0].windowWidth]).toEqual([10, 20, 200]);
    const light = getTheme('light');
    menu.setTheme(light);
    expect(menu.list[0].theme).toBe(light);
    expect(menu.list.find(o => o.text === light.cursor.char)).toBeTruthy();
  });

  test('destroy releases the input', () => {
    const { menu, input } = makeMenu({ items: items(['A']) });
    menu.select();
    menu.destroy();
    expect(input._stack).toHaveLength(0);
    expect(menu.destroyed).toBe(true);
  });
});

describe('Menu pointer', () => {
  const zones = menu => menu.list.filter(o => o.constructor.name === 'Zone' && o.visible);
  const RIGHT = { button: 2, rightButtonDown: () => true };

  test('gives each entry an interactive zone over its cell', () => {
    const { menu } = makeMenu({ columns: 2, items: items(['FIGHT', 'BAG', 'POKéMON', 'RUN']) });
    const z = zones(menu);
    expect(z.map(o => o.itemIndex)).toEqual([0, 1, 2, 3]);
    expect(z.every(o => o.input?.enabled)).toBe(true);
    expect(z[1].x).toBeGreaterThan(z[0].x);
    expect(z[2].y).toBeGreaterThan(z[0].y);
    expect(z[0].x + z[0].width).toBeLessThanOrEqual(z[1].x);
  });

  test('hovering moves the cursor and clicking picks the entry', async () => {
    const { menu } = makeMenu({ columns: 2, items: items(['FIGHT', 'BAG', 'POKéMON', 'RUN']) });
    const picked = menu.select();
    zones(menu)[2].emit('pointerover');
    expect(menu.index).toBe(2);
    zones(menu)[3].emit('pointerdown', { button: 0 });
    await expect(picked).resolves.toEqual({ index: 3, item: { label: 'RUN', value: 3 } });
  });

  test('a right click cancels (when the menu can cancel)', async () => {
    const { menu } = makeMenu({ items: items(['A', 'B']) });
    const picked = menu.select();
    zones(menu)[1].emit('pointerdown', RIGHT);
    await expect(picked).resolves.toBeNull();
    expect(menu.index).toBe(0);
  });

  test('with onPick the pointer works without select(): a click gives the entry, a right click null', () => {
    const onPick = jest.fn();
    const onMove = jest.fn();
    const menu = new Menu(fakeScene().scene, { x: 0, y: 0, width: 100, height: 60 }, {
      theme, input: null, rowHeight: 12, items: [{ label: 'BUY' }, { label: 'SELL' }], onPick, onMove,
    });
    zones(menu)[1].emit('pointerover');
    expect(onMove).toHaveBeenLastCalledWith(1, expect.objectContaining({ label: 'SELL' }));
    zones(menu)[1].emit('pointerdown', { button: 0 });
    zones(menu)[1].emit('pointerdown', RIGHT);
    expect(onPick.mock.calls).toEqual([[1], [null]]);
  });

  test('ignores the pointer unless select() waits and the menu has the input', async () => {
    const { menu, input } = makeMenu({ items: items(['A', 'B']) });
    zones(menu)[1].emit('pointerover');
    expect(menu.index).toBe(0);
    const picked = menu.select();
    const removeTop = input.push(() => {}); // e.g. a message over the menu
    zones(menu)[1].emit('pointerdown', { button: 0 });
    expect(menu.index).toBe(0);
    removeTop();
    zones(menu)[1].emit('pointerdown', { button: 0 });
    await expect(picked).resolves.toMatchObject({ index: 1 });
  });

  test('a CANCEL entry (cancel: true) resolves null, clicked or confirmed', async () => {
    const { menu, input } = makeMenu({ items: [...items(['A']), { label: 'CANCEL', cancel: true }] });
    let picked = menu.select();
    zones(menu)[1].emit('pointerdown', { button: 0 });
    await expect(picked).resolves.toBeNull();
    menu.setIndex(0);
    picked = menu.select();
    input.dispatch('down');
    input.dispatch('confirm');
    await expect(picked).resolves.toBeNull();
  });

  test('the wheel moves the cursor of a one-column list that fits', () => {
    const { menu, scene } = makeMenu({ items: items(['A', 'B', 'C']), rows: 3 });
    menu.select();
    zones(menu)[0].emit('wheel', {}, 0, 100);
    scene.input.emit('wheel', {}, [], 0, 100);
    expect(menu.index).toBe(1);
    zones(menu)[0].emit('wheel', {}, 0, -100);
    expect(menu.index).toBe(0);
  });

  test('the wheel and the scroll bar scroll a longer list', () => {
    const { menu, scene } = makeMenu({ items: items(['A', 'B', 'C', 'D', 'E', 'F']), rows: 3 });
    menu.select();
    // Phaser tells the row under the mouse, then the scene: one notch scrolls once.
    const wheel = (dy) => { zones(menu)[0].emit('wheel', {}, 0, dy); scene.input.emit('wheel', {}, [], 0, dy); };
    wheel(100);
    expect(menu.index).toBe(1);
    expect(zones(menu).filter(o => o.itemIndex != null).map(o => o.itemIndex)).toEqual([1, 2, 3]);
    wheel(-100);
    menu.setIndex(0);
    // Six rows, three shown: pressed at its end, the bar shows the last three, the cursor with them.
    const bar = menu.list.at(-1);
    menu.scene.input = { on: jest.fn(), off: jest.fn() };
    bar.getWorldTransformMatrix = () => ({ c: 0, d: 1 });
    bar.emit('pointerdown', { button: 0, isDown: true, y: 0 }, 1, 1000);
    expect(menu.index).toBe(3);
    expect(zones(menu).filter(o => o.itemIndex != null).map(o => o.itemIndex)).toEqual([3, 4, 5]);
  });
});
