import Phaser from 'phaser';
import Window from './Window.js';
import { addText, setTextStyle, centreLinesY } from './UiText.js';
import { TEXT_RESOLUTION } from './screen.js';

/** Lines the box holds. */
const LINES = 2;

/**
 * The battle message box: a themed window across the bottom row that types text out a character at a time
 * (PokeRogue: 20 ms a character, two lines) and shows a bouncing arrow when it waits for the player.
 *
 * ```js
 * await box.show('Wild POOCHYENA appeared!');           // types, then waits for confirm (or the auto delay)
 * await box.show('What will TREECKO do?', { wait: false }); // types and returns; text stays up
 * ```
 */
export default class MessageBox extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect
   * @param {object} opts
   * @param {import('./themes.js').Theme} opts.theme
   * @param {import('../input/InputController.js').default} opts.input
   * @param {number} [opts.charDelay=20] ms per character (0 shows the whole line at once)
   * @param {number|null} [opts.autoAdvance=null] ms to wait before moving on by itself; null waits for confirm
   * @param {((text: string) => string)|null} [opts.format=null] applied to every message before it is shown (the
   *   game's placeholders, e.g. `{rival}`; launch data `formatText`)
   */
  constructor(scene, rect, { theme, input, charDelay = 20, autoAdvance = null, format = null }) {
    super(scene, rect.x, rect.y);
    this._format = typeof format === 'function' ? format : null;
    this._rect = rect;
    this._theme = theme;
    this._input = input;
    this.charDelay = charDelay;
    this.autoAdvance = autoAdvance;
    this._window = new Window(scene, 0, 0, rect.width, rect.height, { theme, role: 'message', add: false });
    this.add(this._window);
    const inner = this._window.inner;
    this._wrap = inner.width;
    this._text = addText(scene, inner.x, inner.y, '', theme, 'message', { wrap: this._wrap, add: false });
    this.add(this._text);
    this._centreText();
    this._arrow = addText(scene, inner.x + inner.width - 6, rect.height - inner.y - 10, '▼', theme, 'message',
      { size: 10, add: false });
    this._arrow.setVisible(false);
    this.add(this._arrow);
    this._arrowTween = null;
    this._timer = null;
    this.setDepth(100);
    scene.add.existing(this);
  }

  /** The full text being shown. */
  get text() {
    return this._full ?? '';
  }

  /** The text's box in the message window's space. */
  get inner() {
    return this._window.inner;
  }

  /** Narrow the text area (the command menu covers the right of the box). */
  setWrapWidth(width) {
    this._wrap = width ?? this._window.inner.width;
    this._text.setWordWrapWidth(this._wrap * TEXT_RESOLUTION, true);
    return this;
  }

  /**
   * Move and resize the box (a new layout, e.g. another FOV). The text stays; the wrap goes back to the full width,
   * so a caller that narrowed it sets it again.
   */
  setRect(rect) {
    this._rect = rect;
    this.setPosition(rect.x, rect.y);
    this._window.resize(rect.width, rect.height);
    const inner = this._window.inner;
    this._text.x = inner.x;
    this._centreText();
    this._arrow.x = inner.x + inner.width - 6;
    this.setWrapWidth(null);
    if (this._arrow.visible) this._showArrow(true);
    return this;
  }

  setTheme(theme) {
    this._theme = theme;
    this._window.setTheme(theme);
    setTextStyle(this._text, theme);
    this._centreText();
    setTextStyle(this._arrow, theme);
    return this;
  }

  /** Centre the box's two lines of text in its height (a one-line message stays on the first). */
  _centreText() {
    this._text.y = centreLinesY(this._text, this._rect.height / 2, LINES, { scene: this.scene, theme: this._theme, style: 'message' });
  }

  /** `text` through the `format` option (strings only; a format that throws leaves the text as it was). */
  _formatted(text) {
    if (!this._format || typeof text !== 'string') return text;
    try {
      const out = this._format(text);
      return typeof out === 'string' ? out : text;
    } catch {
      return text;
    }
  }

  /** Show text at once and take no input (a prompt beside a menu, which has the input). */
  prompt(text) {
    text = this._formatted(text);
    this._stopTyping();
    this._full = text;
    this._text.setText(text);
    this._showArrow(false);
    return this;
  }

  /** Empty the box. */
  clear() {
    this._stopTyping();
    this._full = '';
    this._text.setText('');
    this._showArrow(false);
    return this;
  }

  /**
   * Type a message out.
   *
   * @param {string} text
   * @param {{wait?: boolean, autoAdvance?: number|null}} [opts] `wait: false` resolves once typed; otherwise it
   *   resolves on confirm (or after `autoAdvance` ms). A click anywhere counts as confirm while it has the input
   * @returns {Promise<void>}
   */
  show(text, { wait = true, autoAdvance = this.autoAdvance } = {}) {
    text = this._formatted(text);
    this._stopTyping();
    this._full = text;
    this._text.setText('');
    this._showArrow(false);
    return new Promise((resolve) => {
      let shown = 0;
      let typing = true;
      let remove = null;
      let handler = null;
      // A click (anywhere) does what confirm does while the message has the input.
      const onPointer = () => { if (this._input.isActive(handler)) handler('confirm'); };
      const finish = () => {
        remove?.();
        this.scene.input?.off?.('pointerdown', onPointer);
        this._showArrow(false);
        resolve();
      };
      const typed = () => {
        typing = false;
        this._stopTyping();
        this._text.setText(text);
        if (!wait) {
          finish();
          return;
        }
        this._showArrow(true);
        if (autoAdvance != null) this._timer = this.scene.time.delayedCall(autoAdvance, finish);
      };
      handler = (action) => {
        if (action !== 'confirm' && action !== 'cancel') return;
        if (typing) typed();
        else if (wait) {
          this._stopTyping();
          finish();
        }
      };
      remove = this._input.push(handler);
      this.scene.input?.on?.('pointerdown', onPointer);
      if (!this.charDelay || !text) {
        typed();
        return;
      }
      this._timer = this.scene.time.addEvent({
        delay: this.charDelay,
        loop: true,
        callback: () => {
          shown += 1;
          this._text.setText(text.slice(0, shown));
          if (shown >= text.length) typed();
        },
      });
    });
  }

  _stopTyping() {
    this._timer?.remove(false);
    this._timer = null;
  }

  _showArrow(on) {
    this._arrow.setVisible(on);
    this._arrowTween?.stop();
    this._arrowTween = null;
    if (on) {
      const y = this._rect.height - this._window.inner.y - 10;
      this._arrow.y = y;
      this._arrowTween = this.scene.tweens.add({ targets: this._arrow, y: y + 1, duration: 300, yoyo: true, repeat: -1 });
    }
  }

  destroy(fromScene) {
    this._stopTyping();
    this._arrowTween?.stop();
    super.destroy(fromScene);
  }
}
