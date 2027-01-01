/**
 * Keyboard and gamepad → UI actions (`up`, `down`, `left`, `right`, `confirm`, `cancel`, `tabLeft`, `tabRight`) for the
 * battle UI.
 * One handler is active at a time (the top of a stack), so a submenu takes the input and gives it back when
 * it closes. Pointer input is handled by the menus themselves (they call the same handler methods).
 *
 * Keys: arrows / WASD to move; Z, Enter, Space to confirm; X, Escape, Backspace to cancel; R for the pad's R.
 * Gamepad (any connected pad, standard mapping): d-pad or left stick to move, A to confirm, B to cancel, L and R for
 * the tab before and after (the bag's pockets, the summary's pages). With the host's "L=A" option on
 * (`L_IS_A_KEY` in the game's registry) L confirms instead. A held
 * direction repeats after `PAD_REPEAT_DELAY` ms, then every `PAD_REPEAT_RATE` ms (keys repeat by the OS's key
 * repeat). The stick counts on its stronger axis only, so a diagonal moves one way.
 * On-screen controls (a touch d-pad, the host game's mobile pad): emit `UI_ACTION_EVENT` with the action on the
 * game's event bus, `game.events.emit(UI_ACTION_EVENT, 'confirm')`; every battle scene listening gets it.
 */

import { padDevice, setInputDevice } from './buttonLabels.js';

/** @typedef {'up'|'down'|'left'|'right'|'confirm'|'cancel'|'tabLeft'|'tabRight'} UiAction */

const KEY_ACTIONS = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  KeyZ: 'confirm', Enter: 'confirm', NumpadEnter: 'confirm', Space: 'confirm',
  KeyX: 'cancel', Escape: 'cancel', Backspace: 'cancel',
  KeyR: 'tabRight',
};

/**
 * Game-bus event (`scene.game.events`) carrying a UiAction from an on-screen control.
 * Hosts with their own touch buttons emit it instead of faking key events.
 */
export const UI_ACTION_EVENT = 'input:action';

/** Key in the game's registry (`scene.game.registry`): true while the pad's L button is a second A. The host sets it. */
export const L_IS_A_KEY = 'input:lIsA';

const UI_ACTIONS = new Set(['up', 'down', 'left', 'right', 'confirm', 'cancel', 'tabLeft', 'tabRight']);

/** Standard-mapping gamepad buttons. */
const PAD_ACTIONS = { 0: 'confirm', 1: 'cancel', 4: 'tabLeft', 5: 'tabRight', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };

const DIRECTIONS = new Set(['up', 'down', 'left', 'right']);

/** How far the left stick must lean (0–1) to count as a direction. */
export const STICK_THRESHOLD = 0.5;

/** A held pad direction repeats after this many ms… */
export const PAD_REPEAT_DELAY = 400;

/** …then every this many ms. */
export const PAD_REPEAT_RATE = 80;

/**
 * The direction a left stick leans, on its stronger axis, or null inside the threshold.
 *
 * @param {number} x -1 (left) … 1 (right)
 * @param {number} y -1 (up) … 1 (down)
 * @returns {UiAction|null}
 */
export function actionForStick(x, y) {
  if (Math.max(Math.abs(x), Math.abs(y)) < STICK_THRESHOLD) return null;
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
}

/**
 * The UI action for a KeyboardEvent `code`, or null.
 *
 * @param {string} code
 * @returns {UiAction|null}
 */
export function actionForKey(code) {
  return KEY_ACTIONS[code] ?? null;
}

/**
 * The UI action for a standard gamepad button index, or null.
 *
 * @param {number} index
 * @param {{lIsA?: boolean}} [opts] `lIsA`: the L button (4) is a second A
 * @returns {UiAction|null}
 */
export function actionForPadButton(index, { lIsA = false } = {}) {
  if (lIsA && index === 4) return 'confirm';
  return PAD_ACTIONS[index] ?? null;
}

export default class InputController {
  /**
   * @param {Phaser.Scene} [scene] listens to its keyboard and gamepad; leave out to drive it by `dispatch`
   */
  constructor(scene) {
    /** @type {Array<(action: UiAction) => void>} */
    this._stack = [];
    this._scene = scene;
    this.enabled = true;
    this._onKey = (event) => {
      setInputDevice('keyboard');
      const action = actionForKey(event.code);
      if (!action) return;
      if (event.code === 'KeyR' && (event.ctrlKey || event.metaKey || event.altKey)) return; // the browser's reload
      event.preventDefault?.();
      this.dispatch(action);
    };
    /** Called with an action when its key or button comes up (`onRelease`). @type {Set<(action: UiAction) => void>} */
    this._releases = new Set();
    this._onKeyUp = event => this._releaseOf(actionForKey(event.code));
    /** Directions held on pad d-pads, by `padIndex:buttonIndex`. @type {Map<string, UiAction>} */
    this._padButtons = new Map();
    /** Directions the sticks lean this frame. @type {Set<UiAction>} */
    this._stickDirs = new Set();
    /** Each held pad direction → when it next repeats (scene time). @type {Map<UiAction, number>} */
    this._repeatAt = new Map();
    this._onPad = (pad, button) => {
      setInputDevice(padDevice(pad?.id));
      const action = actionForPadButton(button.index, { lIsA: !!scene.game?.registry?.get(L_IS_A_KEY) });
      if (!action) return;
      if (DIRECTIONS.has(action)) this._padButtons.set(`${pad?.index ?? 0}:${button.index}`, action);
      this.dispatch(action);
    };
    this._onPadUp = (pad, button) => {
      this._padButtons.delete(`${pad?.index ?? 0}:${button.index}`);
      this._releaseOf(actionForPadButton(button.index, { lIsA: !!scene.game?.registry?.get(L_IS_A_KEY) }));
    };
    this._onUpdate = (time) => this.pollPads(time);
    this._onBus = (action) => {
      if (UI_ACTIONS.has(action)) this.dispatch(action);
    };
    if (scene?.input?.keyboard) {
      scene.input.keyboard.on('keydown', this._onKey);
      scene.input.keyboard.on('keyup', this._onKeyUp);
    }
    if (scene?.input?.gamepad) {
      scene.input.gamepad.on('down', this._onPad);
      scene.input.gamepad.on('up', this._onPadUp);
      scene.events?.on('update', this._onUpdate);
    }
    scene?.game?.events?.on(UI_ACTION_EVENT, this._onBus);
  }

  /**
   * Read the left sticks and repeat held pad directions. Runs on the scene's update; call it yourself only when
   * driving a controller without a scene loop.
   *
   * @param {number} time scene time in ms
   */
  pollPads(time) {
    const pads = this._scene?.input?.gamepad?.getAll?.() ?? [];
    const connected = new Set(pads.map(p => String(p.index ?? 0)));
    for (const key of this._padButtons.keys()) {
      if (!connected.has(key.split(':')[0])) this._padButtons.delete(key); // unplugged with a button held
    }
    const leaning = new Set();
    for (const pad of pads) {
      const dir = actionForStick(pad.axes?.[0]?.getValue?.() ?? 0, pad.axes?.[1]?.getValue?.() ?? 0);
      if (!dir) continue;
      if (!this._stickDirs.has(dir)) setInputDevice(padDevice(pad.id));
      leaning.add(dir);
    }
    const buttons = new Set(this._padButtons.values());
    for (const dir of leaning) {
      if (!this._stickDirs.has(dir) && !buttons.has(dir)) this.dispatch(dir);
    }
    this._stickDirs = leaning;

    for (const dir of DIRECTIONS) {
      if (!leaning.has(dir) && !buttons.has(dir)) {
        this._repeatAt.delete(dir);
      } else if (!this._repeatAt.has(dir)) {
        this._repeatAt.set(dir, time + PAD_REPEAT_DELAY);
      } else if (time >= this._repeatAt.get(dir)) {
        this._repeatAt.set(dir, time + PAD_REPEAT_RATE);
        this.dispatch(dir);
      }
    }
  }

  /**
   * Make a handler the active one until `pop`.
   *
   * @param {(action: UiAction) => void} handler
   * @returns {() => void} removes this handler wherever it is in the stack
   */
  push(handler) {
    this._stack.push(handler);
    return () => {
      const i = this._stack.lastIndexOf(handler);
      if (i >= 0) this._stack.splice(i, 1);
    };
  }

  /**
   * Hear about keys and buttons coming up, for something that lasts while one is held. On-screen controls
   * (`UI_ACTION_EVENT`) don't say.
   *
   * @param {(action: UiAction) => void} fn
   * @returns {() => void} stops it
   */
  onRelease(fn) {
    this._releases.add(fn);
    return () => this._releases.delete(fn);
  }

  _releaseOf(action) {
    if (action && this.enabled) for (const fn of [...this._releases]) fn(action);
  }

  /**
   * Whether a handler is the one that gets actions now (the top of the stack, input enabled). Pointer input
   * checks it, so a click reaches only the screen that has the input, as a key press would.
   *
   * @param {(action: UiAction) => void} handler
   * @returns {boolean}
   */
  isActive(handler) {
    return this.enabled && !!handler && this._stack[this._stack.length - 1] === handler;
  }

  /** Remove the active handler. */
  pop() {
    this._stack.pop();
  }

  /** Remove every handler. */
  clear() {
    this._stack.length = 0;
  }

  /**
   * Send an action to the active handler.
   *
   * @param {UiAction} action
   * @returns {boolean} whether a handler got it
   */
  dispatch(action) {
    if (!this.enabled) return false;
    const handler = this._stack[this._stack.length - 1];
    if (!handler) return false;
    handler(action);
    return true;
  }

  destroy() {
    this.clear();
    this._releases.clear();
    this._scene?.input?.keyboard?.off('keydown', this._onKey);
    this._scene?.input?.keyboard?.off('keyup', this._onKeyUp);
    this._scene?.input?.gamepad?.off('down', this._onPad);
    this._scene?.input?.gamepad?.off('up', this._onPadUp);
    this._scene?.events?.off('update', this._onUpdate);
    this._padButtons.clear();
    this._repeatAt.clear();
    this._scene?.game?.events?.off(UI_ACTION_EVENT, this._onBus);
  }
}
