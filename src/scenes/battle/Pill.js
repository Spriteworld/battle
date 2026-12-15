import Phaser from 'phaser';
import { addText, setTextStyle, inkWidth, capsInk, capsCentreY } from '../ui/UiText.js';
import { PILL } from './layout.js';
import { pillFill, pillTextOn } from './indicators.js';

/**
 * A small rounded label: a stat stage or volatile beside an info box, a side condition in a side's HUD row, the
 * weather, a Terastallized battler's TERA. Its fill is the descriptor's `color` when it has one (the Tera type's),
 * else its tone's (`theme.indicators.pill` / `.screen`); its text is `text.pill` (dark on a light fill). With a tooltip, hovering it shows the descriptor's `tooltip`.
 *
 * ```js
 * const pill = new Pill(scene, { theme, tooltip }).set({ label: 'ATK+2', tone: 'up', tooltip: 'Attack +2 stages' });
 * container.add(pill.setPosition(x, y));
 * ```
 */
export default class Pill extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{theme: object, tooltip?: import('../ui/Tooltip.js').default|null}} opts
   */
  constructor(scene, { theme, tooltip = null }) {
    super(scene, 0, 0);
    this._theme = theme;
    this._desc = null;
    this._bg = new Phaser.GameObjects.Graphics(scene);
    this._text = addText(scene, PILL.padX, 0, '', theme, 'pill', { size: PILL.textSize, add: false });
    this._placeText();
    this._hit = new Phaser.GameObjects.Zone(scene, 0, 0, 1, PILL.height).setOrigin(0, 0);
    this.add([this._bg, this._text, this._hit]);
    this._tooltip = tooltip;
    tooltip?.bind(this._hit, () => this._desc?.tooltip ?? null);
  }

  /** Width (logical px): the label's glyphs and the padding either side. */
  get pillWidth() { return Math.round(inkWidth(this._text)) + PILL.padX * 2; }

  /** The descriptor shown (`{label, tone, tooltip}`). */
  get desc() { return this._desc; }

  /**
   * Show a descriptor.
   *
   * @param {{label: string, tone: string, tooltip?: string|null, color?: number}} desc
   */
  set(desc) {
    this._desc = desc;
    this._text.setText(desc.label);
    this._draw();
    return this;
  }

  setTheme(theme) {
    this._theme = theme;
    setTextStyle(this._text, theme, 'pill');
    this._placeText();
    this._draw();
    return this;
  }

  /** Centre the label's capitals in the pill's height. */
  _placeText() {
    this._text.y = capsCentreY(capsInk(this.scene, this._theme, 'pill', PILL.textSize), PILL.height, -1);
  }

  _draw() {
    if (!this._desc) return;
    const fill = pillFill(this._theme, this._desc.tone, this._desc.color);
    const w = this.pillWidth;
    this._bg.clear().fillStyle(fill, this._theme.indicators.pillAlpha ?? 1).fillRoundedRect(0, 0, w, PILL.height, 2);
    const dark = pillTextOn(fill);
    if (dark) {
      this._text.setColor(dark);
      this._text.setShadow(0, 0, 'transparent', 0, false, false);
    } else {
      setTextStyle(this._text, this._theme, 'pill');
    }
    this._hit.setSize(w, PILL.height);
  }
}
