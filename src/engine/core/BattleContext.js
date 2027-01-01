import { STATUS, VOLATILE, SIDE_CONDITION, FIELD_CONDITION, TERRAINS, BATTLE_TERRAIN, Mechanics, normalizeItemId } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';
import { sideOfIndex } from '../field/BattleField.js';
import { statName, isStatKey, WEATHER_TEXT, moveName, abilityName, itemName } from '../text/messages.js';
import { runAbility, weatherSuppressed, switchInAbility, switchOutAbility } from '../abilities/abilities.js';
import { switchInItem } from '../items/heldItems.js';
import FaintPhase from '../phases/FaintPhase.js';
import ReviveChoicePhase from '../phases/ReviveChoicePhase.js';
import BatonPassPhase from '../phases/BatonPassPhase.js';
import BossBoostPhase from '../phases/BossBoostPhase.js';
import { clampBossDamage, breakBossSegments } from '../field/bossSegments.js';
import { getMoveDef } from '@spriteworld/data';
import { moveRestriction } from '../moves/restrictions.js';
import { rollCritFor, rollDamageFor } from '../moves/damage.js';
import { faintRecord } from '../field/faintRecord.js';
import MoveSlot from '../field/MoveSlot.js';
import { FIELD_TEXT } from '../field/fieldConditionText.js';
import { eatBerry } from '../items/eatBerry.js';
import { queuedMove, reorderMove, moveUpRound, commandTarget, instruct, swapWithAlly } from './turnControl.js';

/**
 * Damage causes Magic Guard prevents (Gen 4 ability): everything but a move's direct hit, confusion and
 * the HP a battler pays itself (Belly Drum, Substitute, Pain Split, a Ghost's Curse: `opts.cost`).
 */
const MAGIC_GUARD_CAUSES = new Set([
  'recoil', 'crash', 'poison', 'burn', 'frostbite', 'bind', 'curse', 'nightmare', 'leechSeed', 'liquidOoze', 'spikes',
  'weather', 'ability', 'stealthRock', 'seaOfFire', 'flameBurst', 'spikyShield', 'powder',
]);

/** The battler's ability keys as a list (data abilitySet input). */
const abilityKeysArray = b => (b.abilitySuppressed ? [] : [b.ability, b.passive].filter(Boolean));

/** Whether a ctx view's battler has a Mold Breaker (Mold Breaker, Turboblaze, Teravolt). */
const moldBreaking = v => !!v?.battler && Mechanics.hasMoldBreaker(v.battler.abilityKeys);

/** Status → [set message, already message, residual/type-immunity kind]. */
const STATUS_INFO = {
  [STATUS.SLEEP]: ['fellAsleep', 'alreadyAsleep', 'SLEEP'],
  [STATUS.POISON]: ['wasPoisoned', 'alreadyPoisoned', 'POISON'],
  [STATUS.TOXIC]: ['badlyPoisoned', 'alreadyPoisoned', 'TOXIC'],
  [STATUS.BURN]: ['wasBurned', 'alreadyBurned', 'BURN'],
  [STATUS.FROZEN]: ['wasFrozen', null, 'FREEZE'],
  [STATUS.PARALYZE]: ['wasParalyzed', 'alreadyParalyzed', 'PARALYZE'],
};

/** Status → text when another battler's ability caused it (pokeemerald B_MSG_STATUSED_BY_ABILITY). */
const STATUS_BY_ABILITY = {
  [STATUS.SLEEP]: 'sleepByAbility',
  [STATUS.POISON]: 'poisonedByAbility',
  [STATUS.TOXIC]: 'poisonedByAbility',
  [STATUS.BURN]: 'burnedByAbility',
  [STATUS.FROZEN]: 'frozenByAbility',
  [STATUS.PARALYZE]: 'paralyzedByAbility',
};

/** Tag → message shown when it is added (tags not listed are silent). */
const TAG_ADDED = {
  [VOLATILE.CONFUSED]: 'becameConfused',
  [VOLATILE.SEEDED]: 'wasSeeded',
  [VOLATILE.FOCUS_ENERGY]: 'gettingPumped',
  [VOLATILE.TRAPPED]: 'cantEscapeNow',
  [VOLATILE.PROTECTED]: 'protectedItself',
  [VOLATILE.ENDURING]: 'braced',
  [VOLATILE.YAWN]: 'madeDrowsy',
  [VOLATILE.NIGHTMARE]: 'fellIntoNightmare',
  [VOLATILE.INFATUATED]: 'fellInLove',
  [VOLATILE.INGRAIN]: 'plantedRoots',
  [VOLATILE.HELPING_HAND]: 'readyToHelp',
  [VOLATILE.MUD_SPORT]: 'electricityWeakened',
  [VOLATILE.WATER_SPORT]: 'fireWeakened',
  [VOLATILE.REFLECT_GEN1]: 'reflectUp',
  [VOLATILE.LIGHT_SCREEN_GEN1]: 'lightScreenUp',
  [VOLATILE.MIST_GEN1]: 'mistUp',
  [VOLATILE.AQUA_RING]: 'aquaRingUp',
  [VOLATILE.MAGNET_RISE]: 'magnetRiseUp',
  [VOLATILE.EMBARGO]: 'embargoed',
  [VOLATILE.HEAL_BLOCK]: 'healBlocked',
  [VOLATILE.GASTRO_ACID]: 'abilitySuppressed',
  [VOLATILE.MIRACLE_EYE]: 'wasIdentified',
  [VOLATILE.TELEKINESIS]: 'hurledIntoAir',
  [VOLATILE.TAR_SHOT]: 'weakerToFire',
  [VOLATILE.OCTOLOCK]: 'octolocked',
  [VOLATILE.POWDER]: 'coveredInPowder',
  [VOLATILE.ELECTRIFIED]: 'electrified',
  [VOLATILE.SALT_CURED]: 'saltCured',
  [VOLATILE.SYRUP_BOMB]: 'coveredInSyrup',
  [VOLATILE.DRAGON_CHEER]: 'gettingPumped',
};

/** Tag → message when it ends (a tag removed with `silent` prints nothing). */
const TAG_ENDED = {
  [VOLATILE.CONFUSED]: 'snappedOut',
  [VOLATILE.MAGNET_RISE]: 'magnetRiseEnded',
  [VOLATILE.EMBARGO]: 'embargoEnded',
  [VOLATILE.HEAL_BLOCK]: 'healBlockEnded',
  [VOLATILE.TELEKINESIS]: 'telekinesisEnded',
};

/** Multi-turn move tags cleared when the move runs out of PP (pokeemerald CancelMultiTurnMoves). */
const MULTI_TURN_TAGS = [
  VOLATILE.CHARGING, VOLATILE.SEMI_INVULNERABLE, VOLATILE.RAMPAGE, VOLATILE.ROLLOUT, VOLATILE.FURY_CUTTER,
  VOLATILE.UPROAR, VOLATILE.BIDE,
];

/** Tags a foe cannot give a battler whose side has Safeguard up. */
const SAFEGUARD_TAGS = new Set([VOLATILE.CONFUSED, VOLATILE.YAWN]);

/** Side condition → message when it starts ([singles, doubles with two allies up]). */
const SIDE_START = {
  [SIDE_CONDITION.REFLECT]: ['reflectUp', 'reflectUpDouble'],
  [SIDE_CONDITION.LIGHT_SCREEN]: ['lightScreenUp', 'lightScreenUpDouble'],
  [SIDE_CONDITION.MIST]: ['mistUp', 'mistUp'],
  [SIDE_CONDITION.SAFEGUARD]: ['safeguardUp', 'safeguardUp'],
  [SIDE_CONDITION.SPIKES]: ['spikesUp', 'spikesUp'],
  ...Object.fromEntries(Object.entries({
    TAILWIND: 'tailwindUp', LUCKY_CHANT: 'luckyChantUp', AURORA_VEIL: 'auroraVeilUp', STEALTH_ROCK: 'stealthRockUp',
    TOXIC_SPIKES: 'toxicSpikesUp', STICKY_WEB: 'stickyWebUp', WIDE_GUARD: 'wideGuardUp', QUICK_GUARD: 'quickGuardUp',
    CRAFTY_SHIELD: 'craftyShieldUp', MAT_BLOCK: 'matBlockUp', RAINBOW: 'rainbowUp', SEA_OF_FIRE: 'seaOfFireUp', SWAMP: 'swampUp',
  }).map(([k, text]) => [SIDE_CONDITION[k], [text, text]])),
};

/** Side condition → message when it ends (`{team}`); REFLECT and the like share "wore off" (SIDE_NAME). */
const SIDE_ENDED = {
  [SIDE_CONDITION.SAFEGUARD]: 'safeguardEnded',
  [SIDE_CONDITION.TAILWIND]: 'tailwindEnded',
  [SIDE_CONDITION.LUCKY_CHANT]: 'luckyChantEnded',
  [SIDE_CONDITION.STEALTH_ROCK]: 'stealthRockGone',
  [SIDE_CONDITION.TOXIC_SPIKES]: 'toxicSpikesGone',
  [SIDE_CONDITION.STICKY_WEB]: 'stickyWebGone',
  [SIDE_CONDITION.RAINBOW]: 'rainbowEnded',
  [SIDE_CONDITION.SEA_OF_FIRE]: 'seaOfFireEnded',
  [SIDE_CONDITION.SWAMP]: 'swampEnded',
};

/** Display names in "wore off" text. */
const SIDE_NAME = {
  [SIDE_CONDITION.REFLECT]: 'REFLECT', [SIDE_CONDITION.LIGHT_SCREEN]: 'LIGHT SCREEN', [SIDE_CONDITION.MIST]: 'MIST',
  [SIDE_CONDITION.AURORA_VEIL]: 'AURORA VEIL',
};

/** Bind text by move id (Wrap, Bind, Fire Spin, Clamp, Whirlpool, Sand Tomb). */
const BIND_TEXT = { 35: 'wrapped', 20: 'squeezed', 83: 'vortex', 128: 'clamped', 250: 'vortex', 328: 'sandTombed',
  463: 'magmaStormed', 611: 'infested', 779: 'snapTrapped', 819: 'thunderCaged' };

/**
 * The battle's implementation of data/'s ctx port. Attrs see battlers as BattlerViews and
 * change state only through these methods; each change emits its event and text.
 *
 * @implements {import('@spriteworld/data').BattleContextPort}
 */
export default class BattleContext {
  /** @param {import('../Battle.js').default} battle */
  constructor(battle) {
    this.battle = battle;
    this.generation = battle.generation;
    /** The generation with its battle features: data's attrs use `ctx.rules ?? ctx.generation` for lookups. */
    this.rules = battle.rules;
    const rng = battle.rng;
    /** What carries over between moves and turns (Retaliate, Fusion Flare, Echoed Voice, Round, Copycat, pledges). */
    this.memory = {};
    this.rng = {
      int: (n, label = 'misc') => rng.int(n, label),
      chance: (num, den = 100, label = 'misc') => rng.chance(num, den, label),
    };
  }

  /** The weather in effect: none while Cloud Nine / Air Lock is on the field. */
  get weather() {
    return weatherSuppressed(this.battle) ? null : this.battle.field.weather;
  }

  /** Raw field weather and its turns (null = permanent), even while suppressed. */
  get fieldWeather() {
    return { weather: this.battle.field.weather, turns: this.battle.field.weatherTurns ?? null };
  }

  /** Battle background (BATTLE_TERRAIN key); BUILDING when the config gives none. */
  get terrain() {
    return this.battle.field.terrain ?? BATTLE_TERRAIN.BUILDING;
  }

  /** A battler on the field is making an Uproar: no one can fall asleep. */
  get uproar() {
    return this.battle.field.activeBattlers().some(b => !b.isFainted() && b.hasTag(VOLATILE.UPROAR));
  }

  /** Last damage any move dealt (Gen 1 Counter). */
  get lastMoveDamage() {
    return this.battle.lastMoveDamage;
  }

  get turnNumber() {
    return this.battle.turn;
  }

  /** The terrain up (a TERRAINS key), or null. */
  get fieldTerrain() {
    return TERRAINS.find(t => this.battle.field.conditions[t]) ?? null;
  }

  /** Active battlers with HP, in field order. */
  activeBattlers() { return this.battle.field.activeBattlers().map(viewOf); }

  isGrounded(v) { return Mechanics.isGrounded(v, { gravity: !!this.fieldCondition(FIELD_CONDITION.GRAVITY) }); }

  /** Misty Terrain keeps statuses, and Electric Terrain sleep, off whatever stands on the ground. */
  terrainGuards(v, status) {
    const terrain = this.fieldTerrain;
    const guards = terrain === FIELD_CONDITION.MISTY_TERRAIN || (terrain === FIELD_CONDITION.ELECTRIC_TERRAIN && status === STATUS.SLEEP);
    return guards && this.isGrounded(v) && !v.hasTag(VOLATILE.SEMI_INVULNERABLE);
  }

  /** Speed as turn order reads it (Electro Ball, Gyro Ball). */
  speedOf(v) { return v.battler.effectiveSpeed({ weather: this.weather }); }

  // ─── Views ────────────────────────────────────────────────────────────────

  view(battler) { return viewOf(battler); }

  battler(index) {
    const b = this.battle.field.battler(index);
    return b ? viewOf(b) : undefined;
  }

  allies(v) { return this.battle.field.alliesOf(v.battler).filter(b => !b.isFainted()).map(viewOf); }

  opponents(v) { return this.battle.field.opponentsOf(v.battler).filter(b => !b.isFainted()).map(viewOf); }

  /** Triples: whether two battlers are adjacent (data's `adjacentTo` reads it). */
  isAdjacent(a, b) { return this.battle.field.isAdjacent(a.battler, b.battler); }

  // ─── HP ───────────────────────────────────────────────────────────────────

  /**
   * @param {import('../field/BattlerView.js').default} v
   * @param {number} amount
   * A boss (boss segments) takes at most the damage that reaches its next shield (see
   * field/bossSegments.js); the shields it loses emit `boss:segment-break`, and a wild boss gets its
   * stat boosts in a BossBoostPhase after the action.
   * @param {{cause?:string, source?:object, silent?:boolean}} [opts]
   */
  damage(v, amount, opts = {}) {
    const b = v.battler;
    if (b.isFainted()) return 0;
    const cause = opts.cause ?? 'move';
    if (b.hasAbility('MAGIC_GUARD') && !opts.cost && MAGIC_GUARD_CAUSES.has(cause)) return 0;
    const lost = b.takeDamage(b.boss ? clampBossDamage(b, amount, cause, this.battle.rules) : amount);
    if (opts.cause === 'recoil' && !opts.silent) this.message('recoil', { pokemon: v });
    this.battle.emit('damage', {
      battlerIndex: b.battlerIndex, amount: lost, hp: b.hp, maxHp: b.maxHp,
      cause, source: opts.source?.index ?? null,
    });
    if (b.boss) this.bossSegmentsLost(b);
    if (b.isFainted()) {
      b.battleData.faint = faintRecord(this.battle, b, cause, opts.source?.battler);
      this.queueFaint(b);
    }
    return lost;
  }

  /** Break the shields a boss's HP fell past; queue a wild boss's boosts (one phase per boss). */
  bossSegmentsLost(b) {
    const broken = breakBossSegments(this.battle, b);
    if (!broken.length || !b.side?.wild || b.isFainted()) return;
    const queued = this.battle.queue.find(p => p instanceof BossBoostPhase && p.battler === b);
    if (queued) queued.broken.push(...broken);
    else this.battle.queue.add(new BossBoostPhase(b, broken));
  }

  heal(v, amount, opts = {}) {
    const b = v.battler;
    if (b.hasTag(VOLATILE.HEAL_BLOCK)) return 0;
    const gained = b.restoreHp(amount);
    this.battle.emit('heal', {
      battlerIndex: b.battlerIndex, amount: gained, hp: b.hp, maxHp: b.maxHp,
      cause: opts.cause ?? 'move', source: opts.source?.index ?? null,
    });
    if (!opts.silent) {
      if (opts.cause === 'drain') this.message('energyDrained', { pokemon: opts.source ?? v });
      else if (opts.cause === 'move') this.message('regainedHealth', { pokemon: v });
    }
    return gained;
  }

  /** Queue a FaintPhase once per battler. */
  queueFaint(b) {
    if (!this.battle.queue.find(p => p instanceof FaintPhase && p.battler === b)) this.battle.queue.add(new FaintPhase(b));
  }

  // ─── Status ───────────────────────────────────────────────────────────────

  trySetStatus(v, status, opts = {}) {
    const b = v.battler;
    const info = STATUS_INFO[status];
    const fail = (key, params) => {
      if (opts.announceFailure) this.message(key, params);
      return false;
    };
    if (!info || b.isFainted()) return false;
    // pokeemerald SetMoveEffect: ability immunities come before the "already statused" check.
    if (this.abilityBlocks('preStatus', b, { status, ...this.effectParams(opts) })) return false;
    if (b.status) {
      const same = b.status === status || (info[2] === 'POISON' || info[2] === 'TOXIC') && (b.status === STATUS.POISON || b.status === STATUS.TOXIC);
      if (same && status === STATUS.FROZEN && this.battle.features.legendsStatus) return fail('alreadyFrostbitten', { pokemon: v });
      return same && STATUS_INFO[b.status][1] ? fail(STATUS_INFO[b.status][1], { pokemon: v }) : fail('butItFailed');
    }
    if (status === STATUS.SLEEP && this.uproar) return fail('cantSleepUproar', { pokemon: v });
    if (this.terrainGuards(v, status)) return fail('protectedByTerrain', { pokemon: v, terrain: this.fieldTerrain.replace('_', ' ') });
    if (!opts.byAbility && this.safeguarded(b, opts.source)) {
      return opts.announceFailure ? fail('protectedBySafeguard', { pokemon: v }) : false;
    }
    if (!opts.ignoreImmunity && Mechanics.isStatusImmuneByType(info[2], b.types, this.rules, { moveType: opts.fromSecondary ? opts.moveType : undefined })) {
      return fail('doesntAffect', { target: v });
    }
    // Static and the like: the popup only once the status is sure to land.
    if (opts.showAbility) this.showAbility(opts.source, opts.sourceAbility);
    b.status = status;
    b.statusTurns = status === STATUS.SLEEP ? (opts.turns ?? 2) : 0;
    if (status === STATUS.TOXIC) b.summon.toxicCounter = 0;
    this.battle.emit('status:set', { battlerIndex: b.battlerIndex, status, source: opts.source?.index ?? null });
    if (opts.silent) {
      // no text
    } else if (opts.byAbility && opts.source) {
      this.message(STATUS_BY_ABILITY[status], { pokemon: opts.source, ability: opts.sourceAbility, target: v });
    } else {
      this.message(info[0], { pokemon: v });
    }
    // Synchronize runs at move end (pokeemerald HITMARKER_SYNCHRONISE_EFFECT); its own status isn't passed back.
    if (opts.source && opts.source.index !== b.battlerIndex && opts.sourceAbility !== 'SYNCHRONIZE') {
      b.summon.synchronize = { status, sourceIndex: opts.source.index };
    }
    return true;
  }

  /** @param {{silent?:boolean, reason?:'wake'|'thaw'}} [opts] */
  cureStatus(v, opts = {}) {
    const b = v.battler;
    if (!b.status) return false;
    const was = b.status;
    b.status = null;
    b.statusTurns = 0;
    b.summon.toxicCounter = 0;
    this.battle.emit('status:cure', { battlerIndex: b.battlerIndex, status: was });
    if (!opts.silent) {
      if (was === STATUS.SLEEP) this.message('wokeUp', { pokemon: v });
      else if (was === STATUS.FROZEN) this.message('defrosted', { pokemon: v });
    }
    return true;
  }

  // ─── Stat stages ──────────────────────────────────────────────────────────

  changeStatStages(v, changes, opts = {}) {
    const b = v.battler;
    const applied = {};
    let mistShown = false;
    const dropParams = { ...this.effectParams(opts), certain: !!opts.self || !!opts.certain, messageShown: false };
    for (let [stat, delta] of Object.entries(changes)) {
      // Gen 1: one Special stat, stored in spAttack.
      if (this.generation === 1 && (stat === 'spDefense' || stat === 'special')) stat = 'spAttack';
      if (stat in applied) continue;
      // Simple doubles, Contrary inverts (data abilityStatDelta reads abilityGen), before Mist and the
      // drop-blocking abilities look at it (pokeemerald-expansion ChangeStatBuffs).
      delta = Mechanics.abilityStatDelta(delta, abilityKeysArray(b), this.rules);
      if (delta < 0 && !opts.self && !opts.ignoreMist && this.misted(b, opts.source)) {
        applied[stat] = 0;
        if (!opts.fromSecondary && !mistShown) this.message('protectedByMist', { pokemon: v });
        mistShown = true;
        continue;
      }
      const byOther = delta < 0 && !opts.self && opts.source && opts.source.index !== b.battlerIndex;
      if (byOther && this.abilityBlocks('preStatDrop', b, Object.assign(dropParams, { stat }))) {
        applied[stat] = 0;
        continue;
      }
      const { stage, changed } = Mechanics.changeStage(b.stages[stat] ?? 0, delta);
      applied[stat] = changed;
      const params = { pokemon: v, stat: statName(stat, this.generation) };
      if (changed === 0) {
        if (!opts.fromSecondary && !opts.silent) this.message(delta > 0 ? 'statWontRise' : 'statWontFall', params);
        continue;
      }
      b.stages[stat] = stage;
      if (changed > 0) b.turn.statsRaised = true;
      else b.turn.statsLowered = true;
      this.restackBadgeBoosts(b, stat, changed, opts);
      this.battle.emit('stat:change', { battlerIndex: b.battlerIndex, stat, delta: changed, stage });
      const big = Math.abs(changed) >= 2;
      if (!opts.silent) this.message(changed > 0 ? (big ? 'statSharplyRose' : 'statRose') : (big ? 'statHarshlyFell' : 'statFell'), params);
    }
    if (this.generation === 1 && 'spAttack' in applied) applied.spDefense = applied.spAttack;
    // Defiant: another battler lowered something.
    if (opts.source && opts.source.index !== b.battlerIndex && !opts.self && Object.values(applied).some(n => n < 0)) {
      this.abilityBlocks('afterStatDrop', b, { source: opts.source, stats: applied });
    }
    return applied;
  }

  /**
   * The Gen 1 badge stacking bug (pokered effects.asm, faithfulBugsGen1): the player's Pokémon raising its
   * own stat with its move, or a foe's move lowering one, boosts every badge stat again (data
   * restackBadgeBoosts).
   */
  restackBadgeBoosts(b, stat, changed, opts) {
    if (!b.badgeBoostBase || b.side?.index !== 0 || !this.battle.features.faithfulBugsGen1) return;
    const src = opts.source?.index;
    const ownRaise = changed > 0 && (opts.self || src === b.battlerIndex);
    const foeDrop = changed < 0 && !opts.self && src !== undefined && src !== null && sideOfIndex(src) !== b.side.index;
    if (!ownRaise && !foeDrop) return;
    b.summon.badgeBoost = Mechanics.restackBadgeBoosts(b.badgeBoost, b.badgeBoostBase, stat);
  }

  resetStatStages(v) {
    const b = v.battler;
    for (const k of Object.keys(b.stages)) b.stages[k] = 0;
    this.battle.emit('stat:reset', { battlerIndex: b.battlerIndex });
  }

  // ─── Tags ─────────────────────────────────────────────────────────────────

  addTag(v, tag, state = {}, opts = {}) {
    const b = v.battler;
    if (b.isFainted()) return false;
    const byOther = opts.source && opts.source.index !== b.battlerIndex;
    if (byOther && this.abilityBlocks('preTag', b, { tag, ...this.effectParams(opts) })) return false;
    if (b.hasTag(tag)) {
      if (opts.announceFailure && tag === VOLATILE.CONFUSED) this.message('alreadyConfused', { pokemon: v });
      return false;
    }
    if (SAFEGUARD_TAGS.has(tag) && !opts.byAbility && this.safeguarded(b, opts.source)) {
      if (opts.announceFailure) this.message('protectedBySafeguard', { pokemon: v });
      return false;
    }
    if (tag === VOLATILE.CONFUSED && this.fieldTerrain === FIELD_CONDITION.MISTY_TERRAIN && this.isGrounded(v)) {
      if (opts.announceFailure) this.message('protectedByTerrain', { pokemon: v, terrain: 'MISTY TERRAIN' });
      return false;
    }
    // Follow Me is one per side (pokeemerald gSideTimers.followmeTarget): the newest replaces an ally's.
    if (tag === VOLATILE.FOLLOW_ME) {
      for (const ally of this.battle.field.alliesOf(b)) this.removeTag(viewOf(ally), tag, { silent: true });
    }
    b.summon.tags[tag] = { ...state };
    this.battle.emit('volatile:add', { battlerIndex: b.battlerIndex, tag, source: opts.source?.index ?? null,
      ...(tag === VOLATILE.CHARGING && state.moveId != null ? { moveId: state.moveId } : {}) });
    if (opts.silent) return true;
    if (tag === VOLATILE.BOUND) {
      const key = BIND_TEXT[state.moveId ?? opts.moveId] ?? 'wrapped';
      this.message(key, { pokemon: v, source: opts.source ?? v });
    } else if (TAG_ADDED[tag]) {
      this.message(TAG_ADDED[tag], { pokemon: v, source: opts.source ?? v, team: teamName(b.side) });
    }
    return true;
  }

  removeTag(v, tag, opts = {}) {
    const b = v.battler;
    if (!b.hasTag(tag)) return false;
    const state = b.summon.tags[tag];
    delete b.summon.tags[tag];
    this.battle.emit('volatile:remove', { battlerIndex: b.battlerIndex, tag });
    if (!opts.silent) {
      if (TAG_ENDED[tag]) this.message(TAG_ENDED[tag], { pokemon: v });
      else if (tag === VOLATILE.BOUND) this.message('freedFromTrap', { pokemon: v, move: trapMoveName(state, this.generation) });
    }
    return true;
  }

  updateTag(v, tag, state) {
    const b = v.battler;
    if (state === null) delete b.summon.tags[tag];
    else b.summon.tags[tag] = state;
  }

  // ─── Field ────────────────────────────────────────────────────────────────

  setWeather(weather, opts = {}) {
    const field = this.battle.field;
    // A primal weather (Gen 6) gives way only to another primal weather (pokeemerald-expansion TryChangeBattleWeather).
    if (Mechanics.weatherChangeBlocked(field.weather, weather)) return false;
    // Ability weather (replaceTemporary) replaces the same weather when a move set it.
    const sameTemporary = field.weather === weather && opts.replaceTemporary && field.weatherTurns != null;
    if (field.weather === weather && !sameTemporary) return false;
    field.weather = weather;
    field.weatherTurns = opts.turns ?? null;
    this.battle.emit('weather:set', { weather, turns: field.weatherTurns, source: opts.source?.index ?? null });
    const text = WEATHER_TEXT[weather];
    if (text && !opts.silent) this.message(text[0]);
    return true;
  }

  /** BattleSide for 'player' / 'enemy' (or a side index). */
  sideOf(side) {
    const i = typeof side === 'number' ? side : (side === 'player' ? 0 : 1);
    return this.battle.field.sides[i];
  }

  /**
   * Start a side condition. `{layers: 1, maxLayers}` stacks (Spikes); anything else fails when
   * the condition is already up.
   * @param {'player'|'enemy'|number} side
   * @param {string} condition - SIDE_CONDITION key
   * @param {{turns?:number, layers?:number, maxLayers?:number}} [state]
   * @param {{source?:object, silent?:boolean}} [opts]
   */
  addSideCondition(side, condition, state = {}, opts = {}) {
    const s = this.sideOf(side);
    const cur = s.conditions[condition];
    const { maxLayers, ...rest } = state;
    if (cur) {
      if (!state.layers || (cur.layers ?? 1) >= (maxLayers ?? 1)) return false;
      cur.layers = (cur.layers ?? 1) + 1;
    } else {
      s.conditions[condition] = { ...rest, sourceIndex: opts.source?.index ?? null };
    }
    const now = s.conditions[condition];
    this.battle.emit('side:add', { side: s.index, condition, turns: now.turns ?? null, layers: now.layers ?? null, source: opts.source?.index ?? null });
    if (!opts.silent && SIDE_START[condition]) {
      const double = s.activeBattlers().length > 1;
      this.message(SIDE_START[condition][double ? 1 : 0], { team: teamName(s) });
    }
    return true;
  }

  /**
   * End a side condition; false when it was not up.
   * @param {{silent?:boolean}} [opts]
   */
  removeSideCondition(side, condition, opts = {}) {
    const s = this.sideOf(side);
    if (!s.conditions[condition]) return false;
    delete s.conditions[condition];
    this.battle.emit('side:end', { side: s.index, condition });
    if (!opts.silent) {
      if (SIDE_ENDED[condition]) this.message(SIDE_ENDED[condition], { team: teamName(s) });
      else if (SIDE_NAME[condition]) this.message('sideWoreOff', { team: teamName(s), condition: SIDE_NAME[condition] });
    }
    return true;
  }

  // ─── Slot effects (Future Sight, Wish, Healing Wish) ──────────────────────────────────────

  /**
   * Start an effect on a field position (pokeemerald gWishFutureKnock); false when one is
   * already pending there. Stores `sourceIndex` and `sourceName` (Wish names its user).
   * @param {number} index - battlerIndex
   * @param {string} effect - SIDE_CONDITION.FUTURE_SIGHT | WISH | HEALING_WISH
   * @param {object} [state] - `{turns}` and effect data
   * @param {{source?:object}} [opts]
   */
  addSlotEffect(index, effect, state = {}, opts = {}) {
    const slot = (this.battle.field.slotEffects[index] ??= {});
    if (slot[effect]) return false;
    const source = opts.source ? this.battle.field.battler(opts.source.index) : null;
    slot[effect] = { ...state, sourceIndex: source?.battlerIndex ?? null, sourceName: source ? this.battle.nameOf(source) : null };
    this.battle.emit('slot:add', { battlerIndex: index, effect, turns: state.turns ?? null, source: source?.battlerIndex ?? null });
    return true;
  }

  /** @returns {object|undefined} the effect's state on a field position */
  slotEffect(index, effect) {
    return this.battle.field.slotEffects[index]?.[effect];
  }

  /** End a slot effect (it ran out); false when none was there. */
  removeSlotEffect(index, effect) {
    const slot = this.battle.field.slotEffects[index];
    if (!slot?.[effect]) return false;
    delete slot[effect];
    this.battle.emit('slot:remove', { battlerIndex: index, effect });
    return true;
  }

  safeguarded(b, source) {
    return !!b.side.conditions[SIDE_CONDITION.SAFEGUARD] && !!source && source.battler?.side !== b.side
      && !source.battler?.hasAbility('INFILTRATOR');
  }

  /** Mist (Gen 2+ side condition, Gen 1 volatile) blocks a foe's stat drops. */
  misted(b, source) {
    if (!source || source.battler?.side === b.side || source.battler?.hasAbility('INFILTRATOR')) return false;
    return !!b.side.conditions[SIDE_CONDITION.MIST] || b.hasTag(VOLATILE.MIST_GEN1);
  }

  /** A side condition's state (`{turns, layers}`), or null. */
  sideCondition(side, condition) {
    return this.sideOf(side).conditions[condition] ?? null;
  }

  /** Court Change: trade these conditions between the two sides, turns and layers with them. */
  swapSideConditions(list) {
    const [a, b] = this.battle.field.sides;
    for (const condition of list) {
      const [mine, theirs] = [a.conditions[condition], b.conditions[condition]];
      for (const [side, state] of [[a, theirs], [b, mine]]) {
        if (side.conditions[condition]) this.battle.emit('side:end', { side: side.index, condition });
        delete side.conditions[condition];
        if (!state) continue;
        side.conditions[condition] = state;
        this.battle.emit('side:add', { side: side.index, condition, turns: state.turns ?? null, layers: state.layers ?? null, source: null });
      }
    }
  }

  // ─── Field conditions (rooms, Gravity, terrains) ──────────────────────────

  /** A field condition's state, or null. */
  fieldCondition(condition) {
    return this.battle.field.conditions[condition] ?? null;
  }

  /**
   * Start a field condition; false when it is already up. A terrain replaces the one before it.
   * Emits `field:add`.
   * @param {string} condition - FIELD_CONDITION key
   * @param {{turns?: number}} [state]
   * @param {{source?: object, silent?: boolean}} [opts]
   */
  addFieldCondition(condition, state = {}, opts = {}) {
    const { conditions } = this.battle.field;
    if (conditions[condition]) return false;
    if (TERRAINS.includes(condition)) for (const t of TERRAINS) this.removeFieldCondition(t, { silent: true });
    conditions[condition] = { ...state };
    this.battle.emit('field:add', { condition, turns: state.turns ?? null, source: opts.source?.index ?? null });
    const text = FIELD_TEXT[condition]?.[0];
    if (text && !opts.silent) this.message(text, { pokemon: opts.source });
    return true;
  }

  /** End a field condition; false when it was not up. Emits `field:end`. */
  removeFieldCondition(condition, opts = {}) {
    const { conditions } = this.battle.field;
    if (!conditions[condition]) return false;
    delete conditions[condition];
    this.battle.emit('field:end', { condition });
    const text = FIELD_TEXT[condition]?.[1];
    if (text && !opts.silent) this.message(text);
    return true;
  }

  // ─── Turn order (After You, Quash, Round, Instruct, Ally Switch) ──────────

  /** The move a battler has still to use this turn (a MoveDef), or null. */
  queuedMove(v) { return queuedMove(this.battle, v.battler); }

  /** The battler's queued move comes next; false when it has none left. */
  moveNext(v) { return reorderMove(this.battle, v.battler); }

  /** The battler's queued move comes after every other. */
  moveLast(v) { return reorderMove(this.battle, v.battler, true); }

  /** Round: an ally about to use the same move goes next. */
  moveUp(v, moveId) { return moveUpRound(this.battle, v.battler, moveId); }

  /** The foe the running move is aimed at, before its targets are worked out (Me First, Sucker Punch). */
  commandTarget(v) { return commandTarget(this.battle, v.battler); }

  /** Instruct: the battler repeats its last move at once. */
  instruct(v) { return instruct(this.battle, v.battler); }

  swapWithAlly(v) { return swapWithAlly(this.battle, v.battler); }

  // ─── Switching and fleeing (Roar, Teleport, Baton Pass) ───────────────────

  /** 'wild' or 'trainer'. */
  get battleType() {
    return this.battle.type;
  }

  /** Teleport and Roar / Whirlwind can end the battle: a wild battle that isn't a boss battle. */
  get canFlee() {
    return this.battle.canFlee();
  }

  /** The battler's side has a benched Pokémon that can battle. */
  hasReplacement(v) {
    const b = v.battler;
    return b.side.benchable(b.isActive() ? b.side.slots.indexOf(b.partyIndex) : null).length > 0;
  }

  /**
   * Roar / Whirlwind: drag a random benched Pokémon in (rng label `forceSwitch`), with
   * "X was dragged out!" and then entry hazards (pokeemerald BattleScript_SuccessForceOut).
   * @returns {import('../field/BattlerView.js').default|null} the newcomer
   */
  forceSwitch(v) {
    const out = v.battler;
    const side = out.side;
    if (!out.isActive()) return null;
    // Several trainers on the side: the one dragged in is from the same trainer's party.
    const options = side.benchable(side.slots.indexOf(out.partyIndex));
    if (options.length === 0) return null;
    const pick = options[this.battle.rng.int(options.length, 'forceSwitch')];
    const slot = side.slots.indexOf(out.partyIndex);
    switchOutAbility(this.battle, out);
    this.battle.emit('switch:out', { battlerIndex: out.battlerIndex, side: side.index, partyIndex: out.partyIndex, forced: true });
    const b = this.battle.field.place(side, slot, pick.partyIndex);
    b.battleData.participated = true;
    this.battle.emit('switch:in', { ...b.view(), slot });
    this.message('draggedOut', { pokemon: viewOf(b) });
    this.battle.entryHazards(b);
    switchInAbility(this.battle, b);
    switchInItem(this.battle, b);
    return viewOf(b);
  }

  /**
   * Roar / Whirlwind / Teleport in a wild battle: `v` leaves and the battle ends, as a run
   * (`run`) when it is the player's Pokémon, `fled` when it is the wild one.
   */
  endBattle(v) {
    this.battle.end(v.battler.side.isPlayer ? 'run' : 'fled');
  }

  /** Baton Pass: the switch happens right after the move (BatonPassPhase). */
  batonPass(v) {
    this.battle.queue.addFirst(new BatonPassPhase(v.battler));
  }

  /**
   * U-turn, Volt Switch, Parting Shot, Teleport …: the user goes back once the move is over, and its
   * trainer picks who comes in. False without a replacement.
   */
  pivot(v) {
    if (v.fainted || !this.hasReplacement(v)) return false;
    this.battle.queue.addFirst(new BatonPassPhase(v.battler, { batonPass: false }));
    return true;
  }

  /** Shed Tail: the user goes back and its replacement comes in behind the substitute it left. */
  shedTail(v) {
    if (v.fainted || !this.hasReplacement(v)) return false;
    this.battle.queue.addFirst(new BatonPassPhase(v.battler, { batonPass: false, shedTail: true }));
    return true;
  }

  /** Revival Blessing: the user's trainer picks a fainted party member to bring back. False without one. */
  revivalBlessing(v) {
    if (!ReviveChoicePhase.candidates(v.battler).length) return false;
    this.battle.queue.addFirst(new ReviveChoicePhase(v.battler));
    return true;
  }

  /** How many Pokémon have fainted on a battler's side this battle (Last Respects). */
  faintCount(v) { return this.memory[`faints:${v.side}`] ?? 0; }

  /** Sky Drop: the battler held in the air comes down. */
  releaseSkyDrop(v) {
    if (!v?.hasTag(VOLATILE.SKY_DROPPED)) return;
    this.removeTag(v, VOLATILE.SKY_DROPPED, { silent: true });
    this.removeTag(v, VOLATILE.SEMI_INVULNERABLE, { silent: true });
  }

  /** The battler's whole party in order, itself included (Beat Up). */
  partyMembers(v) {
    return v.battler.side.party.map(viewOf);
  }

  /** A critical-hit roll for `move` (label `crit`; Beat Up rolls one per strike). */
  rollCrit(uv, tv, move) {
    return rollCritFor(this.battle, uv.battler, tv.battler, move);
  }

  /** The Gen 1/2 random damage factor, 217–255 (label `damageRoll`). */
  damageRoll() {
    return rollDamageFor(this.battle);
  }

  // ─── Battler changes ──────────────────────────────────────────────────────

  /**
   * Conversion / Camouflage: replace a battler's types until it leaves the field. A Terastallized battler keeps
   * its types: nothing happens and it returns false (Showdown setType), else true.
   */
  setTypes(v, types, opts = {}) {
    const b = v.battler;
    if (b.teraType) return false;
    b.types = [...types];
    this.battle.emit('types:change', { battlerIndex: b.battlerIndex, types: [...b.types] });
    if (!opts.silent) this.message('transformedType', { pokemon: v, type: types.join('/') });
    return true;
  }

  /**
   * Terastallize a battler into `type` (a data type key, or 'STELLAR'). It keeps the Tera type for the rest of
   * the battle; Stellar keeps its types. Emits `tera:activate`, then the message.
   */
  terastallize(v, type) {
    const b = v.battler;
    b.teraType = type;
    b.summon.preTeraTypes = [...b.types];
    if (type !== 'STELLAR') b.types = [type];
    this.battle.emit('tera:activate', { battlerIndex: b.battlerIndex, teraType: type, types: [...b.types] });
    this.message('terastallized', { pokemon: v, type });
  }

  /** Belly Drum / Psych Up: set stages directly (no per-stat text). */
  setStatStages(v, stages) {
    const b = v.battler;
    for (let [stat, value] of Object.entries(stages)) {
      if (this.generation === 1 && (stat === 'spDefense' || stat === 'special')) stat = 'spAttack';
      if (!(stat in b.stages)) continue;
      b.stages[stat] = value;
    }
    this.battle.emit('stat:set', { battlerIndex: b.battlerIndex, stages: { ...b.stages } });
  }

  /**
   * Why the battler can't select the move in a slot, or null (Sleep Talk). PP is reported only
   * when nothing else applies.
   */
  moveRestriction(v, slotIndex) {
    const why = moveRestriction(this.battle, v.battler, slotIndex, { ignorePp: true });
    if (why) return why;
    return v.battler.moves[slotIndex]?.pp > 0 ? null : 'pp';
  }

  /** Move ids of the battler's other party members, fainted ones included (Assist). */
  partyMoveIds(v) {
    const b = v.battler;
    return b.side.party.filter(m => m !== b).flatMap(m => m.moves.map(s => s.id));
  }

  /**
   * Mimic / Sketch: put a move in a slot. Battle-only (Mimic) unless `permanent` (Sketch, which
   * also writes the move the battler goes back to).
   */
  setMoveSlot(v, slotIndex, moveId, opts = {}) {
    const b = v.battler;
    const slot = new MoveSlot({ id: moveId }, this.rules);
    if (opts.permanent) {
      if (b.summon.saved?.moves) b.summon.saved.moves[slotIndex] = slot;
    } else {
      b.saveForSummon('moves');
      slot.pp = opts.pp;
      slot.maxPp = opts.maxPp ?? opts.pp;
    }
    b.moves[slotIndex] = slot;
    this.battle.emit('move:slot', { battlerIndex: b.battlerIndex, moveIndex: slotIndex, moveId, pp: slot.pp, maxPp: slot.maxPp, permanent: !!opts.permanent });
  }

  /** Transform: become a copy of the target until leaving the field (see the port typedef). */
  transform(v, tv, opts = {}) {
    const b = v.battler;
    const t = tv.battler;
    for (const key of ['species', 'stats', 'ivs', 'ability', 'passive', 'moves']) b.saveForSummon(key);
    b.species = t.species;
    b.summon.form = t.summon.form;
    b.stats = { ...t.stats, hp: b.stats.hp };
    b.ivs = { ...t.ivs };
    b.ability = t.ability; // null for both without the abilities battle feature
    b.passive = t.passive; // PokeRogue: Transform copies the passive too
    b.types = [...t.types];
    Object.assign(b.summon.stages, t.summon.stages);
    b.moves = opts.moves.map(m => {
      const slot = new MoveSlot({ id: m.id }, this.rules);
      slot.pp = m.pp;
      slot.maxPp = m.pp;
      return slot;
    });
    this.removeTag(v, VOLATILE.DISABLED, { silent: true });
    b.summon.tags[VOLATILE.TRANSFORMED] = { targetIndex: t.battlerIndex };
    this.battle.emit('transform', {
      battlerIndex: b.battlerIndex, target: t.battlerIndex, species: b.species.id, ...(b.forme ? { forme: b.forme } : {}), types: [...b.types],
      stages: { ...b.stages }, moves: b.moves.map(m => ({ id: m.id, pp: m.pp, maxPp: m.maxPp })),
    });
  }

  /** Role Play / Skill Swap: change a battler's ability until it leaves the field. */
  setAbility(v, ability) {
    const b = v.battler;
    b.saveForSummon('ability');
    b.ability = ability;
    this.battle.emit('ability:change', { battlerIndex: b.battlerIndex, ability });
  }

  /** Replace stats until it leaves the field (Power Trick, Guard Split, Speed Swap). */
  setStats(v, stats) {
    const b = v.battler;
    b.saveForSummon('stats');
    b.stats = { ...b.stats, ...stats };
    this.battle.emit('stats:set', { battlerIndex: b.battlerIndex, stats: { ...stats } });
  }

  // ─── Abilities ────────────────────────────────────────────────────────────

  /** The ability popup (PokeRogue's ability bar): `ability:show`. */
  showAbility(v, ability) {
    const b = v.battler;
    const shown = ability ?? b.ability;
    // A passive's popup says so (PokeRogue's passive ability bar); the event is unchanged otherwise.
    const passive = !!b.passive && shown === b.passive && shown !== b.ability;
    this.battle.emit('ability:show', { battlerIndex: b.battlerIndex, ability: shown, ...(passive ? { passive: true } : {}) });
  }

  /** Change a battler's form until it leaves the field (Castform): `form:change`. */
  changeForm(v, form) {
    const b = v.battler;
    b.summon.form = form;
    this.battle.emit('form:change', { battlerIndex: b.battlerIndex, form });
  }

  /** Shared preStatus / preTag / preStatDrop params from a ctx call's opts. */
  effectParams(opts) {
    return {
      source: opts.source ?? null,
      announce: !opts.fromSecondary || !!opts.certain || !!opts.announceFailure,
      secondary: !!opts.fromSecondary,
      byAbility: !!opts.byAbility,
      sourceAbility: opts.sourceAbility ?? null,
    };
  }

  /**
   * Run a blocking ability hook on a battler; true when its ability stopped the effect. Another
   * battler's Mold Breaker (its move, not its ability) skips the holder's ignorable abilities.
   */
  abilityBlocks(hook, b, params) {
    if (!b.ability && !b.passive) return false;
    const src = params.source;
    const moldBreaker = !!src && src.index !== b.battlerIndex && !params.byAbility && moldBreaking(src);
    return runAbility(this.battle, hook, b, { ...params, moldBreaker }).applied;
  }

  /**
   * Set a battler's held item (Thief, Knock Off, Trick, Recycle).
   * - permanent: the party Pokémon keeps the change after the battle
   * - knockedOff: gone for the rest of the battle only; marks the battler as knocked off
   * - recycled: Recycle gave back its used item (clears it)
   * @param {{permanent?: boolean, knockedOff?: boolean, recycled?: boolean}} [opts]
   */
  setItem(v, item, opts = {}) {
    const b = v.battler;
    const had = b.item;
    b.item = normalizeItemId(item) || null;
    this.unburden(b, had);
    // pokeemerald Trick / Thief reset the Choice Band lock.
    if (b.hasTag(VOLATILE.CHOICE_LOCKED)) this.removeTag(v, VOLATILE.CHOICE_LOCKED, { silent: true });
    if (opts.permanent) b.partyItem = b.item;
    if (opts.knockedOff) b.battleData.knockedOff = true;
    if (opts.recycled) b.battleData.usedItem = null;
    this.battle.emit('item:change', {
      battlerIndex: b.battlerIndex, item: b.item,
      reason: opts.knockedOff ? 'knockOff' : opts.recycled ? 'recycle' : 'move', permanent: !!opts.permanent,
    });
  }

  /**
   * A held item used up (berries, Berry Juice, White Herb …): gone from the battler and, after
   * the battle, from the party Pokémon; remembered for Recycle (pokeemerald usedHeldItems).
   * Emits `item:consume`.
   * `eaten: false`: thrown or burnt up, so a Berry doesn't count for Belch.
   */
  consumeItem(v, { eaten = true } = {}) {
    const b = v.battler;
    const item = b.item;
    if (!item) return;
    b.item = null;
    b.partyItem = null;
    b.battleData.usedItem = item;
    if (eaten && /_berry$/i.test(item)) b.battleData.ateBerry = true;
    this.battle.emit('item:consume', { battlerIndex: b.battlerIndex, item });
    this.unburden(b, item);
  }

  /** The battler eats this Berry now (Pluck, Bug Bite, Stuff Cheeks, Teatime, Fling). */
  eatBerry(v, item) { eatBerry(this, v, item); }

  /** Unburden (Gen 4): a holder that loses its item has its Speed doubled until it holds one again. */
  unburden(b, had) {
    if (!b.hasAbility('UNBURDEN')) return;
    if (had && !b.item) b.summon.tags[VOLATILE.UNBURDEN] = {};
    else if (b.item) delete b.summon.tags[VOLATILE.UNBURDEN];
  }

  /** Leppa Berry / Mysteryberry: give PP back to the move in a slot (capped at its max). */
  restorePp(v, slot, amount) {
    const b = v.battler;
    const m = b.moves[slot];
    if (!m) return 0;
    const gained = Math.max(0, Math.min(m.maxPp - m.pp, Math.floor(amount)));
    m.pp += gained;
    this.battle.emit('move:pp-change', { battlerIndex: b.battlerIndex, moveIndex: slot, pp: m.pp });
    return gained;
  }

  /** Amulet Coin: the prize money for this battle is doubled (pokeemerald moneyMultiplier). */
  doublePrize() {
    if (this.battle.prizeMultiplier === 2) return;
    this.battle.prizeMultiplier = 2;
    this.battle.emit('item:double-prize', { multiplier: 2 });
  }

  /** Heal Bell / Aromatherapy: cure the whole party of a side (benched members too). */
  cureTeam(side) {
    const s = this.sideOf(side);
    for (const b of s.party) {
      if (!b.status) continue;
      const was = b.status;
      b.status = null;
      b.statusTurns = 0;
      b.summon.toxicCounter = 0;
      this.battle.emit('status:cure', { battlerIndex: b.battlerIndex, partyIndex: b.partyIndex, side: s.index, status: was });
    }
  }

  /**
   * Spite: take PP from the move in a slot. When it runs out, the battler's multi-turn move ends
   * (pokeemerald CancelMultiTurnMoves).
   * @returns {number} PP removed
   */
  reducePp(v, slot, amount) {
    const b = v.battler;
    const m = b.moves[slot];
    if (!m) return 0;
    const lost = Math.max(0, Math.min(m.pp, Math.floor(amount)));
    m.pp -= lost;
    this.battle.emit('move:pp-change', { battlerIndex: b.battlerIndex, moveIndex: slot, pp: m.pp });
    if (m.pp === 0) for (const tag of MULTI_TURN_TAGS) this.removeTag(v, tag, { silent: true });
    return lost;
  }

  /** Pay Day: coins the player picks up after winning. */
  scatterCoins(amount) {
    this.battle.money += amount;
    this.battle.emit('coins', { amount, total: this.battle.money });
    this.message('coinsScattered');
  }

  // ─── Text ─────────────────────────────────────────────────────────────────

  /**
   * Emit a message. BattlerView params become display names ("Foe PIDGEY").
   * `custom` takes `text` with its own `{placeholders}`.
   */
  message(key, params = {}) {
    const named = {};
    for (const [k, val] of Object.entries(params)) {
      if (val?.battler) named[k] = this.battle.nameOf(val.battler);
      else if (k === 'move' && typeof val === 'number') named[k] = moveName(getMoveDef(val, this.rules));
      else if ((k === 'ability' || k === 'otherAbility') && typeof val === 'string') named[k] = abilityName(val);
      else if (k === 'stat' && isStatKey(val)) named[k] = statName(val, this.generation);
      else if (k === 'item' && typeof val === 'string') named[k] = itemName(val, this.generation);
      else named[k] = val;
    }
    if (key === 'custom') named.text = String(named.text ?? '').replace(/\{(\w+)\}/g, (m, k) => (named[k] !== undefined ? named[k] : m));
    this.battle.message(key, named);
  }
}

/** "Ally" / "Foe" (pokeemerald B_ATK_PREFIX for team-wide text). */
export const teamName = side => (side.isPlayer ? 'Ally' : 'Foe');

/** Display name of the move that bound a battler. */
export function trapMoveName(state, generation) {
  const def = state?.moveId ? getMoveDef(state.moveId, generation) : null;
  return def ? moveName(def) : 'the trap';
}
