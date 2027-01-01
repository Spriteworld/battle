import { STATS, VOLATILE, SIDE_CONDITION, FIELD_CONDITION, NATURES, GROWTH, Mechanics, calcStats, gen12Dvs, getBattleSpecies, getHeldItem, hiddenPowerOf, normalizeItemId, hadPokerus, pokerusState, isShiny } from '@spriteworld/data';
import BattleError from '../core/BattleError.js';
import MoveSlot from './MoveSlot.js';

const STAT_FIELDS = [
  [STATS.HP, 'hp'], [STATS.ATTACK, 'attack'], [STATS.DEFENSE, 'defense'],
  [STATS.SPECIAL_ATTACK, 'spAttack'], [STATS.SPECIAL_DEFENSE, 'spDefense'], [STATS.SPEED, 'speed'],
];
/** Stage keys tracked per battler. Gen 1 'special' shares spAttack's stage. */
export const STAGE_KEYS = ['attack', 'defense', 'spAttack', 'spDefense', 'speed', 'accuracy', 'evasion'];

const freshStages = () => Object.fromEntries(STAGE_KEYS.map(k => [k, 0]));

/** Read a per-stat spec block keyed either by STATS ('ATTACK') or camelCase ('attack'). */
function statBlock(src, fallback) {
  const out = {};
  for (const [key, field] of STAT_FIELDS) out[key] = src?.[key] ?? src?.[field] ?? fallback;
  // Gen 1/2 specs may give one `special` value for both special stats.
  if (src?.special !== undefined || src?.SPECIAL !== undefined) {
    const v = src.special ?? src.SPECIAL;
    if (src[STATS.SPECIAL_ATTACK] === undefined && src.spAttack === undefined) out[STATS.SPECIAL_ATTACK] = v;
    if (src[STATS.SPECIAL_DEFENSE] === undefined && src.spDefense === undefined) out[STATS.SPECIAL_DEFENSE] = v;
  }
  return out;
}

/** Gender from a species' percent-female ratio (−1 genderless). Without data: male. */
function defaultGender(ratio) {
  if (ratio === -1) return 'GENDERLESS';
  return ratio === 100 ? 'FEMALE' : 'MALE';
}

const clampLevel = level => Math.max(1, Math.min(100, level));

/** HP out of `from` as the same share of `to`: none and full stay so, and anything left is at least 1. */
const scaleHp = (hp, from, to) => (hp <= 0 ? 0 : hp >= from ? to : Math.max(1, Math.min(to, Math.round(hp * to / from))));

/**
 * A Pokémon in battle. Built from a plain spec; `toSpec()` gives the updated spec back.
 *
 * State lifetimes (as in PokeRogue):
 * - persistent: hp, status, move PP (survive switching, returned in the result)
 * - `summon`: stat stages and volatile tags, reset when the battler leaves the field
 * - `turn`:   per-turn flags, reset at the start of each turn
 * - `battle`: per-battle counters (e.g. participated, for EXP)
 */
export default class Battler {
  /**
   * @param {object} spec
   * @param {number|string} spec.species - National dex id or species name
   * @param {string} [spec.forme] - Which of the species' formes it is ('ATTACK'); unset = the plain one
   * @param {number} spec.level
   * @param {Array<number|string|object>} spec.moves
   * @param {object} [spec.ivs] - Gen 1/2: DVs (0–15)
   * @param {object} [spec.evs] - Gen 1/2: stat experience
   * @param {string} [spec.nature]
   * @param {string} [spec.ability] - Defaults to the species' first ability (Gen 3+)
   * @param {string} [spec.item]
   * @param {number} [spec.hp] - Current HP (defaults to max)
   * @param {string} [spec.status]
   * @param {string} [spec.nickname]
   * @param {string} [spec.gender] - 'MALE' | 'FEMALE' | 'GENDERLESS' (defaults from the species ratio)
   * @param {number} [spec.friendship=70]
   * @param {number} [spec.exp] - Total EXP (defaults to the start of its level; kept within the level)
   * @param {number} [spec.battleLevel] - The level it fights at, instead of `level`: its stats, max HP and everything a
   *   move asks a level for go by this one, all battle long. EXP, level-ups, level-up moves and evolutions still follow
   *   `level`, and so do `hp` here and in the result: it has the same share of its HP at either level
   * @param {boolean} [spec.traded] - Has another trainer's ID: boosted EXP
   * @param {{strain:number, days:number}|boolean|null} [spec.pokerus] - Pokérus (data StoredMon): has or had it
   *   doubles EVs / stat exp (data hadPokerus); a plain `true` still counts
   * @param {number} [spec.markings] - The marks its trainer put on it in the PC, for the summary (1 ●, 2 ■, 4 ▲, 8 ♥)
   * @param {string} [spec.ball] - Ball it was caught in (Gen 3 Luxury Ball friendship)
   * @param {string} [spec.teraType] - Its Tera type ('Fire', 'STELLAR' …; default: its species' first type), for
   *   Terastallization (the terastallization battle feature)
   * @param {number|object} rules - The generation, or a withFeatures object (battle.rules) with battle features
   */
  constructor(spec, rules) {
    if (!spec || spec.species === undefined) throw new BattleError('Battler spec needs a species');
    const generation = Mechanics.genNumber(rules);
    const { forme } = spec;
    let species = getBattleSpecies(spec.species, { generation: rules, forme });
    if (!species) throw new BattleError(`Unknown species "${spec.species}" for generation ${generation}`);
    const gender = spec.gender ?? defaultGender(species.genderRatio);
    // A female of a species whose females are a form of their own (Meowstic) battles as that form (her abilities).
    if (gender === 'FEMALE') species = getBattleSpecies(spec.species, { generation: rules, gender, forme }) ?? species;
    if (!Array.isArray(spec.moves) || spec.moves.length === 0) throw new BattleError(`${species.species}: spec.moves is required`);

    this.spec = spec;
    /** A Pokémon Tower ghost nobody has identified: named GHOST, and `view()` keeps the rest back (Battle.ghost). */
    this.disguised = false;
    /** A wild Pokémon, not a trainer's (its side sets it). */
    this.wild = false;
    this.generation = generation;
    /** The generation with its battle features (battle.rules); data lookups take it. */
    this.rules = rules;
    this.species = species;
    /** The level its EXP has reached: `level`, unless the spec's `battleLevel` has it fight at another. */
    this.ownLevel = clampLevel(spec.level ?? 5);
    /** The spec's `battleLevel`, or null. */
    this.battleLevel = spec.battleLevel == null ? null : clampLevel(spec.battleLevel);
    this.level = this.battleLevel ?? this.ownLevel;
    this.nickname = spec.nickname ?? null;
    this.nature = generation >= 3 ? String(spec.nature ?? NATURES.HARDY.name).toUpperCase() : null;
    // The abilities / heldItems battle features decide whether they exist (defaults: Gen 3+ / Gen 2+).
    this.ability = Mechanics.feature(rules, 'abilities')
      ? (spec.ability ?? species.abilities[spec.abilitySlot ?? 0] ?? null) : null;
    /**
     * PokeRogue passive: a second ability that works alongside `ability` (Battle sets it when passives are on;
     * see BattleTypes.md "Passives"). Never the same key as `ability`.
     * @type {string|null}
     */
    this.passive = null;
    const held = normalizeItemId(spec.item) || null;
    /** Held item id in data's snake_case ('kings_rock'); see `heldItem` for its battle effect. */
    this.item = Mechanics.feature(rules, 'heldItems') ? held : null;
    /**
     * The item the party Pokémon holds after the battle (Thief / Trick change it; Knock Off doesn't). With held
     * items off it is still the spec's item: the party keeps it.
     */
    this.partyItem = held;
    this.types = [...species.types];
    /**
     * The type it Terastallized into, or null. It lasts the whole battle, through switching: its types are
     * [teraType] from then on (Stellar keeps the species' types). Set by BattleContext.terastallize (a fight
     * command's `terastallize`, TerastallizePhase; the Showdown replay page).
     */
    this.teraType = null;
    /** The type it can Terastallize into: the spec's `teraType`, else its species' first type. */
    this.ownTeraType = spec.teraType ? String(spec.teraType).trim().toUpperCase() : species.types[0];
    /** Stellar: the move types that have had their one-time boost (mechanics/tera.js teraStabMod). */
    this.stellarBoosted = new Set();
    this.gender = gender;
    this.friendship = spec.friendship ?? 70;

    let ivs = statBlock(spec.ivs, 0);
    if (generation <= 2) ivs = gen12Dvs(ivs);
    this.ivs = ivs;
    this.evs = statBlock(spec.evs, 0);
    this.stats = this.computeStats();
    /** Growth rate (data GROWTH value) for EXP and levels. */
    this.growth = species.growth ?? GROWTH.MEDIUM_FAST;
    const low = Mechanics.expForLevel(this.growth, this.ownLevel);
    const high = this.ownLevel >= 100 ? low : Mechanics.expForLevel(this.growth, this.ownLevel + 1) - 1;
    /** Total EXP, always within its own level. */
    this.exp = Math.max(low, Math.min(high, spec.exp ?? low));

    this.hp = Math.max(0, Math.min(this.battleLevel == null || spec.hp == null
      ? spec.hp ?? this.stats.hp : scaleHp(spec.hp, this.computeStats(this.ivs, this.ownLevel).hp, this.stats.hp), this.stats.hp));
    /** HP it came in with, at the level it fights at. */
    this.startHp = this.hp;
    this.status = spec.status ?? null;
    /** Shiny, as the games work it out (data isShiny: personality and OT IDs, Gen 2 DVs); a spec's own
     * `shiny: true/false` (hand-written harness specs) wins. */
    this.shiny = typeof spec.shiny === 'boolean' ? spec.shiny : isShiny(spec, this.generation);
    /** Sleep counter (decremented before each move attempt). Persists across switches. */
    this.statusTurns = spec.statusTurns ?? (this.status === 'SLEEP' ? 2 : 0);
    this.moves = spec.moves.slice(0, 4).map(m => new MoveSlot(m, rules));

    /** Set by BattleSide. */
    this.side = null;
    this.partyIndex = -1;
    /** Field position 0–3 while active, otherwise -1. */
    this.battlerIndex = -1;
    /** Caught mid-battle (a horde that allows catching any of them): off the field, no longer usable. */
    this.caught = false;
    /** Raid `reviveAfter`: the turn at whose end this fainted Pokémon comes back, or null. */
    this.reviveTurn = null;
    /** Raid `reviveAfter`: the slot it fainted in, where it comes back. */
    this.reviveSlot = -1;

    this.resetSummonData();
    this.resetTurnData();
    /**
     * Whole-battle data:
   * - leveledUp / expGained: for the result (pending evolutions, EXP totals)
     * - knockedOff: Knock Off took its item (pokeemerald knockedOffMons): it can't steal or Trick
     * - usedItem: the last held item it used up, for Recycle (pokeemerald usedHeldItems)
     * - faint: how it last went down (field/faintRecord.js), for the result
     */
    this.battleData = { participated: false, knockedOff: false, usedItem: null, ateBerry: false, timesHit: 0, leveledUp: false, expGained: 0, faint: null };
    /** Boss segments: `{segments, segmentIndex, actionsPerTurn}` (shields left), or null. Set by the Battle (field/bossSegments.js). */
    this.boss = null;
  }

  /** Its stats at a level (the one it fights at), from data's `calcStats` (the same rules as the party screen). */
  computeStats(ivs = this.ivs, level = this.level) {
    const out = calcStats({
      species: this.baseSpecies.species, baseStats: this.baseSpecies.baseStats, level,
      nature: this.nature ?? NATURES.HARDY.name, ivs, evs: this.evs,
    }, this.generation);
    if (this.generation === 1) out.special = out.spAttack;
    return out;
  }

  resetSummonData() {
    /**
     * - tags: VOLATILE key → state object
     * - toxicCounter: n in n/16 Toxic damage (resets on switch-out)
     * - lastCommand: the last fight command, repeated while the battler is locked into a move
     * - lastHitMoveType: type of the last move that damaged it (Conversion 2)
     * - lastMoveId: the move it last used; null after a lost turn (Disable, Encore, Torment, Spite)
     * - lastTakenMoveId: Gen 3 Mirror Move: the last MIRROR_MOVE-flagged move another battler used on it
     * - saved: what Mimic / Transform / Role Play / Skill Swap replaced (see saveForSummon)
     * - firstTurn: pokeemerald isFirstTurn: 2 on switch-in, −1 at each TurnInit (Speed Boost)
     * - abilityPending: ability keys (the ability, the passive) whose Intimidate / Trace waits for the end of the action
     * - synchronize: `{status, sourceIndex}` for Synchronize at move end
     * - form: battle form (Castform)
     * - participants: on an enemy battler, the player party indexes that faced it (EXP; BattleField.place)
     * - badgeBoost: badge boost counts changed by the Gen 1 stacking bug; null = badgeBoostBase
     * - preTeraTypes: its types as it Terastallized (Tera STAB); null = the species' types
     * Types changed in battle (Conversion, Camouflage) go back to the species' types, or to the Tera type.
     */
    this.restoreSummonChanges();
    this.types = this.teraType && this.teraType !== 'STELLAR' ? [this.teraType] : [...this.species.types];
    this.summon = {
      stages: freshStages(), tags: {}, turnsOnField: 0, toxicCounter: 0, lastCommand: null, lastHitMoveType: null,
      lastMoveId: null, lastTakenMoveId: null, saved: null, badgeBoost: null,
      firstTurn: 2, abilityPending: [], synchronize: null, form: null, participants: new Set(), preTeraTypes: null,
      // Last Resort's move record; whether the last move failed (Stomping Tantrum).
      usedMoveIds: [], lastMoveFailed: false,
    };
  }

  // ─── Changes that last while on the field ─────────────────────────────────

  /**
   * Remember a field's value before a battle-only change (species, stats, ability, ivs, moves),
   * once per stay on the field; resetSummonData puts it back. `moves` saves the move list itself,
   * so slots that aren't replaced keep using (and spending PP from) the same MoveSlot objects.
   */
  saveForSummon(key) {
    const saved = (this.summon.saved ??= {});
    if (!(key in saved)) saved[key] = key === 'moves' ? [...this.moves] : this[key];
  }

  restoreSummonChanges() {
    const saved = this.summon?.saved;
    if (!saved) return;
    for (const [key, value] of Object.entries(saved)) this[key] = value;
    this.summon.saved = null;
  }

  /** The species outside battle-only changes (Transform). */
  get baseSpecies() {
    return this.summon?.saved?.species ?? this.species;
  }

  /** The moves outside battle-only changes (Mimic, Transform). */
  get baseMoves() {
    return this.summon?.saved?.moves ?? this.moves;
  }

  resetTurnData() {
    /**
     * - hitBy: battlerIndexes that damaged this battler this turn (Revenge)
     * - moveDamage: the last physical / special move hit taken and its dealer (Counter, Mirror
     *   Coat, Focus Punch; pokeemerald gProtectStructs physicalDmg/specialDmg)
     * - moveDamage.last / lastBy: the last move hit of either kind (Metal Burst, Comeuppance)
     * - cancelled: it lost its turn (Uproar ends at the end of the turn)
     * - statsRaised / statsLowered: a stat stage changed this turn (Burning Jealousy, Lash Out)
     */
    this.turn = {
      acted: false, damageTaken: 0, lastHitBy: null, hitBy: [], cancelled: false,
      moveDamage: { physical: 0, physicalBy: null, special: 0, specialBy: null, last: 0, lastBy: null },
      statsRaised: false, statsLowered: false,
    };
  }

  // ─── Tags ─────────────────────────────────────────────────────────────────

  hasTag(tag) {
    return Object.prototype.hasOwnProperty.call(this.summon.tags, tag);
  }

  getTag(tag) {
    return this.summon.tags[tag];
  }

  /** Nickname, else the species' shown name (NIDORAN♀, MR. MIME), in capitals. */
  get name() {
    if (this.disguised) return 'GHOST'; // pokefirered gText_Ghost
    return (this.nickname ?? this.baseSpecies.displayName ?? this.baseSpecies.species).toUpperCase();
  }

  get maxHp() {
    return this.stats.hp;
  }

  get stages() {
    return this.summon.stages;
  }

  isFainted() {
    return this.hp <= 0;
  }

  isActive() {
    return this.battlerIndex >= 0;
  }

  /** Has at least one move with PP. */
  hasUsableMove() {
    return this.moves.some(m => m.usable);
  }

  /** The held item's battle definition (data getHeldItem), or null; null under Klutz (Gen 4 ability). */
  get heldItem() { return this.itemSuppressed ? null : getHeldItem(this.item, this.generation); }

  /** Klutz, Embargo and Magic Room stop the held item working. */
  get itemSuppressed() {
    return this.hasAbility('KLUTZ') || this.hasTag(VOLATILE.EMBARGO)
      || !!this.side?.field?.conditions[FIELD_CONDITION.MAGIC_ROOM];
  }

  /** Gastro Acid and Core Enforcer: neither the ability nor the passive works. */
  get abilitySuppressed() { return this.hasTag(VOLATILE.GASTRO_ACID); }

  /** Hold-effect key of the held item ('FLINCH'), null with no item or no effect. */
  get holdEffect() { return this.heldItem?.holdEffect ?? null; }

  /** Whether the ability or the passive is `key` (upper-snake). */
  hasAbility(key) {
    if (this.abilitySuppressed) return false;
    return this.ability === key || (!!this.passive && this.passive === key);
  }

  /** The ability for data's calc inputs: the key, or `[ability, passive]` while a passive differs. */
  get abilityKeys() {
    if (this.abilitySuppressed) return null;
    return this.passive && this.passive !== this.ability ? [this.ability, this.passive] : this.ability;
  }

  /** Hold-effect param (percent in Gen 3, 0–255 in Gen 2 …). */
  get holdParam() { return this.heldItem?.param ?? 0; }

  /**
   * Badge stat boosts as counts per stat (`{attack: 1}`), or null. One boost per owned badge stat
   * (`badgeBoostBase`, set by Battle on the player's party) unless the Gen 1 stacking bug changed them.
   */
  get badgeBoost() { return this.summon?.badgeBoost ?? this.badgeBoostBase ?? null; }

  /** Effective speed for turn order. */
  effectiveSpeed(field = {}) {
    return Mechanics.getEffectiveSpeed({
      speed: this.stats.speed,
      speedStage: this.stages.speed,
      status: this.status,
      ability: this.abilityKeys,
      holdEffect: this.holdEffect,
      badgeBoost: this.badgeBoost,
      slowStart: this.hasTag(VOLATILE.SLOW_START),
      unburden: this.hasTag(VOLATILE.UNBURDEN) && !this.item,
      tailwind: !!this.side?.conditions[SIDE_CONDITION.TAILWIND],
      swamp: !!this.side?.conditions[SIDE_CONDITION.SWAMP],
    }, this.rules, field);
  }

  /** @returns {number} HP actually lost */
  takeDamage(amount) {
    const lost = Math.min(this.hp, Math.max(0, Math.floor(amount)));
    this.hp -= lost;
    this.turn.damageTaken += lost;
    return lost;
  }

  /** @returns {number} HP actually restored */
  restoreHp(amount) {
    if (this.isFainted()) return 0;
    const gained = Math.min(this.maxHp - this.hp, Math.max(0, Math.floor(amount)));
    this.hp += gained;
    return gained;
  }

  // ─── EXP and levels ───────────────────────────────────────────────────────

  /** The level EXP can take it to: the `levelCap` battle feature (100 in the games). */
  get levelCap() {
    return Math.floor(Mechanics.feature(this.rules, 'levelCap'));
  }

  /** Add EXP, capped at the level cap's total (one above the cap keeps what it has). Doesn't level up (see setLevel). */
  gainExp(amount) {
    const most = Math.max(this.exp, Mechanics.expForLevel(this.growth, this.levelCap));
    this.exp = Math.min(most, this.exp + Math.max(0, amount));
    this.battleData.expGained += Math.max(0, amount);
  }

  /** The level its EXP reaches. */
  get expLevel() {
    return Mechanics.levelForExp(this.growth, this.exp);
  }

  /**
   * A level its EXP reached (`ownLevel`). One that fights at a `battleLevel` stays there, with the stats and HP it has.
   * @returns {{oldStats:object, stats:object}} its stats at its own level before and after
   */
  growTo(level) {
    if (this.battleLevel == null) return this.setLevel(level);
    const oldStats = this.ownStats();
    this.ownLevel = clampLevel(level);
    this.battleData.leveledUp = true;
    return { oldStats, stats: this.ownStats() };
  }

  /** Its own stats (not a transformed one's) at its own level. */
  ownStats() {
    const saved = this.summon?.saved;
    if (this.battleLevel == null) return { ...(saved?.stats ?? this.stats) };
    return this.computeStats(saved && 'ivs' in saved ? saved.ivs : this.ivs, this.ownLevel);
  }

  /**
   * Change level and recompute stats; HP rises by the max HP gained (damage taken is kept).
   * While transformed only its own (saved) stats and max HP change.
   * @returns {{oldStats:object, stats:object}} its own stats before and after
   */
  setLevel(level) {
    const saved = this.summon?.saved;
    const own = () => (saved && 'stats' in saved ? saved.stats : this.stats);
    const oldStats = { ...own() };
    this.level = clampLevel(level);
    this.ownLevel = this.level;
    const fresh = this.computeStats(saved && 'ivs' in saved ? saved.ivs : this.ivs);
    if (saved && 'stats' in saved) {
      saved.stats = fresh;
      this.stats = { ...this.stats, hp: fresh.hp };
    } else {
      this.stats = fresh;
    }
    if (!this.isFainted()) this.hp = Math.min(fresh.hp, Math.max(1, this.hp + fresh.hp - oldStats.hp));
    this.battleData.leveledUp = true;
    // pokered: a level-up recalculates the stats and boosts each badge stat once (the stacking resets).
    if (this.summon) this.summon.badgeBoost = null;
    return { oldStats, stats: { ...fresh } };
  }

  /**
   * EVs (Gen 3+) or stat exp (Gen 1/2) from one EXP grant (data splitExp). Stats aren't recomputed until
   * the next level-up, as in the games.
   */
  gainEffort(grant) {
    const SPA = STATS.SPECIAL_ATTACK, SPD = STATS.SPECIAL_DEFENSE;
    if (this.generation >= 3) {
      const evs = Mechanics.gainEvs(this.evSpec(), grant.evs,
        { pokerus: hadPokerus(this.spec.pokerus), machoBrace: this.holdEffect === 'MACHO_BRACE' }, this.rules);
      for (const [key, field] of STAT_FIELDS) this.evs[key] = evs[field];
    } else {
      const statExp = Mechanics.gainStatExp(this.evSpec(), grant.statExp, { pokerus: hadPokerus(this.spec.pokerus) }, this.rules);
      for (const [key, field] of STAT_FIELDS) if (field in statExp) this.evs[key] = statExp[field];
      this.evs[SPA] = this.evs[SPD] = statExp.special;
    }
    this.battleData.evsChanged = true;
  }

  /** Whether it knows a move (outside Mimic / Transform). */
  knowsMove(moveId) {
    return this.baseMoves.some(m => m.id === moveId);
  }

  /**
   * Learn a move: into `slot` (replacing that move) or the first free slot. The party Pokémon always
   * learns it; the battler on the field too unless it is transformed (pokeemerald GiveMoveToBattleMon).
   * @returns {{slot:number, forgot:MoveSlot|null}}
   */
  learnMove(moveId, slot = null) {
    const base = this.baseMoves;
    const at = slot ?? base.length;
    if (at < 0 || at > 3 || at > base.length) throw new BattleError(`Can't learn into move slot ${at}`);
    const forgot = base[at] ?? null;
    const transformed = !!this.summon?.saved && 'species' in this.summon.saved;
    base[at] = new MoveSlot(moveId, this.rules);
    if (base !== this.moves && !transformed && at <= this.moves.length) this.moves[at] = new MoveSlot(moveId, this.rules);
    return { slot: at, forgot };
  }

  /**
   * Swap two of its moves (the summary's MOVES page): the party Pokémon's list, and the battler on the field's too
   * unless it is transformed (pokeemerald HandleMoveSwitching keeps a transformed battler's copied moves apart).
   * Each slot keeps its PP and PP Ups; what points at a field slot by index (Encore, a locked-in move) follows it.
   * @param {number} a
   * @param {number} b
   */
  swapMoves(a, b) {
    const base = this.baseMoves;
    if (![a, b].every(i => Number.isInteger(i) && i >= 0 && i < base.length)) {
      throw new BattleError(`Can't swap move slots ${a} and ${b}`);
    }
    if (a === b) return;
    [base[a], base[b]] = [base[b], base[a]];
    const transformed = !!this.summon?.saved && 'species' in this.summon.saved;
    if (base !== this.moves) {
      if (transformed || a >= this.moves.length || b >= this.moves.length) return;
      [this.moves[a], this.moves[b]] = [this.moves[b], this.moves[a]];
    }
    const follow = i => (i === a ? b : i === b ? a : i);
    const encore = this.summon?.tags?.[VOLATILE.ENCORE];
    if (encore && Number.isInteger(encore.moveIndex)) encore.moveIndex = follow(encore.moveIndex);
    const last = this.summon?.lastCommand;
    if (last && Number.isInteger(last.moveIndex)) last.moveIndex = follow(last.moveIndex);
  }

  /** Fields used by data/ damage calcs (`DamageSide`). */
  damageSide() {
    const stats = { ...this.stats };
    delete stats.hp;
    const stages = { ...this.stages };
    if (this.generation === 1) stages.special = stages.spAttack;
    return {
      stats, stages, types: this.types, ability: this.abilityKeys, holdEffect: this.holdEffect, holdParam: this.holdParam,
      ...(this.teraType ? { teraType: this.teraType, baseTypes: this.summon.preTeraTypes ?? this.species.types } : {}),
      species: this.species.species, status: this.status, hp: this.hp, maxHp: this.maxHp,
      badgeBoost: this.badgeBoost, gender: this.gender, slowStart: this.hasTag(VOLATILE.SLOW_START),
    };
  }

  /** The forme it looks like: the one it changed into in battle (Castform's 'RAINY'), else its species'; null for the plain one. */
  get forme() {
    const forme = this.summon.form ?? this.species.forme;
    return !forme || forme === 'NORMAL' ? null : forme;
  }

  /** Snapshot for events and getState(). */
  view() {
    const summary = this.summaryView();
    const hiddenPower = (id) => { const h = hiddenPowerOf(id, summary.ivs, this.rules); return h ? { hiddenPower: h } : {}; };
    return {
      battlerIndex: this.battlerIndex, side: this.side?.index ?? -1, partyIndex: this.partyIndex,
      name: this.name, species: this.species.id, speciesName: this.species.displayName ?? this.species.species, level: this.level,
      gender: this.gender, shiny: this.shiny, ...this.expView(),
      hp: this.hp, maxHp: this.maxHp, status: this.status, types: [...this.types],
      stages: { ...this.stages },
      tags: Object.keys(this.summon.tags),
      moves: this.moves.map(m => ({
        id: m.id, name: m.name, pp: m.pp, maxPp: m.maxPp, type: m.def.type, target: m.def.target,
        category: m.def.category ?? null, power: m.def.power ?? null, accuracy: m.def.accuracy ?? null,
        ...hiddenPower(m.id),
      })),
      ...summary,
      ...(this.forme ? { forme: this.forme } : {}),
      ...(this.wild ? { wild: true } : {}),
      ...(this.boss ? { boss: { ...this.boss } } : {}),
      ...(this.passive ? { passive: this.passive } : {}),
      ...(this.teraType ? { teraType: this.teraType } : {}),
      // A veiled ghost gives nothing away but its level and HP. `species` stays, for loading its sprite.
      ...(this.disguised ? { ghost: true, speciesName: this.name, gender: null, shiny: false, types: [] } : {}),
    };
  }

  /**
   * What the party and summary screens show beyond the info box: stats (no HP), IVs (Gen 1/2: DVs), nature,
   * ability and held item, camelCase-keyed like the spec, Pokérus (`'infected'` / `'cured'` / null; Gen 1 has none), and
   * the OT's trainer ID and the ball it was caught in (a stored Pokémon's `tid` (or `ot.tid`) and `ball`; null without),
   * EVs (`evSpec()`), and the stored OT name and met level / place for the trainer memo (null without).
   */
  summaryView() {
    const stats = {};
    const ivs = {};
    for (const [key, field] of STAT_FIELDS) {
      if (field !== 'hp') stats[field] = this.stats[field];
      ivs[field] = this.ivs[key];
    }
    const pokerus = this.generation >= 2 ? pokerusState(this.spec.pokerus) : null;
    return {
      stats, ivs, nature: this.nature, ability: this.ability, item: this.item, pokerus,
      otId: this.spec.tid ?? this.spec.ot?.tid ?? null, ball: this.spec.ball ?? null,
      evs: this.evSpec(), otName: this.spec.otName ?? null,
      metLevel: this.spec.metLevel ?? null, metLocation: this.spec.metLocation ?? null,
      markings: this.spec.markings ?? 0,
    };
  }

  /** The EXP bar: `exp` (total), `expLevel` (total at the current level), `expNext` (at the next; = expLevel at the level cap). */
  expView() {
    const expLevel = Mechanics.expForLevel(this.growth, this.ownLevel);
    const expNext = this.ownLevel >= this.levelCap ? expLevel : Mechanics.expForLevel(this.growth, this.ownLevel + 1);
    return { exp: this.exp, expLevel, expNext };
  }

  /** EVs (Gen 1/2: stat exp) in camelCase spec form; Gen 1/2 give one `special`. */
  evSpec() {
    const out = {};
    for (const [key, field] of STAT_FIELDS) out[field] = this.evs[key];
    if (this.generation <= 2) {
      out.special = out.spAttack;
      delete out.spAttack;
      delete out.spDefense;
    }
    return out;
  }

  /** The input spec with persistent changes (HP, status, PP, level, EXP, EVs, friendship, moves) applied. */
  toSpec() {
    const own = this.summon?.saved?.stats ?? this.stats;
    const spec = {
      ...this.spec, level: this.ownLevel, exp: this.exp, hp: Math.min(this.hp, own.hp), status: this.status,
      friendship: this.friendship, moves: this.baseMoves.map(m => m.toSpec()),
    };
    if (this.battleLevel != null) {
      // The share of its HP it has left, at its own level; exactly what it came in with if nothing changed.
      const untouched = this.hp === this.startHp && this.ownLevel === clampLevel(this.spec.level ?? 5) && this.spec.hp != null;
      spec.hp = untouched ? this.spec.hp : scaleHp(spec.hp, own.hp, this.ownStats().hp);
      delete spec.battleLevel;
    }
    if (this.battleData.evsChanged) spec.evs = this.evSpec();
    if (this.partyItem || 'item' in spec) spec.item = this.partyItem;
    if (this.status === 'SLEEP') spec.statusTurns = this.statusTurns;
    else delete spec.statusTurns;
    return spec;
  }
}
