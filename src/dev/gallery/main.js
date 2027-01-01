import Phaser from 'phaser';
import PartyScreen, { BATTLE_PARTY_MENU } from '../../scenes/party/PartyScreen.js';
import LearnMoveScreen from '../../scenes/party/LearnMoveScreen.js';
import { moveDetails } from '../../scenes/battle/labels.js';
import { SUMMARY_PAGES } from '../../scenes/party/SummaryScreen.js';
import { arenaTextures, preloadBattle } from '../../scenes/battle/assets.js';
import { getTheme, themeKeys, DEFAULT_THEME } from '../../scenes/ui/themes.js';
import { applyScreen, SCREEN_WIDTH, SCREEN_HEIGHT } from '../../scenes/ui/screen.js';
import { GALLERY_TEAMS, galleryParty, galleryState } from './fixtures.js';
import { alignmentReport, measureItems, recordGraphicsRects } from './alignment.js';

// ─── UI gallery ─────────────────────────────────────────────────────────────
// gallery.html: the shared party UI (PartyScreen, its SummaryScreen) mounted straight from fixture Pokémon
// (fixtures.js), with no battle to boot and no keys to press. URL parameters pick what it shows:
//
//   ?ui=party|summary|learn  &team=sizes|status|moves  &mon=0…5  &page=info|stats|moves  &move=0…4  &theme=dark|light
//   &layout=battle|character  &gen=3
//
// Once the textures and the font are in and the screen has drawn, `window.__galleryReady` is true. `window.__gallery`
// lets a test change what is shown without reloading (`show({...})`, which resolves once it has drawn), send UI
// actions (`handle`) and measure the rows (`alignment()`, or `checkAlignment(states)` over many states; alignment.js). docs/TestHarness.md#ui-gallery.

/** The logical screens the gallery lays out on: the battle's, and character's party rect. */
const GALLERY_LAYOUTS = Object.freeze({
  battle: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT },
  character: { width: 392, height: 292 },
});

const CANVAS = { width: 1920, height: 1080 };

const params = new URLSearchParams(window.location.search);
const generation = Number(params.get('gen') ?? 3);

/** The state the URL asks for (missing parameters take the defaults). */
function stateFromParams() {
  return {
    ui: params.get('ui') ?? 'party',
    team: params.get('team') ?? 'sizes',
    mon: Number(params.get('mon') ?? 0),
    page: params.get('page') ?? 'info',
    move: Number(params.get('move') ?? 0),
    theme: params.get('theme') ?? DEFAULT_THEME,
    layout: params.get('layout') ?? 'battle',
  };
}

/** Throw on a state the gallery can't show. */
function checkState(s) {
  const one = (name, value, allowed) => {
    if (!allowed.includes(value)) throw new Error(`Gallery: ${name} "${value}" is not one of ${allowed.join(', ')}`);
  };
  one('ui', s.ui, ['party', 'summary', 'learn']);
  one('team', s.team, Object.keys(GALLERY_TEAMS));
  one('page', s.page, [...SUMMARY_PAGES]);
  one('theme', s.theme, themeKeys());
  one('layout', s.layout, Object.keys(GALLERY_LAYOUTS));
}

class GalleryScene extends Phaser.Scene {
  constructor() {
    super('GalleryScene');
    this.state = null;
    this.party = null;
    this._views = new Map();
  }

  preload() {
    const state = galleryState(generation);
    for (const key of themeKeys()) preloadBattle(this, { state, theme: getTheme(key) });
  }

  async create() {
    recordGraphicsRects();
    const fonts = document.fonts;
    await Promise.all(themeKeys().map(k => fonts?.load?.(`10px "${getTheme(k).font.family}"`).catch(() => null)));
    this._arena = this.add.image(0, 0, arenaTextures('field').bg.key).setOrigin(0, 0);
    await this.show(stateFromParams());
    window.__galleryReady = true;
  }

  /**
   * Show a state (merged over the current one) and resolve once it has drawn.
   *
   * @param {Partial<ReturnType<typeof stateFromParams>>} patch
   * @param {{draw?: boolean}} [opts] draw: false resolves at once, without waiting for frames (measuring needs none:
   *   texts draw to their own canvases as they are set; a frame of the 1920×1080 canvas costs ~90 ms headless)
   * @returns {Promise<object>} the state shown
   */
  async show(patch = {}, { draw = true } = {}) {
    const s = { ...(this.state ?? stateFromParams()), ...patch };
    checkState(s);
    const screen = GALLERY_LAYOUTS[s.layout];
    applyScreen(this.cameras.main, this.scale.width, this.scale.height, { screen, integer: s.layout !== 'battle' });
    this._arena.setDisplaySize(screen.width, screen.height);
    const theme = getTheme(s.theme);
    this.party?.destroy();
    this.party = new PartyScreen(this, { theme, screen, generation,
      rect: s.layout === 'battle' ? null : { x: 0, y: 0, ...screen } });
    const views = this._party(s.team);
    const mon = Math.max(0, Math.min(s.mon, views.length - 1));
    // The summary's MOVES page reorders moves here as it does in a battle (on the views only).
    this.party.open(views, { index: mon, menu: BATTLE_PARTY_MENU, onSwapMoves: () => true });
    if (s.ui === 'summary') {
      this.party.openSummary(mon);
      for (let i = 0; i < SUMMARY_PAGES.length && this.party.summary.page !== s.page; i++) this.party.summary.handle('right');
    }
    if (s.ui === 'learn') {
      this.party.hide();
      this.party.destroy();
      this.party = new LearnMoveScreen(this, { theme, screen, rect: s.layout === 'battle' ? null : { x: 0, y: 0, ...screen } });
      const [a, ...rest] = views[mon].moves;
      this.party.open([{ ...a, forgettable: false }, ...rest], moveDetails({ id: 53, /* Flamethrower */ pp: 15, maxPp: 15 }, generation),
        { name: views[mon].name, index: s.move });
    }
    this.state = { ...s, mon };
    if (draw) await this.frames(2);
    return this.state;
  }

  /** Send a UI action (up, down, left, right, confirm, cancel) and resolve once it has drawn. */
  async handle(action) {
    this.party.handle(action);
    await this.frames(2);
    return { mode: this.party.mode, index: this.party.index, page: this.party.summary?.page ?? null };
  }

  /**
   * Show each state in turn (not drawn) and list the rows out of line in any of them.
   *
   * @param {object[]} states patches, each merged over the one before
   * @param {number} [tolerance] canvas px
   * @returns {Promise<{state: object, failures: object[]}[]>} the states with rows out of line
   */
  async checkAlignment(states, tolerance) {
    const out = [];
    for (const patch of states) {
      const state = await this.show(patch, { draw: false });
      const { failures } = this.alignment(tolerance);
      if (failures.length) out.push({ state, failures });
    }
    await this.frames(1);
    return out;
  }

  /** The rows of what is shown and those out of line (alignment.js). */
  alignment(tolerance) {
    const cards = this.party._cards ?? [];
    // The shiny ★ sits in the card's corner, over the icon, not on a row.
    const exclude = cards.map(c => c._shiny);
    const report = alignmentReport(measureItems(this.party, getTheme(this.state.theme), { exclude }), tolerance);
    return JSON.parse(JSON.stringify(report));
  }

  _party(team) {
    if (!this._views.has(team)) this._views.set(team, galleryParty(team, generation));
    return this._views.get(team);
  }

  /** Resolve after `n` frames have rendered. */
  frames(n) {
    return new Promise((resolve) => {
      let left = n;
      const tick = () => {
        if (--left > 0) return;
        this.game.events.off(Phaser.Core.Events.POST_RENDER, tick);
        resolve();
      };
      this.game.events.on(Phaser.Core.Events.POST_RENDER, tick);
    });
  }
}

const scene = new GalleryScene();
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'gallery',
  ...CANVAS,
  pixelArt: true,
  backgroundColor: '#101010',
  scale: { mode: Phaser.Scale.NONE },
  scene: [scene],
});
window.__gallery = {
  game,
  get state() { return scene.state; },
  get party() { return scene.party; },
  show: (patch, opts) => scene.show(patch, opts),
  checkAlignment: (states, tolerance) => scene.checkAlignment(states, tolerance),
  handle: action => scene.handle(action),
  alignment: tolerance => scene.alignment(tolerance),
};
window.addEventListener('error', (event) => { window.__galleryError = String(event.error?.stack ?? event.message); });
window.addEventListener('unhandledrejection', (event) => { window.__galleryError = String(event.reason?.stack ?? event.reason); });
