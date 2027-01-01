import Phaser from 'phaser';
import InputController, {
  actionForKey, actionForPadButton, actionForStick, UI_ACTION_EVENT, L_IS_A_KEY, PAD_REPEAT_DELAY, PAD_REPEAT_RATE,
} from './InputController.js';

describe('actionForKey', () => {
  test('maps arrows/WASD, Z/Enter/Space and X/Escape/Backspace', () => {
    expect(['ArrowUp', 'KeyW'].map(actionForKey)).toEqual(['up', 'up']);
    expect(['KeyZ', 'Enter', 'Space'].map(actionForKey)).toEqual(['confirm', 'confirm', 'confirm']);
    expect(['KeyX', 'Escape', 'Backspace'].map(actionForKey)).toEqual(['cancel', 'cancel', 'cancel']);
    expect(actionForKey('KeyR')).toBe('tabRight');
    expect(actionForKey('KeyQ')).toBeNull();
  });
});

describe('actionForPadButton', () => {
  test('A confirms, B cancels, the d-pad moves', () => {
    expect([0, 1, 12, 13, 14, 15].map(actionForPadButton)).toEqual(['confirm', 'cancel', 'up', 'down', 'left', 'right']);
    expect(actionForPadButton(9)).toBeNull();
    expect([4, 5].map(i => actionForPadButton(i))).toEqual(['tabLeft', 'tabRight']);
    expect([4, 5].map(i => actionForPadButton(i, { lIsA: true }))).toEqual(['confirm', 'tabRight']);
  });
});

describe('actionForStick', () => {
  test('the stronger axis past the threshold wins; inside it nothing', () => {
    expect(actionForStick(0, -0.9)).toBe('up');
    expect(actionForStick(0.2, 0.8)).toBe('down');
    expect(actionForStick(-0.7, 0.6)).toBe('left');
    expect(actionForStick(0.6, -0.5)).toBe('right');
    expect(actionForStick(0.3, -0.4)).toBeNull();
  });
});

/** A scene with a gamepad plugin and connected pads whose left sticks the test sets. */
function padScene() {
  const gamepad = new Phaser.Events.EventEmitter();
  const events = new Phaser.Events.EventEmitter();
  const pads = [];
  const addPad = (index) => {
    const pad = { index, stick: [0, 0] };
    pad.axes = [{ getValue: () => pad.stick[0] }, { getValue: () => pad.stick[1] }];
    pads.push(pad);
    return pad;
  };
  gamepad.getAll = () => pads.slice();
  const scene = { input: { keyboard: null, gamepad }, events };
  return { scene, gamepad, events, pads, addPad, frame: time => events.emit('update', time, 16) };
}

describe('InputController gamepad', () => {
  test('L and R change the tab; with L=A on in the game\'s registry, L confirms', () => {
    const { scene, gamepad } = padScene();
    const registry = new Map();
    scene.game = { registry, events: new Phaser.Events.EventEmitter() };
    const input = new InputController(scene);
    const h = jest.fn();
    input.push(h);
    const down = index => gamepad.emit('down', { index: 0 }, { index });
    down(4);
    down(5);
    registry.set(L_IS_A_KEY, true);
    down(4);
    down(5);
    expect(h.mock.calls.flat()).toEqual(['tabLeft', 'tabRight', 'confirm', 'tabRight']);
  });

  test('the left stick moves once when it leans past the threshold, again only after it comes back', () => {
    const { scene, addPad, frame } = padScene();
    const pad = addPad(0);
    const input = new InputController(scene);
    const h = jest.fn();
    input.push(h);
    pad.stick = [0, 0.3];
    frame(0);
    pad.stick = [0, 0.9];
    frame(16);
    frame(32);
    pad.stick = [0, 0];
    frame(48);
    pad.stick = [-0.8, 0.1];
    frame(64);
    expect(h.mock.calls).toEqual([['down'], ['left']]);
  });

  test('a held d-pad button or stick repeats after the delay, at the repeat rate, and stops on release', () => {
    const { scene, gamepad, addPad, frame } = padScene();
    const pad = addPad(0);
    const input = new InputController(scene);
    const h = jest.fn();
    input.push(h);
    gamepad.emit('down', pad, { index: 13 });
    expect(h.mock.calls).toEqual([['down']]);
    frame(1000);
    frame(1000 + PAD_REPEAT_DELAY - 1);
    expect(h).toHaveBeenCalledTimes(1);
    frame(1000 + PAD_REPEAT_DELAY);
    frame(1000 + PAD_REPEAT_DELAY + PAD_REPEAT_RATE);
    expect(h).toHaveBeenCalledTimes(3);
    gamepad.emit('up', pad, { index: 13 });
    frame(5000);
    expect(h).toHaveBeenCalledTimes(3);

    h.mockClear();
    pad.stick = [0.9, 0];
    frame(6000);
    frame(6000 + PAD_REPEAT_DELAY);
    expect(h.mock.calls).toEqual([['right'], ['right']]);
  });

  test('confirm and cancel do not repeat; the stick on a direction the d-pad holds adds no press', () => {
    const { scene, gamepad, addPad, frame } = padScene();
    const pad = addPad(0);
    const input = new InputController(scene);
    const h = jest.fn();
    input.push(h);
    gamepad.emit('down', pad, { index: 0 });
    gamepad.emit('down', pad, { index: 12 });
    pad.stick = [0, -1];
    frame(0);
    frame(PAD_REPEAT_DELAY - 1);
    expect(h.mock.calls).toEqual([['confirm'], ['up']]);
  });

  test('every connected pad counts; a pad unplugged with a direction held stops repeating', () => {
    const { scene, gamepad, pads, addPad, frame } = padScene();
    addPad(0);
    const second = addPad(1);
    const input = new InputController(scene);
    const h = jest.fn();
    input.push(h);
    second.stick = [0, -1];
    frame(0);
    second.stick = [0, 0];
    gamepad.emit('down', second, { index: 14 });
    expect(h.mock.calls).toEqual([['up'], ['left']]);
    pads.splice(1, 1);
    frame(10);
    frame(10 + PAD_REPEAT_DELAY);
    expect(h).toHaveBeenCalledTimes(2);
  });

  test('destroy stops the stick and the repeat', () => {
    const { scene, gamepad, addPad, frame } = padScene();
    const pad = addPad(0);
    const input = new InputController(scene);
    const h = jest.fn();
    input.push(h);
    gamepad.emit('down', pad, { index: 15 });
    frame(0);
    input.destroy();
    pad.stick = [0, 1];
    frame(PAD_REPEAT_DELAY * 2);
    expect(h).toHaveBeenCalledTimes(1);
  });
});

describe('InputController', () => {
  test('dispatch goes to the top handler only; pop and the remover give it back', () => {
    const input = new InputController();
    const a = jest.fn();
    const b = jest.fn();
    input.push(a);
    const removeB = input.push(b);
    expect(input.dispatch('up')).toBe(true);
    expect(b).toHaveBeenCalledWith('up');
    expect(a).not.toHaveBeenCalled();
    removeB();
    removeB(); // already gone: nothing else is removed
    input.dispatch('down');
    expect(a).toHaveBeenCalledWith('down');
    input.pop();
    expect(input.dispatch('down')).toBe(false);
  });

  test('isActive is true only for the top handler of an enabled controller', () => {
    const input = new InputController();
    const a = () => {};
    const b = () => {};
    input.push(a);
    expect(input.isActive(a)).toBe(true);
    const removeB = input.push(b);
    expect([input.isActive(a), input.isActive(b)]).toEqual([false, true]);
    input.enabled = false;
    expect(input.isActive(b)).toBe(false);
    input.enabled = true;
    removeB();
    expect(input.isActive(a)).toBe(true);
    expect(input.isActive(null)).toBe(false);
  });

  test('a disabled controller and an empty stack drop actions; clear empties it', () => {
    const input = new InputController();
    const h = jest.fn();
    input.push(h);
    input.enabled = false;
    expect(input.dispatch('confirm')).toBe(false);
    input.enabled = true;
    input.clear();
    expect(input.dispatch('confirm')).toBe(false);
    expect(h).not.toHaveBeenCalled();
  });

  test('listens to the scene keyboard and gamepad until destroyed', () => {
    const keyboard = new Phaser.Events.EventEmitter();
    const gamepad = new Phaser.Events.EventEmitter();
    const input = new InputController({ input: { keyboard, gamepad } });
    const h = jest.fn();
    input.push(h);
    const event = { code: 'KeyZ', preventDefault: jest.fn() };
    keyboard.emit('keydown', event);
    keyboard.emit('keydown', { code: 'KeyQ' });
    gamepad.emit('down', {}, { index: 1 });
    gamepad.emit('down', {}, { index: 9 });
    expect(h.mock.calls).toEqual([['confirm'], ['cancel']]);
    expect(event.preventDefault).toHaveBeenCalled();
    input.destroy();
    keyboard.emit('keydown', { code: 'KeyZ' });
    gamepad.emit('down', {}, { index: 0 });
    expect(h).toHaveBeenCalledTimes(2);
  });

  test('takes UI actions from the game bus (on-screen controls) until destroyed', () => {
    const events = new Phaser.Events.EventEmitter();
    const input = new InputController({ input: {}, game: { events } });
    const h = jest.fn();
    input.push(h);
    events.emit(UI_ACTION_EVENT, 'left');
    events.emit(UI_ACTION_EVENT, 'menu');
    events.emit(UI_ACTION_EVENT, 'confirm');
    expect(h.mock.calls).toEqual([['left'], ['confirm']]);
    input.destroy();
    events.emit(UI_ACTION_EVENT, 'confirm');
    expect(h).toHaveBeenCalledTimes(2);
  });

  test('a scene with no keyboard or gamepad (and no scene) is fine', () => {
    expect(() => new InputController({ input: {} }).destroy()).not.toThrow();
    expect(() => new InputController().destroy()).not.toThrow();
  });
});
