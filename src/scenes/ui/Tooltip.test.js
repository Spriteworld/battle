import Phaser from 'phaser';
import Tooltip, { placeTooltip, isShown, worldRect } from './Tooltip.js';
import { getTheme } from './themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const SCREEN = { x: 0, y: 0, width: 384, height: 216 };

describe('placeTooltip', () => {
  test('under the anchor, left edges lined up', () => {
    expect(placeTooltip({ x: 20, y: 30, width: 7, height: 7 }, 50, 12, SCREEN)).toEqual({ x: 20, y: 39 });
  });

  test('over the anchor when there is no room under it', () => {
    expect(placeTooltip({ x: 20, y: 200, width: 7, height: 7 }, 50, 12, SCREEN)).toEqual({ x: 20, y: 186 });
  });

  test('slides back inside the right edge', () => {
    expect(placeTooltip({ x: 370, y: 10, width: 7, height: 7 }, 50, 12, SCREEN).x).toBe(334);
  });
});

describe('Tooltip', () => {
  const make = () => {
    const { scene } = fakeScene();
    const tip = new Tooltip(scene, { theme: getTheme('dark'), bounds: SCREEN });
    return { scene, tip };
  };

  test('starts hidden, over the info boxes and under nothing but menus', () => {
    const { tip } = make();
    expect(tip.visible).toBe(false);
    expect(tip.depth).toBeGreaterThan(100);
  });

  test('bind: pointer-over shows the current text by the target; pointer-out hides it', () => {
    const { scene, tip } = make();
    const box = new Phaser.GameObjects.Container(scene, 100, 50);
    const zone = new Phaser.GameObjects.Zone(scene, 4, 2, 7, 7).setOrigin(0, 0);
    box.add(zone);
    let text = 'PIKACHU Lv12';
    tip.bind(zone, () => text);
    expect(zone.input.enabled).toBe(true);
    zone.emit('pointerover');
    expect(tip.visible).toBe(true);
    expect(tip.text).toBe('PIKACHU Lv12');
    expect(tip.owner).toBe(zone);
    expect(tip.y).toBe(50 + 2 + 7 + 2);
    expect(tip.x).toBe(104);
    zone.emit('pointerout');
    expect(tip.visible).toBe(false);
    text = 'ONIX Lv14';
    zone.emit('pointerover');
    expect(tip.text).toBe('ONIX Lv14');
  });

  test('a hidden target (or one in a hidden container) shows nothing; no text shows nothing', () => {
    const { scene, tip } = make();
    const box = new Phaser.GameObjects.Container(scene, 0, 0).setVisible(false);
    const zone = new Phaser.GameObjects.Zone(scene, 0, 0, 7, 7);
    box.add(zone);
    tip.bind(zone, () => 'x');
    zone.emit('pointerover');
    expect(tip.visible).toBe(false);
    const empty = new Phaser.GameObjects.Zone(scene, 0, 0, 7, 7);
    tip.bind(empty, () => null);
    empty.emit('pointerover');
    expect(tip.visible).toBe(false);
  });

  test('hideWithin hides it only for an owner inside the root; another owner\'s pointer-out leaves it', () => {
    const { scene, tip } = make();
    const a = new Phaser.GameObjects.Container(scene, 0, 0);
    const za = new Phaser.GameObjects.Zone(scene, 0, 0, 7, 7);
    a.add(za);
    const zb = new Phaser.GameObjects.Zone(scene, 0, 0, 7, 7);
    tip.bind(za, () => 'a');
    tip.bind(zb, () => 'b');
    za.emit('pointerover');
    zb.emit('pointerout');
    expect(tip.visible).toBe(true);
    tip.hideWithin(new Phaser.GameObjects.Container(scene, 0, 0));
    expect(tip.visible).toBe(true);
    tip.hideWithin(a);
    expect(tip.visible).toBe(false);
  });

  test('setTheme re-skins in place', () => {
    const { tip } = make();
    tip.setTheme(getTheme('light'));
    expect(tip._text.style.color).toBe(getTheme('light').text.tooltip.color);
  });
});

describe('helpers', () => {
  test('isShown follows the containers up', () => {
    const { scene } = fakeScene();
    const outer = new Phaser.GameObjects.Container(scene, 0, 0);
    const z = new Phaser.GameObjects.Zone(scene, 0, 0, 1, 1);
    outer.add(z);
    expect(isShown(z)).toBe(true);
    outer.setVisible(false);
    expect(isShown(z)).toBe(false);
  });

  test('worldRect adds the containers\' positions and takes off the origin', () => {
    const { scene } = fakeScene();
    const outer = new Phaser.GameObjects.Container(scene, 10, 20);
    const z = new Phaser.GameObjects.Zone(scene, 5, 5, 8, 6);
    outer.add(z);
    expect(worldRect(z)).toEqual({ x: 11, y: 22, width: 8, height: 6 });
  });
});
