import Phaser from 'phaser';
import Window from './Window.js';
import { addText, setTextStyle, centreTextOn } from './UiText.js';
import { scrollBar, cursorInView, wheelScrolls, SCROLL_BAR_W } from './scrollBar.js';
import { moveCursor, scrollTop } from './cursor.js';
import { isCancelPress } from '../input/pointer.js';

/** How far in from the window's right edge the scroll bar starts. */
const BAR_INSET = SCROLL_BAR_W + 4;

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
 * The rows are centred in the window's height, and each label (its detail and the cursor too) in its row.
 *
 * The pointer works too, while the menu has the input: hovering an entry moves the cursor there, clicking it
 * picks it (as confirm), a right click cancels, and the wheel or the scroll bar scrolls a long list.
 */
export default class Menu extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {{x: number, y: number, width: number, height: number}} rect
   * @param {object} opts
   * @param {import('./themes.js').Theme} opts.theme
   * @param {import('../input/InputController.js').default} opts.input
   * @param {{label: string, disabled?: boolean, value?: *, detail?: string, detailColor?: string, detailSize?: number, cancel?: boolean}[]} [opts.items]
   *   an item with `cancel: true` resolves null when picked, as Cancel does
   * @param {number} [opts.columns=1]
   * @param {number[]} [opts.columnWidths] widths of the columns but the last (default: an even split)
   * @param {number} [opts.rowHeight=16]
   * @param {number} [opts.rows] visible rows (a single column scrolls past them)
   * @param {string} [opts.role='menu'] window role in the theme
   * @param {boolean} [opts.cancel=true] whether Cancel resolves null
   * @param {(index: number, item: object) => void} [opts.onMove] called when the cursor moves (detail panes)
   * @param {import('./BackButton.js').default} [opts.above] a BACK button over the menu: while it shows, Up from the
   *   top row goes to it, Confirm there is Cancel, and Down comes back
   * @param {(action: string) => boolean} [opts.onAction] gets each action first; true when it has dealt with it
   * @param {(index: number|null) => void} [opts.onPick] for a menu something else moves (`input: null`, no `select()`): the
   *   pointer works all the time, a click gives the entry's index and a right click null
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
    /** Whether the cursor is on the button over the menu (`above`). */
    this._onAbove = false;
    /** The input handler while `select()` waits, so pointer input can ask whether the menu has the input. */
    this._handler = null;
    /** Hover / click zones, one per drawn entry (pooled; `itemIndex` says which entry). */
    this._hits = [];
    this._window = new Window(scene, 0, 0, rect.width, rect.height, { theme: this._theme, role: this._opts.role, add: false });
    this.add(this._window);
    this._cursor = addText(scene, 0, 0, this._theme.cursor.char, this._theme, 'window', { size: 10, add: false });
    this.add(this._cursor);
    /** Where the cursor was last centred: `{ mid, y }` (see `_placeCursor`). */
    this._cursorAt = null;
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
    this._cursorAt = null;
    this._render();
    return this;
  }

  /** Move the cursor to an index. */
  setIndex(index) {
    this._setAbove(false);
    this._index = Math.max(0, Math.min(index, this._items.length - 1));
    this._render();
    this._opts.onMove?.(this._index, this._items[this._index]);
    return this;
  }

  /** Move the cursor to the button over the menu, or back to the entry it left. */
  _setAbove(on) {
    if (on === this._onAbove) return;
    this._onAbove = on;
    this._opts.above.setFocus(on);
    this._render();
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
      this._resolve = resolve;
      this._handler = (press) => {
        if (this._opts.onAction?.(press)) return;
        const action = this._onAbove && press === 'confirm' ? 'cancel' : press;
        if (this._onAbove && action !== 'cancel') {
          if (action === 'down') this._setAbove(false);
        } else if (action === 'confirm') {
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
          else if (action === 'up' && this._opts.above?.visible) this._setAbove(true);
        }
      };
      this._remove = this._input.push(this._handler);
    });
  }

  /** End the wait of `select()` with a value that isn't one of its entries (a button beside the menu). */
  finish(value) {
    const resolve = this._handler && this._resolve;
    if (!resolve) return;
    this._release();
    resolve({ index: this._index, item: { value } });
  }

  hide() {
    this._release();
    this.setVisible(false);
    return this;
  }

  _release() {
    this._setAbove(false);
    this._remove?.();
    this._remove = null;
    this._handler = null;
  }

  // ─── Pointer ──────────────────────────────────────────────────────────────

  /** Whether pointer input counts now: `select()` is waiting and the menu has the input, or `onPick` takes it. */
  get _listening() {
    if (this._opts.onPick) return this.visible;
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
    if (!this._listening || (index === this._index && !this._onAbove)) return;
    this.setIndex(index);
  }

  _pointerDown(index, pointer) {
    if (!this._listening) return;
    const { onPick } = this._opts;
    if (isCancelPress(pointer)) {
      if (onPick) onPick(null);
      else this._handler('cancel');
      return;
    }
    if (index !== this._index || this._onAbove) this.setIndex(index);
    if (onPick) {
      onPick(index);
      return;
    }
    this._handler('confirm');
  }

  /** The wheel moves a one-column list's cursor a row; a list with a scroll bar scrolls instead (`scrollBar`). */
  _wheel(dy) {
    if (!this._listening || this._opts.columns !== 1 || !dy || wheelScrolls(this.scene)) return;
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
    // Details end clear of the scroll bar when the list scrolls.
    const detailRight = scrolls ? Math.min(inner.x + inner.width, this._rect.width - BAR_INSET - 3) : inner.x + inner.width;
    // The rows the window holds (drawn or not, so a short list still starts at the top) stand centred in it.
    const rows = Math.max(visible, Math.ceil((last - first) / columns));
    const top = inner.y + Math.floor((inner.height - rows * rowHeight) / 2);
    for (let i = first; i < last; i++) {
      const item = this._items[i];
      const row = Math.floor((i - first) / columns);
      const col = (i - first) % columns;
      const x = inner.x + 8 + colX(col);
      const y = top + row * rowHeight;
      const mid = y + rowHeight / 2;
      const style = item.disabled ? 'windowDim' : i === this._index && !this._onAbove ? 'windowSelected' : 'window';
      const label = addText(this.scene, x, y, item.label, this._theme, style, { size: this._opts.textSize, add: false });
      centreTextOn(label, mid, { scene: this.scene, theme: this._theme, style, size: this._opts.textSize });
      this._cells.push(label);
      this.add(label);
      if (item.detail) {
        // At the right of its own column.
        const right = col + 1 < columns ? inner.x + colX(col + 1) - 6 : detailRight;
        const size = item.detailSize ?? this._opts.textSize;
        const d = addText(this.scene, right, y, item.detail, this._theme, style, { size, add: false });
        if (item.detailColor) d.setColor(item.detailColor);
        d.setOrigin(1, 0);
        centreTextOn(d, mid, { scene: this.scene, theme: this._theme, style, size });
        this._cells.push(d);
        this.add(d);
      }
      if (i === this._index) this._placeCursor(x - 8, mid);
      // The entry's hover / click zone: its whole cell, cursor gap included.
      const left = inner.x + colX(col);
      const right = col + 1 < columns ? inner.x + colX(col + 1) : inner.x + inner.width;
      const zone = this._hitZone(i - first);
      zone.itemIndex = i;
      zone.setPosition(left, y).setSize(right - left, rowHeight).setVisible(true);
    }
    for (const zone of this._hits.slice(Math.max(0, last - first))) zone.setVisible(false);
    this._cursor.setVisible(this._items.length > 0 && !this._onAbove);
    if (scrolls) this._scrollBar(visible);
  }

  /**
   * Put the cursor on a row, its glyph centred on the row's middle. The glyph's pixels are read once: moving a whole
   * number of pixels from there keeps it centred.
   */
  _placeCursor(x, mid) {
    const at = this._cursorAt;
    if (at && Number.isInteger(mid - at.mid)) {
      this._cursor.y = at.y + mid - at.mid;
    } else {
      this._cursor.setOrigin(0, 0);
      centreTextOn(this._cursor, mid, { scene: this.scene, theme: this._theme, size: 10, own: true });
      this._cursorAt = { mid, y: this._cursor.y };
    }
    this._cursor.x = x;
  }

  /** The bar beside a list with more rows than show. */
  _scrollBar(visible) {
    const { inner } = this._window;
    const count = this._items.length;
    const css = this._theme.text.windowDim?.color ?? this._theme.text.window.color;
    const parts = scrollBar(this.scene, {
      x: this._rect.width - BAR_INSET, y: inner.y, height: inner.height, count, visible, top: this._top,
      colors: { track: this._theme.colors.highlight, thumb: Number.parseInt(css.slice(1), 16) },
      listening: () => this._listening,
      onScroll: (top) => {
        this._top = top;
        this.setIndex(cursorInView(this._index, { top, visible, count }));
      },
    });
    this._cells.push(...parts);
    this.add(parts);
  }

  destroy(fromScene) {
    this._onAbove = false; // nothing to redraw, and the button may be gone already
    this._release();
    super.destroy(fromScene);
  }
}
