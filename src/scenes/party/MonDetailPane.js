import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { outlinedTexture, placeIconOnInk } from '../ui/outlineTexture.js';
import { addText, setTextStyle, centreTextOn, inkWidth } from '../ui/UiText.js';
import { hpColor } from '../ui/themes.js';
import { genderMark, typeIconSpots, atLevelCap } from '../battle/infoBox.js';
import { drawHpBar } from '../battle/unitFrame.js';
import { typeIcon } from '../battle/assets.js';
import { ppColor } from '../battle/labels.js';
import { statRows, ivMax, natureName, NATURE_COLORS } from './monView.js';
import { LEVEL_SLOT_TEXT } from './partyLayout.js';
import { SHINY_STAR_COLOR } from './MonCard.js';

/** Lines the pane lays out (header, HP, six stats, a rule, four moves, ability / nature, item). */
const LINES = 15;

/**
 * The detail pane beside the party cards: the highlighted Pokémon's name, gender (★ when shiny), level and types; its HP; its
 * stats (value, the nature's ▲ / ▼, an IV bar and the IV); its moves with PP; ability, nature and held item.
 * An egg shows its name and how close it is to hatching. Rows a mon view leaves out (no stats, no IVs …) are skipped. Each row's texts, icons and bars are centred on the
 * row's middle (`centreTextOn`), and the level is left-aligned in a slot wide enough for Lv100. Text sizes follow the pane's height, so the same
 * pane reads at the battle's 216 px screen and in character's taller menu.
 */
export default class MonDetailPane extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect
   * @param {{theme: object, generation?: number}} opts
   */
  constructor(scene, rect, { theme, generation = 3 }) {
    super(scene, rect.x, rect.y);
    this._rect = rect;
    this._theme = theme;
    this.generation = generation;
    this._mon = null;
    this._window = new Window(scene, 0, 0, rect.width, rect.height, { theme, add: false });
    this.add(this._window);
    this._parts = [];
  }

  get mon() { return this._mon; }

  setTheme(theme) {
    this._theme = theme;
    this._window.setTheme(theme);
    this._render();
    return this;
  }

  /** @param {import('./monView.js').MonView|null} mon */
  setMon(mon) {
    this._mon = mon;
    this._render();
    return this;
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _render() {
    for (const p of this._parts) p.destroy();
    this._parts = [];
    const mon = this._mon;
    if (!mon) return;
    const scene = this.scene;
    const theme = this._theme;
    const inner = this._window.inner;
    const add = (o) => { this._parts.push(o); this.add(o); return o; };
    const text = (x, y, str, style = 'window', opts = {}) => add(addText(scene, x, y, str, theme, style, { size, add: false, ...opts }));
    // A text centred on the line cy (own: centre a symbol's own ink; originX 1: right-aligned at x).
    const textOn = (x, cy, str, style = 'window', { own = false, originX = 0, ...opts } = {}) => centreTextOn(
      text(x, 0, str, style, opts).setOrigin(originX, 0), cy, { scene, theme, style, size: opts.size ?? size, own });
    const row = Math.max(10, Math.min(18, Math.floor(inner.height / LINES)));
    const size = Math.max(8, Math.min(13, Math.round(row * 0.85)));
    const left = inner.x + 2;
    const right = inner.x + inner.width - 2;
    const width = right - left;
    const g = add(new Phaser.GameObjects.Graphics(scene));
    let y = inner.y;

    // Name ♂ ★ … [types] Lv (the level left-aligned in a Lv100-wide slot).
    // Images draw at whole logical pixels: the icons' top is whole and the row's line is the icons' middle.
    const iconSize = Math.max(8, row - 3);
    let cy = Math.round(y + row / 2 + 1 - iconSize / 2) + iconSize / 2;
    const name = textOn(left, cy, mon.name ?? '', 'window', { size: size + 1 });
    let nx = left + name.displayWidth + 1;
    const gm = genderMark(mon.gender, mon.name);
    if (mon.egg) {
      text(left, y + row + 4, mon.egg, 'window', { wrap: width });
      return;
    }
    if (gm) nx += textOn(nx, cy, gm.char, 'window', { size: size + 1 }).setColor(gm.color).displayWidth + 2;
    if (mon.shiny) textOn(nx, cy, '★', 'window', { size: size + 1, own: true }).setColor(SHINY_STAR_COLOR);
    const level = textOn(right, cy, LEVEL_SLOT_TEXT);
    level.x = right - inkWidth(level);
    if (atLevelCap(mon)) setTextStyle(level, theme, 'levelCap');
    level.setText(`Lv${mon.level}`);
    for (const s of typeIconSpots(mon.types, { size: iconSize, gap: 1, y: cy - iconSize / 2 }, level.x)) {
      const key = typeIcon(s.type).key;
      if (!scene.textures.exists(key)) continue;
      scene.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
      placeIconOnInk(add(new Phaser.GameObjects.Image(scene, 0, 0, outlinedTexture(scene, key))), key, s.x, s.y, s.size);
    }
    y += row + 2;

    // HP bar and numbers.
    cy = y + row / 2;
    textOn(left, cy, 'HP', 'windowDim');
    const hpText = textOn(right, cy, `${Math.max(0, mon.hp)}/${mon.maxHp}`, 'window', { originX: 1 });
    const barX = left + 18;
    const bar = { x: barX, y: cy - 2, width: Math.max(20, right - hpText.displayWidth - 6 - barX), height: 4 };
    drawHpBar(g, bar, mon.maxHp ? mon.hp / mon.maxHp : 0, theme);
    y += row + 1;

    // Stats: label, value, nature mark, IV bar and IV.
    if (mon.stats || mon.ivs) {
      const max = ivMax(this.generation);
      const labelW = Math.round(width * 0.3);
      const valueRight = left + labelW + Math.round(width * 0.14);
      const markX = valueRight + 3;
      const ivRight = right;
      const ivBarX = markX + 10;
      const ivTextW = 14;
      for (const r of statRows(mon, this.generation).filter(s => s.key !== 'hp')) {
        cy = y + row / 2;
        const label = textOn(left, cy, r.label, r.mark ? 'window' : 'windowDim');
        if (r.mark) label.setColor(NATURE_COLORS[r.mark]);
        if (r.value != null) textOn(valueRight, cy, String(r.value), 'window', { originX: 1 });
        if (r.mark) textOn(markX, cy, r.mark === 'up' ? '▲' : '▼', 'window', { size: size - 2, own: true }).setColor(NATURE_COLORS[r.mark]);
        if (r.iv != null) {
          const w = Math.max(10, ivRight - ivTextW - 3 - ivBarX);
          const by = cy - 1.5;
          g.fillStyle(theme.colors.hpBack, 1).fillRect(ivBarX, by, w, 3);
          const fill = Math.round(w * Math.min(1, r.iv / max));
          if (fill > 0) g.fillStyle(hpColor(theme, r.iv / max), 1).fillRect(ivBarX, by, fill, 3);
          textOn(ivRight, cy, String(r.iv), 'windowDim', { size: size - 1, originX: 1 });
        }
        y += row;
      }
    }

    // A rule, then the moves.
    y += 2;
    g.fillStyle(theme.colors.hpBack, 0.6).fillRect(left, y, width, 1);
    y += 3;
    const moves = mon.moves ?? [];
    for (let i = 0; i < 4; i++) {
      const m = moves[i];
      cy = Math.round(y + row / 2 - iconSize / 2) + iconSize / 2;
      if (!m) {
        textOn(left + iconSize + 3, cy, '-', 'windowDim', { own: true });
        y += row;
        continue;
      }
      const key = typeIcon(m.type).key;
      if (scene.textures.exists(key)) {
        placeIconOnInk(add(new Phaser.GameObjects.Image(scene, 0, 0, outlinedTexture(scene, key))), key, left, cy - iconSize / 2, iconSize);
      }
      textOn(left + iconSize + 3, cy, m.name);
      const pp = textOn(right, cy, `${m.pp}/${m.maxPp}`, 'window', { originX: 1 });
      const col = ppColor(m.pp, m.maxPp);
      if (col) pp.setColor(col);
      y += row;
    }

    // Ability and nature; held item.
    y += 2;
    const half = left + Math.round(width / 2);
    if (mon.ability !== undefined || this.generation >= 3) {
      text(left, y, 'ABILITY', 'windowDim', { size: size - 1 });
      text(left, y + row - 2, mon.ability ?? '—', 'window', { size: size - 1 });
    }
    if (mon.nature) {
      text(half, y, 'NATURE', 'windowDim', { size: size - 1 });
      text(half, y + row - 2, natureName(mon.nature), 'window', { size: size - 1 });
    }
    y += row * 2 - 2;
    if (mon.item !== undefined && y + row <= inner.y + inner.height + 2) {
      text(left, y, 'ITEM', 'windowDim', { size: size - 1 });
      text(left + 26, y, mon.item ?? 'NONE', 'window', { size: size - 1 });
    }
  }
}
