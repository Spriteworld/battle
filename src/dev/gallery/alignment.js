import Phaser from 'phaser';
import Window from '../../scenes/ui/Window.js';
import { capsInk, inkBounds } from '../../scenes/ui/UiText.js';
import { inkCentre } from '../../scenes/ui/outlineTexture.js';

// ─── Row alignment ──────────────────────────────────────────────────────────
// The UI gallery's check that each row of a screen shares one centre line (docs/SharedPartyUI.md#rows): every text,
// small icon and bar a screen draws is measured where it lands on the canvas (Phaser's whole-pixel rounding
// included), grouped into rows by window and vertical overlap, and each row's centres must agree within
// `ALIGN_TOLERANCE` canvas pixels. A text's centre is its capitals' ink (`capsInk`: the same for every word of a
// style and size) or, for a lone symbol (♂, ★, ▲, -), its own ink; an icon's is its art's (`inkCentre`); a bar's is
// its rect's.

/** How far apart (canvas px) a row's centres may be. */
export const ALIGN_TOLERANCE = 1;

/** Images taller than this (logical px) are pictures (Pokémon icons and sprites), not row icons. */
const MAX_ICON = 16;

/** Filled rects this tall (logical px) are bars and badges; thinner are rules, taller are fills. */
const BAR_HEIGHT = { min: 2, max: 9 };

/**
 * @typedef {object} AlignItem
 * @property {string} label what it is (a text's string, an icon's texture key, `rect W×H`)
 * @property {string} region the window it sits in
 * @property {number} top ink top, canvas px
 * @property {number} bottom ink bottom, canvas px
 * @property {number} centre the centre line it is drawn on, canvas px
 */

/**
 * Group items into rows: per region, items whose vertical extents overlap share a row.
 *
 * @param {AlignItem[]} items
 * @returns {{region: string, top: number, bottom: number, items: AlignItem[], spread: number}[]}
 */
export function clusterRows(items) {
  const regions = new Map();
  for (const it of items) {
    if (!regions.has(it.region)) regions.set(it.region, []);
    regions.get(it.region).push(it);
  }
  const rows = [];
  for (const [region, list] of regions) {
    let row = null;
    for (const it of [...list].sort((a, b) => a.top - b.top || a.bottom - b.bottom)) {
      if (row && it.top < row.bottom - 1e-6) {
        row.items.push(it);
        row.bottom = Math.max(row.bottom, it.bottom);
      } else {
        row = { region, top: it.top, bottom: it.bottom, items: [it] };
        rows.push(row);
      }
    }
  }
  for (const row of rows) {
    const c = row.items.map(i => i.centre);
    row.spread = Math.max(...c) - Math.min(...c);
  }
  return rows;
}

/**
 * The rows of more than one item, and those whose centres spread wider than the tolerance.
 *
 * @param {AlignItem[]} items
 * @param {number} [tolerance] canvas px
 */
export function alignmentReport(items, tolerance = ALIGN_TOLERANCE) {
  const rows = clusterRows(items).filter(r => r.items.length > 1);
  return { rows, failures: rows.filter(r => r.spread > tolerance + 1e-6) };
}

// ─── Measuring a screen ─────────────────────────────────────────────────────

/**
 * Record the rects each Graphics fills (`g.__rects`, cleared with it), so bars can be measured. Patches the
 * prototype once; call it before the screens draw.
 */
export function recordGraphicsRects() {
  const G = Phaser.GameObjects.Graphics.prototype;
  if (G.__recording) return;
  G.__recording = true;
  for (const name of ['fillRect', 'fillRoundedRect']) {
    const draw = G[name];
    G[name] = function recordRect(x, y, width, height, ...rest) {
      (this.__rects ??= []).push({ x, y, width, height });
      return draw.call(this, x, y, width, height, ...rest);
    };
  }
  const clear = G.clear;
  G.clear = function clearRects() {
    this.__rects = [];
    return clear.call(this);
  };
}

/**
 * Measure every visible text, row icon and bar under `root`.
 *
 * @param {Phaser.GameObjects.Container} root
 * @param {object} theme the theme the screen is drawn in (for `capsInk`)
 * @param {{exclude?: Phaser.GameObjects.GameObject[]}} [opts] objects that sit off the rows on purpose
 * @returns {AlignItem[]}
 */
export function measureItems(root, theme, { exclude = [] } = {}) {
  const scene = root.scene;
  const cam = scene.cameras.main;
  const zoom = cam.zoom;
  const cx = x => (x - cam.worldView.x) * zoom;
  const cy = y => (y - cam.worldView.y) * zoom;
  // A quad's top-left goes to the nearest canvas pixel (TransformMatrix.setQuad with roundPixels).
  const snap = v => Math.floor(v + 0.5);
  const skip = new Set(exclude);
  const regions = [];
  const raw = [];

  const walk = (obj, px, py, name) => {
    if (!obj.visible || obj.alpha === 0 || skip.has(obj)) return;
    if (obj instanceof Window) {
      const x = cx(px + obj.x);
      const y = cy(py + obj.y);
      regions.push({ name: `${name} window @${Math.round(x / zoom)},${Math.round(y / zoom)}`, x, y,
        w: obj.windowWidth * zoom, h: obj.windowHeight * zoom });
    } else if (obj instanceof Phaser.GameObjects.Container) {
      const label = obj.constructor?.name || 'Container';
      for (const child of obj.list) walk(child, px + obj.x, py + obj.y, label);
    } else if (obj instanceof Phaser.GameObjects.Text) {
      const str = obj.text;
      const ui = obj.getData?.('uiStyle');
      // The open page's tab stands taller than the others on purpose.
      if (ui?.styleName === 'tabSelected') return;
      if (!str.trim() || !ui || str.includes('\n') || obj.getWrappedText?.(str)?.length > 1) return;
      const ink = /[A-Za-z0-9]/.test(str) ? capsInk(scene, theme, ui.styleName, ui.opts?.size) : inkBounds(obj);
      if (!ink) return;
      // Images and texts draw at whole logical pixels (MultiPipeline floors x and y); the origin isn't floored.
      const top = snap(cy(py + Math.floor(obj.y) - obj.originY * obj.displayHeight));
      const left = cx(px + Math.floor(obj.x) - obj.originX * obj.displayWidth);
      raw.push({ label: JSON.stringify(str), x: left + (obj.displayWidth * zoom) / 2, top: top + ink.top * zoom,
        bottom: top + ink.bottom * zoom, centre: top + ((ink.top + ink.bottom) / 2) * zoom });
    } else if (obj instanceof Phaser.GameObjects.Image) {
      const key = obj.texture?.key;
      if (!key || key.startsWith('__') || obj.displayHeight > MAX_ICON) return;
      const top = snap(cy(py + Math.floor(obj.y) - obj.originY * obj.displayHeight));
      const left = cx(px + Math.floor(obj.x) - obj.originX * obj.displayWidth);
      const h = obj.displayHeight * zoom;
      raw.push({ label: key, x: left + (obj.displayWidth * zoom) / 2, top, bottom: top + h,
        centre: top + inkCentre(scene, key).y * h });
    } else if (obj instanceof Phaser.GameObjects.Graphics) {
      for (const r of obj.__rects ?? []) {
        if (r.height < BAR_HEIGHT.min || r.height > BAR_HEIGHT.max || r.width < r.height) continue;
        const top = cy(py + obj.y + r.y);
        const h = r.height * zoom;
        raw.push({ label: `rect ${r.width}×${r.height}`, x: cx(px + obj.x + r.x + r.width / 2), top, bottom: top + h,
          centre: top + h / 2 });
      }
    }
  };
  walk(root, 0, 0, 'root');

  const inside = (r, it) => it.x >= r.x && it.x <= r.x + r.w && it.centre >= r.y && it.centre <= r.y + r.h;
  return raw.map(({ x, ...it }) => {
    const homes = regions.filter(r => inside(r, { x, centre: it.centre }));
    const home = homes.sort((a, b) => a.w * a.h - b.w * b.h)[0];
    return { ...it, region: home?.name ?? 'screen' };
  });
}
