/**
 * What the buttons are called on the device played with last: the keyboard, an Xbox pad (any pad that isn't Sony's) or
 * a PlayStation one. Whoever reads the input says which (`setInputDevice`: InputController here, the host game's own
 * input too); key hints are written for the keyboard ("Z  OK    X  BACK") and `keyHint` puts them in the device's names.
 * A hint on screen changes with the device through `followDevice`.
 *
 * ✕ and ○ come from the browser's own fonts, as ◄ ► ▲ ▼ do: the game's font has none of them.
 */

/** @typedef {'keyboard'|'xbox'|'playstation'} InputDevice */

/** Action → button. The host's `menu` (START) and `use_item` (SELECT) are here too. */
const NAMES = Object.freeze({
  keyboard: { confirm: 'Z', cancel: 'X', tabLeft: 'L', tabRight: 'R', menu: 'Enter', use_item: 'Bksp' },
  xbox: { confirm: 'A', cancel: 'B', tabLeft: 'LB', tabRight: 'RB', menu: 'Menu', use_item: 'View' },
  playstation: { confirm: '✕', cancel: '○', tabLeft: 'L1', tabRight: 'R1', menu: 'Options', use_item: 'Share' },
});

/** The keys a hint is written with. */
const HINT_KEYS = Object.freeze({ Z: 'confirm', X: 'cancel', BKSP: 'use_item' });

/** @type {InputDevice} */
let device = 'keyboard';
/** Texts that change with the device → what they say now. @type {Map<object, () => string>} */
const followers = new Map();
/** @type {Set<() => void>} */
const listeners = new Set();

/** @returns {InputDevice} the device played with last */
export const inputDevice = () => device;

/**
 * The kind of pad by the id the browser gives it: Sony's vendor number (054c) or a name of theirs is PlayStation's.
 *
 * @param {string} [id] `Gamepad.id`
 * @returns {InputDevice}
 */
export function padDevice(id) {
  return /054c|sony|playstation|dual ?(shock|sense)|\bps[2-5]\b/i.test(id ?? '') ? 'playstation' : 'xbox';
}

/** @param {InputDevice} next the device an input just came from */
export function setInputDevice(next) {
  if (next === device || !NAMES[next]) return;
  device = next;
  for (const [text, says] of [...followers]) {
    if (text.scene) text.setText(says());
    else followers.delete(text);
  }
  for (const fn of [...listeners]) fn();
}

/**
 * @param {string} action `confirm`, `cancel`, `tabLeft`, `tabRight`, `menu` or `use_item`
 * @returns {string|undefined} its button on the device in use
 */
export const buttonName = action => NAMES[device][action];

/**
 * A key hint in the device's names.
 *
 * @param {string} hint written for the keyboard: `Z`, `X` and `BKSP` on their own are the keys
 * @returns {string}
 */
export function keyHint(hint) {
  return hint.replace(/(^|\s)(Z|X|BKSP)(?=\s)/g, (_, before, key) => before + buttonName(HINT_KEYS[key]).toUpperCase());
}

/**
 * Hear of the device changing, for a screen that lays its hints out by their width.
 *
 * @param {() => void} fn
 * @returns {() => void} stops it
 */
export function onDeviceChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Keep a text saying what it should for the device in use, until it is destroyed.
 *
 * @template T
 * @param {T} text a Phaser text
 * @param {() => string} says what it says now
 * @returns {T} the text
 */
export function followDevice(text, says) {
  text.setText?.(says());
  followers.set(text, says);
  text.once?.('destroy', () => followers.delete(text));
  return text;
}
