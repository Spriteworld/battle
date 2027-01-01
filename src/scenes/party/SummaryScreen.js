import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { tapZone } from '../ui/tapZone.js';
import { outlinedTexture, placeIconOnInk } from '../ui/outlineTexture.js';
import { addText, setTextStyle, centreTextOn, inkWidth, capsInk, capsCentreY } from '../ui/UiText.js';
import { followDevice, keyHint } from '../input/buttonLabels.js';
import { hpColor } from '../ui/themes.js';
import { genderMark, expRatio, atLevelCap, BADGE } from '../battle/infoBox.js';
import { drawExpBar, drawStatusBadge, drawPokerusMark } from '../battle/unitFrame.js';
import { pokemonSprite, typeIcon, categoryIcon, ballSprite } from '../battle/assets.js';
import { ppColor } from '../battle/labels.js';
import { marksText, statRows, ivMax, evMax, trainerMemo, NATURE_COLORS } from './monView.js';
import { summaryLayout, LEVEL_SLOT_TEXT, PARTY_METRICS } from './partyLayout.js';
import { SHINY_STAR_COLOR } from './MonCard.js';
import { ensureTexture } from './textureLoader.js';
import { loadPartyArt, summaryTheme } from './partyArt.js';

/** The summary's pages, in order (the Emerald expansion's: INFO, SKILLS, BATTLE MOVES; PokeRogue's PROFILE, STATS, MOVES). */
export const SUMMARY_PAGES = Object.freeze(['info', 'stats', 'moves']);
const PAGE_LABELS = { moves: 'MOVES', stats: 'STATS', info: 'INFO' };

/** The STATS page's views, cycled by confirm: the stats, then IVs, then EVs (the expansion's IV/EV view). */
export const STAT_VIEWS = Object.freeze(['stat', 'iv', 'ev']);
const STAT_VIEW_LABELS = { stat: 'STATS', iv: 'IVs', ev: 'EVs' };

/** The OT's name colour (the expansion's and PokeRogue's blue). */
const OT_COLOR = '#5890f8';
/** An IV or EV at its maximum (PokeRogue's gold for a 31 IV). */
const MAX_COLOR = '#e8b828';

/**
 * The summary of one party Pokémon, laid out like the Emerald expansion's and PokeRogue's: a left column (front sprite,
 * name, gender, level, dex number, ball, types, status, Pokérus, item) and a page with a tab bar:
 * - INFO: OT name and ID No., species, the ability with its description, the trainer memo (nature, met level and
 *   place), Pokérus and any `info` rows the mon view brings;
 * - STATS: HP and the stats with nature ▲ / ▼, EXP; confirm cycles stats → IVs → EVs, each with a bar;
 * - MOVES: a line a move (type, name, PP); confirm picks a move, ▲ / ▼ move the pick, and its category, power,
 *   accuracy and description show under the list; cancel puts it down. With `onSwapMoves`, confirm on the picked move takes it up, ▲ / ▼ choose where it
 *   goes and confirm swaps the two (cancel leaves them as they were).
 * An egg has the INFO page only, with how close it is to hatching.
 * ◄ / ► (and L / R, `tabLeft` / `tabRight`) or a click on a tab change the page, ▲ / ▼ the Pokémon, cancel closes it. Driven through `handle(action)`. Each row's texts, icons
 * and bars are centred on one line (`centreTextOn`), and the level is left-aligned in a slot wide enough for Lv100.
 */
export default class SummaryScreen extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect
   * @param {{theme: object, generation?: number, basePath?: string, onShowMon?: (mon: object) => void,
   *   area?: {x: number, y: number, width: number, height: number}, listening?: () => boolean}} opts
   *   `onShowMon` is called with each Pokémon (not an egg) the summary turns to, for its cry; `area` is
   *   what the backdrop covers (default: `rect`); `listening` says whether a click on a tab counts now
   */
  constructor(scene, rect, { theme, generation = 3, basePath = '/', onShowMon = null, area = null, listening = () => true }) {
    super(scene, 0, 0);
    this._rect = rect;
    this._area = area;
    this._listening = listening;
    this._theme = theme;
    this.generation = generation;
    this._basePath = basePath;
    this._onShowMon = onShowMon;
    this._party = [];
    this._index = 0;
    this._page = 0;
    this._statView = 0;
    this._moveCursor = null;
    /** The move taken up to swap (its slot), or null. */
    this._swapFrom = null;
    this._onClose = null;
    this._onSwapMoves = null;
    this._parts = [];
    this.setVisible(false);
    loadPartyArt(scene, { basePath, done: () => { if (this.scene && this.visible) this._render(); } });
  }

  /** The Pokémon shown (party position). */
  get index() { return this._index; }
  /** The page shown: 'info' | 'stats' | 'moves'. */
  get page() { return this._isEgg() ? 'info' : SUMMARY_PAGES[this._page]; }
  /** The STATS page's view: 'stat' | 'iv' | 'ev'. */
  get statView() { return STAT_VIEWS[this._statView]; }
  /** The picked move on the MOVES page (its slot), or null when none is picked. */
  get moveCursor() { return this._moveCursor; }
  /** The move taken up to swap on the MOVES page (its slot), or null. */
  get swapFrom() { return this._swapFrom; }

  /** The message box's key hint for the page and mode shown. */
  get hint() {
    if (this.page === 'moves' && this._swapFrom != null) return '▲▼ MOVE   Z SWAP   X CANCEL';
    if (this.page === 'moves' && this._moveCursor != null) return this._onSwapMoves ? '▲▼ MOVE   Z SWAP   X BACK' : '▲▼ MOVE   X BACK';
    const action = this.page === 'stats' ? '   Z IV/EV' : this.page === 'moves' ? '   Z DETAILS' : '';
    if (this._isEgg()) return '▲▼ POKéMON   X BACK';
    return `◄► PAGE   ▲▼ POKéMON${action}   X BACK`;
  }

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
   * @param {{page?: string, onClose?: (index: number) => void,
   *   onSwapMoves?: (index: number, a: number, b: number) => (boolean|void)}} [opts] `onSwapMoves` lets the MOVES page
   *   reorder moves: it is called with the Pokémon's index and the two move slots, and returning false refuses the swap
   */
  open(party, index, { page, onClose = null, onSwapMoves = null } = {}) {
    this._party = party;
    this._index = Math.max(0, Math.min(index, party.length - 1));
    if (page) this._page = Math.max(0, SUMMARY_PAGES.indexOf(page));
    this._statView = 0;
    this._moveCursor = null;
    this._swapFrom = null;
    this._onClose = onClose;
    this._onSwapMoves = onSwapMoves;
    this.setVisible(true);
    this._render();
    this._showMon();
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
   * A UI action: left / right page, up / down Pokémon, confirm the page's action (STATS: the next view; MOVES: pick a
   * move), cancel closes (or puts a picked move down).
   *
   * @param {string} action
   * @returns {boolean} whether it was used
   */
  handle(action) {
    if (!this.visible) return false;
    if (this._moveCursor != null) return this._handleMovePick(action);
    const n = SUMMARY_PAGES.length;
    if (action === 'left' || action === 'right' || action === 'tabLeft' || action === 'tabRight') {
      if (this._isEgg()) return true;
      this._page = (this._page + (action === 'right' || action === 'tabRight' ? 1 : n - 1)) % n;
      this._render();
      return true;
    }
    if (action === 'confirm') {
      if (this.page === 'stats') {
        this._statView = (this._statView + 1) % STAT_VIEWS.length;
        this._render();
      } else if (this.page === 'moves' && this._moveCount() > 0) {
        this._moveCursor = 0;
        this._render();
      }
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
          this._showMon();
          break;
        }
      }
      return true;
    }
    if (action === 'cancel') {
      this.close();
      return true;
    }
    return false;
  }

  /** Open a page by its place among the tabs (a click on one), putting down a picked move. */
  openPage(index) {
    if (!this.visible || this._isEgg() || index === this._page) return;
    this._page = index;
    this._moveCursor = null;
    this._swapFrom = null;
    this._render();
  }

  /** Say which Pokémon is up. */
  _showMon() {
    const mon = this._party[this._index];
    if (mon && !mon.egg) this._onShowMon?.(mon);
  }

  /** Whether the Pokémon shown is an egg. */
  _isEgg() {
    return !!this._party[this._index]?.egg;
  }

  /** How many moves the Pokémon shown knows. */
  _moveCount() {
    return (this._party[this._index]?.moves ?? []).filter(Boolean).length;
  }

  /**
   * A picked move: up / down move the pick (wrapping); confirm takes it up to swap, then swaps it with the pick;
   * cancel puts a taken-up move back, else puts the pick down; the rest is swallowed.
   */
  _handleMovePick(action) {
    if (action === 'up' || action === 'down') {
      const n = this._moveCount();
      this._moveCursor = (this._moveCursor + (action === 'down' ? 1 : n - 1)) % n;
      this._render();
    } else if (action === 'confirm' && this._onSwapMoves) {
      if (this._swapFrom == null) this._swapFrom = this._moveCursor;
      else {
        this._swapMoves(this._swapFrom, this._moveCursor);
        this._swapFrom = null;
      }
      this._render();
    } else if (action === 'cancel') {
      if (this._swapFrom != null) this._swapFrom = null;
      else this._moveCursor = null;
      this._render();
    }
    return true;
  }

  /** Swap two moves of the Pokémon shown (slots among its moves), unless `onSwapMoves` refuses. */
  _swapMoves(a, b) {
    if (a === b) return;
    const moves = this._party[this._index]?.moves;
    if (!moves) return;
    // The slots count the moves it knows; the view's list may have gaps.
    const at = moves.map((m, i) => (m ? i : -1)).filter(i => i >= 0);
    if (this._onSwapMoves(this._index, at[a], at[b]) === false) return;
    [moves[at[a]], moves[at[b]]] = [moves[at[b]], moves[at[a]]];
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _render() {
    for (const p of this._parts) p.destroy();
    this._parts = [];
    const mon = this._party[this._index];
    if (!mon) return;
    const scene = this.scene;
    // FireRed's summary in the page's colours; the player's own theme while its pictures aren't in.
    const theme = this._look = summaryTheme(scene, this._theme, this.page);
    const art = !!theme.windows.page;
    const L = summaryLayout(this._rect);
    const add = (o) => { this._parts.push(o); this.add(o); return o; };
    this._add = add;
    // The party list's frame: the same column, pane-sized window and message box.
    const skin = (role, r) => add(new Window(scene, r.x, r.y, r.width, r.height, { theme, role, add: false }));
    if (art) skin('backdrop', this._area ?? this._rect);

    // ── Left column ───────────────────────────────────────────────────────
    const side = skin(art ? 'side' : 'info', L.side);
    const si = side.inner;
    const sx = L.side.x + si.x;
    const sy = L.side.y + si.y;
    const sw = si.width;
    const size = Math.max(9, Math.min(13, Math.round(L.side.height / 14)));
    const text = (x, y, str, style, opts = {}) => add(addText(scene, x, y, str, theme, style, { size, add: false, ...opts }));
    // Name ♂ … Lv (left-aligned in a Lv100-wide slot), on one line; a shiny's ★ under the level.
    const head = sy + Math.round((size + 1) / 2) + 1;
    const name = this._textOn(sx + 2, head, mon.name ?? '', 'info', { size: size + 1 });
    const gm = genderMark(mon.gender, mon.name);
    if (gm) this._textOn(sx + 3 + name.displayWidth, head, gm.char, 'info', { size: size + 1 }).setColor(theme.gender?.[gm.char] ?? gm.color);
    const level = this._textOn(sx + sw - 2, head, LEVEL_SLOT_TEXT, 'info', { size });
    level.x = sx + sw - 2 - inkWidth(level);
    if (atLevelCap(mon)) setTextStyle(level, theme, 'levelCap');
    level.setText(mon.egg ? '' : `Lv${mon.level}`);
    // The Pokémon stands in the striped box, under the dex number and the ball.
    if (art) skin('portrait', { x: L.side.x + 3, y: sy + size + 3, width: L.side.width - 6, height: L.sprite + 2 });
    // Under them: the national dex number, then the ball it was caught in (and a shiny's ★ beside it) on the right.
    const line2 = head + size + 3;
    const dexNo = Number(mon.species);
    if (Number.isInteger(dexNo) && dexNo > 0) this._textOn(sx + 2, line2, `No.${String(dexNo).padStart(3, '0')}`, 'infoDim', { size: size - 1 });
    let starRight = sx + sw - 2;
    if (mon.ball) {
      const ballSize = size + 2;
      this._ball(mon, sx + sw - 2 - ballSize / 2, line2, ballSize);
      starRight -= ballSize + 2;
    }
    if (mon.shiny) this._textOn(starRight, line2, '★', 'info', { size, own: true, originX: 1 }).setColor(SHINY_STAR_COLOR);
    this._sprite(mon, sx + sw / 2, sy + size + 4 + L.sprite / 2, L.sprite);
    // The marks it was given in the PC, in the corner of its picture.
    const marks = marksText(mon.markings);
    if (marks) this._textOn(sx + 3, sy + size + 1 + L.sprite - size / 2, marks, 'infoDim', { size: size - 1, own: true });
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
    const badge = drawStatusBadge(badgeG, badgeT, { x: tx + 2, y: badgeY }, mon.hp <= 0 && !mon.egg ? 'FAINT' : mon.status);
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
    const panel = skin(art ? 'page' : 'default', L.panel);
    const pi = panel.inner;
    const tabs = { x: L.panel.x + pi.x, y: L.panel.y + pi.y, width: pi.width, height: L.tabHeight };
    const pages = mon.egg ? ['info'] : SUMMARY_PAGES;
    const tabW = tabs.width / SUMMARY_PAGES.length;
    const g = add(new Phaser.GameObjects.Graphics(scene));
    const tabSpots = [];
    pages.forEach((p, i) => {
      const x = tabs.x + i * tabW;
      const on = p === this.page;
      tabSpots.push({ x, y: L.panel.y, width: tabW, height: tabs.y + tabs.height - L.panel.y });
      if (art) {
        // The page shown has a tab of its own paper, running into it; the others stand behind, a little lower.
        const top = tabs.y + (on ? 0 : 2);
        const bottom = tabs.y + tabs.height + (on ? 3 : 1);
        g.fillStyle(on ? theme.colors.tabSelected : theme.colors.tab, 1)
          .fillRoundedRect(x + 1, top, tabW - 2, bottom - top, { tl: 2, tr: 2, bl: 0, br: 0 });
        this._textOn(x + tabW / 2, (top + tabs.y + tabs.height + 1) / 2, PAGE_LABELS[p], on ? 'tabSelected' : 'tab', { size: 10, originX: 0.5 });
        return;
      }
      if (on) g.fillStyle(theme.colors.highlight, 1).fillRect(x + 1, tabs.y, tabW - 2, tabs.height);
      g.fillStyle(on ? theme.colors.exp : theme.colors.hpBack, 1).fillRect(x + 1, tabs.y + tabs.height - 2, tabW - 2, 2);
      this._textOn(x + tabW / 2, tabs.y + (tabs.height - 2) / 2, PAGE_LABELS[p], on ? 'windowSelected' : 'windowDim', { size: 10, originX: 0.5 });
    });

    // ── Hint, in the party list's message box (where its prompt sits) ─────
    const m = L.message;
    const msg = add(new Window(scene, m.x, m.y, m.width, m.height, { theme, role: 'message', add: false }));
    const promptSize = PARTY_METRICS.promptSize;
    const hintY = Math.round(capsCentreY(capsInk(scene, theme, 'message', promptSize), m.height, msg.inner.y));
    // Always the keys (a picked move's details show under the moves, as FRLG's summary has them).
    followDevice(text(m.x + msg.inner.x + 2, m.y + hintY, keyHint(this.hint), 'message', { size: promptSize }), () => keyHint(this.hint));

    // ── Page ──────────────────────────────────────────────────────────────
    const pageTop = tabs.y + tabs.height + 2;
    const page = { x: tabs.x + 2, y: pageTop + 2, width: tabs.width - 4, height: L.panel.y + pi.y + pi.height - pageTop - 4 };
    if (art) {
      skin('field', { x: tabs.x - 3, y: pageTop - 1, width: tabs.width + 6, height: L.panel.y + pi.y + pi.height - pageTop + 1 });
    }
    // What is drawn on the page goes over its box.
    const pageG = art ? add(new Phaser.GameObjects.Graphics(scene)) : g;
    const pageSize = Math.max(9, Math.min(13, Math.round(page.height / 13)));
    const ctx = { scene, theme, add, g: pageG, page, size: pageSize, mon };
    if (mon.egg) text(page.x, page.y, mon.egg, 'window', { size: pageSize, wrap: page.width });
    else if (this.page === 'moves') this._moves(ctx);
    else if (this.page === 'stats') this._stats(ctx);
    else this._info(ctx);
    tabSpots.forEach((r, i) => add(tapZone(scene, r, () => this.openPage(i), this._listening)));
  }

  /** A text centred on the line cy (`own`: centre a symbol's own ink; `originX` 1: right-aligned at x, 0.5 centred). */
  _textOn(x, cy, str, style, { size, own = false, originX = 0, ...opts }) {
    const t = this._add(addText(this.scene, x, 0, str, this._look, style, { size, add: false, ...opts })).setOrigin(originX, 0);
    return centreTextOn(t, cy, { scene: this.scene, theme: this._look, style, size, own });
  }

  /** Centre a status badge's (or Pokérus pill's) text on the badge drawn at `badgeY` (drawn at y + 1, BADGE.height tall). */
  _centreBadgeText(t, badgeY) {
    return centreTextOn(t, badgeY + 1 + BADGE.height / 2, { scene: this.scene, theme: this._look, style: 'info', size: 8 });
  }

  /** The ball icon, centred on (cx, cy) and `size` across; the Poké Ball's when the ball has no sprite. */
  _ball(mon, cx, cy, size) {
    const tex = ballSprite(mon.ball);
    const img = this._add(new Phaser.GameObjects.Image(this.scene, cx, cy, '__DEFAULT').setVisible(false));
    const show = (key = tex.key) => {
      if (!img.scene || this._party[this._index] !== mon || !this.scene.textures.exists(key)) return;
      img.setTexture(key).setVisible(true);
      const src = this.scene.textures.get(key)?.getSourceImage?.();
      img.setScale(size / Math.max(src?.width || size, src?.height || size));
    };
    if (ensureTexture(this.scene, tex, { basePath: this._basePath, done: show })) show();
    else if (this.scene.textures.exists(tex.fallback)) show(tex.fallback);
  }

  _sprite(mon, cx, cy, size) {
    const tex = pokemonSprite(mon.species, { shiny: !!mon.shiny, gender: mon.gender, forme: mon.forme });
    const img = this._add(new Phaser.GameObjects.Image(this.scene, cx, cy, '__DEFAULT').setVisible(false));
    const show = () => {
      if (!img.scene || this._party[this._index] !== mon) return;
      img.setTexture(tex.key).setVisible(true);
      const src = this.scene.textures.get(tex.key)?.getSourceImage?.();
      img.setScale(size / Math.max(src?.width || size, src?.height || size));
    };
    if (ensureTexture(this.scene, tex, { basePath: this._basePath, done: show })) show();
  }

  _moves({ scene, theme, add, g, page, size, mon }) {
    const iconSize = Math.max(9, size);
    const lineH = Math.round(Math.max(size, iconSize) + 2);
    // One line a move (type, name, PP), as FRLG's summary lists them; the picked move's category, POWER, ACC and
    // description show under the list.
    const rowH = lineH + 5;
    const right = page.x + page.width;
    const moves = (mon.moves ?? []).filter(Boolean);
    for (let i = 0; i < 4; i++) {
      const m = moves[i];
      const y = page.y + i * rowH;
      // Centred on its icon (whole-pixel tops: roundPixels floors an image's y).
      const cy = y + 1 + iconSize / 2;
      if (!m) {
        this._textOn(page.x + iconSize + 4, cy, '-', 'windowDim', { size, own: true });
        continue;
      }
      const picked = i === this._moveCursor;
      const top = y - 1;
      const h = Math.round(cy + iconSize / 2 + 2 - top);
      if (picked) g.fillStyle(theme.colors.highlight, 1).fillRect(page.x - 2, top, page.width + 4, h);
      if (i === this._swapFrom) {
        // The move taken up to swap: a frame round it, so it shows while the pick moves on.
        // (The tabs' accent, which stands out in every theme.)
        g.lineStyle(2, theme.colors.exp, 1).strokeRect(page.x - 1, top + 1, page.width + 2, h - 2);
      }
      const tk = typeIcon(m.type).key;
      if (scene.textures.exists(tk)) placeIconOnInk(add(new Phaser.GameObjects.Image(scene, 0, 0, outlinedTexture(scene, tk))), tk, page.x, cy - iconSize / 2, iconSize);
      this._textOn(page.x + iconSize + 4, cy, m.name, picked ? 'windowSelected' : 'window', { size });
      const pp = this._textOn(right, cy, `PP ${m.pp}/${m.maxPp}`, 'window', { size, originX: 1 });
      const col = ppColor(m.pp, m.maxPp);
      if (col) pp.setColor(col);
    }
    const picked = this._moveCursor != null ? moves[this._moveCursor] : null;
    if (picked) this._moveDetails({ scene, theme, add, g, page, size, iconSize, lineH, top: page.y + 4 * rowH, move: picked });
  }

  /**
   * Under the moves: the picked move's category, POWER and ACC, then its description (or, while a move is taken up,
   * what it is waiting for). Smaller text when that doesn't fit the space left.
   */
  _moveDetails({ scene, theme, add, g, page, size, iconSize, lineH, top, move }) {
    g.fillStyle(theme.colors.rule ?? theme.colors.hpBack, 1).fillRect(page.x, top, page.width, 1);
    const cy = top + 4 + iconSize / 2;
    const ck = categoryIcon(move.category).key;
    if (scene.textures.exists(ck)) placeIconOnInk(add(new Phaser.GameObjects.Image(scene, 0, 0, ck)), ck, page.x, cy - iconSize / 2, iconSize);
    const small = Math.max(8, size - 2);
    this._textOn(page.x + iconSize + 4, cy, `POWER ${move.power ?? '—'}`, 'windowDim', { size: small });
    this._textOn(page.x + iconSize + 4 + Math.round(page.width * 0.42), cy, `ACC ${move.accuracy ?? '—'}`, 'windowDim', { size: small });
    const words = this._swapFrom != null ? 'Swap with which move?' : move.description;
    if (!words) return;
    const y = top + 4 + lineH + 2;
    const room = page.y + page.height - y - 2;
    if (room < 9) return;
    for (const s of [Math.max(9, Math.min(11, size - 1)), 9]) {
      const desc = addText(scene, page.x, y, words, theme, 'window', { size: s, wrap: page.width, add: false });
      if (desc.displayHeight <= room || s === 9) { this._add(desc); break; }
      desc.destroy();
    }
  }

  _stats({ theme, g, page, size, mon }) {
    const row = Math.floor(page.height / 10);
    const right = page.x + page.width;
    const view = this.statView;
    const on = (x, cy, str, style = 'window', opts = {}) => this._textOn(x, cy, str, style, { size, ...opts });
    // The views, the shown one selected: STATS  IVs  EVs.
    let y = page.y;
    let hx = right;
    const small = Math.max(8, size - 2);
    for (const v of [...STAT_VIEWS].reverse()) {
      const t = on(hx, y + Math.round(small / 2) + 1, STAT_VIEW_LABELS[v], v === view ? 'windowSelected' : 'windowDim', { size: small, originX: 1 });
      hx -= t.displayWidth + 8;
    }
    y += row;
    const max = view === 'ev' ? evMax(this.generation) : ivMax(this.generation);
    const labelW = Math.round(page.width * 0.3);
    const valueRight = page.x + labelW + Math.round(page.width * 0.16);
    const barX = valueRight + 14;
    for (const r of statRows(mon, this.generation)) {
      // The row's line: label, then the view's value: the stat (with the nature mark), or the IV / EV with its bar.
      const cy = y + Math.round(size / 2) + 1;
      const label = on(page.x, cy, r.label, r.mark ? 'window' : 'windowDim');
      if (r.mark) label.setColor(NATURE_COLORS[r.mark]);
      if (view === 'stat') {
        // HP shows current / max.
        if (r.key === 'hp') on(valueRight, cy, `${Math.max(0, mon.hp)}/${mon.maxHp}`, 'window', { originX: 1 });
        else if (r.value != null) on(valueRight, cy, String(r.value), 'window', { originX: 1 });
        if (r.mark) on(valueRight + 3, cy, r.mark === 'up' ? '▲' : '▼', 'window', { size: size - 2, own: true }).setColor(NATURE_COLORS[r.mark]);
      } else {
        const v = view === 'iv' ? r.iv : r.ev;
        if (v != null) {
          const t = on(valueRight, cy, String(v), 'window', { originX: 1 });
          if (v >= max) t.setColor(MAX_COLOR);
          const w = Math.max(10, right - barX);
          const by = cy - 1.5;
          g.fillStyle(theme.colors.hpBack, 1).fillRect(barX, by, w, 3);
          const fill = Math.round(w * Math.min(1, v / max));
          if (fill > 0) g.fillStyle(hpColor(theme, v / max), 1).fillRect(barX, by, fill, 3);
        }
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
    const bottom = page.y + page.height;
    const small = Math.max(8, size - 1);
    const line = size + 3;
    const text = (x, y, str, style = 'window', opts = {}) => add(addText(scene, x, y, str, theme, style, { size, add: false, ...opts }));
    const valueX = page.x + Math.round(page.width * 0.36);
    let y = page.y;
    const fits = (h = size) => y + h <= bottom;
    const row = (label, value, style = 'window') => {
      if (!fits()) return null;
      text(page.x, y, label, 'windowDim');
      const t = text(valueX, y, String(value ?? '—'), style, { wrap: page.width - (valueX - page.x) });
      y += Math.max(line, Math.round(t.displayHeight) + 3);
      return t;
    };
    // OT/ name, and the ID No. on the right (PokeRogue's profile line). No name, no OT/ label.
    if (mon.otName || mon.otId) {
      if (mon.otName) {
        const ot = text(page.x, y, 'OT/', 'windowDim');
        text(page.x + ot.displayWidth + 2, y, String(mon.otName).toUpperCase(), 'window').setColor(OT_COLOR);
      }
      if (mon.otId) text(page.x + page.width, y, `ID No.${mon.otId}`, 'window').setOrigin(1, 0);
      y += line;
    }
    if (mon.speciesName) row('SPECIES', String(mon.speciesName).toUpperCase());
    // The ability, and its description under it.
    if (mon.ability !== undefined && (mon.ability || this.generation >= 3)) {
      y += 3;
      row('ABILITY', mon.ability ?? '—');
      if (mon.abilityDescription && fits(small)) {
        const d = text(page.x, y, mon.abilityDescription, 'windowDim', { size: small, wrap: page.width });
        y += Math.round(d.displayHeight) + 3;
      }
    }
    // The trainer memo: nature, met level and place.
    const memo = trainerMemo(mon, this.generation);
    if (memo && fits(size + small)) {
      y += 3;
      text(page.x, y, 'TRAINER MEMO', 'windowDim');
      y += line;
      const t = text(page.x, y, memo, 'window', { size: small, wrap: page.width });
      y += Math.round(t.displayHeight) + 3;
    }
    if (mon.pokerus) row('POKéRUS', mon.pokerus === 'infected' ? 'INFECTED' : 'CURED');
    for (const extra of mon.info ?? []) row(extra.label, extra.value);
  }
}
