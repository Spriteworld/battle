import { hpColor } from '../ui/themes.js';
import { inkWidth } from '../ui/UiText.js';
import { statusBadge, BADGE } from './infoBox.js';

/**
 * The unit-frame drawing shared by the battle's info boxes (`BattleInfo`) and the party cards (`MonCard`): the HP
 * bar, the EXP bar and the status badge, all in the theme's colours.
 */

/**
 * The HP bar: outline, back, fill (coloured by `hpColor`) with a faint top highlight, and a boss's segment
 * dividers (bright while that shield still stands).
 *
 * @param {Phaser.GameObjects.Graphics} g
 * @param {{x: number, y: number, width: number, height: number}} bar
 * @param {number} ratio 0–1
 * @param {object} theme
 * @param {{segments?: number, shieldsLeft?: number}|null} [boss]
 */
export function drawHpBar(g, bar, ratio, theme, boss = null) {
  const c = theme.colors;
  const r = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  g.fillStyle(c.bar, 1).fillRect(bar.x - 1, bar.y - 1, bar.width + 2, bar.height + 2);
  g.fillStyle(c.hpBack, 1).fillRect(bar.x, bar.y, bar.width, bar.height);
  const fill = Math.round(bar.width * r);
  if (fill > 0) {
    g.fillStyle(hpColor(theme, r), 1).fillRect(bar.x, bar.y, fill, bar.height);
    g.fillStyle(0xffffff, 0.25).fillRect(bar.x, bar.y, fill, 1);
  }
  const segments = boss?.segments ?? 0;
  if (segments > 1) {
    const left = boss.shieldsLeft ?? segments - 1;
    for (let i = 1; i < segments; i++) {
      const x = bar.x + Math.round((bar.width * i) / segments);
      g.fillStyle(i <= left ? c.segment : c.bar, 1).fillRect(x, bar.y, 1, bar.height);
    }
  }
}

/**
 * The EXP bar: back and fill.
 *
 * @param {Phaser.GameObjects.Graphics} g
 * @param {{x: number, y: number, width: number, height: number}} e
 * @param {number} ratio 0–1
 * @param {object} theme
 */
export function drawExpBar(g, e, ratio, theme) {
  const c = theme.colors;
  g.fillStyle(c.expBack, 1).fillRect(e.x, e.y, e.width, e.height);
  const w = Math.round(e.width * Math.max(0, Math.min(1, ratio || 0)));
  if (w > 0) g.fillStyle(c.exp, 1).fillRect(e.x, e.y, w, e.height);
}

/** A rounded chip behind `text`, whose label is set, in white. Returns its width. */
function drawBadge(g, text, at, color) {
  const w = Math.round(inkWidth(text)) + BADGE.padX * 2;
  g.fillStyle(color, 1).fillRoundedRect(at.x, at.y + 1, w, BADGE.height, 2);
  text.setColor('#f8f8f8');
  return w;
}

/**
 * The status badge (PSN, BRN …, FNT): a rounded chip behind white capitals. Clears it for no status.
 *
 * @param {Phaser.GameObjects.Graphics} g the badge's own Graphics (cleared here)
 * @param {Phaser.GameObjects.Text} text its label
 * @param {{x: number, y: number}} at the badge's top-left (drawn 1px below `y`, as the label is placed)
 * @param {string|null} status a status key, or 'FAINT'
 * @returns {object|null} the badge drawn (`statusBadge`), or null
 */
export function drawStatusBadge(g, text, at, status) {
  g.clear();
  const badge = statusBadge(status);
  text.setText(badge ? badge.label : '');
  if (!badge) return null;
  return { ...badge, width: drawBadge(g, text, at, badge.color) };
}

/** The colour of a party card's `mark` badge (EVOLVE). */
export const MARK_COLOR = 0x389850;

/**
 * A party card's `mark`: a word in a badge like the status one. Clears it for none.
 *
 * @param {Phaser.GameObjects.Graphics} g the badge's own Graphics (cleared here)
 * @param {Phaser.GameObjects.Text} text its label
 * @param {{x: number, y: number}} at the top-left, as for `drawStatusBadge`
 * @param {string|null} [label]
 * @returns {number} the badge's width (0 for none)
 */
export function drawMarkBadge(g, text, at, label) {
  g.clear();
  text.setText(label ?? '');
  return label ? drawBadge(g, text, at, MARK_COLOR) : 0;
}

/** The Pokérus marks: a pink `PKRS` pill while infected, a small smiling face once cured (`face` px square). */
export const POKERUS_MARK = Object.freeze({ label: 'PKRS', color: 0xe058b0, face: 7 });

/** The cured face, one string per row (`#` the face, `o` an eye or the smile), drawn pixel by pixel. */
const CURED_FACE = [
  '  ###  ',
  ' ##### ',
  '##o#o##',
  '#######',
  '#o###o#',
  ' #ooo# ',
  '  ###  ',
];

/**
 * The Pokérus mark for a mon view's `pokerus` at `at`, on the same line as a status badge: the `PKRS` pill (its label in
 * `text`, which is moved to the pill) while `'infected'`, the cured face once `'cured'`, nothing for null.
 *
 * @param {Phaser.GameObjects.Graphics} g - cleared first
 * @param {Phaser.GameObjects.Text} text - the pill's label (set to '' otherwise)
 * @param {{x: number, y: number}} at - the top-left, as for `drawStatusBadge`
 * @param {'infected'|'cured'|null} state
 * @returns {number} the mark's width (0 for none)
 */
export function drawPokerusMark(g, text, at, state) {
  g.clear();
  text.setText(state === 'infected' ? POKERUS_MARK.label : '');
  if (state === 'infected') {
    text.x = at.x + BADGE.padX;
    return drawBadge(g, text, at, POKERUS_MARK.color);
  }
  if (state !== 'cured') return 0;
  const top = at.y + 1 + Math.floor((BADGE.height - POKERUS_MARK.face) / 2);
  CURED_FACE.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === ' ') return;
    g.fillStyle(c === '#' ? POKERUS_MARK.color : 0xf8f8f8, 1).fillRect(at.x + x, top + y, 1, 1);
  }));
  return POKERUS_MARK.face;
}
