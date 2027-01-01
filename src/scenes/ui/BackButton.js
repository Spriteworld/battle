import Phaser from 'phaser';
import Window from './Window.js';
import { hoverWash, onHover } from './tapZone.js';
import { addText, setTextStyle, capsInk, capsCentreY } from './UiText.js';

/**
 * A small themed button that sends Cancel to whoever has the input: the mouse (or touch) way back from a screen whose
 * only other way back is the cancel key, such as the fight menu or the target screen. The caller shows it while such
 * a screen waits and hides it after; a click while it shows is `input.dispatch('cancel')`, the same as pressing X.
 *
 * ```js
 * const back = new BackButton(scene, { x: 4, y: 153, width: 36, height: 14 }, { theme, input });
 * back.setVisible(true);  // while the fight menu waits
 * new Menu(scene, rect, { theme, input, above: back }); // Up from the top row goes to it
 * ```
 */
export default class BackButton extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect logical px
   * @param {{theme: object, input: import('../input/InputController.js').default, label?: string, textSize?: number,
   *   depth?: number}} opts
   */
  constructor(scene, rect, { theme, input, label = 'BACK', textSize = 8, depth = 112 }) {
    super(scene, rect.x, rect.y);
    this._theme = theme;
    this._input = input;
    this._textSize = textSize;
    this._hover = false;
    this._focus = false;
    this._window = new Window(scene, 0, 0, rect.width, rect.height, { theme, role: 'menu', add: false });
    this._text = addText(scene, 0, 0, label, theme, 'window', { size: textSize, add: false }).setOrigin(0.5, 0);
    this._wash = hoverWash(scene, { x: 0, y: 0, width: rect.width, height: rect.height }).setVisible(false);
    this._hit = new Phaser.GameObjects.Zone(scene, 0, 0, rect.width, rect.height).setOrigin(0, 0);
    this._hit.setInteractive({ useHandCursor: true });
    onHover(scene, this._hit, on => this._setHover(on));
    this._hit.on('pointerdown', () => this.press());
    this.add([this._window, this._text, this._wash, this._hit]);
    this._rect = { ...rect };
    this._place();
    this.setDepth(depth).setVisible(false);
    scene.add.existing(this);
  }

  /** The label shown. */
  get label() { return this._text.text; }

  /** Send Cancel to the active handler, if the button shows. Returns whether a handler got it. */
  press() {
    if (!this.visible) return false;
    return this._input.dispatch('cancel');
  }

  /** Move and resize (a new layout). */
  setRect(rect) {
    this._rect = { ...rect };
    this.setPosition(rect.x, rect.y);
    this._window.resize(rect.width, rect.height);
    this._hit.setSize(rect.width, rect.height);
    this._wash.destroy();
    this._wash = hoverWash(this.scene, { x: 0, y: 0, width: rect.width, height: rect.height }).setVisible(this.lit);
    this.addAt(this._wash, this.getIndex(this._hit));
    this._place();
    return this;
  }

  setTheme(theme) {
    this._theme = theme;
    this._window.setTheme(theme);
    this._styleText();
    this._place();
    return this;
  }

  setVisible(visible) {
    if (!visible) this._hover = this._focus = false;
    super.setVisible(visible);
    if (this._text) this._styleText();
    return this;
  }

  /** Whether it is lit up: under the mouse, or picked with the keys or a pad. */
  get lit() { return this._hover || this._focus; }

  /** Light it up as the one the keys or a pad are on; the screen that has the input decides when. */
  setFocus(on) {
    this._focus = on && this.visible;
    this._styleText();
    return this;
  }

  _setHover(on) {
    this._hover = on && this.visible;
    this._styleText();
  }

  _styleText() {
    this._wash?.setVisible(this.lit); // the light theme's selected ink is its plain one
    setTextStyle(this._text, this._theme, this.lit ? 'windowSelected' : 'window');
  }

  /** Centre the label in the box. */
  _place() {
    const ink = capsInk(this.scene, this._theme, 'window', this._textSize);
    this._text.setPosition(Math.round(this._rect.width / 2), Math.round(capsCentreY(ink, this._rect.height, 2)));
  }
}
