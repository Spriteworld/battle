import { NATURES, STATS, Abilities, hiddenPowerOf } from '@spriteworld/data';
import { moveDetails, moveExtras } from '../battle/labels.js';
import { shownStatus } from '../battle/infoBox.js';
import { itemName, abilityName } from '../../engine/text/messages.js';

/**
 * The **mon view**: the plain data the shared party widgets (`MonCard`, `MonDetailPane`, `SummaryScreen`,
 * `PartyScreen`) read. battle builds it from an engine battler view (`battlerToMonView`); character builds it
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
 * @property {string} [abilityDescription] the ability's summary line, under it on the INFO page
 * @property {string|null} [item] display text
 * @property {MonMove[]} moves
 * @property {boolean} [selectable] battle only: false dims the card
 * @property {string|null} [note] a word shown on the card in place of the HP bar, HP and status (the bag's TM
 *   and evolution stone check: 'ABLE', 'NOT ABLE', 'LEARNED')
 * @property {string|null} [mark] a word in a small green badge under the status badge, beside the HP (character's
 *   'EVOLVE': ready to evolve from the party); tall cards only
 * @property {'infected'|'cured'|null} [pokerus]
 * @property {string|null} [otId] the OT's trainer ID, five digits ('00042'): the INFO page's ID No.
 * @property {number} [markings] the marks put on it in the PC, a bit each in the order of `MARKS`
 * @property {string|null} [ball] the ball it was caught in, its item id ('great_ball'): the icon in the left column
 * @property {object} [evs] hp … speed (Gen 1/2: stat exp, Special in `special`): the STATS page's EV view
 * @property {string|null} [otName] the original trainer's name: the INFO page's OT/
 * @property {number|null} [metLevel] the level it was met at: the trainer memo
 * @property {string|null} [metLocation] the place it was met at ('ROUTE 1'): the trainer memo
 * @property {{label: string, value: string}[]} [info] extra INFO-page rows, after the standard ones
 * @property {string} [egg] an egg: how close it is to hatching (`eggHatchText`). The widgets then show only its name,
 *   picture and this line; every other field but `name`, `species` and `selectable` may be left out (`eggMonView`)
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
 * @property {string} [description] the move's summary text, shown when it is picked on the MOVES page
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

/** The highest EV the generation stores (Gen 1/2 stat exp is 0–65535). */
export function evMax(generation = 3) {
  return generation <= 2 ? 65535 : 255;
}

/**
 * How close an egg is to hatching, from its egg cycles left (pokefirered PokeSum_PrintPageHeaderText's
 * sEggHatchTimeTexts).
 *
 * @param {number} cycles
 * @returns {string}
 */
export function eggHatchText(cycles) {
  if (cycles <= 5) return "It's making sounds. It's almost ready to hatch!";
  if (cycles <= 10) return 'It occasionally moves. It should hatch soon.';
  if (cycles <= 40) return 'What will hatch from this? It will take some time.';
  return 'It looks like this EGG will take a long time to hatch.';
}

/**
 * The mon view of an egg: nothing about the Pokémon inside.
 *
 * @param {number} cycles egg cycles left (a stored egg's `friendship`)
 * @returns {MonView}
 */
export function eggMonView(cycles) {
  return {
    name: 'EGG', species: 'egg', egg: eggHatchText(cycles), level: 0, gender: null, shiny: false, hp: 0, maxHp: 0,
    status: null, types: [], moves: [], selectable: true,
  };
}

/**
 * The INFO page's trainer memo, in the Emerald expansion's wording (src/strings.c): the nature (Gen 3+), then where and
 * at what level it was met. Without a met level only the nature is said ('' in Gen 1/2). A met level of 0 is a
 * Pokémon that hatched, which eggs do at Lv5 (gText_PokeSum_Hatched).
 *
 * @param {MonView} mon
 * @param {number} [generation]
 * @returns {string} lines joined with '\n'
 */
export function trainerMemo(mon, generation = 3) {
  const nature = generation >= 3 ? natureName(mon?.nature) : null;
  const level = mon?.metLevel;
  if (level == null) return nature ? `${nature} nature.` : '';
  const place = mon?.metLocation ? String(mon.metLocation).toUpperCase() : null;
  if (level === 0) {
    const hatched = place ? `Hatched: ${place}\nat Lv5.` : 'Hatched at Lv5.';
    return nature ? `${nature} nature.\n${hatched}` : hatched;
  }
  if (!nature) return place ? `Met at Lv${level},\n${place}.` : `Met somewhere at Lv${level}.`;
  return place ? `${nature} nature,\nmet at Lv${level},\n${place}.` : `${nature} nature,\nmet somewhere at Lv${level}.`;
}

/** A trainer ID as the INFO page shows it: five digits ('00042'), or null. */
export function otIdText(tid) {
  return tid == null ? null : String(tid).padStart(5, '0');
}

/** A nature's display text on the screens: 'ADAMANT' (null for none). */
export function natureName(nature) {
  return nature ? String(nature).replace(/_/g, ' ').toUpperCase() : null;
}

/**
 * The stat rows of a mon view: HP, then the others (Gen 1: one SPECIAL), each with its value, IV, EV and nature mark.
 *
 * @param {MonView} mon
 * @param {number} [generation]
 * @returns {{key: string, label: string, value: number|null, iv: number|null, ev: number|null,
 *   mark: 'up'|'down'|null}[]}
 */
export function statRows(mon, generation = 3) {
  const keys = generation === 1
    ? ['hp', 'attack', 'defense', 'special', 'speed']
    : ['hp', 'attack', 'defense', 'spAttack', 'spDefense', 'speed'];
  const nat = generation >= 3 ? natureEffect(mon?.nature) : null;
  const stats = mon?.stats ?? null;
  const ivs = mon?.ivs ?? null;
  const evs = mon?.evs ?? null;
  // Gen 1/2 keep one Special: the stored `special`, or SP. ATK standing in for it.
  const special = (o) => o?.special ?? o?.spAttack ?? null;
  return keys.map((key) => {
    let value;
    if (key === 'hp') value = mon?.maxHp ?? null;
    else if (key === 'special') value = special(stats);
    else value = stats?.[key] ?? null;
    const iv = key === 'special' ? special(ivs) : (ivs?.[key] ?? null);
    const ev = key === 'special' || (generation <= 2 && (key === 'spAttack' || key === 'spDefense')) ? special(evs) : (evs?.[key] ?? null);
    const mark = nat?.up === key ? 'up' : nat?.down === key ? 'down' : null;
    return { key, label: STAT_LABELS[key], value, iv, ev, mark };
  });
}

/** A move's description under its extras line. */
export function describeMove(description, extras) {
  return [extras, description].filter(Boolean).join('\n');
}

/**
 * A mon view from an engine battler view (a `Battle.getState()` party entry, or a commandFlow party card).
 *
 * @param {object} v `Battler.view()` (plus `selectable` from the flow)
 * @param {number} [generation]
 * @param {{moveInfo?: boolean, legendsStatus?: boolean}} [opts] - moveInfo: the moves' descriptions start with
 *   `moveExtras`; legendsStatus: sleep and freeze show as drowsy and frostbite
 * @returns {MonView}
 */
export function battlerToMonView(v, generation = 3, { moveInfo = false, legendsStatus = false } = {}) {
  const gender = String(v.gender ?? '').toUpperCase();
  return {
    partyIndex: v.partyIndex,
    name: v.name ?? '',
    species: v.species,
    forme: v.forme ?? null,
    speciesName: v.speciesName ?? null,
    level: v.level,
    gender: gender === 'MALE' || gender === 'FEMALE' ? gender : null,
    shiny: !!v.shiny,
    hp: Math.max(0, v.hp ?? 0),
    maxHp: v.maxHp ?? 0,
    status: v.hp <= 0 ? 'FAINT' : shownStatus(v.status, legendsStatus),
    types: [...(v.types ?? [])],
    exp: v.exp, expLevel: v.expLevel, expNext: v.expNext,
    stats: v.stats ?? null,
    ivs: v.ivs ?? null,
    nature: v.nature ?? null,
    ability: v.ability ? abilityName(v.ability) : null,
    abilityDescription: v.ability ? Abilities.abilityDescription(v.ability) : '',
    item: v.item ? itemName(v.item, generation) : null,
    moves: (v.moves ?? []).map((m) => {
      const d = moveDetails(m, generation);
      // The view's own takes the battle's features (physicalSpecialSplit); a view without it goes by the generation.
      const hidden = moveInfo ? m.hiddenPower ?? hiddenPowerOf(m.id, v.ivs, generation) : null;
      return {
        name: d.name, type: d.type, category: String(hidden?.category ?? m.category ?? d.category).toLowerCase(),
        power: m.power ?? d.power, accuracy: m.accuracy ?? d.accuracy, pp: m.pp, maxPp: m.maxPp,
        description: moveInfo ? describeMove(d.description, moveExtras(m.id, generation, hidden)) : d.description,
      };
    }),
    selectable: v.selectable !== false,
    pokerus: v.pokerus ?? null,
    otId: otIdText(v.otId),
    ball: v.ball ? String(v.ball).toLowerCase() : null,
    evs: v.evs ?? null,
    otName: v.otName ?? null,
    metLevel: v.metLevel ?? null,
    metLocation: v.metLocation ?? null,
    markings: v.markings ?? 0,
  };
}

/** The marks a Pokémon can be given in the PC, in the games' order: the first is bit 1 of `markings`. */
export const MARKS = Object.freeze(['●', '■', '▲', '♥']);

/**
 * @param {number} [markings] a bit for each of `MARKS`
 * @returns {string} the marks that are set, '' for none
 */
export const marksText = (markings = 0) => MARKS.filter((_, i) => markings & (1 << i)).join('');
