import { MOVE_TARGET, VOLATILE } from '@spriteworld/data';
import { byFieldOrder, sideOfIndex } from '../field/BattleField.js';

/** Targets the player chooses when more than two battlers can be out (one battler). */
export const CHOOSABLE = new Set([
  MOVE_TARGET.OTHER, MOVE_TARGET.NEAR_OTHER, MOVE_TARGET.NEAR_ENEMY,
  MOVE_TARGET.NEAR_ALLY, MOVE_TARGET.USER_OR_NEAR_ALLY,
]);

/** Targets aimed at one foe (fallback to another foe when the chosen one is gone). */
export const ONE_FOE = new Set([
  MOVE_TARGET.OTHER, MOVE_TARGET.NEAR_OTHER, MOVE_TARGET.NEAR_ENEMY,
  MOVE_TARGET.RANDOM_NEAR_ENEMY, MOVE_TARGET.ATTACKER, MOVE_TARGET.CURSE,
]);

/** Targets that reach only adjacent battlers in a triple (Showdown normal / adjacent* / allAdjacent* / randomNormal / scripted). */
export const NEAR = new Set([
  MOVE_TARGET.NEAR_OTHER, MOVE_TARGET.ALL_NEAR_OTHERS, MOVE_TARGET.NEAR_ENEMY, MOVE_TARGET.ALL_NEAR_ENEMIES,
  MOVE_TARGET.RANDOM_NEAR_ENEMY, MOVE_TARGET.NEAR_ALLY, MOVE_TARGET.USER_OR_NEAR_ALLY, MOVE_TARGET.ATTACKER,
  MOVE_TARGET.CURSE,
]);

/** Snipe Shot ignores Follow Me, Lightning Rod and Storm Drain. */
const SNIPE_SHOT_ID = 745;

/**
 * Whether a move with this target can reach battler `b` from `user` (Showdown `validTarget`): the `NEAR`
 * kinds only adjacent battlers (triples; elsewhere everyone is adjacent), the rest (`OTHER`,
 * `ALL_ENEMIES`, `ALL` …) anyone.
 */
export function inReach(field, user, b, target) {
  return !NEAR.has(target) || field.isAdjacent(user, b);
}

/**
 * Which battlerIndexes a player may pick for a move, for the request. Empty when the move has no
 * choice to make: in singles, or a target kind that isn't picked. A horde's lone player Pokémon
 * still picks among the five foes. In a triple the `NEAR_*` kinds offer only adjacent battlers
 * (`OTHER` anyone), so an edge Pokémon may have nothing to pick: its move then fails for lack of a target.
 * @param {import('../field/BattleField.js').default} field
 * @param {import('../field/Battler.js').default} user
 * @param {string} target - MOVE_TARGET
 * @returns {number[]}
 */
export function choosableTargets(field, user, target) {
  if (fieldSlots(field) <= 2 || !CHOOSABLE.has(target)) return [];
  const reach = b => inReach(field, user, b, target);
  const foes = field.opponentsOf(user).filter(reach).map(b => b.battlerIndex);
  const allies = field.alliesOf(user).filter(reach).map(b => b.battlerIndex);
  switch (target) {
    case MOVE_TARGET.NEAR_ALLY: return allies;
    case MOVE_TARGET.USER_OR_NEAR_ALLY: return [user.battlerIndex, ...allies];
    case MOVE_TARGET.NEAR_ENEMY: return foes;
    default: return [...foes, ...allies];
  }
}

/** Field positions across both sides. */
const fieldSlots = field => field.sides.reduce((n, s) => n + s.slots.length, 0);

/**
 * The foe drawing single-target moves this turn (Follow Me), or null.
 * pokeemerald keeps one per side (gSideTimers.followmeTarget); BattleContext.addTag clears an ally's.
 * Given a move target, only a foe the move could reach draws it (Showdown `onFoeRedirectTarget`
 * checks `validTarget`; a triple's far foe doesn't draw a `NEAR_*` move).
 * @param {import('../field/BattleField.js').default} field
 * @param {import('../field/Battler.js').default} user
 * @param {string} [target] - MOVE_TARGET
 */
export function centerOfAttention(field, user, target) {
  return field.opponentsOf(user).find(b => !b.isFainted() && b.hasTag(VOLATILE.FOLLOW_ME)
    && (target === undefined || inReach(field, user, b, target))) ?? null;
}

/** Move type → the ability that draws one-target moves of it (Storm Drain is Gen 4). */
const REDIRECTORS = { ELECTRIC: 'LIGHTNING_ROD', WATER: 'STORM_DRAIN' };

/**
 * The battler whose Lightning Rod (Electric) or Storm Drain (Water) draws this move, or null
 * (pokeemerald HandleAction_UseMove; pokeplatinum for Storm Drain).
 * In a battle with more than one Pokémon a side, a move aimed at one battler whose chosen target hasn't
 * got the ability goes to the holder that is earliest in this turn's order, the chosen target aside.
 * Follow Me comes first. Who can draw it is the `abilityGen` battle feature: 3 the user's foes (Lightning
 * Rod); 4 and later any battler but the user (Storm Drain always). The immunity and Sp. Atk +1 (5 and
 * later) are data's TypeAbsorbStatAbAttr on the `absorb` hook (`since: 5`), so at 4 a drawn move still
 * hits the holder. A Normalize user's moves are Normal, so nothing draws them. In a triple only a holder
 * the move could reach draws it (Showdown `onAnyRedirectTarget` checks `validTarget`).
 * @param {import('../field/BattleField.js').default} field
 * @param {import('../field/Battler.js').default} user
 * @param {{type: string, target: string}} move
 * @param {number|undefined} chosen - battlerIndex picked at command time
 * @param {number[]} [turnOrder] - battlerIndexes in this turn's order
 * @param {number} [abilityGen=3] - the abilityGen battle feature
 * @returns {import('../field/Battler.js').default|null}
 */
export function lightningRodTarget(field, user, move, chosen, turnOrder = [], abilityGen = 3) {
  if (move.id === SNIPE_SHOT_ID) return null;
  const ability = REDIRECTORS[move.type];
  if (fieldSlots(field) <= 2 || !ability || !ONE_FOE.has(move.target) || user.hasAbility('NORMALIZE')) return null;
  if (centerOfAttention(field, user, move.target)) return null;
  const chosenBattler = chosen != null ? field.battler(chosen) : null;
  if (chosenBattler?.hasAbility(ability)) return null;
  const anyone = abilityGen >= 4 || ability === 'STORM_DRAIN';
  const can = new Set(anyone ? field.activeBattlers().filter(b => b !== user) : field.opponentsOf(user));
  for (const i of turnOrder) {
    const b = field.battler(i);
    if (b && can.has(b) && b !== chosenBattler && !b.isFainted() && b.hasAbility(ability)
      && inReach(field, user, b, move.target)) return b;
  }
  return null;
}

/**
 * Resolve the battlers a move hits when it is executed.
 * Gen 3 rule: a single-target move aimed at a foe that is gone hits the other foe. A foe that
 * used Follow Me this turn takes every single-foe move.
 * Triples (Showdown getTarget / getRandomTarget): spread `NEAR` moves hit adjacent battlers only; a
 * pick the move can't reach, or a fainted one, goes to a random foe in reach (any foe for `OTHER`),
 * and with none in reach the move has no target. Counter / Mirror Coat (`ATTACKER`) hit whoever
 * hit the user, adjacent or not.
 * @param {import('../field/BattleField.js').default} field
 * @param {import('../field/Battler.js').default} user
 * @param {string} target - MOVE_TARGET
 * @param {number|undefined} chosen - battlerIndex picked at command time
 * @param {import('../core/BattleRng.js').default} rng
 * @param {{retargetFaintedTargets?: boolean, move?: object}} [opts] - move: Snipe Shot can't be drawn away; retargetFaintedTargets (battle feature, default true): false
 *   leaves a move aimed at a foe that fainted with no target instead of moving it to another foe
 * @returns {import('../field/Battler.js').default[]}
 */
export function resolveTargets(field, user, target, chosen, rng, opts = {}) {
  const reach = b => inReach(field, user, b, target);
  const foes = field.opponentsOf(user).filter(reach);
  const allies = field.alliesOf(user).filter(reach);
  const chosenBattler = chosen !== undefined && chosen !== null ? field.battler(chosen) : null;
  const alive = b => b && !b.isFainted();

  switch (target) {
    case MOVE_TARGET.USER:
    case MOVE_TARGET.USER_SIDE:
    case MOVE_TARGET.ENEMY_SIDE:
    case MOVE_TARGET.BOTH_SIDES:
    case MOVE_TARGET.PARTY:
      return [user];
    // Several targets are hit in field order (pokeemerald selectfirstvalidtarget / getnexttarget
    // walk the battler ids upwards; MOVE_TARGET_BOTH hits the left foe, then its partner).
    case MOVE_TARGET.USER_AND_ALLIES:
      return [user, ...allies].sort(byFieldOrder);
    case MOVE_TARGET.ALL:
      return [user, ...allies, ...foes].sort(byFieldOrder);
    case MOVE_TARGET.ALL_NEAR_ENEMIES:
    case MOVE_TARGET.ALL_ENEMIES:
      return foes.sort(byFieldOrder);
    case MOVE_TARGET.ALL_NEAR_OTHERS:
    case MOVE_TARGET.ALL_OTHERS:
      return [...foes, ...allies].sort(byFieldOrder);
    case MOVE_TARGET.NEAR_ALLY:
    case MOVE_TARGET.ALLY:
      return alive(chosenBattler) && allies.includes(chosenBattler) ? [chosenBattler] : allies.slice(0, 1);
    case MOVE_TARGET.USER_OR_NEAR_ALLY:
      return alive(chosenBattler) && (chosenBattler === user || allies.includes(chosenBattler)) ? [chosenBattler] : [user];
    default:
      break;
  }

  if (ONE_FOE.has(target)) {
    // Follow Me draws the move, even one aimed at an ally (pokeemerald HandleAction_UseMove).
    const center = opts.move?.id === SNIPE_SHOT_ID ? null : centerOfAttention(field, user, target);
    if (center) return [center];
    if (target !== MOVE_TARGET.RANDOM_NEAR_ENEMY && alive(chosenBattler) && chosenBattler !== user
      && (target === MOVE_TARGET.ATTACKER || reach(chosenBattler))) return [chosenBattler];
    // The chosen foe's slot is empty or holds a fainted battler.
    if (opts.retargetFaintedTargets === false && target !== MOVE_TARGET.RANDOM_NEAR_ENEMY && chosen != null
      && !alive(chosenBattler) && sideOfIndex(chosen) !== sideOfIndex(user.battlerIndex)) return [];
    if (foes.length === 0) return [];
    if (foes.length === 1) return foes;
    return [rng.pick(foes, 'target')];
  }
  return foes.slice(0, 1);
}
