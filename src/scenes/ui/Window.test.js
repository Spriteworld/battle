import Phaser from 'phaser';
import Window, { drawFrame } from './Window.js';
import { getTheme, mergeTheme, resolveTheme } from './themes.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const frameTheme = getTheme('dark');
const skinTheme = getTheme('light'); // its message window is a nine-slice skin

describe('Window', () => {
  test('draws a frame (Graphics) for a frame style and adds itself to the scene', () => {
    const { scene, displayList } = fakeScene();
    const win = new Window(scene, 8, 10, 100.4, 40, { theme: frameTheme });
    expect(displayList).toContain(win);
    expect([win.x, win.y, win.windowWidth, win.windowHeight]).toEqual([8, 10, 100, 40]);
    expect(win.list[0]).toBeInstanceOf(Phaser.GameObjects.Graphics);
    expect(win.list[0].commands.some(c => c[0] === 'fillRect' || c[0] === 'fillRoundedRect')).toBe(true);
  });

  test('add: false leaves it off the display list', () => {
    const { scene, displayList } = fakeScene();
    new Window(scene, 0, 0, 10, 10, { theme: frameTheme, add: false });
    expect(displayList).toHaveLength(0);
  });

  test('a skin style is a nine-slice of its texture, sized past its margin', () => {
    const { scene } = fakeScene();
    const win = new Window(scene, 0, 0, 200, 48, { theme: skinTheme, role: 'message' });
    const slice = win.list[0];
    expect(slice).toBeInstanceOf(Phaser.GameObjects.NineSlice);
    const style = skinTheme.windows.message;
    expect(slice.texture.key).toBe(style.key);
    expect([slice.x, slice.y]).toEqual([-style.margin.x, -style.margin.y]);
    expect(slice.width).toBe(200 + style.margin.x * 2);
    expect(slice.height).toBe(48 + style.margin.y * 2);
  });

  test('setRole takes another role\'s look and keeps the children', () => {
    const { scene } = fakeScene();
    const win = new Window(scene, 0, 0, 200, 48, { theme: skinTheme, role: 'message' });
    const child = new Phaser.GameObjects.Graphics(scene);
    win.add(child);
    win.setRole('default');
    expect(win.list[0].texture?.key).not.toBe(skinTheme.windows.message.key);
    expect(win.list).toContain(child);
  });

  test('a skin whose texture is missing falls back to its frame', () => {
    const { scene } = fakeScene({ textures: () => false });
    const win = new Window(scene, 0, 0, 200, 48, { theme: skinTheme, role: 'message' });
    expect(win.list[0]).toBeInstanceOf(Phaser.GameObjects.Graphics);
  });

  test('a missing skin with no fallback of its own uses the default window', () => {
    const { scene } = fakeScene({ textures: () => false });
    const theme = mergeTheme(frameTheme, { windows: { menu: { kind: 'skin', key: 'nope', leftWidth: 4, rightWidth: 4,
      topHeight: 4, bottomHeight: 4 } } });
    const win = new Window(scene, 0, 0, 50, 20, { theme, role: 'menu' });
    expect(win.list[0]).toBeInstanceOf(Phaser.GameObjects.Graphics);
  });

  test('a scaled skin with no margin keeps at least its corner sizes', () => {
    const { scene } = fakeScene();
    const theme = mergeTheme(frameTheme, { windows: { menu: { kind: 'skin', key: 'k', scale: 2, leftWidth: 30,
      rightWidth: 30, topHeight: 10, bottomHeight: 10 } } });
    const slice = new Window(scene, 0, 0, 20, 10, { theme, role: 'menu' }).list[0];
    expect([slice.width, slice.height, slice.scaleX]).toEqual([60, 20, 2]);
  });

  test('inner is the content box inside the padding (and a right padding of its own)', () => {
    const { scene } = fakeScene();
    const style = frameTheme.windows.default;
    const win = new Window(scene, 0, 0, 100, 40, { theme: frameTheme });
    const pad = style.padding;
    expect(win.inner).toEqual({ x: pad.x, y: pad.y, width: 100 - pad.x * 2, height: 40 - pad.y * 2 });
    // The DP frame (speech_dp_1.png) has an 18 px decorated right side.
    const dp = resolveTheme({ extends: 'light', windowSkin: { key: 'dp_1', file: 'speech_dp_1.png', leftWidth: 10,
      rightWidth: 21, topHeight: 4, bottomHeight: 4, margin: { x: 3, y: 2 }, padding: { x: 10, y: 6, right: 21 } } });
    const msg = new Window(scene, 0, 0, 200, 48, { theme: dp, role: 'message' });
    const p4 = dp.windows.message.padding;
    expect(msg.inner.width).toBe(200 - p4.x - p4.right);
  });

  test('resize and setTheme redraw the one background in place, keeping children', () => {
    const { scene } = fakeScene();
    const win = new Window(scene, 0, 0, 100, 40, { theme: frameTheme });
    const child = new Phaser.GameObjects.Text(scene, 0, 0, 'hi');
    win.add(child);
    const firstBg = win.list[0];
    win.resize(0, 60);
    expect([win.windowWidth, win.windowHeight, win.width]).toEqual([1, 60, 1]);
    expect(firstBg.destroyed).toBe(true);
    win.setTheme(skinTheme);
    expect(win.theme).toBe(skinTheme);
    expect(win.list).toHaveLength(2);
    expect(win.list[1]).toBe(child);
  });
});

describe('drawFrame', () => {
  test('fills each border inset by the ones outside it, then the fill', () => {
    const g = new Phaser.GameObjects.Graphics(null);
    drawFrame(g, 0, 0, 20, 10, { fill: 0xffffff, fillAlpha: 0.5, borders: [{ color: 1, width: 1 }, { color: 2, width: 2 }] });
    expect(g.commands).toEqual([
      ['fillStyle', 1, 1], ['fillRect', 0, 0, 20, 10],
      ['fillStyle', 2, 1], ['fillRect', 1, 1, 18, 8],
      ['fillStyle', 0xffffff, 0.5], ['fillRect', 3, 3, 14, 4],
    ]);
  });

  test('rounds the corners while the radius lasts and skips a rect with no room left', () => {
    const g = new Phaser.GameObjects.Graphics(null);
    drawFrame(g, 0, 0, 4, 4, { fill: 0, radius: 2, borders: [{ color: 1, width: 1 }, { color: 2, width: 1 }] });
    expect(g.commands).toEqual([
      ['fillStyle', 1, 1], ['fillRoundedRect', 0, 0, 4, 4, 2],
      ['fillStyle', 2, 1], ['fillRoundedRect', 1, 1, 2, 2, 1],
    ]);
  });
});
