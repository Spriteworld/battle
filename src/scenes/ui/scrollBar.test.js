import { scrollBar, scrollThumb, scrollRow, cursorInView, wheelScrolls } from './scrollBar.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

const track = { height: 100, count: 40, visible: 10 };

test('the thumb is as long as the part shown, and goes from end to end', () => {
  expect(scrollThumb({ ...track, top: 0 })).toEqual({ y: 0, height: 25 });
  expect(scrollThumb({ ...track, top: 30 })).toEqual({ y: 75, height: 25 });
  expect(scrollThumb({ ...track, count: 4000, top: 0 }).height).toBe(12); // still big enough to grab
});

test('the thumb at a row gives that row back, and the ends are the ends', () => {
  for (let top = 0; top <= 30; top++) expect(scrollRow(track, scrollThumb({ ...track, top }).y)).toBe(top);
  expect(scrollRow(track, -50)).toBe(0);
  expect(scrollRow(track, 500)).toBe(30);
});

test('the cursor stays while it shows, else goes to the nearest row that does', () => {
  const view = { top: 5, visible: 4, count: 20 };
  expect(cursorInView(6, view)).toBe(6);
  expect(cursorInView(0, view)).toBe(5);
  expect(cursorInView(19, view)).toBe(8);
});

test('the cursor never goes to a heading, nor to the row a heading just above belongs to', () => {
  const skip = i => i === 5;
  expect(cursorInView(0, { top: 5, visible: 4, count: 20, skip })).toBe(6);
  expect(cursorInView(0, { top: 6, visible: 4, count: 20, skip })).toBe(7);
});

describe('the mouse wheel', () => {
  const colors = { track: 0, thumb: 1 };

  /** A list of 40 rows, 10 shown, drawn again on each scroll as the screens do. */
  function list(scene, opts = {}) {
    const state = { top: 0 };
    let parts = [];
    const draw = () => {
      parts.forEach(part => part.destroy());
      parts = scrollBar(scene, { x: 0, y: 0, ...track, top: state.top, colors, onScroll: (top) => { state.top = top; draw(); }, ...opts });
    };
    draw();
    return Object.assign(state, { close: () => parts.forEach(part => part.destroy()), zone: () => parts.at(-1) });
  }
  const turn = (scene, dy, deltaMode = 0) => scene.input.emit('wheel', { event: { deltaMode } }, [], 0, dy);

  test('scrolls three rows a notch, and stops at the ends', () => {
    const { scene } = fakeScene();
    const rows = list(scene);
    turn(scene, 100);
    expect(rows.top).toBe(3);
    turn(scene, 3, 1); // Firefox: three lines
    expect(rows.top).toBe(6);
    turn(scene, -100);
    expect(rows.top).toBe(3);
    for (let i = 0; i < 20; i++) turn(scene, 100);
    expect(rows.top).toBe(30);
    for (let i = 0; i < 20; i++) turn(scene, -100);
    expect(rows.top).toBe(0);
  });

  test('a trackpad\'s small turns add up', () => {
    const { scene } = fakeScene();
    const rows = list(scene);
    for (let i = 0; i < 25; i++) turn(scene, 4);
    expect(rows.top).toBe(3);
  });

  test('only the newest list with the input scrolls, and none once they are gone', () => {
    const { scene } = fakeScene();
    const under = list(scene);
    let open = true;
    const over = list(scene, { listening: () => open });
    turn(scene, 100);
    expect([under.top, over.top]).toEqual([0, 3]);
    open = false;
    turn(scene, 100);
    expect([under.top, over.top]).toEqual([3, 3]);
    under.close();
    expect(wheelScrolls(scene)).toBe(false);
    over.close();
    expect(() => turn(scene, 100)).not.toThrow();
  });

  test('leaves alone a hidden list, and one with something over it', () => {
    const { scene } = fakeScene();
    const covered = list(scene, { wheel: false });
    const hidden = list(scene);
    hidden.zone().setVisible(false);
    turn(scene, 100);
    expect([covered.top, hidden.top]).toEqual([0, 0]);
  });
});
