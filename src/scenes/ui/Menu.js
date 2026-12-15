import Phaser from 'phaser';
import Window from './Window.js';
import { addText, setTextStyle, inkBounds } from './UiText.js';
import { moveCursor, scrollTop } from './cursor.js';
import { isCancelPress } from '../input/pointer.js';

/** Cursor offsets from `Menu#_cursorDy`, by theme, cursor glyph and text size: one measure per kind of menu. */
const CURSOR_DY = new Map();
/** How far in from the window's right edge the ▲ / ▼ scroll markers start. */
const MARKER_INSET = 10;

/**
 * A themed window with a grid of options and a cursor: the command menu, the move list, the bag, yes / no.
 * It only shows and navigates; `select()` resolves with the confirmed entry (disabled ones too, so the caller
 * can say why it can't be picked) or null on cancel, and the menu stays on screen until `hide()`.
 *
 * ```js
 * const menu = new Menu(scene, { x: 202, y: 132, width: 118, height: 48 }, {
 *   theme, input, columns: 2, items: [{ label: 'FIGHT' }, { label: 'BAG' }, { label: 'POKéMON' }, { label: 'RUN' }],
 * });
 * const picked = await menu.select(); // { index, item } | null
 * ```
 *
 * The pointer works too, while the menu has the input: hovering an entry moves the cursor there, clicking it
 * picks it (as confirm), a right click cancels, and the wheel or the ▲ / ▼ markers scroll a long list.
 */
export default class Menu extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect
   * @param {object} opts
   * @param {import('./themes.js').Theme} opts.theme
   * @param {import('../input/InputController.js').default} opts.input
   * @param {{label: string, disabled?: boolean, value?: *, detail?: string, cancel?: boolean}[]} [opts.items]
   *   an item with `cancel: true` resolves null when picked, as Cancel does
   * @param {number} [opts.columns=1]
   * @param {number[]} [opts.columnWidths] widths of the columns but the last (default: an even split)
   * @param {number} [opts.rowHeight=16]
   * @param {number} [opts.rows] visible rows (a single column scrolls past them)
   * @param {string} [opts.role='menu'] window role in the theme
   * @param {boolean} [opts.cancel=true] whether Cancel resolves null
   * @param {(index: number, item: object) => void} [opts.onMove] called when the cursor moves (detail panes)
   * @param {number} [opts.textSize] logical font size
   */
  constructor(scene, rect, opts) {
    super(scene, rect.x, rect.y);
    this._rect = rect;
    this._opts = { columns: 1, rowHeight: 16, role: 'menu', cancel: true, ...opts };
    this._theme = opts.theme;
    this._input = opts.input;
    this._items = [];
    this._cells = [];
    this._index = 0;
    this._top = 0;
    this._remove = null;
    /** The input handler while `select()` waits, so pointer input can ask whether the menu has the input. */
    this._handler = null;
    /** Hover / click zones, one per drawn entry (pooled; `itemIndex` says which entry). */
    this._hits = [];
    this._window = new Window(scene, 0, 0, rect.width, rect.height, { theme: this._theme, role: this._opts.role, add: false });
    this.add(this._window);
    this._cursor = addText(scene, 0, 0, this._theme.cursor.char, this._theme, 'window', { size: 10, add: false });
    this.add(this._cursor);
    this.setDepth(110);
    scene.add.existing(this);
    this.setItems(opts.items || []);
  }

  get index() { return this._index; }
  get items() { return this._items; }

  /** Replace the entries; the cursor stays on the same index when it still exists. */
  setItems(items, index = this._index) {
    this._items = items;
    this._index = Math.max(0, Math.min(index, items.length - 1));
    this._top = 0;
    this._render();
    return this;
  }

  /** Move and resize the menu (a new layout, e.g. another FOV); its items and cursor stay. */
  setRect(rect) {
    this._rect = rect;
    this.setPosition(rect.x, rect.y);
    this._window.resize(rect.width, rect.height);
    this._render();
    return this;
  }

  setTheme(theme) {
    this._theme = theme;
    this._opts.theme = theme;
    this._window.setTheme(theme);
    this._cursor.setText(theme.cursor.char);
    setTextStyle(this._cursor, theme);
    this._render();
    return this;
  }

  /** Move the cursor to an index. */
  setIndex(index) {
    this._index = Math.max(0, Math.min(index, this._items.length - 1));
    this._render();
    this._opts.onMove?.(this._index, this._items[this._index]);
    return this;
  }

  /**
   * Show the menu and wait for a choice.
   *
   * @returns {Promise<{index: number, item: object}|null>}
   */
  select() {
    this.setVisible(true);
    this._opts.onMove?.(this._index, this._items[this._index]);
    return new Promise((resolve) => {
      this._remove?.();
      this._handler = (action) => {
        if (action === 'confirm') {
          this._release();
          const item = this._items[this._index];
          // A CANCEL entry (`cancel: true`) is the way back for a pointer or a touch: picking it is Cancel.
          resolve(item?.cancel ? null : { index: this._index, item });
        } else if (action === 'cancel') {
          if (!this._opts.cancel) return;
          this._release();
          resolve(null);
        } else {
          const next = moveCursor(this._index, action, {
            count: this._items.length, columns: this._opts.columns, wrap: this._opts.columns === 1,
          });
          if (next !== this._index) this.setIndex(next);
        }
      };
      this._remove = this._input.push(this._handler);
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

  // ─── Pointer ──────────────────────────────────────────────────────────────

  /** Whether pointer input counts now: `select()` is waiting and the menu has the input. */
  get _listening() {
    return !!this._handler && this.visible && this._input.isActive(this._handler);
  }

  /** The hover / click zone for the k-th drawn entry (made as needed). */
  _hitZone(k) {
    let zone = this._hits[k];
    if (!zone) {
      zone = new Phaser.GameObjects.Zone(this.scene, 0, 0, 1, 1).setOrigin(0, 0);
      zone.setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => this._pointerOver(zone.itemIndex));
      zone.on('pointerdown', pointer => this._pointerDown(zone.itemIndex, pointer));
      zone.on('wheel', (pointer, dx, dy) => this._wheel(dy));
      this._hits[k] = zone;
      this.add(zone);
    }
    return zone;
  }

  _pointerOver(index) {
    if (!this._listening || index === this._index) return;
    this.setIndex(index);
  }

  _pointerDown(index, pointer) {
    if (!this._listening) return;
    if (isCancelPress(pointer)) {
      this._handler('cancel');
      return;
    }
    if (index !== this._index) this.setIndex(index);
    this._handler('confirm');
  }

  /** The wheel moves a one-column list's cursor a row. */
  _wheel(dy) {
    if (!this._listening || this._opts.columns !== 1 || !dy) return;
    const next = Math.max(0, Math.min(this._items.length - 1, this._index + Math.sign(dy)));
    if (next !== this._index) this.setIndex(next);
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _render() {
    for (const c of this._cells) c.destroy();
    this._cells = [];
    const { columns, rowHeight } = this._opts;
    const inner = this._window.inner;
    const colWidth = (inner.width - 8) / columns;
    const widths = this._opts.columnWidths;
    const colX = col => (widths ? widths.slice(0, col).reduce((a, b) => a + b, 0) : col * colWidth);
    const visible = this._opts.rows ?? Math.max(1, Math.floor(inner.height / rowHeight));
    if (columns === 1) this._top = scrollTop(this._index, this._top, visible);
    const first = columns === 1 ? this._top : 0;
    const last = columns === 1 ? Math.min(this._items.length, first + visible) : this._items.length;
    const scrolls = columns === 1 && this._items.length > visible;
    // Details end clear of the ▲ / ▼ markers when the list scrolls.
    const detailRight = scrolls ? Math.min(inner.x + inner.width, this._rect.width - MARKER_INSET - 1) : inner.x + inner.width;
    for (let i = first; i < last; i++) {
      const item = this._items[i];
      const row = Math.floor((i - first) / columns);
      const col = (i - first) % columns;
      const x = inner.x + 8 + colX(col);
      const y = inner.y + row * rowHeight;
      const style = item.disabled ? 'windowDim' : i === this._index ? 'windowSelected' : 'window';
      const label = addText(this.scene, x, y, item.label, this._theme, style, { size: this._opts.textSize, add: false });
      this._cells.push(label);
      this.add(label);
      if (item.detail) {
        const d = addText(this.scene, detailRight, y, item.detail, this._theme, style,
          { size: this._opts.textSize, add: false });
        d.setOrigin(1, 0);
        this._cells.push(d);
        this.add(d);
      }
      if (i === this._index) this._cursor.setPosition(x - 8, y + this._cursorDy());
      // The entry's hover / click zone: its whole cell, cursor gap included.
      const left = inner.x + colX(col);
      const right = col + 1 < columns ? inner.x + colX(col + 1) : inner.x + inner.width;
      const zone = this._hitZone(i - first);
      zone.itemIndex = i;
      zone.setPosition(left, y).setSize(right - left, rowHeight).setVisible(true);
    }
    for (const zone of this._hits.slice(Math.max(0, last - first))) zone.setVisible(false);
    this._cursor.setVisible(this._items.length > 0);
    // More above / below in a scrolling list (clicking one scrolls a row).
    if (scrolls) {
      if (first > 0) this._marker('▲', inner.y - 4, first - 1);
      if (last < this._items.length) this._marker('▼', inner.y + inner.height - 6, last);
    }
  }

  /**
   * How far below a label's top the cursor goes, so the two are centred on each other: measured on the drawn
   * pixels (the cursor glyph can come from another font than the labels), once per theme and text size.
   * 2 when the text can't be measured.
   */
  _cursorDy() {
    const key = `${this._theme.key}|${this._theme.cursor.char}|${this._opts.textSize ?? ''}`;
    if (CURSOR_DY.has(key)) return CURSOR_DY.get(key);
    const label = addText(this.scene, 0, 0, 'HE', this._theme, 'window', { size: this._opts.textSize, add: false });
    const labelInk = inkBounds(label);
    label.destroy();
    const cursorInk = inkBounds(this._cursor);
    if (!labelInk || !cursorInk) return 2;
    const dy = Math.round((labelInk.top + labelInk.bottom) / 2 - (cursorInk.top + cursorInk.bottom) / 2);
    CURSOR_DY.set(key, dy);
    return dy;
  }

  _marker(char, y, index) {
    const t = addText(this.scene, this._rect.width - MARKER_INSET, y, char, this._theme, 'window', { size: 8, add: false });
    t.setInteractive({ useHandCursor: true });
    t.on('pointerdown', () => { if (this._listening) this.setIndex(index); });
    this._cells.push(t);
    this.add(t);
  }

  destroy(fromScene) {
    this._release();
    super.destroy(fromScene);
  }
}
