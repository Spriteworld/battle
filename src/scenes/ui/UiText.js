import { TEXT_RESOLUTION } from './screen.js';

/**
 * Themed text for the battle UI. Text is rendered at `TEXT_RESOLUTION`× its logical size and scaled back
 * down, so the pixel font stays crisp under the camera zoom. Sizes and positions are logical pixels.
 */

/**
 * Phaser text style for a theme's text style.
 *
 * @param {import('./themes.js').Theme} theme
 * @param {string} [styleName='window'] key of `theme.text`
 * @param {{size?: number, wrap?: number, align?: string}} [opts] nominal size (drawn at `theme.font.scale` × it);
 *   wrap width in logical px
 * @returns {object}
 */
export function textStyle(theme, styleName = 'window', { size, wrap, align } = {}) {
  const R = TEXT_RESOLUTION;
  const ts = theme.text[styleName] || theme.text.window;
  const { family, size: base, lineHeight: basePitch, scale = 1, lineBox = 1.2 } = theme.font;
  const nominal = size ?? base;
  const px = nominal * scale;
  const pitch = basePitch * (nominal / base);
  return {
    fontFamily: family,
    fontSize: `${px * R}px`,
    color: ts.color,
    lineSpacing: Math.round((pitch - px * lineBox) * R),
    padding: { right: R, bottom: R },
    ...(align ? { align } : {}),
    ...(wrap ? { wordWrap: { width: wrap * R, useAdvancedWrap: true } } : {}),
  };
}

/**
 * Add themed text to a scene (or build it for a container with `add: false`).
 *
 * @param {Phaser.Scene} scene
 * @param {number} x
 * @param {number} y
 * @param {string} str
 * @param {import('./themes.js').Theme} theme
 * @param {string} [styleName='window']
 * @param {{size?: number, wrap?: number, align?: string, add?: boolean}} [opts]
 * @returns {Phaser.GameObjects.Text}
 */
export function addText(scene, x, y, str, theme, styleName = 'window', opts = {}) {
  const text = opts.add === false
    ? scene.make.text({ x, y, text: str, style: textStyle(theme, styleName, opts) }, false)
    : scene.add.text(x, y, str, textStyle(theme, styleName, opts));
  text.setScale(1 / TEXT_RESOLUTION);
  applyShadow(text, theme, styleName, opts.size);
  text.setData('uiStyle', { styleName, opts });
  return text;
}

/**
 * Restyle existing text: another style name and/or another theme.
 *
 * @param {Phaser.GameObjects.Text} text
 * @param {import('./themes.js').Theme} theme
 * @param {string} [styleName] keeps the current one when omitted
 */
export function setTextStyle(text, theme, styleName) {
  const prev = text.getData('uiStyle') || { styleName: 'window', opts: {} };
  const name = styleName ?? prev.styleName;
  text.setStyle(textStyle(theme, name, prev.opts));
  applyShadow(text, theme, name, prev.opts?.size);
  text.setData('uiStyle', { styleName: name, opts: prev.opts });
  return text;
}

/**
 * The text shadow's offset in rendered pixels (`TEXT_RESOLUTION` per logical pixel): one font pixel of a pixel font
 * (`theme.font.pixelsPerEm`), so small text gets a thin shadow on its own pixel grid; one logical pixel otherwise.
 *
 * @param {import('./themes.js').Theme} theme
 * @param {number} [size] nominal size (the theme's `font.size` by default)
 * @returns {number}
 */
export function shadowOffset(theme, size) {
  const R = TEXT_RESOLUTION;
  const { size: base, scale = 1, pixelsPerEm } = theme.font;
  if (!pixelsPerEm) return R;
  return Math.max(1, Math.round((R * (size ?? base) * scale) / pixelsPerEm));
}

function applyShadow(text, theme, styleName, size) {
  const ts = theme.text[styleName] || theme.text.window;
  const d = shadowOffset(theme, size);
  if (ts.shadow) text.setShadow(d, d, ts.shadow, 0, false, true);
  else text.setShadow(0, 0, 'transparent', 0, false, false);
}

/**
 * Where a text's drawn pixels start and end vertically (its shadow included), in logical px from its top. Reads the
 * text's own canvas, so it works for any font, glyphs from a fallback font included. Null when that canvas can't be
 * read (a test canvas) or nothing is drawn.
 *
 * @param {Phaser.GameObjects.Text} text
 * @returns {{top: number, bottom: number}|null}
 */
export function inkBounds(text) {
  try {
    const { canvas, context } = text;
    const { width, height } = canvas;
    if (!width || !height) return null;
    const data = context.getImageData(0, 0, width, height)?.data;
    if (!data?.length) return null;
    let top = -1;
    let bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (data[(y * width + x) * 4 + 3] > 0) {
          if (top < 0) top = y;
          bottom = y + 1;
          break;
        }
      }
    }
    return top < 0 ? null : { top: top * text.scaleY, bottom: bottom * text.scaleY };
  } catch {
    return null;
  }
}

/**
 * Width of a text's glyphs, their shadow included, in logical px: its display width less the room `textStyle` pads
 * on its right for the shadow. Size a box to a label with this so it doesn't get that room twice.
 *
 * @param {Phaser.GameObjects.Text} text
 * @returns {number}
 */
export function inkWidth(text) {
  return Math.max(0, text.displayWidth - (text.padding?.right ?? 0) * text.scaleX);
}

/** Capitals' ink by font, size and shadow (see capsInk). */
const CAPS_INK = new Map();

/** Whether a web font is there: until then text is drawn, and measured, in a fallback. */
function fontLoaded(family) {
  const fonts = typeof document !== 'undefined' ? document.fonts : null;
  return !fonts?.check || fonts.check(`10px "${family}"`);
}

/**
 * Where capitals start and end vertically (their shadow included) in text of a theme's style, in logical px from the
 * text's top. Measured once per font, size and shadow, once the font has loaded. Null when it can't be measured (a test canvas).
 *
 * @param {Phaser.Scene} scene
 * @param {import('./themes.js').Theme} theme
 * @param {string} styleName key of `theme.text`
 * @param {number} [size] nominal size
 * @returns {{top: number, bottom: number}|null}
 */
export function capsInk(scene, theme, styleName, size) {
  const ts = theme.text[styleName] || theme.text.window;
  const { family, scale = 1 } = theme.font;
  const key = `${family}|${scale}|${size ?? ''}|${ts.shadow ? shadowOffset(theme, size) : 0}`;
  if (CAPS_INK.has(key)) return CAPS_INK.get(key);
  const probe = addText(scene, 0, 0, 'HE', theme, styleName, { size, add: false });
  const ink = inkBounds(probe);
  probe.destroy();
  if (ink && fontLoaded(family)) CAPS_INK.set(key, ink);
  return ink;
}

/**
 * The y (relative to a box's top) to put text at so its capitals sit centred in the box.
 *
 * @param {{top: number, bottom: number}|null} ink from `capsInk`
 * @param {number} height the box's height
 * @param {number} fallback the y when the ink couldn't be measured
 * @returns {number}
 */
export function capsCentreY(ink, height, fallback) {
  return ink ? (height - (ink.bottom - ink.top)) / 2 - ink.top : fallback;
}

/**
 * Put a text so its glyphs sit centred on the horizontal line `centreY` (the same coordinates as the text's y), the
 * line an icon or a bar on the same row is centred on. Words centre their capitals (`capsInk`, the same for every
 * word of a style and size, so a row's texts line up); `own: true` centres the text's own ink instead, for a lone
 * symbol (★, ▲) whose glyph comes from another font (♂ / ♀ are in Gen3, drawn at capital height, so they centre as
 * words do). When nothing can be measured (a test canvas) the text's
 * middle goes on the line. Its origin's y is set (x is kept), so set the y origin before, not after; a later
 * `setText` of a one-line text of the same style keeps it on the line.
 *
 * @param {Phaser.GameObjects.Text} text
 * @param {number} centreY
 * @param {{scene: Phaser.Scene, theme: import('./themes.js').Theme, style?: string, size?: number, own?: boolean}} opts
 *   style and size: as the text was made with (`addText`)
 * @returns {Phaser.GameObjects.Text}
 */
export function centreTextOn(text, centreY, { scene, theme, style = 'window', size, own = false }) {
  const ink = own ? inkBounds(text) : capsInk(scene, theme, style, size);
  const mid = ink ? (ink.top + ink.bottom) / 2 : (text.displayHeight || size || 0) / 2;
  const top = centreY - mid;
  // A pixel-art game (roundPixels) floors a text's x / y to a whole logical pixel, up to one off the line; the
  // fraction goes in the origin instead, which isn't rounded (the text is drawn at TEXT_RESOLUTION, finer than that).
  const whole = Math.floor(top);
  // A one-line text is as tall whatever it says: an empty one (a badge, a level not set yet) is measured as 'HE'.
  const shown = text.text;
  if (!shown) text.setText('HE');
  const h = text.displayHeight;
  if (!shown) text.setText('');
  text.y = h > 0 ? whole : top;
  if (h > 0) text.setOrigin(text.originX, -(top - whole) / h);
  return text;
}

/**
 * The y to put a text at so a block of `lines` lines of it is centred on `centreY`, from the first line's capitals'
 * top to the last line's bottom: a message box keeps its text there however many lines a message takes.
 *
 * @param {Phaser.GameObjects.Text} text its content is left as it was
 * @param {number} centreY
 * @param {number} lines
 * @param {{scene: Phaser.Scene, theme: import('./themes.js').Theme, style?: string, size?: number}} opts
 * @returns {number} a whole logical pixel
 */
export function centreLinesY(text, centreY, lines, { scene, theme, style = 'window', size }) {
  const shown = text.text;
  text.setText('HE');
  const one = text.displayHeight;
  text.setText('HE\nHE');
  const line = text.displayHeight - one;
  text.setText(shown);
  const ink = capsInk(scene, theme, style, size) ?? { top: 0, bottom: one };
  return Math.round(centreY - (ink.top + ink.bottom + line * (lines - 1)) / 2);
}
