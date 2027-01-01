import { MOVE_TARGET, MOVE_FLAG, VOLATILE, SIDE_CONDITION, FIELD_CONDITION, Mechanics, calcMoveDamage, rollDamageRandom, hasFlag } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';


/** Storm Throw, Frost Breath, Zippy Zap, Surging Strikes, Wicked Blow, Flower Trick. */
const ALWAYS_CRITS = new Set([480, 524, 729, 817, 818, 870]);

/**
 * Roll a critical hit for `user` hitting `target` (label 'crit'). The one place the
 * crit inputs are built, so every path (normal hits, Beat Up) sees the same abilities.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} user
 * @param {import('../field/Battler.js').default} target
 * @param {object} move - MoveDef
 * @param {number} [power] - effective power; defaults to the move's
 * @returns {boolean}
 */
export function rollCritFor(battle, user, target, move, power = move.power) {
  if (target.side.conditions[SIDE_CONDITION.LUCKY_CHANT]) return false;
  if ((ALWAYS_CRITS.has(move.id) || user.hasTag(VOLATILE.LASER_FOCUS))
    && !target.hasAbility('BATTLE_ARMOR') && !target.hasAbility('SHELL_ARMOR')) return true;
  return Mechanics.rollCrit({
    power,
    focusEnergy: user.hasTag(VOLATILE.FOCUS_ENERGY),
    extraStages: user.getTag(VOLATILE.DRAGON_CHEER)?.stages ?? 0,
    highCrit: move.critStage,
    holdEffect: user.holdEffect,
    species: user.species.species,
    baseSpeed: user.species.baseStats.speed,
    attackerAbility: user.abilityKeys,
    defenderAbility: target.abilityKeys,
  }, battle.rng.port('crit'), battle.rules);
}

/**
 * The random damage factor (label 'damageRoll'): a forced test value, else a fresh roll.
 * @param {import('../Battle.js').default} battle
 * @returns {number}
 */
export function rollDamageFor(battle) {
  return battle.rng.takeForced('damageRoll') ?? rollDamageRandom(battle.rng.port('damageRoll'), battle.generation);
}

/**
 * Build a data/ `DamageInput` for one hit and run the generation's damage formula.
 * Rolls (crit, random factor) come from the battle rng; tests force them with the
 * labels 'crit' and 'damageRoll'.
 *
 * `opts` carries the `power` trigger's output: `power` / `moveType` overrides, `dmgMultiplier`
 * (Gen 3 sDMG_MULTIPLIER; folded into power in other gens), `noRandom` (max roll) and `noCrit`.
 * `typeless` (Future Sight's stored damage) stops after the base damage, with no rolls taken.
 *
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} user
 * @param {import('../field/Battler.js').default} target
 * @param {object} move - MoveDef
 * `lastToMove` (Analytic): the user moves after every other battler this turn.
 * Terastallized users: their moves of their types under 60 power hit with 60, and the damage formula takes Tera
 * STAB (data mechanics/tera.js). `stellarBoost` (Stellar): whether the move gets the type's one-time boost; by
 * default whether the type hasn't had it yet (MovePhase passes it, so every hit of the move gets it).
 *
 * @param {{targetCount?: number, powerMultiplier?: number, power?: number, moveType?: string,
 *   dmgMultiplier?: number, rageMultiplier?: number, noRandom?: boolean, noCrit?: boolean, typeless?: boolean,
 *   lastToMove?: boolean, stellarBoost?: boolean}} [opts]
 * @returns {import('@spriteworld/data').DamageResult & {crit:boolean, roll:number}}
 */
export function computeDamage(battle, user, target, move, opts = {}) {
  const gen = battle.generation;
  const moveType = opts.moveType ?? move.type;
  const basePower = Mechanics.teraPowerFloor(opts.power ?? move.power ?? 0, user, {
    moveType, priority: move.priority, multiHit: !!move.multiHit, variablePower: !(move.power > 1) || move.power === 150,
  });
  let power = basePower * (opts.powerMultiplier ?? 1);
  let dmgMultiplier = opts.dmgMultiplier ?? 1;
  if (gen !== 3 && dmgMultiplier !== 1) {
    power *= dmgMultiplier;
    dmgMultiplier = 1;
  }

  const crit = !opts.noCrit && !opts.typeless && rollCritFor(battle, user, target, move, power);

  const roll = opts.noRandom || opts.typeless ? undefined : rollDamageFor(battle);

  // The doubles rules (spread and screen cuts) apply whenever a side can field more than one battler.
  const doubles = battle.field.slotCount > 1;
  const active = battle.field.activeBattlers();
  const defSide = target.side.conditions;
  const attacker = user.damageSide();
  attacker.charged = user.hasTag(VOLATILE.CHARGED);
  attacker.helpingHand = user.hasTag(VOLATILE.HELPING_HAND);
  attacker.flashFire = user.hasTag(VOLATILE.FLASH_FIRE);
  attacker.plusMinus = plusMinus(battle, user, active);
  attacker.allyAbilities = allyAbilities(battle, user);
  if (user.teraType === Mechanics.STELLAR) attacker.stellarBoost = opts.stellarBoost ?? !user.stellarBoosted.has(moveType);
  const defender = target.damageSide();
  defender.foresight = target.hasTag(VOLATILE.FORESIGHT);
  defender.allyAbilities = allyAbilities(battle, target);
  // Gen 4+ moves: what stands on the ground (terrains, Gravity) and the tags that change the type chart.
  attacker.grounded = battle.ctx.isGrounded(viewOf(user));
  defender.grounded = battle.ctx.isGrounded(viewOf(target));
  defender.airborne = !defender.grounded
    && (target.hasTag(VOLATILE.MAGNET_RISE) || target.hasTag(VOLATILE.TELEKINESIS) || target.holdEffect === 'AIR_BALLOON');
  defender.miracleEye = target.hasTag(VOLATILE.MIRACLE_EYE);
  defender.tarShot = target.hasTag(VOLATILE.TAR_SHOT);

  const result = calcMoveDamage({
    level: user.level,
    power,
    moveType,
    moveEffect: move.effect,
    moveId: move.id,
    category: move.category,
    isCrit: crit,
    randomRoll: roll,
    dmgMultiplier,
    rageMultiplier: opts.rageMultiplier,
    typeless: !!opts.typeless,
    punch: hasFlag(move, MOVE_FLAG.PUNCH),
    sheerForce: (move.effectChance ?? 0) > 0,
    lastToMove: !!opts.lastToMove,
    // Gen 3 cuts only MOVE_TARGET_BOTH (ALL_NEAR_ENEMIES) when both foes are up; with the
    // useModernSpreadTargets battle feature (Gen 4+) any move with two or more targets. By how much
    // is the useModernSpreadMultiplier battle feature.
    spread: Mechanics.feature(battle.rules, 'useModernSpreadTargets')
      ? (opts.targetCount ?? 1) > 1 : move.target === MOVE_TARGET.ALL_NEAR_ENEMIES,
    mods: opts.calc,
    attacker,
    defender,
    field: {
      weather: battle.ctx.weather,
      doubles,
      defendersAlive: target.side.activeBattlers().length,
      // Gen 1 screens belong to the battler; later gens to its side.
      reflect: gen === 1 ? target.hasTag(VOLATILE.REFLECT_GEN1) : !!defSide[SIDE_CONDITION.REFLECT],
      lightScreen: gen === 1 ? target.hasTag(VOLATILE.LIGHT_SCREEN_GEN1) : !!defSide[SIDE_CONDITION.LIGHT_SCREEN],
      mudSport: active.some(b => b.hasTag(VOLATILE.MUD_SPORT)),
      waterSport: active.some(b => b.hasTag(VOLATILE.WATER_SPORT)),
      terrain: battle.ctx.fieldTerrain,
      wonderRoom: !!battle.field.conditions[FIELD_CONDITION.WONDER_ROOM],
      auroraVeil: !!defSide[SIDE_CONDITION.AURORA_VEIL],
    },
  }, battle.rules);
  return { ...result, crit, roll };
}

// ─── Ability inputs ─────────────────────────────────────────────────────────

/** The abilities of a battler's allies on the field (Flower Gift, Friend Guard, Victory Star). */
export function allyAbilities(battle, b) {
  if (!battle.features.abilities) return [];
  return battle.field.alliesOf(b).filter(a => a !== b && a.isActive() && !a.isFainted()).flatMap(a => [a.ability, a.passive]).filter(Boolean);
}

/**
 * Plus / Minus: Gen 3 (pokeemerald ABILITY_ON_FIELD2) a Plus holder with a Minus anywhere on the field, and
 * the reverse; from abilityGen 5 an ally with either.
 */
function plusMinus(battle, user, active) {
  if (!user.hasAbility('PLUS') && !user.hasAbility('MINUS')) return false;
  if (Mechanics.feature(battle.rules, 'abilityGen') >= 5) {
    return battle.field.alliesOf(user).some(a => a !== user && a.isActive() && !a.isFainted() && (a.hasAbility('PLUS') || a.hasAbility('MINUS')));
  }
  const onField = key => active.some(b => !b.isFainted() && b.hasAbility(key));
  return (user.hasAbility('PLUS') && onField('MINUS')) || (user.hasAbility('MINUS') && onField('PLUS'));
}
