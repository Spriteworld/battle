import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { addText, setTextStyle } from '../ui/UiText.js';
import { abilityBarText } from './labels.js';

/** How long the bar stays out after it slides in (ms at speed 1); a new `show` restarts it. */
const HOLD_MS = 1800;
const SLIDE_MS = 150;

/**
 * PokeRogue's ability bar: when an ability goes off (`ability:show`), a small window slides in from its side's
 * screen edge with `ZUBAT's` over `INTIMIDATE`, stays a moment while the battle text goes on, and slides back
 * out. A PokeRogue passive is tagged `PASSIVE` in the theme's selected text colour. One bar per side; the spots
 * come from `layout.abilityBars`.
 */
export default class AbilityBar extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number, side: number}} spot
   * @param {{theme: object, speed?: number}} opts
   */
  constructor(scene, spot, { theme, speed = 1 }) {
    super(scene, spot.x, spot.y);
    this.speed = speed;
    this._spot = spot;
    this._window = new Window(scene, 0, 0, spot.width, spot.height, { theme, role: 'info', add: false });
    this.add(this._window);
    const inner = this._window.inner;
    this._owner = addText(scene, inner.x, inner.y - 1, '', theme, 'info', { size: 10, add: false });
    this._ability = addText(scene, inner.x, inner.y + 10, '', theme, 'info', { size: 11, add: false });
    this._tag = addText(scene, spot.width - inner.x, inner.y - 1, '', theme, 'windowSelected', { size: 8, add: false })
      .setOrigin(1, 0);
    this.add([this._owner, this._ability, this._tag]);
    this._timer = null;
    this._tween = null;
    this.setDepth(55).setVisible(false); // over the sprites and info boxes, under the message box and menus
    scene.add.existing(this);
  }

  /** Off-screen x, past this side's edge. */
  get _hiddenX() {
    return this._spot.side === 0 ? this._spot.x - this._spot.width - 4 : this._spot.x + this._spot.width + 4;
  }

  /**
   * Slide in with an ability (an `ability` step) and hide again after a while.
   * @param {{name: string, ability: string, passive?: boolean}} step
   * @returns {Promise<void>} resolves once it is in
   */
  show(step) {
    const text = abilityBarText(step);
    this._owner.setText(text.owner);
    this._ability.setText(text.ability);
    this._tag.setText(text.tag ?? '');
    this._timer?.remove();
    this._tween?.stop();
    if (!this.visible) this.setPosition(this._hiddenX, this._spot.y);
    this.setVisible(true);
    return new Promise((resolve) => {
      this._tween = this.scene.tweens.add({
        targets: this, x: this._spot.x, duration: SLIDE_MS / this.speed, ease: 'Sine.easeOut',
        onComplete: () => {
          this._timer = this.scene.time.delayedCall(HOLD_MS / this.speed, () => this.hide());
          resolve();
        },
        onStop: () => resolve(), // a new layout (place) or theme mid-slide: the step player must not wait forever
      });
    });
  }

  /** Slide out. */
  hide() {
    this._timer?.remove();
    this._timer = null;
    if (!this.visible) return;
    this._tween?.stop();
    this._tween = this.scene.tweens.add({
      targets: this, x: this._hiddenX, duration: SLIDE_MS / this.speed, ease: 'Sine.easeIn',
      onComplete: () => this.setVisible(false),
    });
  }

  /** Jump to another spot (a new layout, e.g. another FOV). */
  place(spot) {
    this._spot = spot;
    this._tween?.stop();
    this.setPosition(this.visible ? spot.x : this._hiddenX, spot.y);
    return this;
  }

  setTheme(theme) {
    this._window.setTheme(theme);
    for (const t of [this._owner, this._ability, this._tag]) setTextStyle(t, theme);
    return this;
  }
}
