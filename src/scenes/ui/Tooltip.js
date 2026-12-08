import Phaser from 'phaser';
import Window from './Window.js';
import { addText, setTextStyle } from './UiText.js';

/** Tooltip text size (logical px), and its gap from what it describes. */
const TEXT_SIZE = 8;
const GAP = 2;

/**
 * Where a tooltip goes: under its anchor if it fits above `bounds`' bottom, else over it; its left edge lines up
 * with the anchor's and slides back inside `bounds`.
 *
 * @param {{x: number, y: number, width: number, height: number}} anchor what it describes (logical px)
 * @param {number} width the tooltip's size
 * @param {number} height
 * @param {{x: number, y: number, width: number, height: number}} bounds the screen
 * @returns {{x: number, y: number}}
 */
export function placeTooltip(anchor, width, height, bounds) {
  const below = anchor.y + anchor.height + GAP;
  const y = below + height <= bounds.y + bounds.height ? below : Math.max(bounds.y, anchor.y - GAP - height);
  const x = Math.max(bounds.x, Math.min(anchor.x, bounds.x + bounds.width - width));
  return { x: Math.round(x), y: Math.round(y) };
}

/**
 * The battle screen's one hover tooltip: a small themed window (`theme.windows.tooltip`, text style `tooltip`)
 * over everything but the menus. `bind` makes a game object show it on pointer-over:
 *
 * ```js
 * const tip = new Tooltip(scene, { theme, bounds: layout.full });
 * tip.bind(zone, () => 'Light Screen: 5 turns left');
 * ```
 *
 * The text is asked for on each hover, so it is never stale. Only shown objects (and shown parents) react.
 */
export default class Tooltip extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{theme: import('./themes.js').Theme, bounds: {x: number, y: number, width: number, height: number}}} opts
   */
  constructor(scene, { theme, bounds }) {
    super(scene, 0, 0);
    this._theme = theme;
    this._bounds = bounds;
    this._owner = null;
    this._window = new Window(scene, 0, 0, 1, 1, { theme, role: 'tooltip', add: false });
    this._text = addText(scene, 0, 0, '', theme, 'tooltip', { size: TEXT_SIZE, add: false });
    this.add([this._window, this._text]);
    this.setDepth(120);
    this.setVisible(false);
    scene.add.existing(this);
  }

  /** What the tooltip is showing for (the bound object), or null. */
  get owner() { return this._owner; }

  /** The text shown. */
  get text() { return this._text.text; }

  setTheme(theme) {
    this._theme = theme;
    this._window.setTheme(theme);
    setTextStyle(this._text, theme, 'tooltip');
    return this;
  }

  /** The screen it must stay inside (a new FOV). */
  setBounds(bounds) {
    this._bounds = bounds;
    return this;
  }

  /**
   * Show text by an anchor rect (logical px).
   *
   * @param {string} text
   * @param {{x: number, y: number, width: number, height: number}} anchor
   * @param {object} [owner]
   */
  show(text, anchor, owner = null) {
    if (!text) return this.hide();
    this._owner = owner;
    this._text.setText(text);
    const pad = this._window.inner;
    const w = Math.ceil(this._text.displayWidth) + pad.x * 2;
    const h = Math.ceil(this._text.displayHeight) + pad.y * 2;
    this._window.resize(w, h);
    this._text.setPosition(pad.x, pad.y);
    const at = placeTooltip(anchor, w, h, this._bounds);
    this.setPosition(at.x, at.y);
    this.setVisible(true);
    return this;
  }

  /**
   * Hide it; with `owner`, only if it is showing for that object.
   *
   * @param {object} [owner]
   */
  hide(owner) {
    if (owner && owner !== this._owner) return this;
    this._owner = null;
    this.setVisible(false);
    return this;
  }

  /**
   * Show a tooltip while the pointer is over `target` (made interactive here). `getText` is asked on each hover;
   * a falsy answer shows nothing.
   *
   * @param {Phaser.GameObjects.GameObject} target
   * @param {() => string|null} getText
   * @returns {Phaser.GameObjects.GameObject} the target
   */
  bind(target, getText) {
    target.setInteractive();
    target.on('pointerover', () => {
      if (!isShown(target)) return;
      this.show(getText(), worldRect(target), target);
    });
    target.on('pointerout', () => this.hide(target));
    target.once('destroy', () => this.hide(target));
    return target;
  }

  /** Hide it if it is showing for anything inside `root` (a widget that hides or redraws). */
  hideWithin(root) {
    for (let o = this._owner; o; o = o.parentContainer) {
      if (o === root) return this.hide();
    }
    return this;
  }
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Whether an object and every container it is in are visible. */
export function isShown(obj) {
  for (let o = obj; o; o = o.parentContainer) if (!o.visible) return false;
  return true;
}

/**
 * An object's rect on the logical screen: its position plus its containers' (UI containers are never scaled),
 * less its origin.
 */
export function worldRect(obj) {
  let x = obj.x - (obj.originX ?? 0) * (obj.displayWidth ?? 0);
  let y = obj.y - (obj.originY ?? 0) * (obj.displayHeight ?? 0);
  for (let o = obj.parentContainer; o; o = o.parentContainer) {
    x += o.x;
    y += o.y;
  }
  return { x, y, width: obj.displayWidth ?? 0, height: obj.displayHeight ?? 0 };
}
