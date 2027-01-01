/**
 * UI themes: the look of every window, text style, bar and cursor in the battle UI. A theme is plain data,
 * so a world can register its own, or launch a battle with a theme object that extends a built-in one.
 * No Phaser import; the Phaser parts (Window, UiText, BattleInfo …) read a resolved theme.
 *
 * Built-in themes: `dark` (default, PokeRogue's dark windows) and `light` (white windows with Emerald's message
 * frame). `auto` picks the theme of the battle's generation, which is `light` for every generation.
 */

// ─── Types ──────────────────────────────────────────────────────────────────

/**
 * A window drawn with Graphics: a fill and nested borders.
 *
 * @typedef {object} FrameStyle
 * @property {'frame'} kind
 * @property {number} fill fill colour (0xRRGGBB)
 * @property {number} [fillAlpha=1]
 * @property {{color: number, width: number}[]} [borders] outermost first
 * @property {number} [radius=0] corner radius of the outer border
 * @property {{x: number, y: number, right?: number}} [padding] content inset from the outer edge; `right` when the
 *   right edge differs
 */

/**
 * A nine-slice window from a texture. The fields match character's `windowSkins.json` entries, so a game
 * skin plugs straight in (see `skinWindow`).
 *
 * @typedef {object} SkinStyle
 * @property {'skin'} kind
 * @property {string} key texture key
 * @property {string} url path under the scene's `basePath` (e.g. `ui/windows/speech_em.png`)
 * @property {number} leftWidth
 * @property {number} rightWidth
 * @property {number} topHeight
 * @property {number} bottomHeight
 * @property {boolean} [tiled] repeat the edges and middle instead of stretching them (ui/tiledTexture.js)
 * @property {number} [tint] multiplied over the picture (ui/darkPictures.js)
 * @property {number} [scale=1] texture pixels → logical pixels
 * @property {{x: number, y: number}} [margin] the texture's transparent rim (texture px) round the visible frame: the
 *   frame is drawn that far outside the window, so the window's rect is the visible frame
 * @property {{x: number, y: number, right?: number}} [padding] content inset from the visible frame (default: from
 *   the slice sizes); `right` when the right edge differs (a decorated side)
 * @property {FrameStyle} [fallback] drawn when the texture is missing
 */

/**
 * @typedef {object} TextStyle
 * @property {string} color CSS colour
 * @property {string|null} [shadow] CSS colour of the drop shadow (one font pixel down and right), or null for none
 */

/**
 * @typedef {object} Theme
 * @property {string} key
 * @property {string} label
 * @property {{family: string, size: number, lineHeight: number, scale?: number, lineBox?: number, pixelsPerEm?: number}} font
 *   `size` is the nominal size (logical px) the UI's sizes are relative to and `lineHeight` the line pitch at it; the
 *   font is drawn at `scale` × the nominal size (default 1); `lineBox` is its line height per em as Phaser measures it
 *   (default 1.2); `pixelsPerEm` is a pixel font's em in font pixels, so the text shadow is one font pixel at every
 *   size (without it the shadow is one logical pixel)
 * @property {Record<string, TextStyle>} text `message`, `window`, `windowDim`, `windowSelected`, `info`,
 *   `infoDim`, `levelCap` (a level at the level cap), `title`, `pill` (pills and chips), `tooltip`
 * @property {Record<string, FrameStyle|SkinStyle>} windows `default`, plus optional `message`, `menu`,
 *   `info`, `infoPlayer`, `infoEnemy`, `tray` (the party ball trays; falls back to `info` like the info roles),
 *   `tooltip`. FireRed's party screen and summary add their own (party/partyArt.js)
 * @property {Record<string, number>} colors `hpHigh`, `hpMid`, `hpLow`, `hpBack`, `exp`, `expBack`,
 *   `bar` (bar outline), `segment` (boss bar dividers), `highlight` (selected row fill), `infoSelected` (the fill
 *   of the info box whose Pokémon is choosing or being targeted; `highlight` when absent), `shade` (dim overlay)
 * @property {{char: string, color: string}} cursor
 * @property {Indicators} indicators the battle field's indicators: pills, ball trays, screens
 */

/**
 * Colours of the battle field's indicators. Text on pills and chips uses `text.pill`; tooltips are windows of
 * role `tooltip` (falling back to `default`) with `text.tooltip`.
 *
 * @typedef {object} Indicators
 * @property {Record<string, number>} pill pill fill by tone: `up`, `down` (stat stages) and the volatile tones
 *   `seed`, `mind`, `dark`, `trap`, `boost`, `guard`, `sleep`, `neutral` (see battle/indicators.js)
 * @property {number} pillAlpha
 * @property {{ok: number, status: number, fainted: number, empty: number, band: number, white: number}} ball
 *   ball tray colours: the top half by state, the middle band and the bottom half
 * @property {Record<string, number>} screen barrier colour by side condition (`LIGHT_SCREEN`, `REFLECT`,
 *   `SAFEGUARD`, `MIST`) and `SPIKES`
 */

// ─── Built-in themes ────────────────────────────────────────────────────────

// Sizes across the UI are PokeRogue's nominal sizes (message 16, info 12 …). The Gen3 font draws much bigger
// glyphs per em than PokeRogue's (capitals 0.88 em against 0.57), so it is drawn at `scale` × the nominal size.
// `lineBox` is the font's line height per em as Phaser measures it, so `lineHeight` comes out exact.
// `pixelsPerEm`: the font is drawn on an 8-pixel em, so a text shadow one font pixel across is em / 8 at any size.
const FONT = { family: 'Gen3', size: 16, lineHeight: 15, scale: 0.625, lineBox: 1.25, pixelsPerEm: 8 };

const HP = { hpHigh: 0x58d080, hpMid: 0xf8c030, hpLow: 0xf05838 };

/** Indicator colours both built-in themes share. @type {Indicators} */
const INDICATORS = {
  pill: { up: 0x3878e0, down: 0xd84830, seed: 0x48a028, mind: 0x9850c0, dark: 0x584868, trap: 0xb86828,
    boost: 0xc89018, guard: 0x2898b8, sleep: 0x6070b8, neutral: 0x686878 },
  pillAlpha: 0.95,
  ball: { ok: 0xf05838, status: 0xf8b030, fainted: 0x585860, empty: 0x585860, band: 0x202028, white: 0xf8f8f8 },
  screen: { LIGHT_SCREEN: 0xf8d048, REFLECT: 0x58c0f8, SAFEGUARD: 0xc080f8, MIST: 0xd8e8f0, SPIKES: 0x8890a0 },
};

/** PokeRogue's dark windows. @type {Theme} */
const DARK = {
  key: 'dark',
  label: 'Dark',
  font: FONT,
  text: {
    message: { color: '#f8f8f8', shadow: '#6b5a73' },
    window: { color: '#f8f8f8', shadow: '#6b5a73' },
    windowDim: { color: '#9898a8', shadow: '#4a4a5a' },
    windowSelected: { color: '#f8d030', shadow: '#7a5a20' },
    info: { color: '#f8f8f8', shadow: '#6b5a73' },
    infoDim: { color: '#c8c8d8', shadow: '#4a4a5a' },
    levelCap: { color: '#f8d030', shadow: '#6a5020' },
    title: { color: '#f8f8f8', shadow: '#6b5a73' },
    pill: { color: '#f8f8f8', shadow: '#202028' },
    tooltip: { color: '#f8f8f8', shadow: '#202028' },
  },
  windows: {
    tooltip: {
      kind: 'frame', fill: 0x202430, fillAlpha: 0.94, radius: 2, padding: { x: 4, y: 2 },
      borders: [{ color: 0x101018, width: 1 }, { color: 0x8890b0, width: 1 }],
    },
    default: {
      kind: 'frame', fill: 0x2f3448, fillAlpha: 1, radius: 2, padding: { x: 7, y: 5 },
      borders: [{ color: 0x181820, width: 1 }, { color: 0xc8d0e8, width: 1 }, { color: 0x5a6280, width: 1 }],
    },
    info: {
      kind: 'frame', fill: 0x3a3e50, fillAlpha: 0.92, radius: 2, padding: { x: 5, y: 3 },
      borders: [{ color: 0x181820, width: 1 }, { color: 0x8890b0, width: 1 }],
    },
  },
  colors: { ...HP, hpBack: 0x181820, exp: 0x40c8f8, expBack: 0x303040, bar: 0x181820, segment: 0xf8f8f8,
    highlight: 0x4a5272, infoSelected: 0x4a5a8a, shade: 0x000000 },
  cursor: { char: '▶', color: '#f8f8f8' },
  indicators: INDICATORS,
};

/** White menus, cream info boxes and the Emerald message frame (Game Boy Advance). @type {Theme} */
const LIGHT = {
  key: 'light',
  label: 'Light',
  font: FONT,
  text: {
    message: { color: '#484848', shadow: '#d0d0c8' },
    window: { color: '#484848', shadow: '#d0d0c8' },
    windowDim: { color: '#a0a0a0', shadow: '#e0e0e0' },
    windowSelected: { color: '#484848', shadow: '#d0d0c8' },
    info: { color: '#404040', shadow: '#d8d0b0' },
    infoDim: { color: '#706850', shadow: '#d8d0b0' },
    levelCap: { color: '#c04000', shadow: '#d8d0b0' },
    title: { color: '#484848', shadow: '#d0d0c8' },
    pill: { color: '#f8f8f8', shadow: '#303030' },
    tooltip: { color: '#404040', shadow: '#d8d0b0' },
  },
  windows: {
    default: {
      kind: 'frame', fill: 0xf8f8f8, radius: 3, padding: { x: 8, y: 5 },
      borders: [{ color: 0x506878, width: 1 }, { color: 0xa0b8c8, width: 1 }, { color: 0xd8e8f0, width: 1 }],
    },
    message: {
      kind: 'skin', key: 'win_em', url: 'ui/windows/speech_em.png',
      leftWidth: 11, rightWidth: 11, topHeight: 8, bottomHeight: 8, margin: { x: 1, y: 3 },
      padding: { x: 10, y: 5 }, // visible border: 7 at the sides, 3 top and bottom
      fallback: { kind: 'frame', fill: 0xf8f8f8, radius: 4, padding: { x: 10, y: 8 },
        borders: [{ color: 0x00f890, width: 2 }, { color: 0x00c8b8, width: 2 }] },
    },
    info: {
      kind: 'frame', fill: 0xf8f8d8, radius: 3, padding: { x: 5, y: 3 },
      borders: [{ color: 0x404040, width: 1 }, { color: 0xd8d0a8, width: 1 }],
    },
    tooltip: {
      kind: 'frame', fill: 0xf8f8e8, fillAlpha: 0.96, radius: 2, padding: { x: 4, y: 2 },
      borders: [{ color: 0x404040, width: 1 }, { color: 0xd8d0a8, width: 1 }],
    },
  },
  colors: { ...HP, hpBack: 0x506858, exp: 0x40c8f8, expBack: 0x404040, bar: 0x404040, segment: 0xf8f8f8,
    highlight: 0xe0e8f0, infoSelected: 0xf8e090, shade: 0x000000 },
  cursor: { char: '▶', color: '#484848' },
  indicators: INDICATORS,
};

/** @type {Map<string, Theme>} */
const REGISTRY = new Map();

export const DEFAULT_THEME = 'dark';

// ─── Registry ───────────────────────────────────────────────────────────────

/**
 * Add (or replace) a theme. A theme with `extends` is merged over that theme first.
 *
 * @param {Partial<Theme> & {key: string, extends?: string}} theme
 * @returns {Theme} the resolved theme
 */
export function registerTheme(theme) {
  if (!theme?.key) throw new TypeError('registerTheme: a theme needs a key');
  const resolved = theme.extends ? mergeTheme(getTheme(theme.extends), theme) : theme;
  REGISTRY.set(theme.key, Object.freeze(resolved));
  return resolved;
}

/**
 * A registered theme by key.
 *
 * @param {string} key
 * @returns {Theme}
 */
export function getTheme(key) {
  const theme = REGISTRY.get(key);
  if (!theme) throw new RangeError(`Unknown battle UI theme "${key}" (known: ${themeKeys().join(', ')})`);
  return theme;
}

/** @returns {string[]} registered theme keys */
export function themeKeys() {
  return [...REGISTRY.keys()];
}

/**
 * The built-in theme for a generation (what `auto` resolves to): `light` for every generation.
 *
 * @param {number} _generation
 * @returns {string}
 */
export function themeForGeneration(_generation) {
  return 'light';
}

/**
 * Resolve what a battle is launched with into a full theme.
 *
 * - `undefined` / `null`: the default (`dark`).
 * - `'auto'`: the theme of `generation`.
 * - a key: that registered theme.
 * - an object: `{ extends: 'light', ...overrides }` merged over that theme (default `dark`); `windowSkin`
 *   (a character `windowSkins.json` entry) sets the message window.
 *
 * @param {string|object|null|undefined} spec
 * @param {{generation?: number}} [opts]
 * @returns {Theme}
 */
export function resolveTheme(spec, { generation = 3 } = {}) {
  if (spec == null || spec === '') return getTheme(DEFAULT_THEME);
  if (spec === 'auto') return getTheme(themeForGeneration(generation));
  if (typeof spec === 'string') return getTheme(spec);
  const baseKey = spec.extends === 'auto' ? themeForGeneration(generation) : (spec.extends || DEFAULT_THEME);
  const { windowSkin, extends: _ext, ...rest } = spec;
  const merged = mergeTheme(getTheme(baseKey), { key: spec.key || `${baseKey}+custom`, ...rest });
  if (windowSkin) merged.windows = { ...merged.windows, message: skinWindow(windowSkin, merged.windows.message) };
  if (windowSkin?.textColor) merged.text = { ...merged.text, message: { color: windowSkin.textColor, shadow: null } };
  return merged;
}

/**
 * A theme with overrides merged in (objects merge one level down per section; arrays and values replace).
 *
 * @param {Theme} base
 * @param {Partial<Theme>} overrides
 * @returns {Theme}
 */
export function mergeTheme(base, overrides = {}) {
  const out = { ...base };
  for (const [section, value] of Object.entries(overrides)) {
    if (section === 'extends') continue;
    const current = base[section];
    if (isPlainObject(value) && isPlainObject(current)) {
      out[section] = { ...current };
      for (const [k, v] of Object.entries(value)) {
        out[section][k] = isPlainObject(v) && isPlainObject(current[k]) ? { ...current[k], ...v } : v;
      }
    } else {
      out[section] = value;
    }
  }
  return out;
}

// ─── Windows ────────────────────────────────────────────────────────────────

/**
 * A window style from a character `windowSkins.json` entry (`key`, `file`, `leftWidth`, `rightWidth`,
 * `topHeight`, `bottomHeight`). The texture key is `win_${key}`, the one character's Preload already uses.
 *
 * @param {{key: string, file: string, leftWidth: number, rightWidth: number, topHeight: number,
 *   bottomHeight: number, scale?: number, margin?: {x: number, y: number}, padding?: {x: number, y: number}}} skin
 * @param {FrameStyle|SkinStyle} [fallback] drawn if the texture is missing
 * @returns {SkinStyle}
 */
export function skinWindow(skin, fallback) {
  return {
    kind: 'skin',
    key: `win_${skin.key}`,
    url: `ui/windows/${skin.file}`,
    leftWidth: skin.leftWidth,
    rightWidth: skin.rightWidth,
    topHeight: skin.topHeight,
    bottomHeight: skin.bottomHeight,
    scale: skin.scale ?? 1,
    ...(skin.margin && { margin: skin.margin }),
    ...(skin.padding && { padding: skin.padding }),
    fallback: fallback?.kind === 'frame' ? fallback : fallback?.fallback,
  };
}

/**
 * The window style a theme uses for a role, falling back to `default` (and `info` for the two info roles).
 *
 * @param {Theme} theme
 * @param {string} [role='default'] `default`, `message`, `menu`, `info`, `infoPlayer`, `infoEnemy`
 * @returns {FrameStyle|SkinStyle}
 */
export function windowStyle(theme, role = 'default') {
  const w = theme.windows;
  if (w[role]) return w[role];
  if ((role === 'infoPlayer' || role === 'infoEnemy' || role === 'tray') && w.info) return w.info;
  return w.default;
}

/**
 * The fill drawn inside an info box while its Pokémon is selected (choosing a command, or a target being picked):
 * the theme's `infoSelected` colour (`highlight` when it has none), inside the frame's borders.
 *
 * @param {Theme} theme
 * @param {string} role the box's window role (`infoPlayer` / `infoEnemy`)
 * @returns {{color: number, inset: number, radius: number}}
 */
export function infoSelectedFill(theme, role) {
  const style = windowStyle(theme, role);
  const color = theme.colors.infoSelected ?? theme.colors.highlight;
  if (style.kind === 'skin') return { color, inset: Math.max(1, Math.round(Math.min(style.leftWidth, style.topHeight) / 3)), radius: 0 };
  const inset = (style.borders || []).reduce((sum, b) => sum + b.width, 0);
  return { color, inset, radius: Math.max(0, (style.radius ?? 0) - inset) };
}

/**
 * Where content starts inside a window of this style.
 *
 * @param {FrameStyle|SkinStyle} style
 * @returns {{x: number, y: number}}
 */
export function windowPadding(style) {
  if (style.padding) return style.padding;
  if (style.kind === 'skin') {
    const s = style.scale ?? 1;
    return {
      x: Math.round(Math.max(style.leftWidth, style.rightWidth) * 0.4 * s),
      y: Math.round(Math.max(style.topHeight, style.bottomHeight) * 0.4 * s),
    };
  }
  const border = (style.borders || []).reduce((sum, b) => sum + b.width, 0);
  return { x: border + 4, y: border + 2 };
}

/**
 * Every texture a theme's windows need: `{key, url}` with `url` under the scene's basePath.
 *
 * @param {Theme} theme
 * @returns {{key: string, url: string}[]}
 */
export function themeTextures(theme) {
  const out = new Map();
  for (const style of Object.values(theme.windows)) {
    if (style?.kind === 'skin') out.set(style.key, { key: style.key, url: style.url });
  }
  return [...out.values()];
}

/**
 * The HP bar colour for a share of max HP (mainline thresholds: green above 1/2, yellow above 1/5).
 *
 * @param {Theme} theme
 * @param {number} ratio hp / maxHp
 * @returns {number}
 */
export function hpColor(theme, ratio) {
  if (ratio > 0.5) return theme.colors.hpHigh;
  if (ratio > 0.2) return theme.colors.hpMid;
  return theme.colors.hpLow;
}

function isPlainObject(v) {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

for (const t of [DARK, LIGHT]) registerTheme(t);
