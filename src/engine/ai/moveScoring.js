import { Mechanics, Abilities, MOVE_TARGET, MOVE_FLAG, STATUS, VOLATILE, SIDE_CONDITION, hasFlag, passesSubstitute } from '@spriteworld/data';
import { choosableTargets, resolveTargets, inReach } from '../moves/targeting.js';
import { computeDamage } from '../moves/damage.js';
import { modernMoveValue } from './modernMoves.js';

/**
 * Move scoring for the AI presets (docs/AI.md). Our own scale, after PokeRogue's idea of a user benefit plus
 * a target benefit: a damaging move is worth up to 100 for taking all of a foe's HP, a status move its effect's
 * worth. A move that would fail or do nothing scores BAD with the `checkBadMove` flag.
 *
 * Scoring takes no rng: damage is read with no crit and the top roll (computeDamage `noCrit` / `noRandom`),
 * then scaled to the average roll.
 */

/** The score of a move that would fail or do nothing (checkBadMove). */
export const BAD = -100;

/** Average and lowest damage roll as a share of the top roll (85–100 %; Gen 1–2 217–255 / 255). */
const AVG_ROLL = 0.925;
const MIN_ROLL = 0.85;
/** Power used for a damaging move whose power is worked out in battle (Low Kick, Flail, Return …). */
const VARIABLE_POWER = 60;
/** What a little-known status move is worth when nothing below values it. */
const FLAT = 10;
const SHEER_COLD = 329;

const STATUS_WORTH = {
  [STATUS.SLEEP]: 60, [STATUS.FROZEN]: 60, [STATUS.PARALYZE]: 45,
  [STATUS.TOXIC]: 50, [STATUS.POISON]: 30, [STATUS.BURN]: 40,
};
/** The same with the `legendsStatus` feature: drowsy and frostbite. */
const LEGENDS_STATUS_WORTH = { ...STATUS_WORTH, [STATUS.SLEEP]: 45, [STATUS.FROZEN]: 35 };
/** data STATUS → the kind isStatusImmuneByType reads. */
const STATUS_KIND = {
  [STATUS.SLEEP]: 'SLEEP', [STATUS.FROZEN]: 'FREEZE', [STATUS.PARALYZE]: 'PARALYZE',
  [STATUS.TOXIC]: 'TOXIC', [STATUS.POISON]: 'POISON', [STATUS.BURN]: 'BURN',
};
/** Worth of one stage, by stat. */
const STAGE_WORTH = { attack: 10, spAttack: 10, special: 10, defense: 8, spDefense: 8, speed: 8, accuracy: 6, evasion: 10 };

/** Target kinds that act on the user, its side or the field: the user is the only "target" scored. */
const SELF_KINDS = new Set([
  MOVE_TARGET.USER, MOVE_TARGET.USER_SIDE, MOVE_TARGET.ENEMY_SIDE, MOVE_TARGET.BOTH_SIDES, MOVE_TARGET.PARTY,
]);
/** Kinds that hit several battlers (scored as a sum; allies hit count against it). */
const SPREAD_KINDS = new Set([
  MOVE_TARGET.ALL_NEAR_ENEMIES, MOVE_TARGET.ALL_ENEMIES, MOVE_TARGET.ALL_NEAR_OTHERS, MOVE_TARGET.ALL_OTHERS,
  MOVE_TARGET.USER_AND_ALLIES, MOVE_TARGET.ALL,
]);

const keyOf = attr => attr.constructor.key;
const alive = b => b && !b.isFainted();
const isDamaging = def => def.category !== 'STATUS';

/**
 * @typedef {object} ScoredMove
 * @property {number} moveIndex
 * @property {number} score - The best target's score (or the move's, with no target to pick)
 * @property {Array<{index:number, score:number}>} targets - Choosable targets with their scores, best first;
 *   empty when the command names no target
 */

/**
 * Score each usable move of a battler.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} user
 * @param {import('./presets.js').AiSpec} ai
 * @param {number[]} moveIndexes - Usable move slots
 * @returns {ScoredMove[]}
 */
export function scoreMoves(battle, user, ai, moveIndexes) {
  return moveIndexes.map(i => scoreMove(battle, user, ai, i));
}

/**
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} user
 * @param {import('./presets.js').AiSpec} ai
 * @param {number} moveIndex
 * @returns {ScoredMove}
 */
export function scoreMove(battle, user, ai, moveIndex) {
  const def = user.moves[moveIndex].def;
  const field = battle.field;
  const kind = def.target;
  const choosable = choosableTargets(field, user, kind);
  if (choosable.length) {
    // A damaging move is never aimed at an ally (partner AI): only foes are candidates.
    const candidates = isDamaging(def)
      ? choosable.filter(i => field.battler(i).side !== user.side)
      : choosable;
    const targets = candidates
      .map(index => ({ index, score: scoreHits(battle, user, ai, def, [field.battler(index)]) }))
      .sort((a, b) => b.score - a.score);
    return { moveIndex, score: targets.length ? targets[0].score : BAD, targets };
  }
  let hits;
  if (SELF_KINDS.has(kind)) hits = [user];
  else if (SPREAD_KINDS.has(kind)) hits = resolveTargets(field, user, kind, undefined, battle.rng);
  else hits = field.opponentsOf(user).filter(b => alive(b) && inReach(field, user, b, kind));
  if (!hits.length) return { moveIndex, score: BAD, targets: [] };
  // One foe reachable, a random one (Thrash) or a spread move: the sum over what it hits, averaged for one-foe moves.
  const total = scoreHits(battle, user, ai, def, hits);
  const score = SELF_KINDS.has(kind) || SPREAD_KINDS.has(kind) ? total : total / hits.length;
  return { moveIndex, score, targets: [] };
}

/**
 * The summed score of a move against each battler it hits. A part that fails counts as BAD with checkBadMove;
 * the move is BAD when every target is.
 */
function scoreHits(battle, user, ai, def, hits) {
  const scores = hits.map(b => scoreAgainst(battle, user, ai, def, b));
  const real = scores.filter(s => s !== BAD);
  if (!real.length) return BAD;
  return real.reduce((a, s) => a + s, 0);
}

/**
 * One target's worth: damage plus each attr's effect. Positive is good for the user.
 * @returns {number} or BAD
 */
function scoreAgainst(battle, user, ai, def, b) {
  const check = ai.flags.has('checkBadMove');
  const friendly = b.side === user.side;
  const sign = friendly ? -1 : 1;
  const attrs = def.attrs ?? [];
  const acc = b === user ? 1 : hitChance(battle, user, b, def);

  for (const a of attrs) {
    if (keyOf(a) !== 'RequireAttr') continue;
    const asleep = a.name === 'targetAsleep' ? b.status === STATUS.SLEEP : a.name === 'userAsleep' ? user.status === STATUS.SLEEP : true;
    if (!asleep && check) return BAD;
  }

  // Gen 4+ moves whose effect the attrs below don't tell (Stealth Rock, Trick Room, Burn Up …).
  const modern = modernMoveValue(battle, user, def, b);
  if (modern?.fails && check) return BAD;
  if (modern) return isDamaging(def) ? sign * FLAT : modern.value * (b === user || friendly ? 1 : acc);

  let score = 0;
  let damage = null;
  if (isDamaging(def)) {
    damage = damageValue(battle, user, ai, def, b, acc);
    if (damage.fails) {
      if (check) return BAD;
      damage.value = FLAT;
    }
    score += sign * damage.value;
  } else if (b !== user && !friendly && check && statusMoveBlocked(battle, user, def, b)) {
    return BAD;
  }

  let valued = false;
  let failed = false;
  for (const a of attrs) {
    const part = attrValue(battle, user, ai, def, a, b);
    if (!part) continue;
    if (part.fails) {
      failed = true;
      continue;
    }
    valued = true;
    // A secondary effect on a damaging move only counts when the hit lands.
    score += part.value * (b === user || part.self ? 1 : acc);
  }
  if (!isDamaging(def)) {
    if (failed && !valued && check) return BAD;
    if (!valued) score += FLAT * acc;
  }
  return score;
}

// ─── Damage ─────────────────────────────────────────────────────────────────

/**
 * Expected damage as a share of the target's HP (×100), after accuracy; ×1.5 for a likely KO, plus the
 * tryToFaint bonus for a KO at the lowest roll.
 * @returns {{value:number, fails:boolean, ko:boolean}}
 */
function damageValue(battle, user, ai, def, b, acc) {
  const rules = battle.rules;
  const none = { value: 0, fails: true, ko: false };
  if (Abilities.abilityBlocks(b.abilityKeys, {
    moveType: def.type, damaging: true, holderStatus: b.status, sound: hasFlag(def, MOVE_FLAG.SOUND),
  }, rules)) return none;
  const attrs = def.attrs ?? [];
  const fixed = attrs.find(a => keyOf(a) === 'FixedDamageAttr');
  const ohko = attrs.find(a => keyOf(a) === 'OhkoAttr');
  let top;
  let random = true;
  if (fixed || ohko) {
    if (Mechanics.getTypeEffectiveness(def.type, b.types, rules) === 0) return none;
    random = false;
    if (ohko) {
      if (b.level > user.level) return none;
      // Sheer Cold (Gen 7+) has no effect on Ice types.
      if (def.id === SHEER_COLD && battle.generation >= 7 && b.types.includes('ICE')) return none;
      top = b.hp;
    } else if (typeof fixed.mode === 'number') top = fixed.mode;
    else if (fixed.mode === 'halfHp') top = Math.max(1, Math.floor(b.hp / 2));
    else top = user.level;
  } else {
    const result = computeDamage(battle, user, b, def, {
      noCrit: true, noRandom: true, ...(def.power == null ? { power: VARIABLE_POWER } : {}),
    });
    if (result.immune) return none;
    top = result.damage;
  }
  if (ai.flags.has('typeBug') && !fixed && !ohko) {
    const real = Mechanics.getTypeEffectiveness(def.type, b.types, rules);
    if (real > 0) top *= Mechanics.gen1AiTypeEffectiveness(def.type, b.types, rules) / real;
  }
  const hits = hitCount(def);
  const expected = top * (random ? AVG_ROLL : 1) * hits;
  const lowest = top * (random ? MIN_ROLL : 1) * hits;
  const hp = Math.max(1, b.hp);
  let value = 100 * Math.min(expected / hp, 1) * acc;
  const ko = expected >= hp;
  if (ko) value *= 1.5;
  if (ai.flags.has('tryToFaint') && lowest >= hp) value += 100 * acc + (def.priority > 0 ? 20 : 0);
  // Moves that cost the user something are worth less unless they finish the foe.
  if (!ko) {
    if (attrs.some(a => keyOf(a) === 'ExplodeAttr')) value *= 0.4;
    if (attrs.some(a => keyOf(a) === 'ChargeAttr')) value *= 0.6;
    if (attrs.some(a => keyOf(a) === 'RechargeAttr')) value *= 0.75;
  }
  return { value, fails: false, ko };
}

/** Average hits of a multi-hit move: 2–5 hits average 3 (37.5 / 37.5 / 12.5 / 12.5 %). */
function hitCount(def) {
  const m = def.multiHit;
  if (!m) return 1;
  if (m.minHits === 2 && m.maxHits === 5) return 3;
  return (m.minHits + m.maxHits) / 2;
}

/** The chance the move hits b (data getHitChance with the battle's stages; 1 for moves that never miss). */
export function hitChance(battle, user, b, def) {
  if (def.accuracy == null) return 1;
  const { alwaysHit, threshold, outOf } = Mechanics.getHitChance({
    accuracy: def.accuracy,
    accStage: user.stages.accuracy,
    evaStage: b.stages.evasion,
    foresight: b.hasTag(VOLATILE.FORESIGHT),
    moveType: def.type,
    moveCategory: def.category,
    moveEffect: def.effect,
    weather: battle.ctx.weather,
    attackerAbility: user.abilityKeys,
    defenderAbility: b.abilityKeys,
    defenderHoldEffect: b.holdEffect,
    defenderHoldParam: b.holdParam,
  }, battle.rules);
  return alwaysHit ? 1 : Math.max(0, Math.min(1, threshold / outOf));
}

// ─── Status moves ───────────────────────────────────────────────────────────

/** A status move aimed at a foe that would be stopped before its effect: type, absorbing ability, Soundproof. */
function statusMoveBlocked(battle, user, def, b) {
  const rules = battle.rules;
  // Thunder Wave / Glare check type immunity (MovePhase.applyStatus).
  if (def.effect === 'PARALYZE' && Mechanics.getTypeEffectiveness(def.type, b.types, rules) === 0) return true;
  return Abilities.abilityBlocks(b.abilityKeys, {
    moveType: def.type, damaging: false, holderStatus: b.status, sound: hasFlag(def, MOVE_FLAG.SOUND),
  }, rules);
}

/**
 * The worth of one attr against b, or null when the scorer doesn't value it.
 * @returns {{value:number, fails?:boolean, self?:boolean}|null}
 */
function attrValue(battle, user, ai, def, a, b) {
  const subject = a.selfTarget ? user : b;
  const own = subject === user || subject.side === user.side;
  const sign = own ? 1 : -1;
  const chance = a.secondary ? (def.effectChance ?? 0) / 100 : 1;
  const fails = { value: 0, fails: !a.secondary };
  const shielded = !own && a.blockedBySubstitute && subject.hasTag(VOLATILE.SUBSTITUTE) && !isDamaging(def)
    && !passesSubstitute(def, battle.generation);
  const self = subject === user;
  switch (keyOf(a)) {
    case 'StatusEffectAttr': {
      if (!alive(subject) || subject.status || shielded) return fails;
      if (!own && subject.side.conditions[SIDE_CONDITION.SAFEGUARD]) return fails;
      const usable = a.statuses.filter(s => !statusImmune(battle, subject, s, def));
      if (!usable.length) return fails;
      const worths = battle.features.legendsStatus ? LEGENDS_STATUS_WORTH : STATUS_WORTH;
      const worth = usable.reduce((t, s) => t + (worths[s] ?? 30), 0) / a.statuses.length;
      return { value: -sign * worth * chance * (a.secondary ? 0.5 : 1), self };
    }
    case 'ConfuseAttr': {
      if (!alive(subject) || subject.hasTag(VOLATILE.CONFUSED) || shielded) return fails;
      if (Abilities.abilityBlocks(subject.abilityKeys, { tag: VOLATILE.CONFUSED }, battle.rules)) return fails;
      if (!own && subject.side.conditions[SIDE_CONDITION.SAFEGUARD]) return fails;
      return { value: -sign * 30 * chance * (a.secondary ? 0.5 : 1), self };
    }
    case 'StatStageChangeAttr':
      return stageValue(battle, user, def, a, subject, own, chance, shielded);
    case 'HealAttr': {
      const missing = 1 - subject.hp / subject.maxHp;
      if (missing <= 0) return fails;
      const worth = 100 * Math.min(missing, a.fraction ?? 0.5) * (subject.hp < subject.maxHp / 2 ? 1.5 : 1);
      return { value: sign * worth, self };
    }
    case 'RestAttr': {
      const missing = 1 - user.hp / user.maxHp;
      if (missing <= 0 || user.status === STATUS.SLEEP) return fails;
      if (Abilities.abilityBlocks(user.abilityKeys, { status: STATUS.SLEEP }, battle.rules)) return fails;
      return { value: 80 * missing + (user.status ? 20 : 0), self: true };
    }
    case 'ProtectAttr': {
      const last = user.summon.lastMoveId;
      const repeat = last && user.moves.some(m => m.id === last && (m.def.attrs ?? []).some(x => keyOf(x) === 'ProtectAttr'));
      return repeat ? { value: 0, fails: true } : { value: 8, self: true };
    }
    case 'SubstituteAttr':
      if (user.hasTag(VOLATILE.SUBSTITUTE) || user.hp <= Math.floor(user.maxHp / 4)) return { value: 0, fails: true };
      return { value: 25, self: true };
    case 'AddTagAttr': {
      if (a.quiet) return null;
      if (!alive(subject) || subject.hasTag(a.tag) || shielded) return fails;
      if (subject.types.some(t => a.failIfTypes.includes(t))) return fails;
      if (Abilities.abilityBlocks(subject.abilityKeys, { tag: a.tag }, battle.rules)) return fails;
      return { value: (a.tag === VOLATILE.SEEDED ? 30 : 20) * chance, self };
    }
    case 'SideConditionAttr': {
      const side = a.foeSide ? battle.field.sides[1 - user.side.index] : user.side;
      const state = side.conditions[a.condition];
      if (a.condition === SIDE_CONDITION.SPIKES) {
        const cap = battle.features.useModernSpikes ? 3 : 1;
        if ((state?.layers ?? 0) >= cap) return { value: 0, fails: true };
        return { value: 8 * side.benchable().length + 5, self: true };
      }
      if (state) return { value: 0, fails: true };
      return { value: 25, self: true };
    }
    case 'WeatherChangeAttr': {
      // Hail is snow in Gen 9 battles; a primal weather blocks every move-set weather.
      const weather = a.weatherFor({ rules: battle.rules, generation: battle.generation });
      const current = battle.field.weather;
      if (current === weather || Mechanics.weatherChangeBlocked(current, weather)) return { value: 0, fails: true };
      return { value: 15, self: true };
    }
    default:
      return null;
  }
}

/** A status the subject can't get: its types (isStatusImmuneByType) or its ability. */
function statusImmune(battle, subject, status, def) {
  const kind = STATUS_KIND[status];
  if (kind && Mechanics.isStatusImmuneByType(kind, subject.types, battle.rules, { moveType: isDamaging(def) ? def.type : undefined })) return true;
  return Abilities.abilityBlocks(subject.abilityKeys, { status }, battle.rules);
}

/**
 * Stat stages: a rise on the user's side or a drop on a foe is good, worth less the further the stage has gone
 * and (for the user's own rises) the lower its HP. A stage already at ±6, Mist, Clear Body … count as no change.
 */
function stageValue(battle, user, def, a, subject, own, chance, shielded) {
  if (!alive(subject) || shielded) return { value: 0, fails: !a.secondary };
  const gen1 = battle.generation === 1;
  const misted = !own && (subject.side.conditions[SIDE_CONDITION.MIST] || subject.hasTag(VOLATILE.MIST_GEN1));
  let value = 0;
  let changed = false;
  const seen = new Set();
  for (let [stat, delta] of Object.entries(a.changes)) {
    if (stat === 'special' || (gen1 && stat === 'spDefense')) stat = 'spAttack';
    if (seen.has(stat)) continue;
    seen.add(stat);
    if (delta < 0 && !own && (misted || Abilities.abilityBlocks(subject.abilityKeys, { statDrop: stat }, battle.rules))) continue;
    const cur = subject.stages[stat] ?? 0;
    const room = delta > 0 ? 6 - cur : cur + 6;
    const step = Math.sign(delta) * Math.min(Math.abs(delta), room);
    if (step === 0) continue;
    changed = true;
    const good = own ? step : -step;
    // Further from 0 in the same direction is worth less.
    const toward = Math.sign(step) === Math.sign(cur) ? Math.abs(cur) : 0;
    let worth = (STAGE_WORTH[stat] ?? 6) * Math.abs(good) * (1 - toward / 8);
    if (good > 0 && subject === user) worth *= user.hp / user.maxHp;
    value += Math.sign(good) * worth;
  }
  if (!changed) return { value: 0, fails: !a.secondary };
  return { value: value * chance * (a.secondary ? 0.5 : 1), self: subject === user };
}
