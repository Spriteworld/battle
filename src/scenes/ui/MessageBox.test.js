import MessageBox from './MessageBox.js';
import InputController from '../input/InputController.js';
import { getTheme } from './themes.js';
import { TEXT_RESOLUTION } from './screen.js';
import { fakeScene, flush } from '../testing/fakeScene.testUtil.js';

const theme = getTheme('dark');
const RECT = { x: 0, y: 168, width: 384, height: 48 };

function makeBox(opts = {}) {
  const fake = fakeScene();
  const input = new InputController();
  const box = new MessageBox(fake.scene, RECT, { theme, input, ...opts });
  const text = box.list[1];
  const arrow = box.list[2];
  return { ...fake, input, box, text, arrow };
}

const settled = (promise) => {
  const state = { done: false };
  promise.then(() => { state.done = true; });
  return state;
};

describe('MessageBox', () => {
  test('types a character every charDelay ms, then shows the arrow and waits for confirm', async () => {
    const { box, text, arrow, clock, input } = makeBox();
    const done = settled(box.show('Hello'));
    expect(box.text).toBe('Hello');
    await clock.run({ ms: 40 });
    expect(text.text).toBe('He');
    await clock.run();
    expect(text.text).toBe('Hello');
    expect(arrow.visible).toBe(true);
    expect(done.done).toBe(false);
    input.dispatch('left'); // not an answer
    input.dispatch('confirm');
    await flush();
    expect(done.done).toBe(true);
    expect(arrow.visible).toBe(false);
  });

  test('confirm while typing shows the whole text at once; cancel answers too', async () => {
    const { box, text, clock, input } = makeBox();
    const done = settled(box.show('A long line'));
    await clock.run({ ms: 20 });
    input.dispatch('confirm');
    expect(text.text).toBe('A long line');
    expect(done.done).toBe(false);
    input.dispatch('cancel');
    await flush();
    expect(done.done).toBe(true);
  });

  test('a click anywhere acts as confirm while the message has the input, then stops listening', async () => {
    const { box, text, clock, input, scene } = makeBox();
    const done = settled(box.show('Click me'));
    await clock.run({ ms: 20 });
    scene.input.emit('pointerdown', {});
    expect(text.text).toBe('Click me');
    const removeTop = input.push(() => {}); // a menu over the message
    scene.input.emit('pointerdown', {});
    await flush();
    expect(done.done).toBe(false);
    removeTop();
    scene.input.emit('pointerdown', {});
    await flush();
    expect(done.done).toBe(true);
    expect(scene.input.listenerCount('pointerdown')).toBe(0);
  });

  test('wait: false resolves once typed and leaves the text up', async () => {
    const { box, text, clock } = makeBox();
    const done = settled(box.show('Go!', { wait: false }));
    await clock.run();
    expect(done.done).toBe(true);
    expect(text.text).toBe('Go!');
  });

  test('autoAdvance moves on by itself; charDelay 0 and empty text show at once', async () => {
    const { box, clock, text } = makeBox({ charDelay: 0, autoAdvance: 500 });
    const done = settled(box.show('Instant'));
    await flush();
    expect(text.text).toBe('Instant');
    expect(done.done).toBe(false);
    await clock.run({ ms: 499 });
    expect(done.done).toBe(false);
    await clock.run();
    expect(done.done).toBe(true);
    const empty = settled(box.show('', { autoAdvance: 1 }));
    await clock.run();
    expect(empty.done).toBe(true);
  });

  test('the arrow bobs while it waits and the tween stops with it', async () => {
    const { box, clock, scene, input } = makeBox({ charDelay: 0 });
    box.show('Hi');
    await clock.run();
    const [bob] = [...scene.tweens.active];
    expect(bob.config.repeat).toBe(-1);
    input.dispatch('confirm');
    expect(bob.isPlaying()).toBe(false);
  });

  test('prompt and clear set the text at once and take no input', () => {
    const { box, text, input } = makeBox();
    box.prompt('What will TREECKO do?');
    expect(text.text).toBe('What will TREECKO do?');
    expect(box.text).toBe('What will TREECKO do?');
    expect(input.dispatch('confirm')).toBe(false);
    box.clear();
    expect(text.text).toBe('');
    expect(box.text).toBe('');
  });

  test('a new show stops the one still typing', async () => {
    const { box, text, clock } = makeBox();
    box.show('First message');
    await clock.run({ ms: 40 });
    box.show('Second', { wait: false });
    await clock.run();
    expect(text.text).toBe('Second');
  });

  test('setWrapWidth narrows the text and null goes back to the full width', () => {
    const { box, text } = makeBox();
    box.setWrapWidth(100);
    expect(text.wordWrapWidth).toBe(100 * TEXT_RESOLUTION);
    box.setWrapWidth(null);
    expect(text.wordWrapWidth).toBe(box.inner.width * TEXT_RESOLUTION);
  });

  test('setRect moves the box and its text, and keeps a shown arrow bobbing', async () => {
    const { box, text, arrow, clock } = makeBox({ charDelay: 0 });
    box.show('Hi');
    await clock.run();
    box.setRect({ x: 10, y: 100, width: 300, height: 60 });
    expect([box.x, box.y]).toEqual([10, 100]);
    expect(text.x).toBe(box.inner.x);
    const at = text.y;
    box.setRect({ x: 10, y: 100, width: 300, height: 80 });
    expect(text.y).toBe(at + 10); // its lines stay centred in the box
    box.setRect({ x: 10, y: 100, width: 300, height: 60 });
    expect(arrow.visible).toBe(true);
    expect(arrow.y).toBe(60 - box.inner.y - 10);
    box.setRect(RECT);
    box.clear();
    box.setRect({ x: 0, y: 0, width: 200, height: 48 });
    expect(arrow.visible).toBe(false);
  });

  test('setTheme re-skins the window and restyles the text', () => {
    const { box, text } = makeBox();
    const light = getTheme('light');
    box.setTheme(light);
    expect(box.list[0].theme).toBe(light);
    expect(text.style.fontFamily).toBe(light.font.family);
  });

  test('destroy stops the typing and the arrow', async () => {
    const { box, clock } = makeBox();
    box.show('Hello');
    await clock.run({ ms: 20 });
    box.destroy();
    expect(clock.pending).toBe(0);
    expect(box.destroyed).toBe(true);
  });

  test('format is applied to every message, shown and prompted', async () => {
    const { box, text, clock } = makeBox({ format: t => t.replace(/\{rival\}/g, 'Gary'), charDelay: 0 });
    box.show('{rival} wants to battle!', { wait: false });
    await clock.run();
    expect(box.text).toBe('Gary wants to battle!');
    expect(text.text).toBe('Gary wants to battle!');
    box.prompt('What will {rival} do?');
    expect(text.text).toBe('What will Gary do?');
  });

  test('a format that throws or returns a non-string leaves the text as it was', () => {
    const throwing = makeBox({ format: () => { throw new Error('x'); } });
    throwing.box.prompt('{rival}');
    expect(throwing.text.text).toBe('{rival}');
    const bad = makeBox({ format: () => 42 });
    bad.box.prompt('{rival}');
    expect(bad.text.text).toBe('{rival}');
  });
});
