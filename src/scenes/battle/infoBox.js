/**
 * Pure helpers for the battler info boxes: what goes where in each box variant, the status badges, and the
 * bar tween timings (PokeRogue's). No Phaser here; BattleInfo draws from these.
 */

const PSN = { label: 'PSN', color: 0xa040a0 };
const BRN = { label: 'BRN', color: 0xf08030 };
const PAR = { label: 'PAR', color: 0xc8a800 };
const FRZ = { label: 'FRZ', color: 0x58b8e8 };

/**
 * Status badge text and colour (mainline abbreviations), keyed by both spellings: the engine's and stored Pokémon's
 * (data `STATUS`: POISONED, BURNED, PARALYZED, FROZEN, SLEEP, TOXIC) and the short ones (POISON, BURN, PARALYSIS, FREEZE).
 */
export const STATUS_BADGES = {
  POISON: PSN, POISONED: PSN, TOXIC: PSN,
  BURN: BRN, BURNED: BRN,
  PARALYSIS: PAR, PARALYZED: PAR,
  SLEEP: { label: 'SLP', color: 0x8c888c },
  FREEZE: FRZ, FROZEN: FRZ,
  DROWSY: { label: 'DRZ', color: 0x8c888c },
  FROSTBITE: { label: 'FRB', color: 0x58b8e8 },
  FAINT: { label: 'FNT', color: 0x585858 },
};

/** A status badge's box: its height, and the padding either side of its label (it is as wide as the label). */
export const BADGE = Object.freeze({ height: 8, padX: 2 });

/**
 * The status to show: with the `legendsStatus` battle feature a sleeping Pokémon is drowsy and a frozen one has frostbite.
 * @param {string|null} [status]
 * @param {boolean} [legendsStatus]
 */
export function shownStatus(status, legendsStatus = false) {
  if (legendsStatus && status === 'SLEEP') return 'DROWSY';
  if (legendsStatus && (status === 'FROZEN' || status === 'FREEZE')) return 'FROSTBITE';
  return status ?? null;
}

/** The badge for a status, or null. */
export function statusBadge(status) {
  return status ? STATUS_BADGES[status] ?? { label: String(status).slice(0, 3).toUpperCase(), color: 0x585858 } : null;
}

/**
 * Gender symbol, colour and tooltip label (`MALE` / `FEMALE`; genderless has none). A name that already ends in the
 * symbol (NIDORAN♀ / NIDORAN♂) gets none, as in the Gen 3 games, so it doesn't read NIDORAN♀♀.
 *
 * @param {string} gender
 * @param {string} [name] the name shown beside it
 */
export function genderMark(gender, name = '') {
  const g = String(gender ?? '').toUpperCase();
  const mark = g === 'MALE' || g === 'M' ? { char: '♂', color: '#40a8f8', label: 'Male' }
    : g === 'FEMALE' || g === 'F' ? { char: '♀', color: '#f85888', label: 'Female' } : null;
  return mark && !String(name ?? '').endsWith(mark.char) ? mark : null;
}

/**
 * Whether a battler's info box shows the caught ball: a wild foe of a species the player has caught. An unidentified
 * ghost never does.
 *
 * @param {object} battler a viewState BattlerView
 * @param {{type: string, caughtSpecies?: Array<number|string>}} battle the battle's type, and the species caught, by
 *   dex number or name
 * @returns {boolean}
 */
export function showsCaught(battler, { type, caughtSpecies = [] }) {
  if (type !== 'wild' || battler?.side !== 1 || battler.ghost) return false;
  const known = [battler.species, battler.speciesName].filter(v => v != null).map(v => String(v).toLowerCase());
  return caughtSpecies.some(s => known.includes(String(s).toLowerCase()));
}

/**
 * The HP bar's tooltip: the HP as numbers and a percentage (`HP 125/140 (89%)`). A battler with HP left never
 * shows 0%.
 *
 * @param {number} hp
 * @param {number} maxHp
 * @returns {string}
 */
export function hpTooltip(hp, maxHp) {
  const max = Math.max(1, maxHp);
  const now = Math.max(0, Math.min(max, Math.round(hp)));
  const pct = now > 0 ? Math.max(1, Math.round((now / max) * 100)) : 0;
  return `HP ${now}/${max} (${pct}%)`;
}

/**
 * Element positions inside a box, by variant and side (box-local logical px). `name` and `level` are text
 * positions (`level` is right-aligned at its x); `bar` is the HP bar; `hpText` and `exp` only exist where
 * the variant shows them. `types` sizes the type icons, which run right to left from just before the level text,
 * at its row (`y` is the icons' top).
 *
 * @param {'full'|'compact'|'mini'|'boss'} variant
 * @param {number} side 0 player, 1 enemy
 * @param {number} width
 * @param {number} height
 */
export function infoLayout(variant, side, width, height) {
  if (variant === 'mini') {
    return { nameSize: 8, levelSize: 8, name: { x: 4, y: 1 }, level: { x: width - 4, y: 1 },
      bar: { x: 4, y: height - 6, width: width - 8, height: 3 }, status: null, hpText: null, exp: null,
      types: { size: 7, gap: 1, y: 2 } };
  }
  if (variant === 'compact') {
    return { nameSize: 10, levelSize: 9, name: { x: 5, y: 2 }, level: { x: width - 5, y: 3 },
      bar: { x: width - 5 - 56, y: height - 8, width: 56, height: 4 }, status: { x: 5, y: height - 9 },
      hpText: null, exp: null, types: { size: 8, gap: 1, y: 3 } };
  }
  if (variant === 'boss') {
    return { nameSize: 11, levelSize: 10, name: { x: 6, y: 2 }, level: { x: width - 6, y: 3 },
      bar: { x: 26, y: height - 11, width: width - 32, height: 6 }, status: { x: 6, y: height - 12 },
      hpText: null, exp: null, hpLabel: { x: 14, y: height - 13 }, types: { size: 9, gap: 1, y: 3 } };
  }
  // full
  const player = side === 0;
  return {
    nameSize: 12, levelSize: 10, name: { x: 7, y: 3 }, level: { x: width - 7, y: 4 },
    bar: { x: width - 8 - 48, y: 17, width: 48, height: 4 },
    hpLabel: { x: width - 8 - 48 - 12, y: 15 },
    status: { x: 7, y: 15 },
    hpText: player ? { x: width - 8, y: 22 } : null,
    exp: player ? { x: 7, y: height - 5, width: width - 14, height: 2 } : null,
    types: { size: 9, gap: 1, y: 4 },
  };
}

/**
 * Where a box's type icons go: right to left from `right` (just before the level text), `size` square each.
 *
 * @param {string[]} types
 * @param {{size: number, gap: number, y: number}} spec from `infoLayout(...).types`
 * @param {number} right the level text's left edge
 * @returns {{type: string, x: number, y: number, size: number}[]} in the battler's type order, left to right
 */
export function typeIconSpots(types, spec, right) {
  const list = [...new Set(types ?? [])].filter(Boolean);
  const step = spec.size + spec.gap;
  const left = right - 2 - list.length * step + spec.gap;
  return list.map((type, i) => ({ type, x: left + i * step, y: spec.y, size: spec.size }));
}

/** HP bar tween length (PokeRogue: 5 ms per HP, 250–5000 ms). */
export function hpTweenMs(from, to, speed = 1) {
  return Math.round(Math.max(250, Math.min(5000, Math.abs(to - from) * 5)) / speed);
}

/** EXP bar tween length (PokeRogue: 1650 ms for a full bar). */
export function expTweenMs(fromRatio, toRatio, speed = 1) {
  return Math.round(Math.max(100, Math.abs(toRatio - fromRatio) * 1650) / speed);
}

/**
 * Whether a Pokémon is at (or past) the level cap: the EXP bar has no next level (`expNext` is `expLevel`, or null).
 * False without EXP to go by. Its level is drawn in the theme's `levelCap` text style.
 *
 * @param {{expLevel?: number, expNext?: number|null}} [mon] a battler view or a mon view
 */
export function atLevelCap(mon) {
  return mon?.expLevel > 0 && (mon.expNext == null || mon.expNext <= mon.expLevel);
}

/** Share of the EXP bar filled. */
export function expRatio(exp, expLevel, expNext) {
  if (exp == null || expNext == null || expNext <= expLevel) return 0;
  return Math.max(0, Math.min(1, (exp - expLevel) / (expNext - expLevel)));
}
