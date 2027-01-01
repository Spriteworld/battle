import Phaser from 'phaser';
import { windowStyle, windowPadding } from './themes.js';
import { tiledTexture } from './tiledTexture.js';

/**
 * A bordered UI window: the building block of every battle menu and box. Its look comes from the theme
 * (`theme.windows[role]`): a nine-slice of a skin texture (character's window skins plug in) or a frame
 * drawn with Graphics. `setTheme` re-skins it in place, so a theme switch needs no rebuild.
 *
 * ```js
 * const win = new Window(scene, 8, 130, 200, 44, { theme, role: 'message' });
 * win.add(addText(scene, win.inner.x, win.inner.y, 'Hello', theme, 'message'));
 * ```
 *
 * Children are positioned in the window's own space (0,0 = its top-left corner); `inner` is the content box.
 */
export default class Window extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {number} x
   * @param {number} y
   * @param {number} width
   * @param {number} height
   * @param {{theme: import('./themes.js').Theme, role?: string, add?: boolean}} opts `add: false` leaves it
   *   off the display list (to put it in another container)
   */
  constructor(scene, x, y, width, height, { theme, role = 'default', add = true } = {}) {
    super(scene, x, y);
    this._theme = theme;
    this._role = role;
    this._w = Math.max(1, Math.round(width));
    this._h = Math.max(1, Math.round(height));
    this._bg = null;
    this.setSize(this._w, this._h);
    this.redraw();
    if (add) scene.add.existing(this);
  }

  /** @returns {import('./themes.js').Theme} */
  get theme() { return this._theme; }

  /** The resolved window style for this window's role. */
  get style() { return windowStyle(this._theme, this._role); }

  /** Content box in the window's own space. */
  get inner() {
    const pad = windowPadding(this.style);
    return { x: pad.x, y: pad.y, width: this._w - pad.x - (pad.right ?? pad.x), height: this._h - pad.y * 2 };
  }

  get windowWidth() { return this._w; }
  get windowHeight() { return this._h; }

  /** Re-skin with another theme. */
  setTheme(theme) {
    this._theme = theme;
    this.redraw();
    return this;
  }

  /** Take another role's look (a card that is picked). */
  setRole(role) {
    if (role === this._role) return this;
    this._role = role;
    this.redraw();
    return this;
  }

  /** Change the window's size and redraw its frame. */
  resize(width, height) {
    this._w = Math.max(1, Math.round(width));
    this._h = Math.max(1, Math.round(height));
    this.setSize(this._w, this._h);
    this.redraw();
    return this;
  }

  /** Rebuild the background from the current theme and size. */
  redraw() {
    if (this._bg) {
      this.remove(this._bg, true);
      this._bg = null;
    }
    let style = this.style;
    if (style.kind === 'skin' && !this.scene.textures.exists(style.key)) style = style.fallback || this._theme.windows.default;
    this._bg = style.kind === 'skin' ? this._skin(style) : this._frame(style);
    this.addAt(this._bg, 0);
    return this;
  }

  // ─── Private ──────────────────────────────────────────────────────────────

  _skin(style) {
    const s = style.scale ?? 1;
    const m = style.margin ?? { x: 0, y: 0 };
    const w = Math.max(this._w / s + m.x * 2, style.leftWidth + style.rightWidth);
    const h = Math.max(this._h / s + m.y * 2, style.topHeight + style.bottomHeight);
    const tint = picture => (style.tint === undefined ? picture : picture.setTint(style.tint));
    const tiled = style.tiled ? tiledTexture(this.scene, style, w, h) : null;
    if (tiled) return tint(new Phaser.GameObjects.Image(this.scene, -m.x * s, -m.y * s, tiled).setOrigin(0, 0).setScale(s));
    const slice = new Phaser.GameObjects.NineSlice(this.scene, -m.x * s, -m.y * s, style.key, undefined, w, h,
      style.leftWidth, style.rightWidth, style.topHeight, style.bottomHeight);
    return tint(slice.setOrigin(0, 0).setScale(s));
  }

  _frame(style) {
    const g = new Phaser.GameObjects.Graphics(this.scene);
    drawFrame(g, 0, 0, this._w, this._h, style);
    return g;
  }
}

/**
 * Draw a frame style onto a Graphics: each border as a filled (rounded) rect inset by the ones outside it,
 * then the fill. Exported for boxes that draw several frames on one Graphics.
 *
 * @param {Phaser.GameObjects.Graphics} g
 * @param {number} x
 * @param {number} y
 * @param {number} w
 * @param {number} h
 * @param {import('./themes.js').FrameStyle} style
 */
export function drawFrame(g, x, y, w, h, style) {
  let inset = 0;
  const radius = style.radius || 0;
  const rect = (i, color, alpha) => {
    const r = Math.max(0, radius - i);
    const rw = w - i * 2;
    const rh = h - i * 2;
    if (rw <= 0 || rh <= 0) return;
    g.fillStyle(color, alpha);
    if (r > 0) g.fillRoundedRect(x + i, y + i, rw, rh, r);
    else g.fillRect(x + i, y + i, rw, rh);
  };
  for (const border of style.borders || []) {
    rect(inset, border.color, 1);
    inset += border.width;
  }
  rect(inset, style.fill, style.fillAlpha ?? 1);
}
