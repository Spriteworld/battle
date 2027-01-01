import Phaser from 'phaser';
import { ITEM_CATALOG_GEN3 } from '@spriteworld/data';
import { itemName } from '../../engine/text/messages.js';
import { isCancelPress } from '../input/pointer.js';
import { SCREEN_WIDTH, SCREEN_HEIGHT } from '../ui/screen.js';
import { KitPanel, columnLayout, gen3Caps } from '../ui/KitPanel.js';
import { hoverWash, onHover } from '../ui/tapZone.js';
import { moveCursor } from '../ui/cursor.js';
import { wheelScrolls } from '../ui/scrollBar.js';
import { itemIcon, markIconMissing, pocketIcon } from '../ui/itemIcon.js';

/** The pockets with something to use in a battle, in the field bag's order; `icon` names the pocket's icons. */
export const BATTLE_POCKETS = Object.freeze([
  { key: 'items',    label: 'ITEMS',      icon: 'items' },
  { key: 'medicine', label: 'MEDICINE',   icon: 'medicine' },
  { key: 'balls',    label: 'POKé BALLS', icon: 'poke_balls' },
]);

/** What an item does in a battle (`bagItems.js` `use`) → its pocket; anything else is in ITEMS. */
const POCKET_OF_USE = Object.freeze({ ball: 'balls', medicine: 'medicine', pp: 'medicine' });

/** Logical px: a list row, the pocket's box, the keys box, the gap round the panel, the card's icon. */
const ROW = 18;
const POCKET_H = 46;
const HINTS_H = 30;
const INSET = 4;
const ART = 48;

/**
 * The usable items by pocket, each pocket in bag order.
 *
 * @param {{item: string, count: number, use: string}[]} items a `bag` screen's items (commandFlow.js)
 * @returns {{item: string, count: number, use: string}[][]} one list per BATTLE_POCKETS entry
 */
export function pocketItems(items) {
  return BATTLE_POCKETS.map(({ key }) => items.filter(e => (POCKET_OF_USE[e.use] ?? 'items') === key));
}

/**
 * The battle's BAG, laid out as character's (docs/UI.md): the pocket (◄ name ► over the pocket icons), the cursor
 * item's card and the keys on the left, the pocket's items on the right, the description below. Only items that can
 * be used now are listed. It opens on the first pocket with something in it, then where it was left.
 *
 * `select()` takes the battle's InputController and resolves with the item id, or null when backed out.
 */
export default class BagScreen extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} opts
   * @param {object} opts.theme
   * @param {import('../input/InputController.js').default|null} [opts.input] the battle's controller (null: drive with `handle`)
   * @param {{width: number, height: number}|null} [opts.screen] the logical screen: a 384×216 panel is centred on it
   * @param {string} [opts.basePath] asset root for the icons
   * @param {number} [opts.generation] whose item names are shown
   */
  constructor(scene, { theme, input = null, screen = null, basePath = '/', generation = 3 }) {
    super(scene, 0, 0);
    this._theme = theme;
    this._input = input;
    this._basePath = basePath;
    this._generation = generation;
    this._pockets = pocketItems([]);
    this._pocket = null; // null until first opened
    this._index = 0;
    this._top = 0;
    this._onPick = null;
    this._remove = null;
    this._handler = null;
    this._zones = [];
    this.setVisible(false);
    this.setDepth(200);
    this.setScreen(screen);
    scene.add.existing(this);
  }

  /** The open pocket's key. */
  get pocket() { return BATTLE_POCKETS[this._pocket ?? 0].key; }
  /** The open pocket's items. */
  get entries() { return this._pockets[this._pocket ?? 0]; }
  /** The cursor item, or null in an empty pocket. */
  get selected() { return this.entries[this._index] ?? null; }

  setTheme(theme) {
    this._theme = theme;
    if (this.visible) this._render();
    return this;
  }

  /** Lay out on another logical screen (another FOV). */
  setScreen(screen) {
    const width = screen?.width ?? SCREEN_WIDTH;
    const height = screen?.height ?? SCREEN_HEIGHT;
    this._screen = { width, height };
    this._rect = {
      x: Math.round((width - SCREEN_WIDTH) / 2) + INSET, y: Math.round((height - SCREEN_HEIGHT) / 2) + INSET,
      width: SCREEN_WIDTH - INSET * 2, height: SCREEN_HEIGHT - INSET * 2,
    };
    if (this.visible) this._render();
    return this;
  }

  /**
   * Show the bag, where it was last left when that pocket still has something in it.
   *
   * @param {{item: string, count: number, use: string}[]} items
   * @param {(item: string|null) => void} [onPick]
   */
  open(items, onPick = null) {
    this._pockets = pocketItems(items);
    this._onPick = onPick;
    if (this._pocket === null || !this.entries.length) {
      this._pocket = Math.max(0, this._pockets.findIndex(p => p.length));
      this._index = 0;
      this._top = 0;
    }
    this._index = Math.max(0, Math.min(this._index, this.entries.length - 1));
    this.setVisible(true);
    this._render();
    return this;
  }

  /**
   * The battle's way in: open, take the InputController and resolve with the pick.
   *
   * @returns {Promise<string|null>}
   */
  select(items) {
    return new Promise((resolve) => {
      this._release();
      this.open(items, (item) => { this._release(); resolve(item); });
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
   * A UI action (up / down / left / right / confirm / cancel / tabLeft / tabRight).
   *
   * @param {string} action
   * @returns {boolean} whether the screen used it
   */
  handle(action) {
    if (!this.visible) return false;
    switch (action) {
      case 'cancel': this._onPick?.(null); return true;
      case 'confirm': if (this.selected) this._onPick?.(this.selected.item); return true;
      case 'up': case 'down': this._moveTo(moveCursor(this._index, action, { count: this.entries.length, wrap: true })); return true;
      case 'left': case 'tabLeft': this._turn(-1); return true;
      case 'right': case 'tabRight': this._turn(1); return true;
      default: return false;
    }
  }

  /** Put the cursor on a row, no further than the pocket's ends. */
  _moveTo(index) {
    const to = Math.max(0, Math.min(index, this.entries.length - 1));
    if (to === this._index) return;
    this._index = to;
    this._render();
  }

  /** Open the next pocket (`by` ±1), from its top. */
  _turn(by) {
    this._pocket = (this._pocket + by + BATTLE_POCKETS.length) % BATTLE_POCKETS.length;
    this._index = 0;
    this._top = 0;
    this._render();
  }

  /** Whether pointer input counts: the screen is up and has the input. */
  get _listening() {
    return this.visible && (!this._input || (!!this._handler && this._input.isActive(this._handler)));
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _render() {
    // The hover / click zones outlive a redraw: one is often what caused it.
    this.remove(this._zones);
    this.removeAll(true);
    const { scene, _theme: theme, _screen: screen } = this;
    this.add(new Phaser.GameObjects.Rectangle(scene, 0, 0, screen.width, screen.height, theme.colors.shade, 0.55).setOrigin(0, 0));
    const root = new Phaser.GameObjects.Container(scene, 0, 0);
    this.add(root);
    const kit = new KitPanel({ scene, theme, root, basePath: this._basePath, listening: () => this._listening });
    const L = columnLayout(this._rect, { pagerHeight: POCKET_H, hintsHeight: HINTS_H });
    const icons = kit.pager(L.pager, BATTLE_POCKETS[this._pocket].label, this._pocket, BATTLE_POCKETS.length, {
      icons: (i, open) => pocketIcon(BATTLE_POCKETS[i].icon, open),
    });
    this._card(kit, L.card);
    kit.hints(L.hints, ['◄ ►  POCKET    ▲▼  CHOOSE', this.selected ? 'Z  USE    X  BACK' : 'X  BACK']);
    const rows = this._list(kit, L.list);
    const entry = this.selected;
    kit.message(L.message, entry ? ITEM_CATALOG_GEN3[entry.item]?.description || this._name(entry)
      : 'There is nothing to use in this pocket.');
    this._placeZones(L, rows, icons);
    this.add(kit.scroller); // over the rows' zones
  }

  _name(entry) {
    return gen3Caps(itemName(entry.item, this._generation));
  }

  /** The item's icon (the question mark when it has none). */
  _icon(kit, id, cx, cy, size) {
    kit.art(itemIcon(id), cx, cy, size, { fallback: itemIcon('question_mark'), onMissing: () => markIconMissing(id) });
  }

  /** The cursor item: its icon, name and how many. */
  _card(kit, r) {
    const inner = kit.window(r, 'info').inner;
    const entry = this.selected;
    if (!entry) return;
    const cx = r.x + r.width / 2;
    const size = Math.min(ART, inner.height - 28);
    const iconY = Math.round(r.y + inner.y + (inner.height - (size + 26)) / 2 + size / 2);
    const nameY = iconY + size / 2 + 8;
    this._icon(kit, entry.item, cx, iconY, size);
    kit.textOn(cx, nameY, this._name(entry), 'info', { size: 12, originX: 0.5 });
    kit.textOn(cx, nameY + 14, `IN BAG  ×${entry.count}`, 'infoDim', { size: 10, originX: 0.5 });
  }

  /** The pocket's items. Returns each shown row's rect with its entry's `index`. */
  _list(kit, r) {
    const rows = [];
    this._top = kit.list(r, this.entries, {
      cursor: this._index, top: this._top, rowHeight: ROW, empty: 'NO ITEMS',
      onScroll: (top, index) => { this._top = top; this._index = index; this._render(); },
      draw: (entry, row) => {
        this._icon(kit, entry.item, row.x + 6, row.cy, ROW);
        kit.textOn(row.x + 20, row.cy, this._name(entry), row.style, { size: 12 });
        kit.textOn(row.right, row.cy, `×${entry.count}`, row.style, { size: 11, originX: 1 });
        rows.push({ x: r.x, y: row.top, width: r.width, height: ROW, index: this.entries.indexOf(entry) });
      },
    });
    return rows;
  }

  /**
   * The mouse and touch: a row picks its item, the pocket's left and right halves turn it and its icons open
   * theirs (`icons`, their spots), the keys box goes back, a right click anywhere goes back, and the wheel moves the cursor
   * (a list with a scroll bar scrolls instead).
   */
  _placeZones(L, rows, icons) {
    const { pager, hints } = L;
    const half = pager.width / 2;
    const spots = [
      { x: 0, y: 0, ...this._screen },
      { ...pager, width: half, press: () => this.handle('left') },
      { ...pager, x: pager.x + half, width: half, press: () => this.handle('right') },
      { ...hints, press: () => this.handle('cancel') },
      ...icons.map((r, i) => ({ ...r, press: () => this._turn(i - this._pocket) })),
      ...rows.map(row => ({
        ...row, hover: () => this._moveTo(row.index), press: () => { this._moveTo(row.index); this.handle('confirm'); },
      })),
    ];
    while (this._zones.length < spots.length) {
      const n = this._zones.length;
      const zone = new Phaser.GameObjects.Zone(this.scene, 0, 0, 1, 1).setOrigin(0, 0);
      zone.setInteractive(n > 0 ? { useHandCursor: true } : undefined);
      onHover(this.scene, zone, (on, pointer) => {
        if (!on) {
          if (this._over === n) { this._over = null; this._washSpot(); }
          return;
        }
        if (!this._listening) return;
        this._over = pointer?.wasTouch ? null : n;
        if (this._spots[n]?.hover) this._spots[n].hover();
        else this._washSpot();
      });
      zone.on('pointerdown', (pointer) => {
        if (!this._listening) return;
        if (isCancelPress(pointer)) this.handle('cancel');
        else this._spots[n]?.press?.();
      });
      zone.on('wheel', (pointer, dx, dy) => { if (this._listening && dy && !wheelScrolls(this.scene)) this._moveTo(this._index + (dy > 0 ? 1 : -1)); });
      this._zones.push(zone);
    }
    this._spots = spots;
    this._zones.forEach((zone, i) => {
      const r = spots[i];
      zone.setVisible(!!r);
      if (r) zone.setPosition(r.x, r.y).setSize(r.width, r.height);
    });
    this._wash = null; // the last one went with what was drawn
    this._washSpot();
    this.add(this._zones);
  }

  /** Mark the spot under the mouse; a row has the cursor for that. */
  _washSpot() {
    this._wash?.destroy();
    this._wash = null;
    const spot = this._spots[this._over];
    if (!spot?.press || spot.hover) return;
    this._wash = hoverWash(this.scene, spot);
    this.add(this._wash);
  }

  destroy(fromScene) {
    this._release();
    super.destroy(fromScene);
  }
}
