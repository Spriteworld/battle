import Phaser from 'phaser';
import Window from './Window.js';
import Menu from './Menu.js';
import { addText, centreTextOn, capsInk, capsCentreY } from './UiText.js';
import { scrollTop } from './cursor.js';
import { followDevice, keyHint } from '../input/buttonLabels.js';
import { tapZone } from './tapZone.js';
import { scrollBar, cursorInView } from './scrollBar.js';
import { inkBox } from './outlineTexture.js';
import { ensureTexture } from '../party/textureLoader.js';
import { PARTY_METRICS } from '../party/partyLayout.js';

/**
 * The pieces a full-screen menu is drawn from (docs/UI.md): a pager (◄ NAME ► with a pip or an icon per page), a tab
 * strip, a list with a highlight bar, a keys box and a message box along the bottom, all kit windows in logical px.
 */

/** An open page's icon in an icon row (`iconRow`, the pager's): the bag's pocket tiles are 14 art px. */
export const ICON_ROW_OPEN = 14;
/** The message box: two lines of the prompt's text. */
export const MESSAGE_H = 42;
/** A tab strip's height (`KitPanel.tabs`). */
export const TAB_H = 24;

/** Logical px kept clear on each side of a tab's label. */
const TAB_PAD = 8;

/**
 * A tab strip's cells across `total` px, as `{ x, width }` from its left: equal cells while every label (`widths`,
 * logical px) fits its cell with TAB_PAD each side, else each cell its label plus the padding, the spare width
 * shared out evenly (and squeezed evenly when there is none).
 * @param {number[]} widths
 * @param {number} total
 * @returns {{x: number, width: number}[]}
 */
export function tabCells(widths, total) {
  const equal = total / widths.length;
  const need = widths.map(w => w + TAB_PAD * 2);
  const cellWidths = need.every(w => w <= equal)
    ? widths.map(() => equal)
    : need.map(w => w + (total - need.reduce((a, b) => a + b, 0)) / widths.length);
  let x = 0;
  return cellWidths.map(width => { const c = { x, width }; x += width; return c; });
}

/**
 * The column layout (logical px): a pager, a card and a keys box down the left, as wide as the POKéMON screen's
 * cards, a list on the right where its detail pane goes, the message box along the bottom, and a small menu's
 * place over the message box's right end (as the POKéMON screen's action menu). The windows reach the rect's edges
 * as the message box does, `pad` apart.
 * @param {{x: number, y: number, width: number, height: number}} rect
 * @param {{menuRows?: number, hintsHeight?: number, pagerHeight?: number}} [opts]
 */
export function columnLayout(rect, { menuRows = 3, hintsHeight = 44, pagerHeight = 40 } = {}) {
  const { pad, menuWidth, menuRow } = PARTY_METRICS;
  const left = Math.round(Math.max(132, Math.min(200, rect.width * 0.4)));
  const top = rect.y;
  const bottom = rect.y + rect.height - MESSAGE_H - pad;
  const x = rect.x;
  const pager = { x, y: top, width: left, height: pagerHeight };
  const hints = { x, y: bottom - hintsHeight, width: left, height: hintsHeight };
  // pagerHeight 0: no pager (a tab strip over the whole layout instead), the card from the top.
  const cardY = pagerHeight ? pager.y + pager.height + pad : top;
  const card = { x, y: cardY, width: left, height: hints.y - pad - cardY };
  const listX = x + left + pad;
  const list = { x: listX, y: top, width: rect.x + rect.width - listX, height: bottom - top };
  const message = { x: rect.x, y: rect.y + rect.height - MESSAGE_H, width: rect.width, height: MESSAGE_H };
  const menuHeight = menuRows * menuRow + 10;
  const menu = { x: rect.x + rect.width - menuWidth - 2, y: rect.y + rect.height - menuHeight - 2, width: menuWidth, height: menuHeight };
  return { pager, card, hints, list, message, menu };
}

/** Colour `a` moved `t` (0–1) of the way to colour `b` (0xrrggbb numbers). */
export function mixColor(a, b, t) {
  const ch = (shift) => {
    const x = (a >> shift) & 0xff;
    const y = (b >> shift) & 0xff;
    return Math.round(x + (y - x) * t) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}

/** How far the cursor row's bar is pulled from the theme's highlight towards the text colour: fill, then edge. */
export const CURSOR_BAR_MIX = Object.freeze({ fill: 0.18, edge: 0.55 });

/** Text as the Gen 3 menus show it: capitals, with POKé's é kept small. */
export function gen3Caps(label) {
  return String(label ?? '').toUpperCase().replace(/É/g, 'é');
}

/**
 * One build of a kit screen: the container and the theme, and the pieces drawn into it. Make a new one per build,
 * once the last one's container is destroyed. Character's menus (its `kitPanel.js`) and the battle's bag use it.
 */
export class KitPanel {
  /**
   * @param {object} opts
   * @param {Phaser.Scene} opts.scene
   * @param {object} opts.theme
   * @param {Phaser.GameObjects.Container} opts.root - what the pieces go in, laid out in its own px
   * @param {string} [opts.basePath] - asset root for the art not loaded yet
   * @param {() => boolean} [opts.listening] - whether clicks count now (`zone`)
   */
  constructor({ scene, theme, root, basePath = '/', listening = () => true }) {
    this.scene = scene;
    this.theme = theme;
    this.root = root;
    this.basePath = basePath;
    this.listening = listening;
    /** The last list's scroll bar (`scrollBar`), for a screen that puts more over the list. */
    this.scroller = [];
  }

  /** True while this build is on screen (a texture that loads later draws only then). */
  get live() {
    return !!this.root.scene;
  }

  add(obj) {
    this.root.add(obj);
    return obj;
  }

  /** A spot to click or tap over r (`tapZone`), above what is drawn so far. */
  zone(r, onPress) {
    return this.add(tapZone(this.scene, r, onPress, () => this.listening()));
  }

  text(x, y, str, style, { size, ...opts } = {}) {
    return this.add(addText(this.scene, x, y, str, this.theme, style, { size, add: false, ...opts }));
  }

  /** A text centred on the line cy (`originX` 1 right-aligns at x, 0.5 centres). */
  textOn(x, cy, str, style, { size, own = false, originX = 0, ...opts } = {}) {
    const t = this.text(x, 0, str, style, { size, ...opts }).setOrigin(originX, 0);
    return centreTextOn(t, cy, { scene: this.scene, theme: this.theme, style, size, own });
  }

  /** A kit window on r ('menu', 'info', 'message' or the default role). */
  window(r, role) {
    return this.add(new Window(this.scene, r.x, r.y, r.width, r.height, { theme: this.theme, role, add: false }));
  }

  graphics() {
    return this.add(new Phaser.GameObjects.Graphics(this.scene));
  }

  /** A colour from the theme's text colour for a style (`#rrggbb` → number). */
  ink(style) {
    const css = this.theme.text?.[style]?.color ?? '#484848';
    return Number.parseInt(css.slice(1), 16);
  }

  /** Canvas pixels per logical px: the camera's zoom times the container's scale. */
  canvasScale() {
    const m = this.root.getWorldTransformMatrix?.();
    const own = m ? Math.hypot(m.a, m.b) : 1;
    const zoom = this.scene.cameras?.main?.zoom ?? 1;
    return (own > 0 ? own : 1) * (zoom > 0 ? zoom : 1);
  }

  /**
   * Pixel art centred on (cx, cy), at the most whole canvas pixels per art pixel that keep it within `size`
   * logical px (`frame` crops a sheet to its first `frame.width` × `frame.height`; `shrink` lets it go under one
   * canvas pixel per art pixel, where even that is too big; `ink` fits and centres its drawn part, not its clear
   * margins, at one logical px per art pixel at most: the party icons). Loaded first when the scene
   * doesn't have it; `fallback` is drawn instead when it can't be, and `onMissing` told.
   * @param {{key: string, path: string}} tex
   */
  art(tex, cx, cy, size, { fallback = null, onMissing = null, frame = null, shrink = false, ink = false } = {}) {
    const { scene } = this;
    const img = this.add(new Phaser.GameObjects.Image(scene, cx, cy, '__DEFAULT').setVisible(false));
    const show = (key) => {
      if (!img.scene || !this.live || !scene.textures.exists(key)) return;
      img.setTexture(key, frame ? 0 : undefined).setVisible(true);
      const src = scene.textures.get(key)?.getSourceImage?.();
      const w = frame?.width ?? src?.width ?? 24;
      const h = frame?.height ?? src?.height ?? 24;
      if (frame) img.setCrop(0, 0, w, h).setDisplayOrigin(w / 2, h / 2);
      const k = this.canvasScale();
      const box = ink ? inkBox(scene, key) : null;
      const fit = box
        ? Math.min((size * k) / Math.max(w * box.width, h * box.height), Math.max(1, k))
        : (size * k) / Math.max(w, h);
      if (box) img.setOrigin(box.x + box.width / 2, box.y + box.height / 2);
      img.setScale((fit < 1 && shrink ? fit : Math.max(1, Math.floor(fit))) / k);
    };
    if (fallback && scene.load?.on && !scene.textures.exists(tex.key)) {
      const failed = (file) => {
        if (file?.key !== tex.key) return;
        scene.load.off('loaderror', failed);
        onMissing?.(tex);
        if (ensureTexture(scene, fallback, { basePath: this.basePath, done: show })) show(fallback.key);
      };
      scene.load.on('loaderror', failed);
      scene.load.once(`filecomplete-image-${tex.key}`, () => scene.load.off('loaderror', failed));
    }
    if (ensureTexture(scene, tex, { basePath: this.basePath, done: show })) show(tex.key);
    return img;
  }

  /** A row of pips centred on cx: the `index`th filled, or each that `index(i)` says (the badges). */
  pips(cx, y, count, index, { size = 6, gap = 5 } = {}) {
    const filled = typeof index === 'function' ? index : i => i === index;
    const span = count * size + (count - 1) * gap;
    const x0 = Math.round(cx - span / 2);
    const g = this.graphics();
    for (let i = 0; i < count; i++) {
      const x = x0 + i * (size + gap);
      if (filled(i)) g.fillStyle(this.ink('window'), 1).fillRect(x, y, size, size);
      else {
        g.fillStyle(this.theme.colors.highlight, 1).fillRect(x, y, size, size)
          .lineStyle(1, this.ink('windowDim'), 1).strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
      }
    }
    return g;
  }

  /**
   * A row of icons centred on (cx, cy), one per page: the open one (`index`) `open` px, the rest `other` px, as
   * `icon(i, isOpen)` gives them (the bag's pockets). With `onPick` a click on one calls it with its index.
   * @param {(i: number, isOpen: boolean) => {key: string, path: string}} icon
   * @returns {{x: number, y: number, width: number, height: number}[]} each icon's spot, reaching halfway to the next
   */
  iconRow(cx, cy, count, index, icon, { open = ICON_ROW_OPEN, other = 10, gap = 4, onPick = null } = {}) {
    const spots = [];
    const span = open + (count - 1) * (other + gap);
    let x = Math.round(cx - span / 2);
    for (let i = 0; i < count; i++) {
      const size = i === index ? open : other;
      this.art(icon(i, i === index), x + size / 2, cy, size);
      spots.push({ x: x - gap / 2, y: cy - open / 2 - 3, width: size + gap, height: open + 6 });
      x += size + gap;
    }
    if (onPick) spots.forEach((r, i) => this.zone(r, () => onPick(i)));
    return spots;
  }

  /**
   * ◄ LABEL ►, and under it a pip per page with this one filled (DEBUG's tabs) or, given `icons`, an icon per page
   * with this one's in colour (the bag's pockets: `iconRow`, as tall as the pager is made for it).
   * `arrows` false leaves ◄ ► out (the cursor is on a tab strip, whose keys they are then).
   * With `onPage` a click on its left or right half calls it with the page before or after, on an icon with that page.
   * @param {{icons?: (i: number, isOpen: boolean) => {key: string, path: string}, arrows?: boolean,
   *   onPage?: (i: number) => void}} [opts]
   * @returns {{x: number, y: number, width: number, height: number}[]} the icons' spots (`iconRow`)
   */
  pager(r, label, index, count, { icons = null, arrows = true, onPage = null } = {}) {
    const inner = this.window(r).inner;
    const line = r.y + inner.y + 7;
    if (arrows) {
      this.textOn(r.x + inner.x, line, '◄', 'window', { size: 10, own: true });
      this.textOn(r.x + inner.x + inner.width, line, '►', 'window', { size: 10, own: true, originX: 1 });
    }
    this.textOn(r.x + r.width / 2, line, label, 'window', { size: 12, originX: 0.5 });
    if (onPage) {
      const half = r.width / 2;
      this.zone({ ...r, width: half }, () => onPage((index + count - 1) % count));
      this.zone({ ...r, x: r.x + half, width: half }, () => onPage((index + 1) % count));
    }
    if (icons) {
      return this.iconRow(r.x + r.width / 2, r.y + inner.y + inner.height - ICON_ROW_OPEN / 2, count, index, icons, { onPick: onPage });
    }
    this.pips(r.x + r.width / 2, r.y + inner.y + inner.height - 7, count, index);
    return [];
  }

  /**
   * A tab strip (`TAB_H` tall): each label in an equal cell, or, when a label would not fit its equal cell, each in a
   * cell as wide as the label with the spare width shared out evenly (`tabCells`); the open one on the cursor bar.
   * `focused` (the cursor on the strip, `TabCursor.onTabs`) puts the theme's cursor before the open tab and ◄ ► at
   * the strip's ends; without it the other tabs are dim. With `onTab` a click on a tab calls it with its index, on ◄ ►
   * with the tab before or after.
   * @param {object} r
   * @param {string[]} labels - drawn as they are (pass them through gen3Caps first)
   * @param {{open: number, focused: boolean, onTab?: (i: number) => void}} opts
   * @returns {{x: number, width: number}[]} where each tab is, across the panel
   */
  tabs(r, labels, { open, focused, onTab = null }) {
    const inner = this.window(r).inner;
    const cy = r.y + inner.y + inner.height / 2;
    const left = r.x + inner.x + 12;
    const g = this.graphics();
    const texts = labels.map((name, i) => {
      const style = i === open ? 'windowSelected' : focused ? 'window' : 'windowDim';
      return this.textOn(0, cy, name, style, { size: 12, originX: 0.5 });
    });
    const cells = tabCells(texts.map(t => t.displayWidth), inner.width - 24);
    texts.forEach((label, i) => {
      const isOpen = i === open;
      const { x, width } = cells[i];
      const mid = left + x + width / 2;
      label.setX(mid);
      if (isOpen) this.cursorBar(g, Math.round(left + x + 2), r.y + inner.y + 1, Math.round(width - 4), inner.height - 2);
      if (isOpen && focused) {
        this.textOn(Math.round(mid - label.displayWidth / 2 - 10), cy, this.theme.cursor.char, 'window', { size: 10, own: true });
      }
    });
    if (focused) {
      this.textOn(r.x + inner.x + 2, cy, '◄', 'window', { size: 10, own: true });
      this.textOn(r.x + inner.x + inner.width - 2, cy, '►', 'window', { size: 10, own: true, originX: 1 });
    }
    const spots = cells.map(({ x, width }) => ({ x: left + x, width }));
    if (onTab) {
      // The strip's whole height, frame and all: a finger needs the room.
      const n = labels.length;
      spots.forEach((spot, i) => this.zone({ ...spot, y: r.y, height: r.height }, () => onTab(i)));
      if (focused) {
        const end = left - r.x;
        this.zone({ ...r, width: end }, () => onTab((open + n - 1) % n));
        this.zone({ ...r, x: r.x + r.width - end, width: end }, () => onTab((open + 1) % n));
      }
    }
    return spots;
  }

  /** `textOn` for a key hint, written for the keyboard: in the names of the device in use, and changing with it. */
  hintOn(x, cy, hint, style, opts) {
    return followDevice(this.textOn(x, cy, keyHint(hint), style, opts), () => keyHint(hint));
  }

  /** The keys, a line each, dim. */
  hints(r, lines) {
    const inner = this.window(r).inner;
    const step = inner.height / lines.length;
    lines.forEach((s, i) => this.hintOn(r.x + inner.x + 2, r.y + inner.y + step * (i + 0.5), s, 'windowDim', { size: 9 }));
  }

  /**
   * The message box with up to two lines; one line sits on the box's middle, as the POKéMON screen's prompt.
   * `reserve` keeps that many px clear at the right end (a menu over it).
   */
  message(r, text, { reserve = 0 } = {}) {
    const msg = this.window(r, 'message');
    const size = PARTY_METRICS.promptSize;
    const wrap = msg.inner.width - 4 - (reserve ? reserve + 4 : 0);
    const oneLine = Math.round(capsCentreY(capsInk(this.scene, this.theme, 'message', size), r.height, msg.inner.y));
    const t = this.text(r.x + msg.inner.x + 2, r.y + msg.inner.y + 1, text, 'message', { size, wrap });
    if (t.displayHeight <= size * 1.6) t.setY(r.y + oneLine);
    return t;
  }

  /**
   * A scrolling list in a window: the cursor row on a highlight bar with the theme's cursor before it, a scroll bar
   * when there is more. `draw(entry, row)` draws an entry's row: `row` is `{x, right, cy, top, on, style}` (x the text's
   * left edge, right its right edge, style 'windowSelected' on the cursor row). A header entry (`header: true`) is
   * drawn dim, with its own `draw(row)` after its label if it has one, and never has the cursor. Returns the first row
   * shown.
   * @param {object} r
   * @param {object[]} entries
   * @param {{cursor: number, top?: number, rowHeight?: number, role?: string, idle?: boolean, empty?: string,
   *   draw: Function, onScroll?: (top: number, cursor: number) => void}} opts - idle: the cursor dimmed (a menu over the
   *   list has the input); onScroll: the bar was dragged, draw it again with these two
   */
  list(r, entries, { cursor, top = 0, rowHeight = 18, role = 'menu', idle = false, empty = 'NOTHING HERE', draw, onScroll }) {
    const inner = this.window(r, role).inner;
    const visible = Math.max(1, Math.floor(inner.height / rowHeight));
    const first = Math.max(0, Math.min(scrollTop(cursor, top, visible), entries.length - visible));
    if (entries.length === 0) {
      this.textOn(r.x + r.width / 2, r.y + r.height / 2, empty, 'windowDim', { size: 12, originX: 0.5 });
      return 0;
    }
    const x0 = r.x + inner.x + 8;
    const right = r.x + inner.x + inner.width - 4;
    const inset = Math.floor((inner.height - visible * rowHeight) / 2);
    const g = this.graphics();
    for (let i = first; i < Math.min(entries.length, first + visible); i++) {
      const entry = entries[i];
      const rowTop = r.y + inner.y + inset + (i - first) * rowHeight;
      const cy = rowTop + rowHeight / 2;
      if (entry?.header) {
        this.textOn(x0 - 4, cy, entry.label, 'windowDim', { size: 10 });
        entry.draw?.({ x: x0 + 6, right, cy, top: rowTop });
        continue;
      }
      const on = i === cursor;
      if (on) {
        this.cursorBar(g, x0 + 2, rowTop + 1, right - x0, rowHeight - 2);
        this.textOn(x0 - 8, cy, this.theme.cursor.char, idle ? 'windowDim' : 'window', { size: 10, own: true });
      }
      draw(entry, { x: x0 + 6, right, cy, top: rowTop, on, style: on ? 'windowSelected' : 'window' });
    }
    this.scrollBar({ x: right + 4, y: r.y + inner.y, height: inner.height }, entries, { cursor, top: first, visible, idle, onScroll });
    return first;
  }

  /**
   * The bar beside a list with more rows than show (`scrollBar`), `r.x` its left edge.
   * @param {{x: number, y: number, height: number}} r
   * @param {object[]} entries - those with `header` never have the cursor
   * @param {{cursor: number, top: number, visible: number, idle?: boolean, onScroll?: (top: number, cursor: number) => void}} opts
   *   idle: something over the list has the input, so the wheel leaves it alone
   */
  scrollBar(r, entries, { cursor, top, visible, idle = false, onScroll }) {
    const count = entries.length;
    this.scroller = scrollBar(this.scene, {
      ...r, count, visible, top,
      colors: { track: this.theme.colors.highlight, thumb: this.ink('windowDim') },
      listening: () => this.listening(),
      wheel: !idle,
      onScroll: onScroll && (to => onScroll(to, cursorInView(cursor, { top: to, visible, count, skip: i => !!entries[i]?.header }))),
    }).map(part => this.add(part));
  }

  /**
   * The cursor row's bar: the theme's highlight pulled towards the text colour so it stands out on the window, with
   * an edge darker (on a dark theme, lighter) still.
   */
  cursorBar(g, x, y, width, height) {
    const ink = this.ink('window');
    const base = this.theme.colors.highlight;
    g.fillStyle(mixColor(base, ink, CURSOR_BAR_MIX.fill), 1).fillRect(x, y, width, height);
    g.lineStyle(1, mixColor(base, ink, CURSOR_BAR_MIX.edge), 1).strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    return g;
  }

  /** A kit Menu on r (logical px) with the cursor on `index`, as the POKéMON screen's action menu. */
  menuOn(r, items, index, { textSize = 11, rowHeight = PARTY_METRICS.menuRow } = {}) {
    const menu = new Menu(this.scene, r, {
      theme: this.theme, input: null, cancel: false, items: [...items], rowHeight, textSize,
    });
    this.scene.children?.remove?.(menu);
    menu.setIndex(index);
    return this.add(menu);
  }

  /** A bar `fraction` full (0–1), outlined, as the option's volume. */
  bar(x, cy, width, fraction, { height = 6 } = {}) {
    const y = Math.round(cy - height / 2);
    const g = this.graphics();
    g.fillStyle(this.theme.colors.highlight, 1).fillRect(x, y, width, height);
    const fill = Math.round((width - 2) * Math.max(0, Math.min(1, fraction)));
    if (fill > 0) g.fillStyle(this.ink('window'), 1).fillRect(x + 1, y + 1, fill, height - 2);
    g.lineStyle(1, this.ink('windowDim'), 1).strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    return g;
  }
}
