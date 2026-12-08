import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { outlinedTexture, placeIconOnInk } from '../ui/outlineTexture.js';
import { addText, centreTextOn, inkWidth, capsInk, capsCentreY } from '../ui/UiText.js';
import { hpColor } from '../ui/themes.js';
import { genderMark, expRatio, BADGE } from '../battle/infoBox.js';
import { drawHpBar, drawExpBar, drawStatusBadge, drawPokerusMark } from '../battle/unitFrame.js';
import { pokemonSprite, typeIcon, categoryIcon } from '../battle/assets.js';
import { ppColor } from '../battle/labels.js';
import { statRows, ivMax, natureName, NATURE_COLORS } from './monView.js';
import { summaryLayout, LEVEL_SLOT_TEXT, PARTY_METRICS } from './partyLayout.js';
import { ensureTexture } from './textureLoader.js';

/** The summary's pages, in order. */
export const SUMMARY_PAGES = Object.freeze(['moves', 'stats', 'info']);
const PAGE_LABELS = { moves: 'MOVES', stats: 'STATS', info: 'INFO' };

/**
 * The summary of one party Pokémon: a left column (front sprite, name, gender, level, types, status, Pokérus, item) and a
 * page with a tab bar: MOVES (type, PP, power, accuracy, category), STATS (HP, stats with nature ▲ / ▼ and IVs,
 * EXP) and INFO (species, type, nature, ability, item, Pokérus, ID No., ball, and any `info` rows the mon view brings). ◄ / ► change the page,
 * ▲ / ▼ the Pokémon, cancel closes it. Driven through `handle(action)`. Each row's texts, icons and bars are centred
 * on one line (`centreTextOn`), and the level is left-aligned in a slot wide enough for Lv100.
 */
export default class SummaryScreen extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect
   * @param {{theme: object, generation?: number, basePath?: string, hint?: string}} opts
   */
  constructor(scene, rect, { theme, generation = 3, basePath = '/', hint = '◄► PAGE   ▲▼ POKéMON' }) {
    super(scene, 0, 0);
    this._rect = rect;
    this._theme = theme;
    this.generation = generation;
    this._basePath = basePath;
    this._hint = hint;
    this._party = [];
    this._index = 0;
    this._page = 0;
    this._onClose = null;
    this._parts = [];
    this.setVisible(false);
  }

  /** The Pokémon shown (party position). */
  get index() { return this._index; }
  /** The page shown: 'moves' | 'stats' | 'info'. */
  get page() { return SUMMARY_PAGES[this._page]; }

  setTheme(theme) {
    this._theme = theme;
    if (this.visible) this._render();
    return this;
  }

  setRect(rect) {
    this._rect = rect;
    if (this.visible) this._render();
    return this;
  }

  /**
   * Show the summary of `party[index]`.
   *
   * @param {(import('./monView.js').MonView|null)[]} party
   * @param {number} index
   * @param {{page?: string, onClose?: (index: number) => void}} [opts]
   */
  open(party, index, { page, onClose = null } = {}) {
    this._party = party;
    this._index = Math.max(0, Math.min(index, party.length - 1));
    if (page) this._page = Math.max(0, SUMMARY_PAGES.indexOf(page));
    this._onClose = onClose;
    this.setVisible(true);
    this._render();
    return this;
  }

  close() {
    this.setVisible(false);
    for (const p of this._parts) p.destroy();
    this._parts = [];
    const done = this._onClose;
    this._onClose = null;
    done?.(this._index);
    return this;
  }

  /**
   * A UI action: left / right page, up / down Pokémon, cancel closes.
   *
   * @param {string} action
   * @returns {boolean} whether it was used
   */
  handle(action) {
    if (!this.visible) return false;
    const n = SUMMARY_PAGES.length;
    if (action === 'left' || action === 'right') {
      this._page = (this._page + (action === 'right' ? 1 : n - 1)) % n;
      this._render();
      return true;
    }
    if (action === 'up' || action === 'down') {
      const step = action === 'down' ? 1 : -1;
      const count = this._party.length;
      for (let k = 1; k < count; k++) {
        const i = (this._index + step * k + count * k) % count;
        if (this._party[i]) {
          this._index = i;
          this._render();
          break;
        }
      }
      return true;
    }
    if (action === 'cancel') {
      this.close();
      return true;
    }
    return action === 'confirm';
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _render() {
    for (const p of this._parts) p.destroy();
    this._parts = [];
    const mon = this._party[this._index];
    if (!mon) return;
    const scene = this.scene;
    const theme = this._theme;
    const L = summaryLayout(this._rect);
    const add = (o) => { this._parts.push(o); this.add(o); return o; };
    this._add = add;
    // The party list's frame: no backdrop, the same column, pane-sized window and message box.

    // ── Left column ───────────────────────────────────────────────────────
    const side = add(new Window(scene, L.side.x, L.side.y, L.side.width, L.side.height, { theme, role: 'info', add: false }));
    const si = side.inner;
    const sx = L.side.x + si.x;
    const sy = L.side.y + si.y;
    const sw = si.width;
    const size = Math.max(9, Math.min(13, Math.round(L.side.height / 14)));
    const text = (x, y, str, style, opts = {}) => add(addText(scene, x, y, str, theme, style, { size, add: false, ...opts }));
    // Name ♂ … Lv (left-aligned in a Lv100-wide slot), on one line; a shiny's ★ under the level.
    const head = sy + Math.round((size + 1) / 2) + 1;
    const name = this._textOn(sx + 2, head, mon.name ?? '', 'info', { size: size + 1 });
    const gm = genderMark(mon.gender);
    if (gm) this._textOn(sx + 3 + name.displayWidth, head, gm.char, 'info', { size: size + 1, own: true }).setColor(gm.color);
    const level = this._textOn(sx + sw - 2, head, LEVEL_SLOT_TEXT, 'info', { size });
    level.x = sx + sw - 2 - inkWidth(level);
    level.setText(`Lv${mon.level}`);
    if (mon.shiny) this._textOn(level.x, head + size + 2, '★', 'info', { size, own: true }).setColor('#f8d030');
    this._sprite(mon, sx + sw / 2, sy + size + 4 + L.sprite / 2, L.sprite);
    let y = sy + size + 8 + L.sprite;
    // Types, then the status badge and the Pokérus mark, centred on the icons' middle.
    const iconSize = Math.max(9, size);
    const badgeY = y + iconSize / 2 - 1 - BADGE.height / 2;
    let tx = sx + 2;
    for (const t of mon.types ?? []) {
      const key = typeIcon(t).key;
      if (scene.textures.exists(key)) {
        scene.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
        placeIconOnInk(add(new Phaser.GameObjects.Image(scene, 0, 0, outlinedTexture(scene, key))), key, tx, y, iconSize);
      }
      tx += iconSize + 2;
    }
    const badgeG = add(new Phaser.GameObjects.Graphics(scene));
    const badgeT = text(0, 0, '', 'info', { size: 8 });
    badgeT.x = tx + 4;
    const badge = drawStatusBadge(badgeG, badgeT, { x: tx + 2, y: badgeY }, mon.hp <= 0 ? 'FAINT' : mon.status);
    this._centreBadgeText(badgeT, badgeY);
    if (mon.pokerus) {
      const at = { x: tx + 2 + (badge ? badge.width + 2 : 0), y: badgeY };
      const pkrsG = add(new Phaser.GameObjects.Graphics(scene)); // before its label, which draws on top
      const pkrsT = text(0, 0, '', 'info', { size: 8 });
      drawPokerusMark(pkrsG, pkrsT, at, mon.pokerus);
      this._centreBadgeText(pkrsT, badgeY);
    }
    y += iconSize + 4;
    if (mon.item !== undefined) {
      text(sx + 2, y, 'ITEM', 'infoDim', { size: size - 1 });
      text(sx + 2, y + size, mon.item ?? 'NONE', 'info', { size: size - 1 });
    }

    // ── Page window, tabs ─────────────────────────────────────────────────
    const panel = add(new Window(scene, L.panel.x, L.panel.y, L.panel.width, L.panel.height, { theme, add: false }));
    const pi = panel.inner;
    const tabs = { x: L.panel.x + pi.x, y: L.panel.y + pi.y, width: pi.width, height: L.tabHeight };
    const tabW = tabs.width / SUMMARY_PAGES.length;
    const g = add(new Phaser.GameObjects.Graphics(scene));
    SUMMARY_PAGES.forEach((p, i) => {
      const x = tabs.x + i * tabW;
      const on = i === this._page;
      if (on) g.fillStyle(theme.colors.highlight, 1).fillRect(x + 1, tabs.y, tabW - 2, tabs.height);
      g.fillStyle(on ? theme.colors.exp : theme.colors.hpBack, 1).fillRect(x + 1, tabs.y + tabs.height - 2, tabW - 2, 2);
      this._textOn(x + tabW / 2, tabs.y + (tabs.height - 2) / 2, PAGE_LABELS[p], on ? 'windowSelected' : 'windowDim', { size: 10, originX: 0.5 });
    });

    // ── Hint, in the party list's message box (where its prompt sits) ─────
    const m = L.message;
    const msg = add(new Window(scene, m.x, m.y, m.width, m.height, { theme, role: 'message', add: false }));
    const promptSize = PARTY_METRICS.promptSize;
    const hintY = Math.round(capsCentreY(capsInk(scene, theme, 'message', promptSize), m.height, msg.inner.y));
    text(m.x + msg.inner.x + 2, m.y + hintY, this._hint, 'message', { size: promptSize });

    // ── Page ──────────────────────────────────────────────────────────────
    const pageTop = tabs.y + tabs.height + 2;
    const page = { x: tabs.x + 2, y: pageTop + 2, width: tabs.width - 4, height: L.panel.y + pi.y + pi.height - pageTop - 4 };
    const pageSize = Math.max(9, Math.min(13, Math.round(page.height / 13)));
    const ctx = { scene, theme, add, g, page, size: pageSize, mon };
    if (this.page === 'moves') this._moves(ctx);
    else if (this.page === 'stats') this._stats(ctx);
    else this._info(ctx);
  }

  /** A text centred on the line cy (`own`: centre a symbol's own ink; `originX` 1: right-aligned at x, 0.5 centred). */
  _textOn(x, cy, str, style, { size, own = false, originX = 0, ...opts }) {
    const t = this._add(addText(this.scene, x, 0, str, this._theme, style, { size, add: false, ...opts })).setOrigin(originX, 0);
    return centreTextOn(t, cy, { scene: this.scene, theme: this._theme, style, size, own });
  }

  /** Centre a status badge's (or Pokérus pill's) text on the badge drawn at `badgeY` (drawn at y + 1, BADGE.height tall). */
  _centreBadgeText(t, badgeY) {
    return centreTextOn(t, badgeY + 1 + BADGE.height / 2, { scene: this.scene, theme: this._theme, style: 'info', size: 8 });
  }

  _sprite(mon, cx, cy, size) {
    const tex = pokemonSprite(mon.species, { shiny: !!mon.shiny });
    const img = this._add(new Phaser.GameObjects.Image(this.scene, cx, cy, '__DEFAULT').setVisible(false));
    const show = () => {
      if (!img.scene || this._party[this._index] !== mon) return;
      img.setTexture(tex.key).setVisible(true);
      const src = this.scene.textures.get(tex.key)?.getSourceImage?.();
      img.setScale(size / Math.max(src?.width || size, src?.height || size));
    };
    if (ensureTexture(this.scene, tex, { basePath: this._basePath, done: show })) show();
  }

  _moves({ scene, add, page, size, mon }) {
    const rowH = Math.floor(page.height / 4);
    const iconSize = Math.max(9, size);
    const right = page.x + page.width;
    for (let i = 0; i < 4; i++) {
      const m = mon.moves?.[i];
      const y = Math.round(page.y + i * rowH);
      // Two lines, each centred on its icon (whole-pixel tops: roundPixels floors an image's y): type, name, PP;
      // category, power, accuracy.
      const cy = y + 1 + iconSize / 2;
      if (!m) {
        this._textOn(page.x + iconSize + 4, cy, '-', 'windowDim', { size, own: true });
        continue;
      }
      const tk = typeIcon(m.type).key;
      if (scene.textures.exists(tk)) placeIconOnInk(add(new Phaser.GameObjects.Image(scene, 0, 0, outlinedTexture(scene, tk))), tk, page.x, cy - iconSize / 2, iconSize);
      this._textOn(page.x + iconSize + 4, cy, m.name, 'window', { size });
      const pp = this._textOn(right, cy, `PP ${m.pp}/${m.maxPp}`, 'window', { size, originX: 1 });
      const col = ppColor(m.pp, m.maxPp);
      if (col) pp.setColor(col);
      const cy2 = cy + Math.round(Math.max(size, iconSize) + 2);
      const ck = categoryIcon(m.category).key;
      if (scene.textures.exists(ck)) placeIconOnInk(add(new Phaser.GameObjects.Image(scene, 0, 0, ck)), ck, page.x, cy2 - iconSize / 2, iconSize);
      const small = Math.max(8, size - 2);
      this._textOn(page.x + iconSize + 4, cy2, `POWER ${m.power ?? '—'}`, 'windowDim', { size: small });
      this._textOn(page.x + iconSize + 4 + Math.round(page.width * 0.42), cy2, `ACC ${m.accuracy ?? '—'}`, 'windowDim', { size: small });
    }
  }

  _stats({ theme, g, page, size, mon }) {
    const row = Math.floor(page.height / 9);
    const right = page.x + page.width;
    let y = page.y;
    const max = ivMax(this.generation);
    const labelW = Math.round(page.width * 0.3);
    const valueRight = page.x + labelW + Math.round(page.width * 0.14);
    const ivBarX = valueRight + 14;
    const on = (x, cy, str, style = 'window', opts = {}) => this._textOn(x, cy, str, style, { size, ...opts });
    for (const r of statRows(mon, this.generation)) {
      // The row's line (text, nature mark, IV bar, IV) sits at the top of the row: HP's bar goes under it.
      const cy = y + Math.round(size / 2) + 1;
      const label = on(page.x, cy, r.label, r.mark ? 'window' : 'windowDim');
      if (r.mark) label.setColor(NATURE_COLORS[r.mark]);
      if (r.key === 'hp') {
        // One HP row: current / max over a thin HP bar, then the HP IV like the other stats.
        on(valueRight, cy, `${Math.max(0, mon.hp)}/${mon.maxHp}`, 'window', { originX: 1 });
        drawHpBar(g, { x: page.x, y: y + size + 2, width: valueRight - page.x, height: 3 },
          mon.maxHp ? mon.hp / mon.maxHp : 0, theme);
      } else if (r.value != null) on(valueRight, cy, String(r.value), 'window', { originX: 1 });
      if (r.mark) on(valueRight + 3, cy, r.mark === 'up' ? '▲' : '▼', 'window', { size: size - 2, own: true }).setColor(NATURE_COLORS[r.mark]);
      if (r.iv != null) {
        const w = Math.max(10, right - 18 - ivBarX);
        const by = cy - 1.5;
        g.fillStyle(theme.colors.hpBack, 1).fillRect(ivBarX, by, w, 3);
        const fill = Math.round(w * Math.min(1, r.iv / max));
        if (fill > 0) g.fillStyle(hpColor(theme, r.iv / max), 1).fillRect(ivBarX, by, fill, 3);
        on(right, cy, String(r.iv), 'windowDim', { size: size - 1, originX: 1 });
      }
      y += row;
    }
    if (mon.exp != null) {
      // At the level cap expNext is expLevel (or null): NEXT LV. 0.
      y += 2;
      let cy = y + Math.round(size / 2) + 1;
      on(page.x, cy, 'EXP. POINTS', 'windowDim');
      on(right, cy, String(mon.exp), 'window', { originX: 1 });
      y += row;
      cy = y + Math.round(size / 2) + 1;
      on(page.x, cy, 'NEXT LV.', 'windowDim');
      on(right, cy, String(mon.expNext == null ? 0 : Math.max(0, mon.expNext - mon.exp)), 'window', { originX: 1 });
      y += row;
      drawExpBar(g, { x: page.x, y, width: page.width, height: 2 }, expRatio(mon.exp, mon.expLevel, mon.expNext), theme);
    }
  }

  _info({ scene, theme, add, page, size, mon }) {
    const text = (x, y, str, style = 'window', opts = {}) => add(addText(scene, x, y, str, theme, style, { size, add: false, ...opts }));
    const rows = [];
    if (mon.speciesName) rows.push({ label: 'SPECIES', value: String(mon.speciesName).toUpperCase() });
    rows.push({ label: 'TYPE', value: (mon.types ?? []).map(t => String(t).toUpperCase()).join(' / ') || '—' });
    if (mon.nature) rows.push({ label: 'NATURE', value: natureName(mon.nature) });
    if (mon.ability !== undefined && (mon.ability || this.generation >= 3)) rows.push({ label: 'ABILITY', value: mon.ability ?? '—' });
    if (mon.item !== undefined) rows.push({ label: 'ITEM', value: mon.item ?? 'NONE' });
    if (mon.pokerus) rows.push({ label: 'POKéRUS', value: mon.pokerus === 'infected' ? 'INFECTED' : 'CURED' });
    if (mon.otId) rows.push({ label: 'ID No.', value: mon.otId });
    if (mon.ball) rows.push({ label: 'BALL', value: mon.ball });
    for (const extra of mon.info ?? []) rows.push(extra);
    const row = Math.max(size + 3, Math.floor(page.height / Math.max(8, rows.length)));
    const valueX = page.x + Math.round(page.width * 0.36);
    rows.forEach((r, i) => {
      const y = page.y + i * row;
      if (y + size > page.y + page.height) return;
      text(page.x, y, r.label, 'windowDim');
      text(valueX, y, String(r.value ?? '—'), 'window', { wrap: page.width - (valueX - page.x) });
    });
  }
}
