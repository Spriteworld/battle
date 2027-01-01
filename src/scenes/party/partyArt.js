import { mergeTheme } from '../ui/themes.js';
import { DARK_TINT, darkPictures, tinted } from '../ui/darkPictures.js';
import { ensureTexture } from './textureLoader.js';

/**
 * FireRed's party screen and summary: its pictures (ui/party/ in world-base, cut from pokefirered's by character's
 * scripts/build-party.py) and its text colours, as themes over the player's own. Only what the games draw takes them:
 * the cards, the summary and the ground behind; menus, messages and the detail pane keep the player's window theme.
 * Until the pictures are in, or where they are missing, everything is drawn in the player's theme.
 */

/** A window style that repeats a picture's edges and middle (ui/tiledTexture.js). */
const panel = (name, leftWidth, rightWidth, topHeight, bottomHeight, padding = { x: 0, y: 0 }) => Object.freeze({
  kind: 'skin', tiled: true, key: `party-${name}`, url: `ui/party/${name}.png`, leftWidth, rightWidth, topHeight, bottomHeight, padding,
});
const card = name => panel(name, 4, 4, 4, 10);

const CARD_WINDOWS = {
  card: card('card'),
  cardSelected: card('card_selected'),
  cardFainted: card('card_fainted'),
  cardFaintedSelected: card('card_fainted_selected'),
  cardSwitching: card('card_switching'),
  cardSwitchingSelected: card('card_switching_selected'),
  hpBar: panel('hp_bar', 16, 2, 3, 2),
};
const GROUND = { ground: panel('ground', 12, 12, 12, 8) };
const SUMMARY_WINDOWS = {
  backdrop: panel('backdrop', 0, 0, 0, 0),
  side: panel('side', 3, 3, 3, 3, { x: 5, y: 3 }),
  portrait: panel('portrait', 1, 1, 1, 1),
};
const pageWindows = name => ({
  page: panel(`page_${name}`, 4, 4, 4, 4, { x: 7, y: 5 }),
  field: panel(`field_${name}`, 4, 4, 3, 3),
});
const PAGE_WINDOWS = { info: pageWindows('info'), stats: pageWindows('stats'), moves: pageWindows('moves') };

/** The ball behind a card's icon: closed, or open on the cursor's card. */
export const CARD_BALL = Object.freeze({ key: 'party-ball', path: 'ui/party/ball.png' });
export const CARD_BALL_OPEN = Object.freeze({ key: 'party-ball_open', path: 'ui/party/ball_open.png' });

/** Every picture. */
export const PARTY_ART = Object.freeze([
  ...[CARD_WINDOWS, GROUND, SUMMARY_WINDOWS, ...Object.values(PAGE_WINDOWS)]
    .flatMap(set => Object.values(set)).map(({ key, url }) => Object.freeze({ key, path: url })),
  CARD_BALL, CARD_BALL_OPEN,
]);

const WHITE = '#ffffff';
const GREY = '#626262';

/** The cards' colours (party_menu/bg.pal). */
const CARD = {
  windows: { ...CARD_WINDOWS, ...GROUND },
  text: {
    info: { color: WHITE, shadow: '#525252' },
    infoDim: { color: '#ffd552', shadow: '#525252' },
    levelCap: { color: '#ffe639', shadow: '#525252' },
  },
  gender: { '♂': '#41cdff', '♀': '#ff9c94' },
  colors: { hpHigh: 0x73ffac, hpMid: 0xffe639, hpLow: 0xff7331, hpBack: 0x737373 },
};

/** The summary's: its words are grey on the pages and white on the lilac. */
const SUMMARY = {
  windows: SUMMARY_WINDOWS,
  text: {
    info: { color: WHITE, shadow: GREY },
    infoDim: { color: GREY, shadow: '#d5d5cd' },
    levelCap: { color: '#ffffa4', shadow: GREY },
    window: { color: GREY, shadow: '#d5d5cd' },
    windowSelected: { color: '#004a94', shadow: '#d5d5cd' },
    windowDim: { color: '#626a7b', shadow: '#d5d5cd' },
    tab: { color: WHITE, shadow: GREY },
    tabSelected: { color: '#004a94', shadow: '#d5d5cd' },
  },
  colors: { exp: 0x007bc5, expBack: 0xb4b4b4, hpBack: 0xb4b4b4, hpHigh: 0x5ad583, hpMid: 0xcdac08, hpLow: 0xc53900,
    tab: 0x7b8394, rule: 0xb4b4b4 },
};
/** The open tab: the paper of the page it runs into (field_*.png). */
const PAGE_PAPER = { info: 0xfff6ee, stats: 0xffffde, moves: 0xf6ffff };
/** The row picked on a page: the page's own stripes' colour. */
const PAGE_HIGHLIGHT = { info: 0xffd5ac, stats: 0xffee7b, moves: 0xacf6de };

/** The summary's paper under a dark theme: darker than the Pokédex's, for the red and orange of low PP to read on it. */
const DARK_PAPER = 0x384060;

/** The cards' under a dark theme: the cursor's is lighter, and so is the one being moved. */
const DARK_CARD = 0x5a648a;
const DARK_CARD_LIT = 0xa8b0d0;

/** The cards' look under a dark theme: tinted, but for the HP bar, which is dark already. */
const darkCard = () => ({
  ...CARD,
  windows: {
    ...Object.fromEntries(Object.entries(CARD_WINDOWS).map(([role, style]) => [role,
      role === 'hpBar' ? style : { ...style, tint: /Selected|Switching/.test(role) ? DARK_CARD_LIT : DARK_CARD }])),
    ground: { ...GROUND.ground, tint: DARK_TINT.paper },
  },
});

/** A window set with its pictures tinted. */
const tintWindows = windows => Object.fromEntries(
  Object.entries(windows).map(([role, style]) => [role, { ...style, tint: role === 'backdrop' ? DARK_TINT.back : DARK_PAPER }]));

/** A page's look under a dark theme: the same pictures tinted, with the theme's own words and bars on them. */
function darkSummary(theme, page) {
  return {
    windows: tintWindows({ ...SUMMARY_WINDOWS, ...PAGE_WINDOWS[page] }),
    text: { windowDim: theme.text.infoDim, tab: theme.text.infoDim, tabSelected: theme.text.window },
    colors: { tab: 0x262a3a, tabSelected: tinted(PAGE_PAPER[page], DARK_PAPER), rule: 0x8890b0,
      highlight: 0x20243a },
  };
}

// ─── Themes ─────────────────────────────────────────────────────────────────

/** The themes made, by the player's theme and then by name. */
const made = new WeakMap();

function derived(theme, name, overrides) {
  if (!made.has(theme)) made.set(theme, new Map());
  const themes = made.get(theme);
  if (!themes.has(name)) themes.set(name, mergeTheme(theme, overrides()));
  return themes.get(name);
}

/** Whether every picture is in. */
export function hasPartyArt(scene) {
  return PARTY_ART.every(({ key }) => scene.textures.exists(key));
}

/** The player's theme with the cards' look, dark under a dark theme (the same theme while the pictures aren't in). */
export function cardTheme(scene, theme) {
  if (!hasPartyArt(scene)) return theme;
  return darkPictures(scene, theme) ? derived(theme, 'card-dark', darkCard) : derived(theme, 'card', () => CARD);
}

/** The player's theme with the look of one of the summary's pages ('info' | 'stats' | 'moves'), dark under a dark theme. */
export function summaryTheme(scene, theme, page) {
  if (!hasPartyArt(scene)) return theme;
  if (darkPictures(scene, theme)) return derived(theme, `${page}-dark`, () => darkSummary(theme, page));
  return derived(theme, page, () => mergeTheme(SUMMARY, {
    windows: PAGE_WINDOWS[page], colors: { highlight: PAGE_HIGHLIGHT[page], tabSelected: PAGE_PAPER[page] },
  }));
}

/** The card's window role for its state. */
export function cardRole({ selected = false, swapFrom = false, fainted = false } = {}) {
  const state = swapFrom ? 'Switching' : fainted ? 'Fainted' : '';
  return `card${state}${selected ? 'Selected' : ''}`;
}

// ─── Loading ────────────────────────────────────────────────────────────────

/**
 * Fetch the pictures a scene hasn't loaded; `done` is called once, when the last of them is in.
 *
 * @param {Phaser.Scene} scene
 * @param {{basePath?: string, done?: () => void}} [opts]
 * @returns {boolean} whether they are all there now
 */
export function loadPartyArt(scene, { basePath = '/', done = null } = {}) {
  let called = false;
  const arrived = () => {
    if (called || !hasPartyArt(scene)) return;
    called = true;
    done?.();
  };
  let all = true;
  for (const tex of PARTY_ART) if (!ensureTexture(scene, tex, { basePath, done: arrived })) all = false;
  return all;
}
