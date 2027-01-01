import Phaser from 'phaser';
import { KitPanel } from '../ui/KitPanel.js';
import { outlinedTexture, placeIconOnInk } from '../ui/outlineTexture.js';
import { addText } from '../ui/UiText.js';
import { moveCursor } from '../ui/cursor.js';
import { isCancelPress } from '../input/pointer.js';
import { typeIcon, categoryIcon } from '../battle/assets.js';
import { ppColor, errorText } from '../battle/labels.js';
import { PARTY_METRICS } from './partyLayout.js';

/** Moves a Pokémon can know. */
const SLOTS = 4;

/** A row of either list, and what a window's frame takes over its rows (logical px). */
const ROW = 14;
const FRAME = 12;
/** The rows' text and icon size, and the details'. */
const SIZE = 11;
const SMALL = 10;

/**
 * The pane's three windows down a rect: the moves it knows, the ones it can use, and the details of the cursor's move.
 *
 * @param {import('./partyLayout.js').Rect} r
 */
export function movesPaneLayout(r) {
  const { pad } = PARTY_METRICS;
  const known = { ...r, height: SLOTS * ROW + FRAME };
  const details = { ...r, height: Math.max(58, Math.min(84, Math.round(r.height * 0.3))) };
  details.y = r.y + r.height - details.height;
  const y = known.y + known.height + pad;
  return { known, choices: { ...r, y, height: details.y - pad - y }, details };
}

/**
 * Changing a Pokémon's moves, in the place of the party screen's detail pane (docs/SharedPartyUI.md): the moves it knows
 * over the ones it can use. Confirm on a known move (or a free place) goes to the list; confirm there puts that move in its
 * place and goes back up. Cancel goes back a step, and from the top closes it. An HM move (`forgettable: false`) stays.
 */
export default class MovesPane extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {import('./partyLayout.js').Rect} rect
   * @param {object} opts
   * @param {object} opts.theme
   * @param {string} [opts.basePath]
   * @param {() => boolean} [opts.listening] - whether the pointer counts now
   * @param {(text: string) => void} [opts.onPrompt] - what to show in the prompt box
   */
  constructor(scene, rect, { theme, basePath = '/', listening = () => true, onPrompt = () => {} }) {
    super(scene, 0, 0);
    this._rect = rect;
    this._theme = theme;
    this._basePath = basePath;
    this._listening = listening;
    this._onPrompt = onPrompt;
    this.setVisible(false);
  }

  /** What is picked so far; hand it to another pane's `open` to go on there (a new theme or screen). */
  get snapshot() {
    return { stage: this._stage, slot: this._slot, choice: this._choice, top: this._top };
  }

  /**
   * @param {object} opts
   * @param {string} opts.name - the Pokémon's
   * @param {() => {moves: (import('./monView.js').MoveView & {forgettable?: boolean})[], choices: import('./monView.js').MoveView[]}} opts.views
   *   the moves it knows and those it can use; asked again after each change
   * @param {(slot: number, choice: number) => void} opts.onChange - `choice` goes in `slot`, which is the number of
   *   known moves for a free place
   * @param {() => void} opts.onClose
   * @param {object} [state] - another pane's `snapshot`
   */
  open(opts, state = {}) {
    this._opts = opts;
    this._stage = state.stage ?? 'slot';
    this._slot = state.slot ?? 0;
    this._choice = state.choice ?? 0;
    this._top = state.top ?? 0;
    this._load();
    this.setVisible(true);
    this._render();
    return this;
  }

  _load() {
    const { moves, choices } = this._opts.views();
    this._moves = moves;
    this._choices = choices;
    this._slot = Math.min(this._slot, this._slotCount - 1);
    this._choice = Math.max(0, Math.min(this._choice, choices.length - 1));
    if (!choices.length) this._stage = 'slot';
  }

  /** The known moves, and the first free place. */
  get _slotCount() { return Math.min(SLOTS, this._moves.length + 1); }

  // ─── Input ────────────────────────────────────────────────────────────────

  /**
   * A UI action (up / down / confirm / cancel).
   *
   * @param {string} action
   */
  handle(action) {
    const picking = this._stage === 'choice';
    if (action === 'up' || action === 'down') {
      const count = picking ? this._choices.length : this._slotCount;
      const next = moveCursor(picking ? this._choice : this._slot, action, { count, columns: 1, wrap: true });
      if (picking) this._choice = next;
      else this._slot = next;
      this._render();
    } else if (action === 'confirm') {
      if (picking) this._change();
      else this._pickSlot(this._slot);
    } else if (action === 'cancel') {
      if (!picking) {
        this._opts.onClose();
        return;
      }
      this._stage = 'slot';
      this._render();
    }
  }

  _pickSlot(slot) {
    this._slot = slot;
    const refusal = this._moves[slot]?.forgettable === false ? errorText('hm')
      : this._choices.length ? null : 'There are no other moves to use.';
    this._stage = refusal ? 'slot' : 'choice';
    this._render(refusal);
  }

  _change() {
    this._opts.onChange(this._slot, this._choice);
    this._stage = 'slot';
    this._load();
    this._render();
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  _promptFor() {
    if (this._stage === 'slot') return `Change which of ${this._opts.name}'s moves?`;
    const move = this._moves[this._slot];
    return move ? `Swap ${move.name} for which move?` : 'Use which move?';
  }

  _render(note = null) {
    this.removeAll(true);
    const kit = this._kit = new KitPanel({
      scene: this.scene, theme: this._theme, root: this, basePath: this._basePath, listening: () => this.visible && this._listening(),
    });
    const L = movesPaneLayout(this._rect);
    const picking = this._stage === 'choice';
    // Under everything: a right click on the pane is cancel.
    this._cancelOn(new Phaser.GameObjects.Zone(this.scene, this._rect.x, this._rect.y, this._rect.width, this._rect.height)
      .setOrigin(0, 0).setInteractive());
    const slots = Array.from({ length: SLOTS }, (_, i) => this._moves[i] ?? null);
    const spots = [];
    kit.list(L.known, slots, {
      cursor: this._slot, rowHeight: ROW, idle: picking,
      draw: (move, row) => {
        spots.push(row);
        this._row(move, row, move?.forgettable === false);
      },
    });
    spots.slice(0, this._slotCount).forEach((row, i) => this._zone(L.known, row, () => this._pickSlot(i)));

    const rows = [];
    this._top = kit.list(L.choices, this._choices, {
      cursor: picking ? this._choice : -1, top: this._top, rowHeight: ROW, idle: !picking, empty: 'NO OTHER MOVES',
      draw: (move, row) => { rows.push(row); this._row(move, row, !picking); },
      onScroll: (top, cursor) => { this._top = top; this._choice = cursor; this._render(); },
    });
    if (picking) {
      rows.forEach((row, i) => this._zone(L.choices, row, () => { this._choice = this._top + i; this._change(); }));
    }
    this._details(L.details, picking ? this._choices[this._choice] : this._moves[this._slot]);
    this._onPrompt(note ?? this._promptFor());
  }

  /** A row to click, clear of the scroll bar. */
  _zone(r, row, onPress) {
    const x = r.x + 4;
    this._cancelOn(this._kit.zone({ x, y: row.top, width: row.right - 4 - x, height: ROW }, onPress));
  }

  _cancelOn(zone) {
    zone.on('pointerdown', (pointer) => {
      if (isCancelPress(pointer) && this.visible && this._listening()) this.handle('cancel');
    });
    if (!zone.parentContainer) this.add(zone);
  }

  /** A move: its type, name and PP; a free place is a dash. */
  _row(move, { x, right, cy, style }, dim) {
    const kit = this._kit;
    const look = dim ? 'windowDim' : style;
    if (!move) {
      kit.textOn(x, cy, '—', 'windowDim', { size: SIZE });
      return;
    }
    this._icon(typeIcon(move.type).key, x, cy, true);
    kit.textOn(x + SIZE + 4, cy, move.name, look, { size: SIZE });
    const pp = kit.textOn(right - 6, cy, `${move.pp}/${move.maxPp}`, look, { size: SMALL, originX: 1 });
    const low = ppColor(move.pp, move.maxPp);
    if (low) pp.setColor(low);
  }

  _icon(key, x, cy, outlined) {
    const { scene } = this;
    if (!scene.textures.exists(key)) return;
    const image = this._kit.add(new Phaser.GameObjects.Image(scene, 0, 0, outlined ? outlinedTexture(scene, key) : key));
    placeIconOnInk(image, key, x, cy - Math.floor(SIZE / 2), SIZE);
  }

  /** The cursor's move: category, POWER, ACC, and what it does. */
  _details(r, move) {
    const kit = this._kit;
    const { inner } = kit.window(r);
    const left = r.x + inner.x + 2;
    const width = inner.width - 4;
    const cy = r.y + inner.y + 6;
    if (!move) {
      kit.textOn(left, cy, 'A free place for a move.', 'windowDim', { size: SMALL });
      return;
    }
    this._icon(categoryIcon(move.category).key, left, cy, false);
    kit.textOn(left + SIZE + 4, cy, String(move.category ?? 'status').toUpperCase(), 'window', { size: SMALL });
    [['POWER', move.power], ['ACC', move.accuracy]].forEach(([label, value], i) => {
      const x = left + Math.round(width * (0.45 + i * 0.3));
      const t = kit.textOn(x, cy, label, 'windowDim', { size: SMALL });
      kit.textOn(x + t.displayWidth + 4, cy, String(value || '—'), 'window', { size: SMALL });
    });
    kit.graphics().fillStyle(this._theme.colors.hpBack, 1).fillRect(left, cy + 8, width, 1);
    const top = cy + 11;
    const bottom = r.y + inner.y + inner.height;
    for (let size = SMALL; move.description; size--) {
      const t = addText(this.scene, left, top, move.description, this._theme, 'window', { size, wrap: width, add: false });
      if (t.displayHeight <= bottom - top + 2 || size <= 8) { this.add(t); return; }
      t.destroy();
    }
  }
}
