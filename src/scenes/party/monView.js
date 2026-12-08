import { NATURES, STATS } from '@spriteworld/pokemon-data';
import { moveDetails } from '../battle/labels.js';
import { itemName, abilityName } from '../../engine/text/messages.js';

/**
 * The **mon view**: the plain data the shared party widgets (`MonCard`, `MonDetailPane`, `SummaryScreen`,
 * `PartyScreen`) read. battle-pr builds it from an engine battler view (`battlerToMonView`); character builds it
 * from a stored Pokémon. See docs/SharedPartyUI.md for the shape.
 *
 * @typedef {object} MonView
 * @property {string} name
 * @property {number|string} species national dex id (icons and sprites)
 * @property {string|null} [speciesName] shown on the INFO page
 * @property {number} level
 * @property {'MALE'|'FEMALE'|null} gender
 * @property {boolean} [shiny]
 * @property {number} hp
 * @property {number} maxHp
 * @property {string|null} status
 * @property {string[]} types
 * @property {number} [exp]
 * @property {number} [expLevel]
 * @property {number} [expNext]
 * @property {object} [stats] attack, defense, spAttack, spDefense, speed (Gen 1 may give `special`)
 * @property {object} [ivs] hp … speed (Gen 1/2: DVs, 0–15)
 * @property {string|null} [nature] e.g. 'ADAMANT'
 * @property {string|null} [ability] display text
 * @property {string|null} [item] display text
 * @property {MonMove[]} moves
 * @property {boolean} [selectable] battle only: false dims the card
 * @property {'infected'|'cured'|null} [pokerus]
 * @property {string|null} [otId] the OT's trainer ID, five digits ('00042'): the INFO page's ID No.
 * @property {string|null} [ball] the ball it was caught in, display text: the INFO page's BALL
 * @property {{label: string, value: string}[]} [info] extra INFO-page rows, after the standard ones
 */

/**
 * @typedef {object} MonMove
 * @property {string} name
 * @property {string} type upper case
 * @property {string} category 'physical' | 'special' | 'status'
 * @property {number|null} power
 * @property {number|null} accuracy
 * @property {number} pp
 * @property {number} maxPp
 */

/** Stat display names on the party screens. */
export const STAT_LABELS = Object.freeze({
  hp: 'HP', attack: 'ATTACK', defense: 'DEFENSE', spAttack: 'SP. ATK', spDefense: 'SP. DEF', speed: 'SPEED',
  special: 'SPECIAL',
});

/** The ▲ / ▼ colours beside a stat a nature raises / lowers (readable on light and dark windows). */
export const NATURE_COLORS = Object.freeze({ up: '#f05050', down: '#5890f8' });

const STAT_FIELD = {
  [STATS.ATTACK]: 'attack', [STATS.DEFENSE]: 'defense', [STATS.SPECIAL_ATTACK]: 'spAttack',
  [STATS.SPECIAL_DEFENSE]: 'spDefense', [STATS.SPEED]: 'speed',
};

/**
 * The stat a nature raises and the one it lowers, or null for a neutral (or unknown) nature.
 *
 * @param {string|null} nature e.g. 'ADAMANT'
 * @returns {{up: string, down: string}|null} stat fields ('attack', 'spAttack' …)
 */
export function natureEffect(nature) {
  const def = nature ? NATURES[String(nature).toUpperCase()] : null;
  if (!def || !def.increase || !def.decrease || def.increase === def.decrease) return null;
  const up = STAT_FIELD[def.increase];
  const down = STAT_FIELD[def.decrease];
  return up && down ? { up, down } : null;
}

/** The highest IV the generation stores (Gen 1/2 DVs are 0–15). */
export function ivMax(generation = 3) {
  return generation <= 2 ? 15 : 31;
}

/** A trainer ID as the INFO page shows it: five digits ('00042'), or null. */
export function otIdText(tid) {
  return tid == null ? null : String(tid).padStart(5, '0');
}

/** A held item's or ball's display text ('ORAN BERRY', 'POKé BALL'), or null; an unknown id shows as itself. */
export function itemText(id, generation = 3) {
  if (!id) return null;
  let name = null;
  try { name = itemName(id, generation); } catch { /* not a held item */ }
  return String(name || id).replace(/_/g, ' ').toUpperCase();
}

/** A nature's display text on the screens: 'ADAMANT' (null for none). */
export function natureName(nature) {
  return nature ? String(nature).replace(/_/g, ' ').toUpperCase() : null;
}

/**
 * The stat rows of a mon view: HP, then the others (Gen 1: one SPECIAL), each with its value, IV and nature mark.
 *
 * @param {MonView} mon
 * @param {number} [generation]
 * @returns {{key: string, label: string, value: number|null, iv: number|null, mark: 'up'|'down'|null}[]}
 */
export function statRows(mon, generation = 3) {
  const keys = generation === 1
    ? ['hp', 'attack', 'defense', 'special', 'speed']
    : ['hp', 'attack', 'defense', 'spAttack', 'spDefense', 'speed'];
  const nat = generation >= 3 ? natureEffect(mon?.nature) : null;
  const stats = mon?.stats ?? null;
  const ivs = mon?.ivs ?? null;
  return keys.map((key) => {
    let value;
    if (key === 'hp') value = mon?.maxHp ?? null;
    else if (key === 'special') value = stats?.special ?? stats?.spAttack ?? null;
    else value = stats?.[key] ?? null;
    const iv = key === 'special' ? (ivs?.special ?? ivs?.spAttack ?? null) : (ivs?.[key] ?? null);
    const mark = nat?.up === key ? 'up' : nat?.down === key ? 'down' : null;
    return { key, label: STAT_LABELS[key], value, iv, mark };
  });
}

/**
 * A mon view from an engine battler view (a `Battle.getState()` party entry, or a commandFlow party card).
 *
 * @param {object} v `Battler.view()` (plus `selectable` from the flow)
 * @param {number} [generation]
 * @returns {MonView}
 */
export function battlerToMonView(v, generation = 3) {
  const gender = String(v.gender ?? '').toUpperCase();
  return {
    partyIndex: v.partyIndex,
    name: v.name ?? '',
    species: v.species,
    speciesName: v.speciesName ?? null,
    level: v.level,
    gender: gender === 'MALE' || gender === 'FEMALE' ? gender : null,
    shiny: !!v.shiny,
    hp: Math.max(0, v.hp ?? 0),
    maxHp: v.maxHp ?? 0,
    status: v.hp <= 0 ? 'FAINT' : (v.status ?? null),
    types: [...(v.types ?? [])],
    exp: v.exp, expLevel: v.expLevel, expNext: v.expNext,
    stats: v.stats ?? null,
    ivs: v.ivs ?? null,
    nature: v.nature ?? null,
    ability: v.ability ? abilityName(v.ability) : null,
    item: v.item ? itemName(v.item, generation) : null,
    moves: (v.moves ?? []).map((m) => {
      const d = moveDetails(m, generation);
      return {
        name: d.name, type: d.type, category: m.category ? String(m.category).toLowerCase() : d.category,
        power: m.power ?? d.power, accuracy: m.accuracy ?? d.accuracy, pp: m.pp, maxPp: m.maxPp,
      };
    }),
    selectable: v.selectable !== false,
    pokerus: v.pokerus ?? null,
    otId: otIdText(v.otId),
    ball: itemText(v.ball, generation),
  };
}
