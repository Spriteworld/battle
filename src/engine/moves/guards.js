import { MOVE_FLAG, MOVE_TARGET, SIDE_CONDITION, FIELD_CONDITION, STATUS, VOLATILE, Mechanics, hasFlag } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';

/** Moves that hit more than one battler (Wide Guard). */
const SPREAD = new Set([MOVE_TARGET.ALL_NEAR_ENEMIES, MOVE_TARGET.ALL_NEAR_OTHERS, MOVE_TARGET.ALL_ENEMIES, MOVE_TARGET.ALL_OTHERS]);
/** Moves aimed at a side or the field, which no guard over a battler stops (Spikes, Haze). */
const FIELD_TARGETS = new Set([MOVE_TARGET.ENEMY_SIDE, MOVE_TARGET.BOTH_SIDES, MOVE_TARGET.ALL]);
/** King's Shield, Obstruct, Silk Trap and Burning Bulwark let status moves through. */
const DAMAGE_ONLY = new Set(['KINGS_SHIELD', 'OBSTRUCT', 'SILK_TRAP', 'BURNING_BULWARK']);

/**
 * What stops a move just before it reaches its target: Protect and its kin, the side guards (Wide Guard,
 * Quick Guard, Crafty Shield, Mat Block) and Psychic Terrain. Shows the text, and what a contact move costs
 * its user. Emits `move:protected`.
 * @returns {boolean}
 */
export function guardBlocks(battle, user, target, move) {
  const { ctx } = battle;
  const tv = viewOf(target);
  const blocked = () => battle.emit('move:protected', { battlerIndex: user.battlerIndex, target: target.battlerIndex, moveId: move.id });

  const guard = sideGuard(battle, user, target, move);
  if (guard) {
    blocked();
    ctx.message('sideGuardBlocked', { move: move.id, guard: guard.replace('_', ' ') });
    return true;
  }
  const protect = target.getTag(VOLATILE.PROTECTED);
  if (protect && move.target !== MOVE_TARGET.ALL && hasFlag(move, MOVE_FLAG.PROTECT) && !(DAMAGE_ONLY.has(protect.kind) && move.category === 'STATUS')) {
    blocked();
    battle.message('protectedItself', { pokemon: battle.nameOf(target) });
    if (hasFlag(move, MOVE_FLAG.CONTACT)) touchedShield(battle, user, tv, protect.kind);
    return true;
  }
  if (ctx.fieldTerrain === FIELD_CONDITION.PSYCHIC_TERRAIN && target.side !== user.side && !FIELD_TARGETS.has(move.target)
    && priorityOf(battle, user, move) > 0 && ctx.isGrounded(tv) && !target.hasTag(VOLATILE.SEMI_INVULNERABLE)) {
    blocked();
    ctx.message('protectedByTerrain', { pokemon: tv, terrain: 'PSYCHIC TERRAIN' });
    return true;
  }
  return false;
}

/** The side guard that stops this move, or null. */
function sideGuard(battle, user, target, move) {
  const up = condition => !!target.side.conditions[condition];
  const status = move.category === 'STATUS';
  if (up(SIDE_CONDITION.CRAFTY_SHIELD) && status && target.side !== user.side && !FIELD_TARGETS.has(move.target)) return SIDE_CONDITION.CRAFTY_SHIELD;
  if (!hasFlag(move, MOVE_FLAG.PROTECT)) return null;
  if (up(SIDE_CONDITION.WIDE_GUARD) && SPREAD.has(move.target) && (!status || battle.generation >= 7)) return SIDE_CONDITION.WIDE_GUARD;
  if (up(SIDE_CONDITION.QUICK_GUARD) && priorityOf(battle, user, move) > 0) return SIDE_CONDITION.QUICK_GUARD;
  if (up(SIDE_CONDITION.MAT_BLOCK) && !status) return SIDE_CONDITION.MAT_BLOCK;
  return null;
}

/** A move's priority as its user makes it (Prankster, Gale Wings; Grassy Glide in Grassy Terrain). */
function priorityOf(battle, user, move) {
  const glide = move.id === 803 && battle.ctx.fieldTerrain === FIELD_CONDITION.GRASSY_TERRAIN && battle.ctx.isGrounded(viewOf(user));
  return (move.priority ?? 0) + (glide ? 1 : 0)
    + (battle.features.abilities ? Mechanics.abilityPriority(user.abilityKeys, move) : 0);
}

/** A contact move ran into King's Shield, Obstruct, Spiky Shield, Baneful Bunker, Silk Trap or Burning Bulwark. */
function touchedShield(battle, user, source, kind) {
  const { ctx } = battle;
  const uv = viewOf(user);
  if (kind === 'KINGS_SHIELD') ctx.changeStatStages(uv, { attack: battle.generation >= 8 ? -1 : -2 }, { source });
  else if (kind === 'OBSTRUCT') ctx.changeStatStages(uv, { defense: -2 }, { source });
  else if (kind === 'SILK_TRAP') ctx.changeStatStages(uv, { speed: -1 }, { source });
  else if (kind === 'BURNING_BULWARK') ctx.trySetStatus(uv, STATUS.BURN, { source });
  else if (kind === 'BANEFUL_BUNKER') ctx.trySetStatus(uv, STATUS.POISON, { source });
  else if (kind === 'SPIKY_SHIELD' && !user.hasAbility('MAGIC_GUARD')) {
    ctx.damage(uv, Math.max(1, Math.floor(user.maxHp / 8)), { cause: 'spikyShield', source });
  }
}
