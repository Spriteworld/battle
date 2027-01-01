import { tapZone } from './tapZone.js';
import { KitPanel } from './KitPanel.js';
import SummaryScreen from '../party/SummaryScreen.js';
import { getTheme } from './themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';
import Phaser from 'phaser';

const LEFT = { button: 0 };
const zonesIn = root => root.list.filter(o => o instanceof Phaser.GameObjects.Zone);

function kit() {
  const { scene } = fakeScene();
  return new KitPanel({ scene, theme: getTheme('light'), root: new Phaser.GameObjects.Container(scene, 0, 0) });
}

test('a tap zone takes a left press while the screen listens, never a right one', () => {
  const press = jest.fn();
  let on = true;
  const zone = tapZone(fakeScene().scene, { x: 1, y: 2, width: 3, height: 4 }, press, () => on);
  zone.emit('pointerdown', { button: 2 });
  expect(press).not.toHaveBeenCalled();
  zone.emit('pointerdown', LEFT);
  on = false;
  zone.emit('pointerdown', LEFT);
  expect(press).toHaveBeenCalledTimes(1);
});

test('the mouse on a tap zone marks it, under the zone; a finger or a screen that isn\'t listening doesn\'t', () => {
  const { scene } = fakeScene();
  const root = new Phaser.GameObjects.Container(scene, 0, 0);
  let on = false;
  const zone = tapZone(scene, { x: 10, y: 10, width: 30, height: 20 }, () => {}, () => on);
  root.add(zone);
  zone.emit('pointerover', {});
  on = true;
  zone.emit('pointerout');
  zone.emit('pointerover', { wasTouch: true });
  expect(root.list).toEqual([zone]);
  zone.emit('pointerout');
  zone.emit('pointerover', {});
  const [wash, top] = root.list;
  expect([wash.x, wash.width, wash.visible, top]).toEqual([12, 26, true, zone]);
  zone.emit('pointerout');
  expect(wash.visible).toBe(false);
  zone.emit('pointerover', {});
  expect(root.list).toHaveLength(2);
  scene.input.emit('gameout'); // off the canvas: Phaser sends the zone nothing, nor when it comes straight back
  expect(wash.visible).toBe(false);
  zone.emit('pointermove', {});
  expect(wash.visible).toBe(true);
  zone.destroy();
  expect(scene.input.listenerCount('gameout')).toBe(0);
});

test('KitPanel.tabs: a click on a tab gives its index, on ◄ ► the one before or after', () => {
  const k = kit();
  const onTab = jest.fn();
  k.tabs({ x: 0, y: 0, width: 300, height: 24 }, ['A', 'B', 'C'], { open: 0, focused: true, onTab });
  zonesIn(k.root).forEach(z => z.emit('pointerdown', LEFT));
  expect(onTab.mock.calls.map(c => c[0])).toEqual([0, 1, 2, 2, 1]);
});

test('KitPanel.pager: its halves turn it, its icons open theirs; none without onPage', () => {
  const k = kit();
  const onPage = jest.fn();
  const icons = () => ({ key: 'i', path: 'i.png' });
  k.pager({ x: 0, y: 0, width: 150, height: 40 }, 'ITEMS', 0, 3, { icons });
  expect(zonesIn(k.root)).toHaveLength(0);
  k.pager({ x: 0, y: 0, width: 150, height: 40 }, 'ITEMS', 0, 3, { icons, onPage });
  zonesIn(k.root).forEach(z => z.emit('pointerdown', LEFT));
  expect(onPage.mock.calls.map(c => c[0])).toEqual([2, 1, 0, 1, 2]);
});

describe('the summary', () => {
  const mon = { name: 'RED', level: 5, hp: 10, maxHp: 10, species: 25, types: [], moves: [{ name: 'TACKLE', pp: 1, maxPp: 1 }], stats: {} };
  const open = (party) => {
    const { scene } = fakeScene();
    const s = new SummaryScreen(scene, { x: 0, y: 0, width: 480, height: 270 }, { theme: getTheme('light') });
    return s.open(party, 0);
  };

  test('a click on a tab opens its page and puts down a picked move', () => {
    const s = open([mon]);
    zonesIn(s)[2].emit('pointerdown', LEFT);
    expect(s.page).toBe('moves');
    s.handle('confirm');
    expect(s.moveCursor).toBe(0);
    zonesIn(s)[0].emit('pointerdown', LEFT);
    expect([s.page, s.moveCursor]).toEqual(['info', null]);
    expect(zonesIn(s)).toHaveLength(3);
  });

  test('an egg has its one page', () => {
    const s = open([{ ...mon, egg: 'An egg.' }]);
    s.openPage(2);
    expect(s.page).toBe('info');
  });
});
