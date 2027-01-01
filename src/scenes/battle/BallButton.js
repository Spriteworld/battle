import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { tapZone } from '../ui/tapZone.js';
import { addText, setTextStyle, centreTextOn } from '../ui/UiText.js';
import { itemIcon } from '../ui/itemIcon.js';
import { buttonName, followDevice } from '../input/buttonLabels.js';

/** Height of the "R" line over the ball. */
const LABEL = 12;
/** Width of an arrow at either side of the ball. */
const ARROW = 10;
/** The ball's size next to its bag icon. */
const BALL_SCALE = 0.625;

/**
 * The quick ball button beside the command menu in a wild battle (pokeemerald-expansion's last used ball window): the
 * ball it throws under an R. Holding R and pressing ◄ ► changes the ball, letting go throws it and Cancel puts it away.
 * A click or tap on the ball throws it, one on ◄ or ► changes it. An on-screen R has no letting go: after it, Confirm
 * throws.
 *
 * The caller shows it while the command menu waits, and calls `hold()` when that menu is sent `tabRight`.
 */
export default class BallButton extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect logical px
   * @param {{theme: object, input: import('../input/InputController.js').default, onThrow: (item: string) => void,
   *   onChange?: (ball: {item: string, count: number}|null) => void}} opts `onChange`: another ball is picked, or null
   *   when it is put away without a throw
   */
  constructor(scene, rect, { theme, input, onThrow, onChange = () => {} }) {
    super(scene, rect.x, rect.y);
    this._rect = rect;
    this._theme = theme;
    this._input = input;
    this._onThrow = onThrow;
    this._onChange = onChange;
    this._balls = [];
    this._index = 0;
    this._letGo = null;
    this._build();
    this.setDepth(112).setVisible(false);
    scene.add.existing(this);
  }

  /** The ball it throws. */
  get ball() { return this._balls[this._index] ?? null; }

  /** Whether R is held. */
  get held() { return !!this._letGo; }

  /**
   * Show it with the balls there are to throw.
   * @param {{item: string, count: number}[]} balls bag entries; none hides it
   * @param {string|null} [item] the ball to start on; the first when it isn't there
   */
  show(balls, item = null) {
    this._balls = balls;
    this._index = Math.max(0, balls.findIndex(b => b.item === item));
    this._render();
    return this.setVisible(balls.length > 0);
  }

  hide() {
    this._release();
    return this.setVisible(false);
  }

  /** R goes down: until it is let go, ◄ ► change the ball. */
  hold() {
    if (!this.visible || this.held) return;
    const cancel = () => { this._release(); this._onChange(null); };
    const offInput = this._input.push((action) => {
      if (action === 'left') this._step(-1);
      else if (action === 'right') this._step(1);
      else if (action === 'confirm') this._throw();
      else if (action === 'cancel') cancel();
    });
    const offRelease = this._input.onRelease((action) => { if (action === 'tabRight') this._throw(); });
    const bus = this.scene.game?.events;
    bus?.on?.('blur', cancel); // the key coming up is not heard from another window
    this._letGo = () => { offInput(); offRelease(); bus?.off?.('blur', cancel); };
    this._render();
    this._onChange(this.ball);
  }

  /** Move to a new layout. */
  setRect(rect) {
    this._rect = rect;
    this.setPosition(rect.x, rect.y);
    return this;
  }

  setTheme(theme) {
    this._theme = theme;
    this._window.setTheme(theme);
    this._render();
    return this;
  }

  _build() {
    const { scene, _theme: theme, _rect: { width, height } } = this;
    this._window = new Window(scene, 0, 0, width, height, { theme, role: 'menu', add: false });
    this._icon = new Phaser.GameObjects.Image(scene, width / 2, LABEL + (height - LABEL) / 2, '__DEFAULT').setScale(BALL_SCALE);
    const text = label => addText(scene, 0, 0, label, theme, 'window', { size: 8, add: false }).setOrigin(0.5, 0);
    this._label = followDevice(text(buttonName('tabRight')), () => buttonName('tabRight'));
    this._arrows = [text('◄'), text('►')];
    const zone = (x, w, fn) => tapZone(scene, { x, y: 0, width: w, height }, fn, () => this.visible && this._input.enabled);
    this._zones = [zone(0, ARROW + 2, () => this._step(-1)), zone(width - ARROW - 2, ARROW + 2, () => this._step(1))];
    this.add([this._window, this._icon, this._label, ...this._arrows,
      zone(ARROW + 2, width - (ARROW + 2) * 2, () => this._throw()), ...this._zones]);
  }

  _render() {
    const { width, height } = this._rect;
    const middle = LABEL + (height - LABEL) / 2;
    if (this.ball) this._icon.setTexture(itemIcon(this.ball.item).key);
    setTextStyle(this._label, this._theme, this.held ? 'windowSelected' : 'window');
    const kit = { scene: this.scene, theme: this._theme, size: 8 };
    this._label.setX(width / 2);
    centreTextOn(this._label, 9, kit);
    this._arrows.forEach((arrow, i) => {
      setTextStyle(arrow, this._theme, this.held ? 'windowSelected' : 'window');
      arrow.setX(i ? width - ARROW / 2 - 1 : ARROW / 2 + 1).setVisible(this._balls.length > 1);
      centreTextOn(arrow, middle, { ...kit, own: true });
    });
    for (const z of this._zones) z.setVisible(this._balls.length > 1);
  }

  _step(d) {
    if (this._balls.length < 2) return;
    this._index = (this._index + d + this._balls.length) % this._balls.length;
    this._render();
    this._onChange(this.ball);
  }

  _throw() {
    this._release();
    if (this.ball) this._onThrow(this.ball.item);
  }

  _release() {
    this._letGo?.();
    this._letGo = null;
    this._render();
  }

  destroy(fromScene) {
    this._letGo?.();
    this._letGo = null;
    super.destroy(fromScene);
  }
}
