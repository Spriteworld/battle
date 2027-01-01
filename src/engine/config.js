import { TRAINER_LINE_KEYS } from './field/trainerLines.js';
import { Mechanics, FORMAT_LAYOUT, formatLayout, createDex } from '@spriteworld/data';
import BattleError from './core/BattleError.js';
import { isBag } from './items/bag.js';
import { BOSS_FORMATS } from './field/bossSegments.js';
import { resolveAi } from './ai/presets.js';
import { normalizeTrainerItems } from './ai/trainerItems.js';

/** The AI that plays a player-side trainer handed to the AI, unless the trainer names its own. */
const PARTNER_AI = 'smart';
const PARTNER_AI_FLAGS = Object.freeze(['-switching', '-items']);

/**
 * @typedef {object} BattleConfig
 * @property {number|object} [generation=3] - Number or data GEN_N config
 * @property {'single'|'double'|'triple'|'horde'|'boss'|'raid'|'sextuple'} [format='single'] - data FORMAT_LAYOUT id
 * @property {'wild'|'trainer'} [type='wild']
 * @property {number} [seed=0]
 * @property {{party:object[], name?:string, bag?:object, caughtSpecies?:Array<number|string>, caughtCount?:number,
 *   catchingCharm?:boolean, expShare?:boolean, badges?:number[]}} player - caughtSpecies: species the player has caught before (Repeat Ball);
 *   caughtCount: species registered as caught (critical captures; default caughtSpecies.length); catchingCharm:
 *   doubles the critical capture chance; expShare: false switches the Exp. Share off (expShare feature 'key-item' /
 *   'toggle'); badges: the gym badges (1–8) the player owns, from the game's flags, for badge stat boosts
 *   (badgeBoosts feature; leave it out for battles without them)
 *
 *   Several trainers on the player's side (a raid, a multi battle): `player.trainers` instead of `player.party` and
 *   `player.bag`, see PlayerTrainer. Trainer *i* owns slot *i*.
 * @property {{party:object[], name?:string, ai?:string, aiFlags?:string[], trainerClass?:string, prizeMoney?:number, items?:string[], sprite?:string, wildPartner?:object, text?:Object<string, string|string[]>}} enemy
 *   - sprite: the trainer's battle sprite (a URL, or a path under the scene's basePath); the scene only
 *   - text: the trainer's own lines: `defeat` after "Player defeated X!", `victory` when the player loses, and the
 *     mid-battle `start`, `firstDown`, `lastSwitchIn`, `lastLowHp` (field/trainerLines.js)
 *   - prizeMoney:
 *   the prize for beating this trainer, as the game works it out (×2 with an Amulet Coin); trainer battles only.
 *   wildPartner: a wild Pokémon that fights beside the trainer's, in slot 1 (trainer doubles only). The trainer sends
 *   their own out one at a time in slot 0; both must be beaten, and nothing can be caught
 *   items: up to 4 items the trainer uses on its Pokémon with the AI's `items` flag (ai/trainerItems.js); trainer
 *   battles only
 * @property {{weather?:string, terrain?:string, fishing?:boolean, timeOfDay?:string, place?:string}} [field] - terrain: BATTLE_TERRAIN key (default
 *   BUILDING; UNDERWATER powers the Dive Ball); fishing: a fishing encounter (Gen 2 Lure Ball); timeOfDay: 'morning' |
 *   'day' | 'night', for day/night friendship evolutions in the result (without it they never come up); place: where the
 *   battle is, named as the party's `metLocation` is: one that levels up where it was met grows friendlier (Gen 3+)
 * @property {Object.<string, boolean|number|string>} [features] - Battle features (single rules changed without
 *   changing the generation: physicalSpecialSplit, useModernCritMultiplier, typeChart, …); see docs/BattleFeatures.md
 * @property {{balls?:number, fleeRate?:number, noRoom?:boolean}} [safari] - A Safari Zone battle (phases/SafariPhase.js;
 *   wild singles): the player throws SAFARI BALLs, bait and rocks and sends nothing out, so `player.party` may be
 *   empty (one that is given comes back in the result). balls: how many are left (default 30); fleeRate: the wild
 *   species' 0–255 flee rate, for a game whose rates differ (default pokefirered's, `Mechanics.SAFARI_FLEE_RATES`);
 *   noRoom: true refuses BALL, the party and every box being full
 * @property {{unveiled?:boolean}} [ghost] - A Pokémon Tower ghost (wild singles): the wild Pokémon shows as "GHOST", the
 *   player's side is too scared to move, it only says "Get out", balls are dodged and running always works.
 *   unveiled: true (the SILPH SCOPE) shows what it is as the battle opens, and it then fights as usual, still uncatchable
 * @property {boolean} [roamer] - A roaming Pokémon (wild singles): it flees every turn it isn't held
 *   (phases/WildFleePhase.js), and the result's `roamer` says what HP and status it left with
 * @property {object} [dex] - The world's dex (data DexSpec, data/docs/Dex.md): its species set and changes to
 *   species data, evolutions and level-up learnsets. Plain data; the engine builds the Dex (data `createDex`) and
 *   carries it on `rules`, so species, level-up moves and pending evolutions follow the world
 * @property {object} [ruleset] - The world's battle ruleset (data Mechanics.resolveRuleset): which formats and
 *   battle types are allowed (default: the generation's mainline formats), option defaults, per-format settings
 *   (`horde.catchWhenOneLeft`, `boss.actionsPerTurn`); see docs/BattleTypes.md#rulesets
 * @property {{canRun?:boolean, canCatch?:boolean, alwaysCatch?:boolean, exp?:boolean, pokerus?:boolean, whiteOut?:boolean, battleStyle?:'shift'|'set', maxTurns?:number, extras?:{passives?:boolean, bossSegments?:boolean}}} [options]
 *   - overrides the ruleset's `options`, which override the defaults
 *   - canCatch: false makes the wild Pokémon dodge every ball (pokered's ghosts)
 *   - alwaysCatch: true makes every ball catch, no roll (pokefirered's Old Man tutorial); default false
 *   - whiteOut: false drops the "whited out" text from a loss (pokefirered's early rival battle); default true
 *   - exp: false gives no EXP (link / Battle Frontier style battles); default true
 *   - pokerus: false skips the after-battle Pokérus roll and spread (link / Battle Frontier style); default true
 *   - battleStyle: 'shift' offers the player a free switch before a trainer sends its next Pokémon (single trainer
 *     battles; ShiftOfferPhase), 'set' doesn't; default 'set'
 */

/**
 * @typedef {object} PlayerTrainer
 * @property {string} id - Unique on the side; requests and results name the trainer by it (`owner`)
 * @property {string} [name] - Default the id
 * @property {object[]} party - 1–6 Pokémon
 * @property {object} [bag] - Its own bag (item ids to counts, or a { list, remove } bag); default empty
 * @property {'human'|'ai'} [controller='human'] - Who picks its commands: a person (requests) or the engine
 * @property {string} [ai] - The AI preset used while `controller` is 'ai' (ai/presets.js, docs/AI.md); default `smart`
 *   without `switching` / `items`
 * @property {string[]} [aiFlags=[]] - Flags added to the preset's, or with a leading '-' removed
 */

/** Battle styles (`options.battleStyle`): the games' SHIFT / SET option. */
export const BATTLE_STYLES = Object.freeze(['shift', 'set']);

/** Controllers a player-side trainer can have. */
export const CONTROLLERS = Object.freeze(['human', 'ai']);

/**
 * The player side's trainers, normalized: `player.trainers`, or one trainer (id 'player') owning `player.party`.
 * @returns {{trainers:Array<{id:string, name:string, party:object[], bag:object, controller:string, ai:string}>, explicit:boolean}}
 */
function playerTrainers(player, slots, safari) {
  if (player.trainers === undefined) {
    if (!player.party?.length && !safari) throw new BattleError('player.party is required');
    const bag = player.bag ?? {};
    if (!isBag(bag)) throw new BattleError('player.bag must map item ids to counts or be a { list, remove } bag');
    return { explicit: false, trainers: [{ id: 'player', name: player.name ?? 'PLAYER', party: player.party ?? [], bag, controller: 'human', ai: PARTNER_AI, aiFlags: PARTNER_AI_FLAGS }] };
  }
  if (player.party !== undefined || player.bag !== undefined) {
    throw new BattleError('Give player.trainers (each with its party and bag) or player.party, not both');
  }
  const list = player.trainers;
  if (!Array.isArray(list) || (list.length !== 1 && list.length !== slots)) {
    throw new BattleError(`player.trainers must list 1 or ${slots} trainers (one per slot)`);
  }
  const ids = new Set();
  const trainers = list.map((t, i) => {
    const where = `player.trainers[${i}]`;
    if (!t || typeof t.id !== 'string' || !t.id) throw new BattleError(`${where}.id is required`);
    if (ids.has(t.id)) throw new BattleError(`${where}: trainer id "${t.id}" is used twice`);
    ids.add(t.id);
    if (!Array.isArray(t.party) || t.party.length === 0) throw new BattleError(`${where}.party is empty`);
    if (t.party.length > 6) throw new BattleError(`${where}.party has more than 6 Pokémon`);
    const bag = t.bag ?? {};
    if (!isBag(bag)) throw new BattleError(`${where}.bag must map item ids to counts or be a { list, remove } bag`);
    const controller = t.controller ?? 'human';
    if (!CONTROLLERS.includes(controller)) throw new BattleError(`${where}.controller must be ${CONTROLLERS.join(' or ')}`);
    // While the AI plays a trainer (from the start, or after setController) it fights with `smart`, and doesn't
    // switch or use items unless its flags say so.
    const ai = t.ai ?? PARTNER_AI;
    const aiFlags = t.aiFlags ?? (t.ai === undefined ? PARTNER_AI_FLAGS : []);
    resolveAi(ai, aiFlags, where);
    return { id: t.id, name: t.name ?? t.id, party: t.party, bag, controller, ai, aiFlags };
  });
  return { explicit: true, trainers };
}

/** `config.safari`, checked and filled in; null for any other battle. */
function normalizeSafari(safari, format, type) {
  if (safari == null || safari === false) return null;
  if (typeof safari !== 'object') throw new BattleError('safari must be an object');
  if (type !== 'wild' || format !== 'single') throw new BattleError('safari is for wild single battles');
  const { balls = Mechanics.SAFARI_BALLS, fleeRate = null, noRoom = false } = safari;
  if (!Number.isInteger(balls) || balls < 1) throw new BattleError('safari.balls must be a whole number ≥ 1');
  if (fleeRate !== null && (!Number.isInteger(fleeRate) || fleeRate < 0 || fleeRate > 255)) {
    throw new BattleError('safari.fleeRate must be a whole number 0–255');
  }
  return { balls, fleeRate, noRoom: noRoom === true };
}

/** `config.ghost`, checked and filled in; null for any other battle. */
function normalizeGhost(ghost, format, type, safari) {
  if (ghost == null || ghost === false) return null;
  if (typeof ghost !== 'object') throw new BattleError('ghost must be an object');
  if (type !== 'wild' || format !== 'single' || safari) throw new BattleError('ghost is for wild single battles');
  return { unveiled: ghost.unveiled === true };
}

/** `config.roamer`, checked. */
function normalizeRoamer(roamer, format, type, safari) {
  if (!roamer) return false;
  if (type !== 'wild' || format !== 'single' || safari) throw new BattleError('roamer is for wild single battles');
  return true;
}

/**
 * Validate a BattleConfig and fill in defaults.
 *
 * The result keeps the config's own shape (normalizing it again gives the same battle) plus `trainers`: the
 * player side's trainers in slot order, and `ownersTagged`: whether requests and results name them
 * (`player.trainers` was given).
 * @param {BattleConfig} config
 */
export function normalizeConfig(config) {
  if (!config || typeof config !== 'object') throw new BattleError('Battle config is required');
  const generation = Mechanics.genNumber(config.generation ?? 3);
  const format = config.format ?? 'single';
  const type = config.type ?? 'wild';
  const layout = formatLayout(format);
  if (!layout) throw new BattleError(`Unknown format "${format}" (${Object.keys(FORMAT_LAYOUT).join(', ')})`);
  if (!['wild', 'trainer'].includes(type)) throw new BattleError(`Unknown battle type "${type}"`);
  let ruleset;
  try {
    ruleset = Mechanics.resolveRuleset(generation, config.ruleset);
  } catch (e) {
    throw new BattleError(e.message);
  }
  const refusal = Mechanics.rulesetRefusal(ruleset, format, type);
  if (refusal) throw new BattleError(refusal);
  if (!config.player || typeof config.player !== 'object') throw new BattleError('player is required');
  const safari = normalizeSafari(config.safari, format, type);
  const ghost = normalizeGhost(config.ghost, format, type, safari);
  const roamer = normalizeRoamer(config.roamer, format, type, safari);
  const { trainers, explicit } = playerTrainers(config.player, layout.player, safari);
  if (!config.enemy?.party?.length) throw new BattleError('enemy.party is required');
  // A wild side has no trainer to send in more: it is exactly what is on the field.
  if (type === 'wild' && config.enemy.party.length > layout.enemy) {
    throw new BattleError(`A wild ${format} battle has at most ${layout.enemy} enemy Pokémon (got ${config.enemy.party.length})`);
  }
  if (config.enemy.wildPartner && (type !== 'trainer' || format !== 'double')) {
    throw new BattleError('enemy.wildPartner is for trainer doubles');
  }
  const options = config.options ?? {};
  const ruleOptions = ruleset.options;
  const battleStyle = options.battleStyle ?? ruleOptions.battleStyle;
  if (battleStyle != null && !BATTLE_STYLES.includes(battleStyle)) {
    throw new BattleError(`options.battleStyle must be ${BATTLE_STYLES.join(' or ')}`);
  }
  let rules;
  try {
    rules = Mechanics.withFeatures(generation, config.features ?? {}, config.dex ? createDex(config.dex) : undefined);
  } catch (e) {
    throw new BattleError(e.message);
  }
  const badges = config.player.badges ?? [];
  if (!Array.isArray(badges) || badges.some(n => !Number.isInteger(n) || n < 1 || n > 8)) {
    throw new BattleError('player.badges must be a list of badge numbers 1–8');
  }
  const text = config.enemy.text;
  if (text != null) {
    if (typeof text !== 'object' || Array.isArray(text)) throw new BattleError('enemy.text must be an object');
    for (const [k, v] of Object.entries(text)) {
      if (!TRAINER_LINE_KEYS.includes(k)) throw new BattleError(`enemy.text.${k}: unknown (${TRAINER_LINE_KEYS.join(', ')})`);
      if (v != null && ![v].flat().every(p => typeof p === 'string')) throw new BattleError(`enemy.text.${k} must be a string or strings`);
    }
  }
  const prizeMoney = config.enemy.prizeMoney ?? 0;
  if (!Number.isInteger(prizeMoney) || prizeMoney < 0) throw new BattleError('enemy.prizeMoney must be a whole number ≥ 0');
  if (prizeMoney > 0 && type !== 'trainer') throw new BattleError('enemy.prizeMoney is for trainer battles');
  resolveAi(config.enemy.ai ?? 'random', config.enemy.aiFlags ?? [], 'enemy');
  if (config.enemy.items?.length && type !== 'trainer') throw new BattleError('enemy.items is for trainer battles');
  let items;
  try {
    items = normalizeTrainerItems(config.enemy.items, generation);
  } catch (e) {
    throw new BattleError(e.message);
  }
  return {
    generation, format, type,
    /** The generation with its battle features (data's withFeatures): pass it to data lookups. */
    rules,
    features: rules.features,
    /** The world's dex spec (kept so a serialized battle replays with it); `rules.dex` is the built Dex. */
    ...(config.dex ? { dex: config.dex } : {}),
    /** The resolved battle ruleset (data resolveRuleset), frozen. */
    ruleset,
    /** Slots per side, from data's FORMAT_LAYOUT. */
    layout: { player: layout.player, enemy: layout.enemy, adjacency: layout.adjacency },
    seed: (config.seed ?? 0) >>> 0,
    /** A Safari Zone battle's balls and rates, only in one. */
    ...(safari ? { safari } : {}),
    /** A Pokémon Tower ghost, only in one. */
    ...(ghost ? { ghost } : {}),
    /** A roaming Pokémon, only for one. */
    ...(roamer ? { roamer } : {}),
    player: {
      name: explicit ? trainers[0].name : 'PLAYER', ...config.player,
      ...(explicit ? {} : { bag: trainers[0].bag }), badges: [...new Set(badges)],
    },
    trainers,
    ownersTagged: explicit,
    enemy: { ai: 'random', aiFlags: [], ...config.enemy, prizeMoney, items },
    field: { weather: null, terrain: null, fishing: false, timeOfDay: null, place: null, ...config.field },
    options: {
      // Boss battles (boss, raid) can't be run from, like trainer battles (Battle.canFlee).
      // A raid follows its ruleset (raid.canRun, default false).
      canRun: format === 'raid' ? ruleset.raid.canRun : type === 'wild' && !BOSS_FORMATS.has(format),
      canCatch: true,
      // EXP, EVs and level-ups for the player's party when a foe faints (ExpPhase).
      exp: true,
      // Pokérus may infect and spread in the player's party after the battle (BattleEndPhase, Gen 2+).
      pokerus: true,
      // SET: no switch offered before a trainer sends its next Pokémon (SHIFT: ShiftOfferPhase).
      battleStyle: 'set',
      maxTurns: 1000,
      ...ruleOptions,
      ...options,
      // A ghost dodges every ball, identified or not (pokefirered Cmd_handleballthrow).
      ...(ghost ? { canCatch: false } : {}),
      extras: { passives: false, bossSegments: false, ...ruleOptions.extras, ...options.extras },
    },
  };
}
