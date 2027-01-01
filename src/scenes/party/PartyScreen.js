import Phaser from 'phaser';
import Window from '../ui/Window.js';
import Menu from '../ui/Menu.js';
import { addText, capsInk, capsCentreY } from '../ui/UiText.js';
import { moveCursor } from '../ui/cursor.js';
import { isCancelPress } from '../input/pointer.js';
import { SCREEN_WIDTH, SCREEN_HEIGHT } from '../ui/screen.js';
import MonCard from './MonCard.js';
import MonDetailPane from './MonDetailPane.js';
import MovesPane from './MovesPane.js';
import SummaryScreen from './SummaryScreen.js';
import { cardTheme, loadPartyArt } from './partyArt.js';
import { groundArea, groundWindow } from './ground.js';
import { partyLayout, cardColumn, PARTY_METRICS } from './partyLayout.js';

/** The prompt's text size (nominal px): one line of it fits the prompt box. */
const PROMPT_SIZE = PARTY_METRICS.promptSize;

/** The sub-menu widens for a long row ('SWEET SCENT'): px a letter, and for the cursor and the frame. */
const MENU_CHAR_WIDTH = 7;
const MENU_SIDES = 24;

/** The battle's action sub-menu (main games: SHIFT / SUMMARY / CANCEL). */
export const BATTLE_PARTY_MENU = Object.freeze([
  { label: 'SHIFT', value: 'shift' }, { label: 'SUMMARY', value: 'summary' }, { label: 'CANCEL', value: 'cancel' },
]);

/** The pause menu's action sub-menu. */
export const FIELD_PARTY_MENU = Object.freeze([
  { label: 'SWITCH', value: 'switch' }, { label: 'SUMMARY', value: 'summary' }, { label: 'CANCEL', value: 'cancel' },
]);

/** How long two cards that swap take to slide off the list, and to slide back (FireRed: 8 px a frame). */
const SLIDE_MS = 260;

/**
 * The party screen shared by the battle and character's pause menu (docs/SharedPartyUI.md): a column of six
 * cards (`MonCard`, the player's unit frame), a detail pane for the cursor card (`MonDetailPane`), a prompt
 * window along the bottom and an action sub-menu. SUMMARY opens the `SummaryScreen`; a `swap` value starts a
 * swap (the next card confirmed is the other end; the two slide off the list and back in each other's place). Everything is laid out from a rect.
 *
 * Input comes as UI actions through `handle(action)` (character's InputManager calls it); `select()` wraps
 * `open()` in a Promise and takes the battle's InputController. With an InputController the sub-menu runs as a
 * kit `Menu` (`select()`, pointer included); the pointer also works on the cards (hover moves the cursor, a
 * click confirms, a right click cancels) and the shade takes every other click.
 */
export default class PartyScreen extends Phaser.GameObjects.Container {
  /**
   * @param {Phaser.Scene} scene
   * @param {object} opts
   * @param {object} opts.theme
   * @param {import('../input/InputController.js').default|null} [opts.input] the battle's controller (null: drive with `handle`)
   * @param {{width: number, height: number}|null} [opts.screen] the logical screen: a 384×216 panel is centred on it
   * @param {{x: number, y: number, width: number, height: number}|null} [opts.rect] lay out in this rect instead
   * @param {number} [opts.generation]
   * @param {string} [opts.basePath] asset root for icons and sprites not loaded yet
   * @param {boolean} [opts.shade] cover the whole screen (the battle)
   * @param {number} [opts.bleed] without `shade`, how far the ground goes past `rect` (a host panel's own margin)
   * @param {(mon: import('./monView.js').MonView) => void} [opts.onShowMon] the summary turns to this Pokémon (its cry)
   * @param {boolean} [opts.cardsOnly] only the cards, filling `rect`: no detail pane or prompt (a host's own screen
   *   shows them beside it, as character's bag does); for picking, so open it with `menu: null`
   * @param {boolean} [opts.add] add to the scene (false: the caller adds it to a container)
   */
  constructor(scene, { theme, input = null, screen = null, rect = null, generation = 3, basePath = '/', shade = true, bleed = 0,
    add = true, onShowMon = null, cardsOnly = false }) {
    super(scene, 0, 0);
    this._theme = theme;
    this._input = input;
    this.generation = generation;
    this._basePath = basePath;
    this._onShowMon = onShowMon;
    this._shadeOn = shade;
    this._bleed = bleed;
    this._fixedRect = rect;
    this._cardsOnly = cardsOnly;
    this._party = [];
    this._index = 0;
    /** 'list' (cards) | 'menu' (action sub-menu) | 'swap' (picking the other end) | 'summary' | 'moves' (`openMoves`). */
    this.mode = 'list';
    this._swapFrom = null;
    /** The two cards sliding off and back as they swap, or null. */
    this._slide = null;
    this._opts = {};
    this._remove = null;
    this._handler = null;
    this._menuRemove = null;
    this._built = false;
    // FireRed's pictures, where the scene hasn't loaded them: the screen takes its look when they arrive.
    loadPartyArt(scene, { basePath, done: () => { if (this.scene && this._built) this._build(); } });
    this.setScreen(screen);
    this.setDepth(200);
    this.setVisible(false);
    if (add) scene.add.existing(this);
  }

  /** The cursor card. */
  get index() { return this._index; }
  /** The party shown. */
  get party() { return this._party; }
  /** The summary (open while `mode` is 'summary'). */
  get summary() { return this._summary; }
  /** The moves pane (open while `mode` is 'moves'). */
  get movesPane() { return this._movesPane; }
  /** The action sub-menu. */
  get menu() { return this._menu; }
  /** The prompt text shown. */
  get prompt() { return this._promptText?.text ?? ''; }

  setTheme(theme) {
    this._theme = theme;
    if (this._built) this._build();
    return this;
  }

  /**
   * Lay out on another logical screen (another FOV): the 384×216 panel is centred on it and the shade covers
   * it. A screen given a `rect` keeps the rect.
   *
   * @param {{width: number, height: number}|null} screen
   */
  setScreen(screen) {
    const sw = screen?.width ?? SCREEN_WIDTH;
    const sh = screen?.height ?? SCREEN_HEIGHT;
    this._screen = { width: sw, height: sh };
    this._rect = this._fixedRect ?? {
      x: Math.round((sw - SCREEN_WIDTH) / 2), y: Math.round((sh - SCREEN_HEIGHT) / 2), width: SCREEN_WIDTH, height: SCREEN_HEIGHT,
    };
    if (this._built) this._build();
    return this;
  }

  /** Lay out in another rect. */
  setRect(rect) {
    this._fixedRect = rect;
    return this.setScreen(this._screen);
  }

  // ─── Opening ──────────────────────────────────────────────────────────────

  /**
   * Show a party and wait for actions.
   *
   * @param {(import('./monView.js').MonView|null)[]} party
   * @param {object} [opts]
   * @param {string} [opts.prompt]
   * @param {{label: string, value: string}[]|((index: number) => {label: string, value: string}[])|null} [opts.menu]
   *   action items, or what gives them for a card; null picks on confirm
   * @param {string|null} [opts.swap] the menu value that starts a swap
   * @param {boolean} [opts.canBack]
   * @param {number} [opts.index] the card to start on (default: the cursor's, else the first selectable)
   * @param {(index: number, value: string|null) => void} [opts.onPick]
   * @param {(a: number, b: number) => void} [opts.onSwap]
   * @param {number} [opts.slideMs] how long the two cards of a swap take to slide off, and back; 0: they just change
   * @param {(index: number, a: number, b: number) => (boolean|void)} [opts.onSwapMoves] lets the summary's MOVES page
   *   reorder a Pokémon's moves (its index in `party`, the two move slots; false refuses); SummaryScreen.open
   * @param {() => void} [opts.onClose]
   */
  open(party, opts = {}) {
    this._opts = { prompt: 'Choose a POKéMON.', menu: BATTLE_PARTY_MENU, swap: null, canBack: true, ...opts };
    this._party = party;
    this.mode = 'list';
    this._swapFrom = null;
    if (opts.index != null) this._index = opts.index;
    if (!party[this._index]) this._index = 0;
    if (opts.index == null && party[this._index]?.selectable === false) {
      this._index = Math.max(0, party.findIndex(p => p && p.selectable !== false));
    }
    this._build();
    this.setVisible(true);
    return this;
  }

  /**
   * The battle's way in: open, take the InputController and resolve with the pick, or null on cancel.
   *
   * @param {(import('./monView.js').MonView|null)[]} party
   * @param {object} [opts] as `open` (minus the callbacks)
   * @returns {Promise<{index: number, value: string|null}|null>}
   */
  select(party, opts = {}) {
    return new Promise((resolve) => {
      this._release();
      this.open(party, {
        ...opts,
        onPick: (index, value) => { this._release(); resolve({ index, value }); },
        onClose: () => { this._release(); resolve(null); },
      });
      if (this._input) {
        this._handler = action => this.handle(action);
        this._remove = this._input.push(this._handler);
      }
    });
  }

  /**
   * Show another party (after a swap) and move the cursor.
   *
   * @param {(import('./monView.js').MonView|null)[]} party
   * @param {number} [index]
   */
  setParty(party, index = this._index) {
    this._party = party;
    this._index = Math.max(0, Math.min(index, party.length - 1));
    if (this._built) this._refresh();
    return this;
  }

  hide() {
    this._endSlide();
    this._release();
    this._closeMenu();
    if (this.mode === 'summary') this._summary.setVisible(false);
    this._movesPane?.setVisible(false);
    this.mode = 'list';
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
   * A UI action (up / down / left / right / confirm / cancel).
   *
   * @param {string} action
   * @returns {boolean} whether the screen used it
   */
  handle(action) {
    if (!this.visible) return false;
    if (this._slide) return true;
    if (this.mode === 'summary') return this._summary.handle(action);
    if (this.mode === 'moves') {
      this._movesPane.handle(action);
      return true;
    }
    // With an InputController the kit Menu has the input; its pick lands a tick later, so ignore keys till then.
    if (this.mode === 'menu') return this._input ? true : this._menuAction(action);
    const count = this._party.length;
    if (action === 'confirm') {
      this._confirmCard();
      return true;
    }
    if (action === 'cancel') {
      if (this.mode === 'swap') {
        this._endSwap();
        return true;
      }
      if (!this._opts.canBack) return true;
      this._opts.onClose?.();
      return true;
    }
    if (action === 'up' || action === 'down') {
      // Step over empty slots (a host's party can have holes).
      let next = this._index;
      for (let k = 0; k < count; k++) {
        next = moveCursor(next, action, { count, columns: 1, wrap: true });
        if (this._party[next]) break;
      }
      if (next !== this._index && this._party[next]) {
        this._index = next;
        this._refresh();
      }
      return true;
    }
    return action === 'left' || action === 'right';
  }

  _confirmCard() {
    const mon = this._party[this._index];
    if (!mon) return;
    if (this.mode === 'swap') {
      const a = this._swapFrom;
      this._endSwap();
      if (a !== this._index) this._swap(a, this._index);
      return;
    }
    if (!this._opts.menu) {
      this._opts.onPick?.(this._index, null);
      return;
    }
    this._openMenu();
  }

  /** Swap two cards: the party changes at once, the cards show it once they have slid off the list. */
  _swap(a, b) {
    const { tweens } = this.scene;
    const ms = this._opts.slideMs ?? SLIDE_MS;
    if (ms > 0 && tweens) {
      const cards = [this._cards[a], this._cards[b]];
      const { shape, mask } = this._screenMask();
      for (const card of cards) card.setMask(mask);
      const slide = this._slide = { cards, x: cards[0].x, shape, mask, off: false, tween: null };
      const to = (x, onComplete) => { slide.tween = tweens.add({ targets: cards, x, duration: ms, onComplete }); };
      to(this._rect.x - this._bleed - this._layout.cardSize.width, () => {
        slide.off = true;
        this._refresh();
        to(slide.x, () => this._endSlide());
      });
    }
    this._opts.onSwap?.(a, b);
  }

  /** The cards of a swap are back in the list, or have to be: the screen is closing or being laid out again. */
  _endSlide() {
    const slide = this._slide;
    if (!slide) return;
    this._slide = null;
    slide.tween.remove();
    for (const card of slide.cards) card.clearMask().setX(slide.x);
    slide.mask.destroy();
    slide.shape.destroy();
    if (!slide.off) this._refresh();
  }

  /** Covers the screen's own area, so cards leave at its edge and not over what is beside it. */
  _screenMask() {
    const area = groundArea({ shade: this._shadeOn, screen: this._screen, rect: this._rect, bleed: this._bleed });
    const at = this.getWorldTransformMatrix();
    const shape = this.scene.make.graphics({}, false);
    shape.fillStyle(0xffffff, 1).fillRect(at.tx + area.x * at.scaleX, at.ty + area.y * at.scaleY, area.width * at.scaleX, area.height * at.scaleY);
    return { shape, mask: shape.createGeometryMask() };
  }

  _endSwap() {
    this.mode = 'list';
    this._swapFrom = null;
    this._refresh();
  }

  // ─── Sub-menu ─────────────────────────────────────────────────────────────

  _openMenu() {
    this.mode = 'menu';
    this._showMenu(0);
    // One line: the prompt box holds one line of 12 px text.
    this._setPrompt(`Do what with ${this._party[this._index]?.name ?? 'this POKéMON'}?`);
    if (this._input) {
      // The kit menu takes the input (keys and pointer); its pick comes back here.
      this._menu.select().then((picked) => {
        if (this.mode !== 'menu') return;
        this._menuChoice(picked ? picked.item.value : 'cancel');
      });
    }
  }

  /** The sub-menu's rows for the cursor's card. */
  _menuItems() {
    const { menu } = this._opts;
    return (typeof menu === 'function' ? menu(this._index) : menu) ?? BATTLE_PARTY_MENU;
  }

  /** Show the cursor card's sub-menu, its window sized for the rows. */
  _showMenu(index) {
    const items = this._menuItems();
    this._menu.setRect(this._menuRect(items));
    this._menu.setItems([...items], index).setVisible(true);
  }

  _menuRect(items) {
    const longest = Math.max(...items.map(item => item.label.length));
    const menuWidth = Math.max(PARTY_METRICS.menuWidth, longest * MENU_CHAR_WIDTH + MENU_SIDES);
    return partyLayout(this._rect, { menuItems: items.length, menuWidth }).menu;
  }

  _closeMenu() {
    if (!this._menu) return;
    this._menu.hide();
  }

  /** Keys on the sub-menu when the screen is driven through `handle` (character). */
  _menuAction(action) {
    if (action === 'confirm') {
      this._menuChoice(this._menu.items[this._menu.index]?.value ?? 'cancel');
    } else if (action === 'cancel') {
      this._menuChoice('cancel');
    } else if (action === 'up' || action === 'down') {
      const next = moveCursor(this._menu.index, action, { count: this._menu.items.length, columns: 1, wrap: true });
      this._menu.setIndex(next);
    }
    return true;
  }

  _menuChoice(value) {
    this._closeMenu();
    this.mode = 'list';
    if (value === 'cancel') {
      this._refresh();
      return;
    }
    if (value === 'summary') {
      this._openSummary();
      return;
    }
    if (this._opts.swap && value === this._opts.swap) {
      this.mode = 'swap';
      this._swapFrom = this._index;
      this._refresh();
      return;
    }
    this._refresh();
    this._opts.onPick?.(this._index, value);
  }

  /** Open the summary of the cursor card (also character's route straight to it). */
  openSummary(index = this._index) {
    this._index = index;
    if (this._built) this._refresh();
    this._openSummary();
    return this;
  }

  _openSummary() {
    this.mode = 'summary';
    this._showList(false);
    this._summary.open(this._party, this._index, {
      onSwapMoves: this._opts?.onSwapMoves ?? null,
      onClose: (index) => {
        this.mode = 'list';
        this._index = index;
        this._showList(true);
        this._refresh();
      },
    });
  }

  // ─── Moves ────────────────────────────────────────────────────────────────

  /**
   * Change a Pokémon's moves beside its card, in the place of the detail pane; `onClose` runs once the cards are back.
   *
   * @param {number} index
   * @param {{views: Function, onChange: Function, onClose?: () => void}} opts see MovesPane.open
   */
  openMoves(index, opts) {
    this._index = index;
    this.mode = 'moves';
    this._movesOpts = opts;
    this._refresh();
    this._showMoves();
    return this;
  }

  _showMoves(state) {
    const { views, onChange, onClose } = this._movesOpts;
    this._pane.setVisible(false);
    this._movesPane.open({
      name: this._party[this._index]?.name ?? 'this POKéMON',
      views,
      onChange,
      onClose: () => {
        this.mode = 'list';
        this._movesPane.setVisible(false);
        this._pane.setVisible(true);
        this._refresh();
        onClose?.();
      },
    }, state);
  }

  /** Show or hide the cards, detail pane and prompt (hidden under the summary, so none of it shows through). */
  _showList(on) {
    for (const card of this._cards ?? []) card.setVisible(on);
    this._pane?.setVisible(on);
    this._message?.setVisible(on);
    this._promptText?.setVisible(on);
    if (!on) this._menu?.setVisible(false);
  }

  // ─── Pointer ──────────────────────────────────────────────────────────────

  /** Whether pointer input counts: the screen is up, on the cards, and has the input. */
  get _listening() {
    if (!this.visible || this._slide || (this.mode !== 'list' && this.mode !== 'swap')) return false;
    return this._hasInput;
  }

  /** Whether the keys come to this screen now. */
  get _hasInput() {
    return this._input ? !!this._handler && this._input.isActive(this._handler) : true;
  }

  _pointerOver(i) {
    if (!this._listening || i === this._index || !this._party[i]) return;
    this._index = i;
    this._refresh();
  }

  _pointerDown(i, pointer) {
    if (this.mode === 'moves' && this.visible && this._hasInput && isCancelPress(pointer)) {
      this.handle('cancel');
      return;
    }
    if (!this._listening) return;
    if (isCancelPress(pointer)) {
      this.handle('cancel');
      return;
    }
    if (i == null || !this._party[i]) return;
    if (i !== this._index) {
      this._index = i;
      this._refresh();
    }
    this.handle('confirm');
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  /** (Re)build every part for the rect and theme. */
  _build() {
    this._endSlide();
    this._menuRemove?.();
    const menuIndex = this._menu?.index ?? 0;
    const movesState = this.mode === 'moves' ? this._movesPane.snapshot : null;
    this.removeAll(true);
    this._built = true;
    const scene = this.scene;
    const theme = this._theme;
    const L = partyLayout(this._rect);
    this._layout = L;
    if (this._shadeOn) {
      const shade = new Phaser.GameObjects.Rectangle(scene, 0, 0, this._screen.width, this._screen.height, theme.colors.shade, 0.55)
        .setOrigin(0, 0);
      shade.setInteractive();
      shade.on('pointerdown', pointer => this._pointerDown(null, pointer));
      this.add(shade);
    }
    const area = groundArea({ shade: this._shadeOn, screen: this._screen, rect: this._rect, bleed: this._bleed });
    const ground = this._cardsOnly ? null : groundWindow(scene, theme, area);
    if (ground) this.add(ground);
    const cardLook = cardTheme(scene, theme);
    this._cards = (this._cardsOnly ? cardColumn(this._rect) : L.cards).map((rect, i) => {
      const card = new MonCard(scene, rect, { theme: cardLook, basePath: this._basePath });
      const zone = new Phaser.GameObjects.Zone(scene, rect.x, rect.y, rect.width, rect.height).setOrigin(0, 0);
      zone.setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => this._pointerOver(i));
      zone.on('pointerdown', pointer => this._pointerDown(i, pointer));
      card.hit = zone;
      this.add([card, zone]);
      return card;
    });
    if (!this._cardsOnly) this._buildDetails(L);
    this._menu = new Menu(scene, L.menu, { theme, input: this._input, items: [...BATTLE_PARTY_MENU],
      rowHeight: 14, textSize: 11 });
    scene.children?.remove?.(this._menu);
    this._menu.setVisible(false);
    this.add(this._menu);
    this._summary = new SummaryScreen(scene, this._rect, { theme, generation: this.generation, basePath: this._basePath,
      onShowMon: this._onShowMon, area, listening: () => this._hasInput });
    this.add(this._summary);
    this._refresh();
    if (this.mode === 'menu') this._showMenu(menuIndex);
    if (this.mode === 'summary') this._openSummary();
    if (movesState) this._showMoves(movesState);
  }

  /** The detail pane and the prompt's window. */
  _buildDetails(L) {
    const { scene } = this;
    const theme = this._theme;
    this._pane = new MonDetailPane(scene, L.pane, { theme, generation: this.generation });
    this.add(this._pane);
    this._movesPane = new MovesPane(scene, L.pane, { theme, basePath: this._basePath,
      listening: () => this.mode === 'moves' && this._hasInput, onPrompt: text => this._setPrompt(text) });
    const m = L.message;
    this._message = new Window(scene, m.x, m.y, m.width, m.height, { theme, role: 'message', add: false });
    this.add(this._message);
    const inner = this._message.inner;
    // Centred in the box by its capitals' ink (the top of the inner area where that can't be measured).
    const ink = capsInk(scene, theme, 'message', PROMPT_SIZE);
    const promptY = Math.round(capsCentreY(ink, m.height, inner.y));
    this._promptText = addText(scene, m.x + inner.x + 2, m.y + promptY, '', theme, 'message',
      { size: PROMPT_SIZE, wrap: m.width - L.menu.width - 16, add: false });
    this.add([this._promptText, this._movesPane]);
  }

  /** Redraw the cards, pane and prompt for the cursor and mode. */
  _refresh() {
    if (!this._cards) return;
    this._cards.forEach((card, i) => {
      if (this._slide && !this._slide.off && this._slide.cards.includes(card)) return; // still what it was
      const mon = this._party[i] ?? null;
      card.setMon(mon, { selected: i === this._index, swapFrom: i === this._swapFrom });
      card.hit.setVisible(!!mon && this.mode !== 'summary');
    });
    this._pane?.setMon(this._party[this._index] ?? null);
    if (this.mode === 'swap') this._setPrompt('Move to where?');
    else if (this.mode === 'list') this._setPrompt(this._opts.prompt ?? '');
  }

  _setPrompt(text) {
    this._promptText?.setText(text);
  }

  destroy(fromScene) {
    this._endSlide();
    this._release();
    super.destroy(fromScene);
  }
}
