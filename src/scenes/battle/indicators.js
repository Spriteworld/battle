/**
 * Pure helpers for the battle field's indicators: the pills beside each info box (volatile effects and stat
 * stages), the weather and side-condition chips, and the Poké Ball trays. Each returns plain descriptors
 * (label, tone, tooltip); the widgets draw them in the theme's colours (`theme.indicators`). No Phaser here.
 */

import { statusBadge } from './infoBox.js';
import { teraHex, teraTypeName } from './teraTypes.js';

// ─── Pills: Tera, volatiles and stat stages ─────────────────────────────────

/**
 * The volatile effects an info box shows, in display order: key → pill label, tone (a `theme.indicators.pill`
 * key) and the tooltip. Effects that last a moment (flinch, Protect, charging, recharging, a rampage) or that the
 * field already shows (Substitute) have no pill.
 */
export const VOLATILE_PILLS = {
  SEEDED: { label: 'SEED', tone: 'seed', tip: 'Leech Seed: loses HP to the foe each turn' },
  CONFUSED: { label: 'CONF', tone: 'mind', tip: 'Confused' },
  INFATUATED: { label: 'LOVE', tone: 'mind', tip: 'Infatuated' },
  CURSED: { label: 'CURSE', tone: 'dark', tip: 'Cursed: loses 1/4 HP each turn' },
  NIGHTMARE: { label: 'NGHTM', tone: 'dark', tip: 'Nightmare: loses 1/4 HP each turn while asleep' },
  PERISH_SONG: { label: 'PERISH', tone: 'dark', tip: 'Perish Song: faints when the count reaches 0' },
  DROWSY: { label: 'YAWN', tone: 'sleep', tip: 'Drowsy: falls asleep at the end of the next turn' },
  BOUND: { label: 'BOUND', tone: 'trap', tip: 'Bound: can\'t escape and loses HP each turn' },
  TRAPPED: { label: 'TRAP', tone: 'trap', tip: 'Can\'t escape' },
  INGRAIN: { label: 'ROOTS', tone: 'trap', tip: 'Ingrain: restores HP each turn but can\'t switch out' },
  DISABLED: { label: 'DSBL', tone: 'mind', tip: 'A move is disabled' },
  ENCORE: { label: 'ENCORE', tone: 'mind', tip: 'Encore: must repeat its last move' },
  TAUNT: { label: 'TAUNT', tone: 'mind', tip: 'Taunted: can only use damaging moves' },
  TORMENT: { label: 'TRMNT', tone: 'mind', tip: 'Tormented: can\'t use a move twice in a row' },
  IMPRISON: { label: 'IMPRSN', tone: 'mind', tip: 'Imprison: foes can\'t use its moves' },
  DESTINY_BOND: { label: 'D.BOND', tone: 'dark', tip: 'Destiny Bond: takes its attacker down if it faints' },
  GRUDGE: { label: 'GRUDGE', tone: 'dark', tip: 'Grudge: the move that faints it loses all PP' },
  UPROAR: { label: 'UPROAR', tone: 'neutral', tip: 'Uproar: no one can fall asleep' },
  FOCUS_ENERGY: { label: 'FOCUS', tone: 'boost', tip: 'Focus Energy: critical hits are more likely' },
  CHARGED: { label: 'CHARGE', tone: 'boost', tip: 'Charge: its next Electric move is twice as strong' },
  FLASH_FIRE: { label: 'F.FIRE', tone: 'boost', tip: 'Flash Fire: its Fire moves are stronger' },
  STOCKPILE: { label: 'STOCK', tone: 'boost', tip: 'Stockpile: power stored for Spit Up / Swallow' },
  LOCK_ON: { label: 'LOCK', tone: 'boost', tip: 'Lock-On: its next move can\'t miss' },
  X_ACCURACY: { label: 'X ACC', tone: 'boost', tip: 'X Accuracy: its moves can\'t miss' },
  FORESIGHT: { label: 'FSIGHT', tone: 'neutral', tip: 'Identified: evasion is ignored; Ghost loses its immunities' },
  TRANSFORMED: { label: 'TRANSF', tone: 'neutral', tip: 'Transformed' },
  MUD_SPORT: { label: 'MUD SP', tone: 'neutral', tip: 'Mud Sport: Electric moves are weakened' },
  WATER_SPORT: { label: 'WTR SP', tone: 'neutral', tip: 'Water Sport: Fire moves are weakened' },
  LIGHT_SCREEN_GEN1: { label: 'L.SCRN', tone: 'guard', tip: 'Light Screen: special damage is halved' },
  REFLECT_GEN1: { label: 'REFLCT', tone: 'guard', tip: 'Reflect: physical damage is halved' },
  MIST_GEN1: { label: 'MIST', tone: 'guard', tip: 'Mist: its stats can\'t be lowered' },
  AQUA_RING: { label: 'AQUA', tone: 'guard', tip: 'Aqua Ring: restores HP every turn' },
  MAGNET_RISE: { label: 'MAGNET', tone: 'boost', tip: 'Magnet Rise: Ground moves can\'t hit it' },
  LASER_FOCUS: { label: 'LASER', tone: 'boost', tip: 'Laser Focus: its next move is a critical hit' },
  TELEKINESIS: { label: 'TELEK', tone: 'mind', tip: 'Telekinesis: held in the air; nearly every move hits it' },
  MIRACLE_EYE: { label: 'M.EYE', tone: 'neutral', tip: 'Miracle Eye: evasion is ignored; Dark loses its immunity' },
  EMBARGO: { label: 'EMBAR', tone: 'dark', tip: 'Embargo: items have no effect' },
  HEAL_BLOCK: { label: 'NOHEAL', tone: 'dark', tip: 'Heal Block: can\'t restore HP' },
  THROAT_CHOP: { label: 'THROAT', tone: 'dark', tip: 'Throat Chop: can\'t use sound moves' },
  SALT_CURED: { label: 'SALT', tone: 'dark', tip: 'Salt Cure: loses 1/8 HP each turn (1/4 for Water and Steel types)' },
  SYRUP_BOMB: { label: 'SYRUP', tone: 'dark', tip: 'Syrup Bomb: Speed falls every turn' },
  GLAIVE_RUSH: { label: 'RUSH', tone: 'dark', tip: 'Glaive Rush: takes double damage and can\'t dodge until it moves again' },
  DRAGON_CHEER: { label: 'CRIT+', tone: 'boost', tip: 'Dragon Cheer: more likely to land critical hits' },
  TAR_SHOT: { label: 'TAR', tone: 'dark', tip: 'Tar Shot: weaker to Fire moves' },
  OCTOLOCK: { label: 'OCTO', tone: 'trap', tip: 'Octolock: can\'t escape; Defense and Sp. Def fall every turn' },
  NO_RETREAT: { label: 'NO RET', tone: 'trap', tip: 'No Retreat: can\'t switch out' },
};

/** Stat stage keys in display order, with the pill label and the stat's name. */
const STAGES = [
  ['attack', 'ATK', 'Attack'], ['defense', 'DEF', 'Defense'], ['spAttack', 'SPA', 'Sp. Atk'],
  ['spDefense', 'SPD', 'Sp. Def'], ['speed', 'SPE', 'Speed'], ['accuracy', 'ACC', 'Accuracy'],
  ['evasion', 'EVA', 'Evasion'],
];

/**
 * @typedef {object} Pill
 * @property {string} key volatile key, `stage:<stat>` or `tera:<type>`
 * @property {string} label
 * @property {string} tone `theme.indicators.pill` key
 * @property {string} tooltip
 * @property {number} [color] its own fill (0xRRGGBB), in place of the tone's (the Tera pill's type colour)
 */

/**
 * The Tera pill of a Terastallized battler: `TERA` filled with its Tera type's colour (PokeRogue's), or none.
 *
 * @param {string|null} [teraType]
 * @returns {Pill|null}
 */
export function teraPill(teraType) {
  if (!teraType) return null;
  return {
    key: `tera:${teraType}`, label: 'TERA', tone: 'neutral', color: teraHex(teraType),
    tooltip: `Terastallized: ${teraTypeName(teraType)} type`,
  };
}

/**
 * The stat-stage pills for a battler's stages (non-zero ones): `ATK+2` in the `up` tone, `SPE-1` in `down`. Gen 1
 * has one Special stage, reported as `spAttack`: it shows as `SPC`, and `spDefense` doesn't show.
 *
 * @param {Record<string, number>} [stages]
 * @param {number} generation
 * @returns {Pill[]}
 */
export function stagePills(stages = {}, generation) {
  const out = [];
  for (const [stat, label, name] of STAGES) {
    const n = stages?.[stat] ?? 0;
    if (!n) continue;
    if (generation === 1 && stat === 'spDefense') continue;
    const gen1Special = generation === 1 && stat === 'spAttack';
    const shown = gen1Special ? 'SPC' : label;
    const statName = gen1Special ? 'Special' : name;
    const sign = n > 0 ? '+' : '-';
    out.push({
      key: `stage:${stat}`, label: `${shown}${sign}${Math.abs(n)}`, tone: n > 0 ? 'up' : 'down',
      tooltip: `${statName} ${sign}${Math.abs(n)} stage${Math.abs(n) === 1 ? '' : 's'}`,
    });
  }
  return out;
}

/**
 * The volatile-effect pills for a battler's tags, in `VOLATILE_PILLS` order (tags without a pill are left out).
 *
 * @param {string[]} [tags]
 * @returns {Pill[]}
 */
export function volatilePills(tags = []) {
  const have = new Set(tags);
  return Object.entries(VOLATILE_PILLS).filter(([key]) => have.has(key))
    .map(([key, p]) => ({ key, label: p.label, tone: p.tone, tooltip: p.tip }));
}

/**
 * Every pill beside a battler's info box: Tera first (it lasts the battle), then volatile effects, then stat stages.
 *
 * @param {{teraType?: string|null, tags?: string[], stages?: Record<string, number>}|null} battler
 * @param {number} generation
 * @returns {Pill[]}
 */
export function infoPills(battler, generation) {
  if (!battler) return [];
  const tera = teraPill(battler.teraType);
  return [...(tera ? [tera] : []), ...volatilePills(battler.tags), ...stagePills(battler.stages, generation)];
}

// ─── Chips: weather and side conditions ─────────────────────────────────────

/** Weather names (the engine's `WEATHER` keys) and their short chip labels. */
export const WEATHER_NAMES = {
  SUN: { label: 'SUN', name: 'Harsh sunlight' },
  HARSH_SUN: { label: 'SUN', name: 'Extremely harsh sunlight' },
  RAIN: { label: 'RAIN', name: 'Rain' },
  HEAVY_RAIN: { label: 'RAIN', name: 'Heavy rain' },
  SANDSTORM: { label: 'SAND', name: 'Sandstorm' },
  HAIL: { label: 'HAIL', name: 'Hail' },
  SNOW: { label: 'SNOW', name: 'Snow' },
  FOG: { label: 'FOG', name: 'Fog' },
  LIGHT_FOG: { label: 'MIST', name: 'Mist' },
  WIND: { label: 'WIND', name: 'Wind' },
  ASH: { label: 'ASH', name: 'Volcanic ash' },
  STRONG_WINDS: { label: 'WIND', name: 'Strong winds' },
};

/**
 * @typedef {object} Chip
 * @property {string} key weather or condition key
 * @property {string} label
 * @property {string} tone `theme.indicators.screen` key when it has one, else a `theme.indicators.pill` tone
 * @property {string} tooltip
 */

/**
 * The weather chip: its label with the turns left (`RAIN 3`), or null without weather.
 *
 * @param {string|null} weather
 * @param {number|null} [turns] turns left; null when it lasts until replaced
 * @returns {Chip|null}
 */
export function weatherChip(weather, turns = null) {
  if (!weather || weather === 'NONE') return null;
  const w = WEATHER_NAMES[weather] ?? { label: String(weather).slice(0, 5), name: titleCase(weather) };
  return {
    key: weather, label: turns != null ? `${w.label} ${turns}` : w.label, tone: 'neutral',
    tooltip: turns != null ? `${w.name}: ${turns} turn${turns === 1 ? '' : 's'} left` : w.name,
  };
}

/** Side conditions and slot effects in chip order, with labels and tooltips. */
const CONDITIONS = {
  LIGHT_SCREEN: { label: 'L.SCRN', name: 'Light Screen', tip: 'special damage is halved' },
  REFLECT: { label: 'REFLCT', name: 'Reflect', tip: 'physical damage is halved' },
  SAFEGUARD: { label: 'SAFE', name: 'Safeguard', tip: 'protected from status conditions' },
  MIST: { label: 'MIST', name: 'Mist', tip: 'stats can\'t be lowered' },
  SPIKES: { label: 'SPIKES', name: 'Spikes', tip: 'Pokémon switching in are hurt' },
  STEALTH_ROCK: { label: 'ROCKS', name: 'Stealth Rock', tip: 'Pokémon switching in are hurt by Rock' },
  TOXIC_SPIKES: { label: 'T.SPKS', name: 'Toxic Spikes', tip: 'Pokémon switching in are poisoned' },
  STICKY_WEB: { label: 'WEB', name: 'Sticky Web', tip: 'Pokémon switching in lose Speed' },
  TAILWIND: { label: 'TAILW', name: 'Tailwind', tip: 'Speed is doubled' },
  AURORA_VEIL: { label: 'VEIL', name: 'Aurora Veil', tip: 'physical and special damage is halved' },
  LUCKY_CHANT: { label: 'CHANT', name: 'Lucky Chant', tip: 'can\'t be hit critically' },
  RAINBOW: { label: 'RAINB', name: 'Rainbow', tip: 'added effects are twice as likely' },
  SEA_OF_FIRE: { label: 'FIRE', name: 'Sea of fire', tip: 'Pokémon are hurt every turn' },
  SWAMP: { label: 'SWAMP', name: 'Swamp', tip: 'Speed is quartered' },
  WISH: { label: 'WISH', name: 'Wish', tip: 'restores HP at the end of the next turn' },
  FUTURE_SIGHT: { label: 'F.SIGHT', name: 'Future Sight', tip: 'an attack lands in a few turns' },
};

/**
 * A side's condition chips (Light Screen 4 turns left, Spikes ×2 …), plus the Wish and Future Sight on its
 * positions.
 *
 * @param {Record<string, {turns: number|null, layers: number|null}>} [conditions] `view.sideConditions[side]`
 * @param {Record<string, {turns: number|null}>[]} [slotEffects] the side's entries of `view.slotEffects`
 * @returns {Chip[]}
 */
export function conditionChips(conditions = {}, slotEffects = []) {
  const effects = new Set(slotEffects.flatMap(e => Object.keys(e ?? {})));
  const out = [];
  for (const [key, c] of Object.entries(CONDITIONS)) {
    const on = conditions?.[key];
    if (!on && !effects.has(key)) continue;
    const turns = on?.turns ?? null;
    const layers = on?.layers ?? null;
    let label = c.label;
    let tooltip = `${c.name}: ${c.tip}`;
    if (layers != null) {
      label += ` ×${layers}`;
      tooltip += ` (${layers} layer${layers === 1 ? '' : 's'})`;
    } else if (turns != null) {
      label += ` ${turns}`;
      tooltip += ` (${turns} turn${turns === 1 ? '' : 's'} left)`;
    }
    out.push({ key, label, tone: key === 'WISH' || key === 'FUTURE_SIGHT' ? 'mind' : key, tooltip });
  }
  return out;
}

/** Conditions on the whole field, with labels and tooltips. */
const FIELD_CONDITIONS = {
  TRICK_ROOM: { label: 'TRICK', name: 'Trick Room', tip: 'slower Pokémon move first' },
  MAGIC_ROOM: { label: 'MAGIC', name: 'Magic Room', tip: 'held items have no effect' },
  WONDER_ROOM: { label: 'WONDER', name: 'Wonder Room', tip: 'Defense and Sp. Def are swapped' },
  GRAVITY: { label: 'GRAV', name: 'Gravity', tip: 'everything is on the ground; moves are more accurate' },
  ELECTRIC_TERRAIN: { label: 'E.TERR', name: 'Electric Terrain', tip: 'Electric moves are stronger; no sleep' },
  GRASSY_TERRAIN: { label: 'G.TERR', name: 'Grassy Terrain', tip: 'Grass moves are stronger; restores HP every turn' },
  MISTY_TERRAIN: { label: 'M.TERR', name: 'Misty Terrain', tip: 'Dragon moves are weaker; no status conditions' },
  PSYCHIC_TERRAIN: { label: 'P.TERR', name: 'Psychic Terrain', tip: 'Psychic moves are stronger; no priority moves' },
};

/**
 * The chips for `view.fieldConditions` (Trick Room 4 turns left …).
 *
 * @param {Record<string, {turns: number|null}>} [conditions]
 * @returns {Chip[]}
 */
export function fieldChips(conditions = {}) {
  return Object.entries(FIELD_CONDITIONS).filter(([key]) => conditions[key]).map(([key, c]) => {
    const { turns } = conditions[key];
    return {
      key, tone: 'mind', label: turns != null ? `${c.label} ${turns}` : c.label,
      tooltip: `${c.name}: ${c.tip}${turns != null ? ` (${turns} turn${turns === 1 ? '' : 's'} left)` : ''}`,
    };
  });
}

/**
 * The slot effects (`view.slotEffects`) on one side's positions.
 *
 * @param {Record<number, Record<string, {turns: number|null}>>} slotEffects
 * @param {number} side
 * @returns {Record<string, {turns: number|null}>[]}
 */
export function sideSlotEffects(slotEffects = {}, side) {
  return Object.entries(slotEffects).filter(([bi]) => Number(bi) % 2 === side).map(([, e]) => e);
}

// ─── Ball trays ─────────────────────────────────────────────────────────────

/**
 * @typedef {object} TrayBall
 * @property {'ok'|'status'|'fainted'|'empty'} state
 * @property {number|null} partyIndex
 * @property {string|null} tooltip null for an empty slot
 */

/**
 * The balls in a side's tray, in party order, padded with empty slots to `size` (a bigger party shows all its
 * members). The player sees their own Pokémon in full; an enemy shows `???` until it has been out.
 *
 * @param {import('./viewState.js').PartyMemberView[]} [party]
 * @param {{own?: boolean, size?: number}} [opts] `own`: the player's side
 * @returns {TrayBall[]}
 */
export function trayBalls(party = [], { own = false, size = 6 } = {}) {
  const out = party.filter(m => !m.wild).map((m) => { // a wild Pokémon beside a trainer has no ball
    const down = m.fainted || m.caught;
    const state = down ? 'fainted' : m.status ? 'status' : 'ok';
    return { state, partyIndex: m.partyIndex, tooltip: ballTooltip(m, own) };
  });
  while (out.length < size) out.push({ state: 'empty', partyIndex: null, tooltip: null });
  return out;
}

/** A tray ball's tooltip: name and level, HP on the player's side, then the status or FNT; `???` for an unseen enemy or an unrevealed member. */
function ballTooltip(m, own) {
  if (m.unrevealed || (!own && !m.seen)) return '???';
  const lines = [`${m.name} Lv${m.level}`];
  const state = m.caught ? 'CAUGHT' : m.fainted ? 'FNT' : statusBadge(m.status)?.label ?? null;
  if (own && !m.fainted && !m.caught) lines.push(`HP ${m.hp}/${m.maxHp}${state ? ` ${state}` : ''}`);
  else if (state) lines.push(state);
  return lines.join('\n');
}

/**
 * A tray ball, 7×7 pixel art: `#` outline, `T` the top half (the state's colour), `W` the white half, `B` the band,
 * `o` the button.
 */
export const BALL_PIXELS = [
  '..###..',
  '.#TTT#.',
  '#TTTTT#',
  '#BBoBB#',
  '#WWWWW#',
  '.#WWW#.',
  '..###..',
];

/**
 * The pixels of a tray ball in a state, as runs to fill (one per same-coloured stretch of a row).
 *
 * @param {'ok'|'status'|'fainted'|'empty'} state
 * @param {{ok: number, status: number, fainted: number, empty: number, band: number, white: number}} colors
 *   `theme.indicators.ball`
 * @returns {{x: number, y: number, width: number, color: number, alpha: number}[]}
 */
export function ballPixels(state, colors) {
  const top = colors[state] ?? colors.ok;
  const dim = state === 'fainted' || state === 'empty';
  const palette = {
    '#': [colors.band, state === 'empty' ? 0.5 : 1],
    T: state === 'empty' ? null : [top, 1],
    W: state === 'empty' ? null : [dim ? colors.fainted : colors.white, dim ? 0.6 : 1],
    B: state === 'empty' ? null : [colors.band, 1],
    o: state === 'empty' ? null : [dim ? colors.fainted : colors.white, 1],
  };
  const runs = [];
  BALL_PIXELS.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const ch = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      const paint = palette[ch];
      if (paint) runs.push({ x, y, width: end - x, color: paint[0], alpha: paint[1] });
      x = end;
    }
  });
  return runs;
}

// ─── Pill flow and contrast ─────────────────────────────────────────────────

/**
 * Lay pills out in rows beside a box (a `PillSpot` in `row` mode): left to right for `dir` 1, right to left for -1,
 * a new row when one fills; what doesn't fit makes way for a `+N` pill (its width `moreWidth`) that names the rest.
 *
 * @param {number[]} widths each pill's width
 * @param {{dir: 1|-1, x: number, rows: number, maxWidth: number}} spot
 * @param {{height: number, gap: number}} size
 * @param {(n: number) => number} moreWidth the width of a `+n` pill
 * @returns {{placed: {index: number, x: number, y: number}[], more: null|{x: number, y: number, count: number}}}
 *   positions are the pills' top-left corners, box-local
 */
export function flowPills(widths, spot, size, moreWidth) {
  const fit = (list) => {
    const placed = [];
    let row = 0;
    let used = 0;
    for (const [index, w] of list) {
      if (used > 0 && used + w > spot.maxWidth) {
        row++;
        used = 0;
      }
      if (row >= spot.rows || w > spot.maxWidth) return { placed, left: list.length - placed.length };
      const x = spot.dir === 1 ? spot.x + used : spot.x - used - w;
      placed.push({ index, x, y: row * (size.height + size.gap), width: w });
      used += w + size.gap;
    }
    return { placed, left: 0 };
  };
  const all = widths.map((w, i) => [i, w]);
  const first = fit(all);
  if (first.left === 0) return { placed: first.placed.map(strip), more: null };
  // Too many: drop pills from the end until they fit with the +N pill after them.
  for (let keep = first.placed.length; keep >= 0; keep--) {
    const count = widths.length - keep;
    const out = fit([...all.slice(0, keep), [-1, moreWidth(count)]]);
    if (out.left === 0) {
      const more = out.placed.pop();
      return { placed: out.placed.map(strip), more: { x: more.x, y: more.y, count } };
    }
  }
  return { placed: [], more: null };
}

const strip = ({ index, x, y }) => ({ index, x, y });

/**
 * Text colour for a pill's fill: dark on a light fill (a Light Screen chip), else `null` (the theme's pill text).
 *
 * @param {number} fill 0xRRGGBB
 * @returns {string|null}
 */
export function pillTextOn(fill) {
  const r = (fill >> 16) & 0xff;
  const g = (fill >> 8) & 0xff;
  const b = fill & 0xff;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#202028' : null;
}

/**
 * A pill's fill: its own colour when it has one (the Tera pill), else from the theme: a side condition's own
 * colour, else the tone's.
 *
 * @param {object} theme
 * @param {string} tone
 * @param {number|null} [color] the pill's own fill
 */
export function pillFill(theme, tone, color = null) {
  if (color != null) return color;
  const ind = theme.indicators;
  return ind.screen[tone] ?? ind.pill[tone] ?? ind.pill.neutral;
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function titleCase(key) {
  const s = String(key).toLowerCase().replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
