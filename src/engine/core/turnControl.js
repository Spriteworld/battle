import { getMoveDef } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';
import { battlerIndexOf } from '../field/BattleField.js';
import MovePhase, { LOCK_TAGS } from '../phases/MovePhase.js';

/**
 * Moves that change the turn itself (After You, Quash, Round, Instruct, Ally Switch …): what a battler has
 * still to use this turn, and the order it comes in.
 */

const ROUND_ID = 496;
/** Moves Instruct can't repeat: ones that lock their user in, call other moves, or are Instruct itself. */
const NOT_INSTRUCTED = new Set([
  'METRONOME', 'MIRROR_MOVE', 'SLEEP_TALK', 'ASSIST', 'NATURE_POWER', 'COPYCAT', 'ME_FIRST', 'INSTRUCT', 'TRANSFORM', 'SKETCH', 'MIMIC',
  'FOCUS_PUNCH', 'BIDE', 'RECHARGE',
]);
const INSTRUCT_IDS = new Set([689, 690, 704, 144, 165, 166, 102, 118, 119, 214, 274, 267, 383, 382, 264, 117, 588]);

const isMove = b => p => p instanceof MovePhase && p.battler === b && !p.command.extra;

/** A battler's move phase still queued this turn, or null. */
function queuedPhase(battle, b) {
  return b && !b.isFainted() && !b.turn.acted ? battle.queue.find(isMove(b)) : null;
}

/** The move a battler has still to use this turn, or null (it acted, or did something else). */
export function queuedMove(battle, b) {
  const phase = queuedPhase(battle, b);
  if (!phase) return null;
  const { moveIndex, calledMoveId } = phase.command;
  if (calledMoveId != null) return getMoveDef(calledMoveId, battle.rules);
  return moveIndex >= 0 ? b.moves[moveIndex]?.def ?? null : getMoveDef(165, battle.rules);
}

/**
 * Move a battler's queued move ahead of every other queued move (`last` false: After You, Round) or
 * behind them all (Quash).
 * @returns {boolean} false when it has no move left this turn
 */
export function reorderMove(battle, b, last = false) {
  const phase = queuedPhase(battle, b);
  if (!phase) return false;
  const { levels } = battle.queue;
  const level = levels.find(l => l.includes(phase));
  level.splice(level.indexOf(phase), 1);
  const others = level.map((p, i) => (p instanceof MovePhase ? i : -1)).filter(i => i >= 0);
  if (last) level.splice(others.length ? others[others.length - 1] + 1 : 0, 0, phase);
  else level.splice(others.length ? others[0] : 0, 0, phase);

  const order = battle.turnOrder ?? [];
  const rest = order.filter(i => i !== b.battlerIndex);
  if (last) rest.push(b.battlerIndex);
  else {
    const next = rest.findIndex(i => queuedPhase(battle, battle.field.battler(i)));
    rest.splice(next < 0 ? rest.length : next, 0, b.battlerIndex);
  }
  battle.turnOrder = rest;
  return true;
}

/** Round: an ally that has yet to use it goes straight after the user. */
export function moveUpRound(battle, user, moveId = ROUND_ID) {
  const ally = battle.field.alliesOf(user).find(b => queuedMove(battle, b)?.id === moveId);
  return ally ? reorderMove(battle, ally) : false;
}

/** The battler the running move is aimed at: the planned target, else the first foe. */
export function commandTarget(battle, user) {
  const phase = battle.queue.current;
  const planned = phase instanceof MovePhase && phase.battler === user ? phase.planned?.targets.find(t => t !== user) : null;
  const target = planned ?? battle.field.opponentsOf(user).find(b => !b.isFainted());
  return target ? viewOf(target) : null;
}

/** Instruct: `b` uses its last move again, right away, at the same target. */
export function instruct(battle, b) {
  const { lastCommand, lastMoveId } = b.summon;
  if (!lastCommand || lastMoveId == null || lastCommand.moveIndex < 0 || LOCK_TAGS.some(t => b.hasTag(t))) return false;
  const slot = b.moves[lastCommand.moveIndex];
  if (!slot || slot.def.id !== lastMoveId || slot.pp <= 0) return false;
  if (INSTRUCT_IDS.has(slot.def.id) || NOT_INSTRUCTED.has(slot.def.effect) || slot.def.multiTurn) return false;
  battle.queue.addFirst(new MovePhase(b, { type: 'fight', moveIndex: lastCommand.moveIndex, target: lastCommand.target, instructed: true }));
  return true;
}

/**
 * Ally Switch: the user trades places with its ally (in a triple, one end with the other).
 * Fails without a conscious ally, for a triple's centre, and between two trainers' Pokémon.
 */
export function swapWithAlly(battle, user) {
  const { side } = user;
  const slot = side.slots.indexOf(user.partyIndex);
  const other = side.slots.length - 1 - slot;
  const ally = side.active(other);
  if (other === slot || !ally || ally.isFainted()) return false;
  if (side.ownerTag(slot).owner !== side.ownerTag(other).owner) return false;
  battle.swapPlaces(user, other, 'switchedPlaces', { target: battle.nameOf(ally) });
  return user.battlerIndex === battlerIndexOf(side.index, other);
}
