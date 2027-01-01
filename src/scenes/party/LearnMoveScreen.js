import Phaser from 'phaser';
import Window from '../ui/Window.js';
import { outlinedTexture, placeIconOnInk } from '../ui/outlineTexture.js';
import { addText, centreTextOn, capsInk, capsCentreY } from '../ui/UiText.js';
import { moveCursor } from '../ui/cursor.js';
import { isCancelPress } from '../input/pointer.js';
import { SCREEN_WIDTH, SCREEN_HEIGHT } from '../ui/screen.js';
import { typeIcon, categoryIcon } from '../battle/assets.js';
import { ppColor, errorText } from '../battle/labels.js';
import { loadPartyArt } from './partyArt.js';
import { groundArea, groundWindow } from './ground.js';
import { partyLayout, PARTY_METRICS } from './partyLayout.js';

/** A known move slot count: DON'T LEARN is the row after them. */
const SLOTS = 4;

/**
 * Where the learn-move screen puts everything inside a rect (logical px), in the party screen's frame: the move list
 * where its cards are, two move panes (the highlighted move over the new one) where its detail pane is, and the prompt.
 *
 * @param {import('./partyLayout.js').Rect} rect
 */
export function learnMoveLayout(rect) {
  const { cards, pane, message } = partyLayout(rect);
  const { pad } = PARTY_METRICS;
  const list = { x: cards[0].x, y: pane.y, width: cards[0].width, height: pane.height };
  const top = Math.floor((pane.height - pad) / 2);
  return {
    list, message,
    current: { ...pane, height: top },
    fresh: { ...pane, y: pane.y + top + pad, height: pane.height - top - pad },
  };
}

/**
 * Which move to forget for a new one (docs/SharedPartyUI.md): the known moves in a list with DON'T LEARN under them, and beside
 * it the highlighted move's type, category, power, accuracy, PP and description over the new move's, to compare. Used by the
 * battle's level-up moves and character's TMs, tutors and level-ups outside battle.
 *
 * Picking a known move gives its position; picking DON'T LEARN, or cancelling, gives null (don't learn it). A move
 * with `forgettable: false` (an HM) says so in the prompt and isn't picked.
 *
 * Input comes through `handle(action)`; `select()` wraps `open()` in a Promise and takes the battle's InputController.
 */
export default class LearnMoveScreen extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} opts
   * @param {object} opts.theme
   * @param {import('../input/InputController.js').default|null} [opts.input] the battle's controller (null: drive with `handle`)
   * @param {{width: number, height: number}|null} [opts.screen] the logical screen: a 384×216 panel is centred on it
   * @param {import('./partyLayout.js').Rect|null} [opts.rect] lay out in this rect instead
   * @param {boolean} [opts.shade] cover the whole screen
   * @param {number} [opts.bleed] without `shade`, how far the ground goes past `rect`
   * @param {string} [opts.basePath] asset root for pictures not loaded yet
   * @param {boolean} [opts.add] add to the scene (false: the caller adds it to a container)
   */
  constructor(scene, { theme, input = null, screen = null, rect = null, shade = true, bleed = 0, basePath = '/', add = true }) {
    super(scene, 0, 0);
    this._theme = theme;
    this._input = input;
    this._shadeOn = shade;
    this._bleed = bleed;
    this._fixedRect = rect;
    this._moves = [];
    this._new = null;
    this._index = 0;
    this._note = null;
    this._opts = {};
    this._remove = null;
    this._handler = null;
    this.setVisible(false);
    this.setDepth(200);
    loadPartyArt(scene, { basePath, done: () => { if (this.scene && this.visible) this._render(); } });
    this.setScreen(screen);
    if (add) scene.add.existing(this);
  }

  /** The cursor's row: a known move's position, or the number of known moves on DON'T LEARN. */
  get index() { return this._index; }
  /** The known moves shown. */
  get moves() { return this._moves; }
  /** The new move. */
  get newMove() { return this._new; }
  /** The prompt text shown. */
  get prompt() { return this._promptText?.text ?? ''; }

  setTheme(theme) {
    this._theme = theme;
    if (this.visible) this._render();
    return this;
  }

  /** Lay out on another logical screen (another FOV); a screen given a `rect` keeps the rect. */
  setScreen(screen) {
    const width = screen?.width ?? SCREEN_WIDTH;
    const height = screen?.height ?? SCREEN_HEIGHT;
    this._screen = { width, height };
    this._rect = this._fixedRect ?? {
      x: Math.round((width - SCREEN_WIDTH) / 2), y: Math.round((height - SCREEN_HEIGHT) / 2), width: SCREEN_WIDTH, height: SCREEN_HEIGHT,
    };
    if (this.visible) this._render();
    return this;
  }

  /**
   * Show the choice.
   *
   * @param {(import('./monView.js').MoveView & {forgettable?: boolean})[]} moves the known moves
   * @param {import('./monView.js').MoveView} newMove
   * @param {{name?: string, index?: number, onPick?: (index: number|null) => void}} [opts] name: the Pokémon's
   */
  open(moves, newMove, opts = {}) {
    this._moves = moves;
    this._new = newMove;
    this._opts = opts;
    this._index = Math.max(0, Math.min(opts.index ?? 0, moves.length));
    this._note = null;
    this.setVisible(true);
    this._render();
    return this;
  }

  /**
   * The battle's way in: open, take the InputController and resolve with the pick.
   *
   * @returns {Promise<number|null>}
   */
  select(moves, newMove, opts = {}) {
    return new Promise((resolve) => {
      this._release();
      this.open(moves, newMove, { ...opts, onPick: (index) => { this._release(); resolve(index); } });
      if (this._input) {
        this._handler = action => this.handle(action);
        this._remove = this._input.push(this._handler);
      }
    });
  }

  hide() {
    this._release();
    this.setVisible(false);
    return this;
  }

  _release() {
    this._remove?.();
    this._remove = null;
    this._handler = null;
  }

  // ─── Input ────────────────────────────────────────────────────────────────

  /**
   * A UI action (up / down / confirm / cancel).
   *
   * @param {string} action
   * @returns {boolean} whether the screen used it
   */
  handle(action) {
    if (!this.visible) return false;
    if (action === 'cancel') {
      this._opts.onPick?.(null);
      return true;
    }
    if (action === 'confirm') {
      const move = this._moves[this._index];
      if (move?.forgettable === false) {
        this._note = errorText('hm');
        this._render();
      } else {
        this._opts.onPick?.(move ? this._index : null);
      }
      return true;
    }
    if (action === 'up' || action === 'down') {
      this._moveTo(moveCursor(this._index, action, { count: this._moves.length + 1, columns: 1, wrap: true }));
      return true;
    }
    return action === 'left' || action === 'right';
  }

  _moveTo(index) {
    if (index === this._index) return;
    this._index = index;
    this._note = null;
    this._render();
  }

  /** Whether pointer input counts: the screen is up and has the input. */
  get _listening() {
    return this.visible && (!this._input || (!!this._handler && this._input.isActive(this._handler)));
  }

  _pointerDown(index, pointer) {
    if (!this._listening) return;
    if (isCancelPress(pointer)) this.handle('cancel');
    else if (index != null) {
      this._moveTo(index);
      this.handle('confirm');
    }
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _render() {
    const zones = this._zones ?? [];
    // The hover / click zones outlive a redraw: one is often what caused it.
    this.remove(zones);
    this.removeAll(true);
    const scene = this.scene;
    const theme = this._theme;
    const L = learnMoveLayout(this._rect);
    if (this._shadeOn) {
      this.add(new Phaser.GameObjects.Rectangle(scene, 0, 0, this._screen.width, this._screen.height, theme.colors.shade, 0.55)
        .setOrigin(0, 0));
    }
    const area = groundArea({ shade: this._shadeOn, screen: this._screen, rect: this._rect, bleed: this._bleed });
    const ground = groundWindow(scene, theme, area);
    if (ground) this.add(ground);
    const rows = this._list(L.list);
    this._pane(L.current, this._moves[this._index] ?? null, 'FORGET');
    this._pane(L.fresh, this._new, 'NEW MOVE');

    const m = L.message;
    const msg = this._put(new Window(scene, m.x, m.y, m.width, m.height, { theme, role: 'message', add: false }));
    const size = PARTY_METRICS.promptSize;
    const y = Math.round(capsCentreY(capsInk(scene, theme, 'message', size), m.height, msg.inner.y));
    this._promptText = this._put(addText(scene, m.x + msg.inner.x + 2, m.y + y, this._promptFor(), theme, 'message',
      { size, add: false }));
    this._placeZones(zones, rows);
  }

  _promptFor() {
    if (this._note) return this._note;
    const move = this._moves[this._index];
    if (!move) return `Don't learn ${this._new?.name ?? 'the move'}?`;
    return `Forget ${move.name} for ${this._new?.name ?? 'the move'}?`;
  }

  _put(o) {
    this.add(o);
    return o;
  }

  _textOn(x, cy, str, style, { size, originX = 0, own = false }) {
    const t = this._put(addText(this.scene, x, 0, str, this._theme, style, { size, add: false })).setOrigin(originX, 0);
    return centreTextOn(t, cy, { scene: this.scene, theme: this._theme, style, size, own });
  }

  _icon(key, x, y, size, outlined) {
    const { scene } = this;
    if (!scene.textures.exists(key)) return;
    const tex = outlined ? outlinedTexture(scene, key) : key;
    placeIconOnInk(this._put(new Phaser.GameObjects.Image(scene, 0, 0, tex)), key, x, y, size);
  }

  /** The Pokémon's name, its moves, a rule and DON'T LEARN. Returns each row's rect. */
  _list(r) {
    const { scene, _theme: theme } = this;
    const inner = this._put(new Window(scene, r.x, r.y, r.width, r.height, { theme, role: 'menu', add: false })).inner;
    const left = r.x + inner.x;
    const top = r.y + inner.y;
    const lineH = Math.floor(inner.height / (SLOTS + 2.5));
    const size = Math.max(10, Math.min(13, Math.round(lineH * 0.55)));
    const iconSize = size;
    this._textOn(left + 2, top + Math.round(lineH / 2), this._opts.name ?? 'MOVES', 'windowDim', { size: size - 1 });
    const g = this._put(new Phaser.GameObjects.Graphics(scene));
    const rows = [];
    [...this._moves, null].forEach((move, i) => {
      const keep = !move;
      const y = top + lineH * (keep ? SLOTS + 1 : i + 1) + (keep ? Math.round(lineH / 2) : 0);
      const cy = y + Math.floor(lineH / 2);
      const on = i === this._index;
      if (keep) g.fillStyle(theme.colors.hpBack, 1).fillRect(left, y - Math.round(lineH / 4), inner.width, 1);
      if (on) g.fillStyle(theme.colors.highlight, 1).fillRect(left, y + 1, inner.width, lineH - 2);
      if (on) this._textOn(left + 1, cy, theme.cursor.char, 'window', { size: 10, own: true });
      rows.push({ x: left, y, width: inner.width, height: lineH });
      const x = left + 11;
      if (keep) {
        this._textOn(x, cy, "DON'T LEARN", on ? 'windowSelected' : 'window', { size });
        return;
      }
      this._icon(typeIcon(move.type).key, x, cy - Math.floor(iconSize / 2), iconSize, true);
      const style = move.forgettable === false ? 'windowDim' : on ? 'windowSelected' : 'window';
      this._textOn(x + iconSize + 4, cy, move.name, style, { size });
      const right = this._textOn(left + inner.width - 2, cy, `${move.pp}/${move.maxPp}`, style,
        { size: size - 1, originX: 1 });
      const low = ppColor(move.pp, move.maxPp);
      if (low) right.setColor(low);
    });
    return rows;
  }

  /** One move's details; with no move, what leaving the new one means. */
  _pane(r, move, title) {
    const { scene, _theme: theme } = this;
    const inner = this._put(new Window(scene, r.x, r.y, r.width, r.height, { theme, add: false })).inner;
    const left = r.x + inner.x + 2;
    const width = inner.width - 4;
    const right = left + width;
    const bottom = r.y + inner.y + inner.height;
    const size = Math.max(10, Math.min(13, Math.round(inner.height / 7)));
    const small = size - 2;
    const line = size + 3;
    let cy = r.y + inner.y + Math.round(line / 2);
    if (!move) {
      this._textOn(left, cy, 'KEEP ALL MOVES', 'window', { size });
      this._words(left, cy + line, width, bottom, `${this._opts.name ?? 'The POKéMON'} keeps its moves and doesn't learn ${this._new?.name}.`, size);
      return;
    }
    this._textOn(left, cy, move.name, 'window', { size });
    this._textOn(right, cy, title, 'windowDim', { size: small, originX: 1 });
    // Type and category, each its icon and its name.
    cy += line + 1;
    const icon = size;
    const type = typeIcon(move.type).key;
    this._icon(type, left, cy - Math.floor(icon / 2), icon, true);
    this._textOn(left + icon + 3, cy, move.type, 'window', { size: small });
    const mid = left + Math.round(width / 2);
    this._icon(categoryIcon(move.category).key, mid, cy - Math.floor(icon / 2), icon, false);
    this._textOn(mid + icon + 3, cy, String(move.category ?? 'status').toUpperCase(), 'window', { size: small });
    cy += line;
    const third = width / 3;
    [['POWER', move.power || '—'], ['ACC', move.accuracy || '—'], ['PP', move.maxPp ?? '—']].forEach(([label, value], i) => {
      const x = Math.round(left + third * i);
      const t = this._textOn(x, cy, label, 'windowDim', { size: small });
      this._textOn(x + t.displayWidth + 4, cy, String(value), 'window', { size: small });
    });
    cy += Math.round(line / 2) + 1;
    this._put(new Phaser.GameObjects.Graphics(scene)).fillStyle(theme.colors.hpBack, 1).fillRect(left, cy, width, 1);
    this._words(left, cy + 3, width, bottom, move.description, size - 1);
  }

  /** Wrapped text down to `bottom`, smaller when it doesn't fit. */
  _words(x, y, width, bottom, words, size) {
    if (!words) return;
    for (let s = size; ; s--) {
      const t = addText(this.scene, x, y, words, this._theme, 'window', { size: s, wrap: width, add: false });
      if (t.displayHeight <= bottom - y + 2 || s <= 8) { this.add(t); return; }
      t.destroy();
    }
  }

  /** The hover / click zones over the rows, and one over the whole screen for a right click. */
  _placeZones(zones, rows) {
    const all = [{ x: 0, y: 0, ...this._screen }, ...rows];
    while (zones.length < all.length) {
      const index = zones.length - 1; // the first is the screen's
      const zone = new Phaser.GameObjects.Zone(this.scene, 0, 0, 1, 1).setOrigin(0, 0);
      zone.setInteractive(index >= 0 ? { useHandCursor: true } : undefined);
      if (index >= 0) zone.on('pointerover', () => { if (this._listening) this._moveTo(index); });
      zone.on('pointerdown', pointer => this._pointerDown(index >= 0 ? index : null, pointer));
      zones.push(zone);
    }
    zones.forEach((zone, i) => {
      const r = all[i];
      zone.setVisible(!!r);
      if (r) zone.setPosition(r.x, r.y).setSize(r.width, r.height);
    });
    this._zones = zones;
    this.add(zones);
  }

  destroy(fromScene) {
    this._release();
    super.destroy(fromScene);
  }
}
