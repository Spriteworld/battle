/**
 * What the battle screen shows, reduced from engine events one at a time. The scene applies each event as
 * its presentation plays, so info boxes and sprites follow the event stream (a mid-turn HP bar shows the HP
 * at that point, not the end of the turn). No Phaser here.
 */

import { byFieldOrder } from '../../engine/field/BattleField.js';
import { shownStatus } from './infoBox.js';

/**
 * @typedef {object} BattlerView
 * @property {number} battlerIndex
 * @property {number} side
 * @property {number} slot
 * @property {number} partyIndex
 * @property {string} name
 * @property {number} species national dex id (changes with Transform)
 * @property {string|null} [forme] the forme of it to draw ('ATTACK', Castform's 'RAINY'); none for the plain one
 * @property {number} level
 * @property {string} [gender]
 * @property {boolean} [shiny]
 * @property {boolean} [ghost] an unidentified ghost: shown as one, whatever its species
 * @property {number} hp
 * @property {number} maxHp
 * @property {string|null} status
 * @property {string[]} types
 * @property {Record<string, number>} stages
 * @property {number} [exp]
 * @property {number} [expLevel]
 * @property {number} [expNext]
 * @property {{segments: number, segmentIndex?: number, shieldsLeft?: number}} [boss]
 * @property {boolean} active on the field (false once fainted, recalled, caught or fled)
 * @property {boolean} fainted
 * @property {boolean} substitute
 * @property {string|null} form the last `form:change`'s
 * @property {string[]} tags volatile keys (`VOLATILE`) on it now
 */

/**
 * A party member as the ball tray shows it. The player's side starts seen; an enemy is seen once it comes out.
 *
 * @typedef {object} PartyMemberView
 * @property {number} partyIndex
 * @property {string} name
 * @property {number} species
 * @property {string|null} [forme]
 * @property {string|null} gender
 * @property {boolean} shiny
 * @property {number} level
 * @property {number} hp
 * @property {number} maxHp
 * @property {string|null} status
 * @property {boolean} fainted
 * @property {boolean} caught
 * @property {boolean} seen
 * @property {boolean} [unrevealed] a team member nothing is known about yet (a side's `teamSize` past its `party`)
 */

/**
 * @typedef {object} BattleView
 * @property {number} generation
 * @property {string} format
 * @property {string} battleType `wild` or `trainer`
 * @property {{player: number, enemy: number}} layout
 * @property {object[]} sides from `battle:start`
 * @property {Record<number, BattlerView>} battlers by battlerIndex (the one in that position now)
 * @property {string|null} weather
 * @property {number|null} weatherTurns turns left (`null`: lasts until replaced)
 * @property {Record<string, {turns: number|null}>} fieldConditions Trick Room, Gravity, the terrains … by `FIELD_CONDITION`
 * @property {Record<string, {turns: number|null, layers: number|null}>[]} sideConditions by side, `SIDE_CONDITION`
 *   key → turns left (timed ones count down at `turn:end`, as EndTurnPhase does) and Spikes layers
 * @property {Record<number, Record<string, {turns: number|null}>>} slotEffects by battlerIndex: Future Sight, Wish
 * @property {PartyMemberView[][]} parties by side, in party order (`seedView`)
 * @property {{balls: number}|null} safari a Safari Zone battle's SAFARI BALLs left
 * @property {boolean} legendsStatus sleep and freeze are drowsiness and frostbite (`shownStatus`)
 * @property {number} turn
 * @property {string|null} outcome
 */

/** @returns {BattleView} */
export function createView() {
  return {
    generation: 3, format: 'single', battleType: 'wild', layout: { player: 1, enemy: 1 }, sides: [],
    battlers: {}, weather: null, weatherTurns: null, sideConditions: [{}, {}], fieldConditions: {}, slotEffects: {}, parties: [[], []],
    safari: null, turn: 0, outcome: null, legendsStatus: false,
  };
}

/**
 * Fill the view from the driver's state before the battle starts (`driver.getState()`): the parties, for the ball
 * trays (the player's side is seen from the start, the enemy's members as they come out; a side's `teamSize` past
 * its party adds unrevealed members, which stay unseen), and the weather and side
 * conditions the battle starts with (`field.weather` in the config sends no `weather:set`).
 *
 * @param {BattleView} view
 * @param {{sides?: {index: number, party?: object[]}[], field?: {weather?: string|null, conditions?: object[]}}} state
 * @returns {BattleView}
 */
export function seedView(view, state) {
  view.legendsStatus = !!state?.legendsStatus;
  view.weather = state?.field?.weather ?? null;
  view.weatherTurns = null;
  view.sideConditions = [0, 1].map(side => Object.fromEntries(Object.entries(state?.field?.conditions?.[side] ?? {})
    .map(([key, c]) => [key, { turns: c?.turns ?? null, layers: c?.layers ?? null }])));
  view.fieldConditions = Object.fromEntries(Object.entries(state?.field?.fieldConditions ?? {})
    .map(([key, c]) => [key, { turns: c?.turns ?? null }]));
  view.safari = state?.safari ? { balls: state.safari.balls } : null;
  view.parties = [[], []];
  for (const side of state?.sides ?? []) {
    view.parties[side.index] = (side.party ?? []).map((p, i) => ({
      partyIndex: p.partyIndex ?? i, name: p.name, species: p.species, ...(p.forme ? { forme: p.forme } : {}), gender: p.gender ?? null, shiny: !!p.shiny, level: p.level, hp: p.hp, maxHp: p.maxHp,
      status: shownStatus(p.status, view.legendsStatus), fainted: p.hp <= 0, caught: false, seen: side.index === 0,
      ...(p.wild && side.index === 1 && view.battleType !== 'wild' ? { wild: true } : {}),
    }));
    const party = view.parties[side.index];
    for (let i = party.length; i < (side.teamSize ?? 0); i++) {
      party.push({ partyIndex: i, name: null, species: null, level: null, hp: null, maxHp: null, status: null,
        fainted: false, caught: false, seen: false, unrevealed: true });
    }
  }
  return view;
}

/** Battler payload fields copied from `switch:in`. */
const VIEW_FIELDS = ['battlerIndex', 'side', 'slot', 'partyIndex', 'name', 'species', 'forme', 'speciesName', 'level',
  'gender', 'shiny', 'hp', 'maxHp', 'status', 'types', 'stages', 'tags', 'exp', 'expLevel', 'expNext', 'boss', 'passive',
  'moves', 'teraType', 'ghost', 'ball'];

/** Side conditions that count down by one at the end of each turn (EndTurnPhase's TIMED_CONDITIONS). */
const TIMED_CONDITIONS = ['REFLECT', 'LIGHT_SCREEN', 'MIST', 'SAFEGUARD', 'TAILWIND', 'LUCKY_CHANT', 'AURORA_VEIL',
  'RAINBOW', 'SEA_OF_FIRE', 'SWAMP'];

const REDUCERS = {
  'battle:start': (view, e) => {
    view.generation = e.generation;
    view.format = e.format;
    view.battleType = e.battleType;
    view.layout = { ...e.layout };
    view.sides = e.sides;
  },
  'turn:start': (view, e) => { view.turn = e.turn; },
  'switch:in': (view, e) => {
    const b = {};
    for (const f of VIEW_FIELDS) if (e[f] !== undefined) b[f] = clone(e[f]);
    b.status = shownStatus(b.status, view.legendsStatus);
    view.battlers[e.battlerIndex] = { tags: [], ...b, active: true, fainted: false, form: null,
      substitute: !!b.tags?.includes('SUBSTITUTE') }; // Baton Pass hands one on
    member(view, e.side, e.partyIndex, {
      name: e.name, species: e.species, level: e.level, hp: e.hp, maxHp: e.maxHp, status: shownStatus(e.status, view.legendsStatus),
      fainted: false, seen: true,
    });
  },
  'switch:shift': (view, e) => {
    // Triples Shift / auto-centring: the battler at `from` moves to `battlerIndex`; the ally there (if any)
    // takes `from`.
    const moving = view.battlers[e.from];
    const other = view.battlers[e.battlerIndex];
    if (!moving) return;
    view.battlers[e.battlerIndex] = { ...moving, battlerIndex: e.battlerIndex, slot: e.slot };
    if (other?.active && e.otherPartyIndex != null) {
      view.battlers[e.from] = { ...other, battlerIndex: e.from, slot: moving.slot };
    } else {
      delete view.battlers[e.from];
    }
  },
  'switch:out': (view, e) => patch(view, e.battlerIndex, { active: false }),
  faint: (view, e) => {
    patch(view, e.battlerIndex, { active: false, fainted: true, hp: 0 });
    memberOf(view, e, { fainted: true, hp: 0 });
  },
  damage: (view, e) => {
    patch(view, e.battlerIndex, { hp: e.hp, maxHp: e.maxHp });
    memberOf(view, e, { hp: e.hp, maxHp: e.maxHp });
  },
  heal: (view, e) => {
    if (e.battlerIndex != null && onField(view, e)) patch(view, e.battlerIndex, { hp: e.hp, maxHp: e.maxHp });
    memberOf(view, e, { hp: e.hp, maxHp: e.maxHp, fainted: false });
  },
  'status:set': (view, e) => {
    const status = shownStatus(e.status, view.legendsStatus);
    patch(view, e.battlerIndex, { status });
    memberOf(view, e, { status });
  },
  'status:cure': (view, e) => {
    if (onField(view, e)) patch(view, e.battlerIndex, { status: null });
    memberOf(view, e, { status: null });
  },
  'raid:revive': (view, e) => member(view, e.side, e.partyIndex, { hp: e.hp, maxHp: e.maxHp, status: null, fainted: false }),
  'stat:change': (view, e) => stage(view, e.battlerIndex, e.stat, e.stage),
  'stat:set': (view, e) => patch(view, e.battlerIndex, { stages: { ...(e.stages || {}) } }),
  'stat:reset': (view, e) => {
    const b = view.battlers[e.battlerIndex];
    if (b?.stages) for (const k of Object.keys(b.stages)) b.stages[k] = 0;
  },
  'types:change': (view, e) => patch(view, e.battlerIndex, { types: [...(e.types || [])] }),
  'tera:activate': (view, e) => patch(view, e.battlerIndex, { teraType: e.teraType, types: [...(e.types || [])] }),
  'form:change': (view, e) => patch(view, e.battlerIndex, { form: e.form, forme: e.form === 'NORMAL' ? null : e.form }),
  transform: (view, e) => patch(view, e.battlerIndex, {
    species: e.species, forme: e.forme ?? null, types: [...(e.types || [])], stages: { ...(e.stages || {}) }, transformed: true,
  }),
  'volatile:add': (view, e) => {
    const b = view.battlers[e.battlerIndex];
    if (!b) return;
    if (!b.tags?.includes(e.tag)) b.tags = [...(b.tags || []), e.tag];
    if (e.tag === 'SUBSTITUTE') b.substitute = true;
  },
  'volatile:remove': (view, e) => {
    const b = view.battlers[e.battlerIndex];
    if (!b) return;
    b.tags = (b.tags || []).filter(t => t !== e.tag);
    if (e.tag === 'SUBSTITUTE') b.substitute = false;
  },
  'boss:segment-break': (view, e) => {
    const b = view.battlers[e.battlerIndex];
    if (b) b.boss = { ...(b.boss || {}), segments: e.segments, shieldsLeft: e.shieldsLeft };
  },
  'exp:gain': (view, e) => {
    if (onField(view, e)) patch(view, e.battlerIndex, { exp: e.exp, expLevel: e.expLevel, expNext: e.expNext });
  },
  'level:up': (view, e) => {
    if (onField(view, e)) {
      patch(view, e.battlerIndex, { level: e.battleLevel ?? e.level, hp: e.hp, maxHp: e.maxHp, exp: e.exp, expLevel: e.expLevel,
        expNext: e.expNext });
    }
    // EXP only goes to the player's side, benched members included (battlerIndex -1).
    member(view, e.side ?? 0, e.partyIndex, { level: e.battleLevel ?? e.level, hp: e.hp, maxHp: e.maxHp });
  },
  'catch:success': (view, e) => {
    if (e.target < 0) return;
    const b = view.battlers[e.target];
    patch(view, e.target, { active: false });
    if (b) member(view, b.side, b.partyIndex, { caught: true });
  },
  'ghost:unveil': (view, e) => {
    patch(view, e.battlerIndex, { name: e.name, species: e.species, speciesName: e.speciesName, gender: e.gender,
      shiny: e.shiny, types: [...(e.types || [])], ghost: false });
    memberOf(view, e, { name: e.name, species: e.species });
  },
  'safari:balls': (view, e) => { view.safari = { balls: e.balls }; },
  'run:success': (view, e) => {
    // A wild Pokémon that fled (Teleport, Roar) leaves the field.
    if (e.battlerIndex != null && view.battlers[e.battlerIndex]?.side === 1) patch(view, e.battlerIndex, { active: false });
  },
  'weather:set': (view, e) => {
    view.weather = e.weather;
    view.weatherTurns = e.turns ?? null;
  },
  'weather:tick': (view, e) => { view.weatherTurns = e.turns ?? null; },
  'weather:end': (view) => {
    view.weather = null;
    view.weatherTurns = null;
  },
  'side:add': (view, e) => {
    view.sideConditions[e.side] = { ...(view.sideConditions[e.side] || {}),
      [e.condition]: { turns: e.turns ?? null, layers: e.layers ?? null } };
  },
  'side:end': (view, e) => {
    const conds = { ...(view.sideConditions[e.side] || {}) };
    delete conds[e.condition];
    view.sideConditions[e.side] = conds;
  },
  'field:add': (view, e) => {
    view.fieldConditions = { ...view.fieldConditions, [e.condition]: { turns: e.turns ?? null } };
  },
  'field:end': (view, e) => {
    const { [e.condition]: _ended, ...rest } = view.fieldConditions;
    view.fieldConditions = rest;
  },
  'slot:add': (view, e) => {
    view.slotEffects[e.battlerIndex] = { ...(view.slotEffects[e.battlerIndex] || {}), [e.effect]: { turns: e.turns ?? null } };
  },
  'slot:remove': (view, e) => {
    const effects = { ...(view.slotEffects[e.battlerIndex] || {}) };
    delete effects[e.effect];
    if (Object.keys(effects).length) view.slotEffects[e.battlerIndex] = effects;
    else delete view.slotEffects[e.battlerIndex];
  },
  'turn:end': (view) => {
    // EndTurnPhase counts the timed conditions down before `turn:end` without an event of its own (the ones that
    // reach 0 end with `side:end`), so the view counts down here.
    for (const conds of view.sideConditions) {
      for (const key of TIMED_CONDITIONS) if (conds?.[key]?.turns != null) conds[key] = { ...conds[key], turns: conds[key].turns - 1 };
    }
    for (const [key, c] of Object.entries(view.fieldConditions)) {
      if (c.turns != null) view.fieldConditions[key] = { ...c, turns: c.turns - 1 };
    }
  },
  'battle:end': (view, e) => { view.outcome = e.outcome; },
};

/**
 * Apply one engine event to the view (in place).
 *
 * @param {BattleView} view
 * @param {object} event
 * @returns {BattleView}
 */
export function applyEvent(view, event) {
  REDUCERS[event.type]?.(view, event);
  return view;
}

/**
 * Battlers on the field, in field order.
 *
 * @param {BattleView} view
 * @returns {BattlerView[]}
 */
export function activeBattlers(view) {
  return Object.values(view.battlers).filter(b => b.active).sort(byFieldOrder);
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function patch(view, battlerIndex, fields) {
  const b = view.battlers[battlerIndex];
  if (b) Object.assign(b, fields);
}

/** Patch a party member (`side`, `partyIndex`); nothing when either is missing. */
function member(view, side, partyIndex, fields) {
  const m = side != null && partyIndex != null && partyIndex >= 0 ? view.parties?.[side]?.[partyIndex] : null;
  if (m) Object.assign(m, fields);
}

/** Patch the party member an event is about: its own `side` / `partyIndex`, else the battler's at `battlerIndex`. */
function memberOf(view, e, fields) {
  const b = view.battlers[e.battlerIndex];
  const side = e.partyIndex != null ? e.side : b?.side;
  const partyIndex = e.partyIndex ?? b?.partyIndex;
  member(view, side, partyIndex, fields);
}

function stage(view, battlerIndex, stat, value) {
  const b = view.battlers[battlerIndex];
  if (!b) return;
  b.stages = { ...(b.stages || {}), [stat]: value };
}

/**
 * Whether an event about a party member (`side`, `partyIndex`) is about the battler on the field at its
 * `battlerIndex` (bag items and EXP can target benched Pokémon).
 */
function onField(view, e) {
  const b = view.battlers[e.battlerIndex];
  if (!b || !b.active) return false;
  if (e.partyIndex != null && b.partyIndex !== e.partyIndex) return false;
  if (e.side != null && b.side !== e.side) return false;
  return true;
}

function clone(v) {
  return v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
}
