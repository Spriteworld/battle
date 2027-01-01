import { buttonName, followDevice, inputDevice, keyHint, onDeviceChange, padDevice, setInputDevice } from './buttonLabels.js';
import InputController from './InputController.js';

afterEach(() => setInputDevice('keyboard'));

test.each([
  ['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'xbox'],
  ['Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'playstation'],
  ['054c-09cc-Wireless Controller', 'playstation'],
  ['DualSense Wireless Controller', 'playstation'],
  ['PS4 Controller', 'playstation'],
  ['8BitDo SN30 Pro (Vendor: 2dc8)', 'xbox'],
  [undefined, 'xbox'],
])('the pad %s is %s', (id, device) => expect(padDevice(id)).toBe(device));

test('a hint has the names of the device in use, and only its keys change', () => {
  const hint = '▲▼ MOVE   Z SWAP   X EXTRA X-RAY';
  expect(keyHint(hint)).toBe(hint);
  setInputDevice('xbox');
  expect(keyHint(hint)).toBe('▲▼ MOVE   A SWAP   B EXTRA X-RAY');
  expect(keyHint('Z  OK    X  BACK')).toBe('A  OK    B  BACK');
  setInputDevice('playstation');
  expect(keyHint('Z  OK    X  BACK')).toBe('✕  OK    ○  BACK');
  expect(keyHint('BKSP  SORT')).toBe('SHARE  SORT');
  expect(buttonName('tabRight')).toBe('R1');
});

test('a text on screen changes with the device; a destroyed one is left alone', () => {
  const text = () => ({ scene: {}, setText: jest.fn() });
  const [shown, gone] = [text(), text()];
  followDevice(shown, () => keyHint('X  BACK'));
  followDevice(gone, () => keyHint('X  BACK'));
  gone.scene = undefined;
  setInputDevice('xbox');
  setInputDevice('xbox');
  expect(shown.setText.mock.calls).toEqual([['X  BACK'], ['B  BACK']]);
  expect(gone.setText).toHaveBeenCalledTimes(1);
});

test('onDeviceChange hears of a change until it is stopped', () => {
  const fn = jest.fn();
  const off = onDeviceChange(fn);
  setInputDevice('xbox');
  setInputDevice('xbox');
  off();
  setInputDevice('keyboard');
  expect(fn).toHaveBeenCalledTimes(1);
});

test('InputController says which device was used: keys, buttons and the stick', () => {
  const on = {};
  const pad = { index: 0, id: 'DualSense', axes: [{ getValue: () => 1 }, { getValue: () => 0 }] };
  const events = { on: (name, fn) => { on[name] = fn; }, off() {} };
  const input = new InputController({ input: { keyboard: events, gamepad: { ...events, getAll: () => [pad] } }, events });
  input.push(() => {});
  on.down(pad, { index: 0 });
  expect(inputDevice()).toBe('playstation');
  on.keydown({ code: 'KeyZ' });
  expect(inputDevice()).toBe('keyboard');
  input.pollPads(0);
  expect(inputDevice()).toBe('playstation');
  on.keydown({ code: 'KeyZ' });
  input.pollPads(1);   // still leaning: the key was the last thing pressed
  expect(inputDevice()).toBe('keyboard');
  input.destroy();
});
