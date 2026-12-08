import { VOLATILE } from '@spriteworld/pokemon-data';

// ─── Move restrictions ──────────────────────────────────────────────────────
// Why a battler can't choose one of its moves (pokeemerald CheckMoveLimitations). The command
// menu, the enemy AI and the Struggle check share it; the move cancellers re-check Disable,
// Taunt and Imprison when the move is about to run (they can land after the choice).

/** Command-validation text per reason. */
export const RESTRICTION_TEXT = {
  pp: 'has no PP left',
  disabled: 'is disabled',
  torment: "can't be used twice in a row (TORMENT)",
  taunt: "can't be used after the TAUNT",
  imprison: 'is sealed (IMPRISON)',
  encore: 'is locked out by ENCORE',
  choice: 'is locked out by the CHOICE BAND',
};

/**
 * Choice Band (pokeemerald CheckMoveLimitations MOVE_LIMITATION_CHOICE): a holder that used a
 * move is locked into it while it still holds the band and still knows the move.
 */
export function choiceLocked(b, moveId) {
  const lock = b.getTag(VOLATILE.CHOICE_LOCKED);
  if (!lock || lock.moveId === moveId || b.holdEffect !== 'CHOICE_BAND') return false;
  return b.moves.some(m => m.id === lock.moveId);
}

/**
 * Foes holding Imprison that also know the move.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} b
 * @param {number} moveId
 */
export function isImprisoned(battle, b, moveId) {
  return battle.field.opponentsOf(b).some(o => !o.isFainted() && o.hasTag(VOLATILE.IMPRISON) && o.moves.some(m => m.id === moveId));
}

/**
 * Why `b` can't select the move in `moveIndex`, or null when it can.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} b
 * @param {number} moveIndex
 * @param {{ignorePp?: boolean}} [opts] - ignorePp: skip the PP check (Sleep Talk)
 * @returns {null|'pp'|'disabled'|'torment'|'taunt'|'imprison'|'encore'|'choice'}
 */
export function moveRestriction(battle, b, moveIndex, opts = {}) {
  const slot = b.moves[moveIndex];
  if (!slot) return 'pp';
  if (slot.pp <= 0 && !opts.ignorePp) return 'pp';
  if (b.getTag(VOLATILE.DISABLED)?.moveId === slot.id) return 'disabled';
  if (b.hasTag(VOLATILE.TORMENT) && b.summon.lastMoveId === slot.id) return 'torment';
  if (b.hasTag(VOLATILE.TAUNT) && !slot.def.power) return 'taunt';
  if (isImprisoned(battle, b, slot.id)) return 'imprison';
  const encore = b.getTag(VOLATILE.ENCORE);
  if (encore && encore.moveId !== slot.id) return 'encore';
  if (choiceLocked(b, slot.id)) return 'choice';
  return null;
}

/** Indexes of the moves `b` can select; empty means it must Struggle. */
export function selectableMoves(battle, b) {
  return b.moves.map((_, i) => i).filter(i => moveRestriction(battle, b, i) === null);
}
