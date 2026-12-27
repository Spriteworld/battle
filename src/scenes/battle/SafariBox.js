import Window from '../ui/Window.js';
import { addText, setTextStyle } from '../ui/UiText.js';

/** The gap between the box's two lines. */
const LINE = 14;

/**
 * The box a Safari Zone battle shows in the place of the player's Pokémon's: "SAFARI BALLS" over "Left: 30"
 * (pokefirered's Safari healthbox).
 */
export default class SafariBox extends Window {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./layout.js').InfoSpot} spot the player's info box spot
   * @param {{theme: object, balls: number}} opts
   */
  constructor(scene, spot, { theme, balls }) {
    super(scene, spot.x, spot.y, spot.width, spot.height, { theme, role: 'info' });
    this._balls = null;
    this._title = addText(scene, 0, 0, 'SAFARI BALLS', theme, 'info', { size: 10, add: false });
    this._left = addText(scene, 0, 0, '', theme, 'info', { size: 10, add: false }).setOrigin(1, 0);
    this.add([this._title, this._left]);
    this.setDepth(50);
    this._fit();
    this.setBalls(balls);
  }

  /** The balls it shows. */
  get balls() { return this._balls; }

  setBalls(balls) {
    if (balls === this._balls) return this;
    this._balls = balls;
    this._left.setText(`Left: ${balls}`);
    return this;
  }

  /** Jump to a new spot (another FOV). */
  place(spot) {
    this.setPosition(spot.x, spot.y);
    return this;
  }

  setTheme(theme) {
    super.setTheme(theme);
    setTextStyle(this._title, theme, 'info');
    setTextStyle(this._left, theme, 'info');
    this._fit();
    return this;
  }

  _fit() {
    const { x, y, width } = this.inner;
    this._title.setPosition(x + 2, y + 2);
    this._left.setPosition(x + width - 2, y + 2 + LINE);
  }
}
