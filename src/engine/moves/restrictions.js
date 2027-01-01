import { VOLATILE, FIELD_CONDITION, MOVE_FLAG, hasFlag } from '@spriteworld/data';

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
  healBlock: "can't be used because of HEAL BLOCK",
  gravity: "can't be used because of gravity",
  throatChop: "can't be used because of THROAT CHOP",
  belch: "can't be used before eating a BERRY",
  twice: "can't be used twice in a row",
};

const ME_FIRST = 382;
const BELCH = 562;
/** Gigaton Hammer, Blood Moon. */
const NOT_TWICE = new Set([893, 901]);

/** Taunt stops moves that do no damage; Me First is let through. */
export const tauntBlocks = move => !move.power && move.id !== ME_FIRST;

/** Moves that restore HP. The draining ones (they deal damage) are stopped from Gen 6 only. */
const HEAL_EFFECTS = new Set([
  'RESTORE_HP', 'SOFTBOILED', 'MORNING_SUN', 'SYNTHESIS', 'MOONLIGHT', 'REST', 'SWALLOW', 'WISH', 'ROOST', 'HEALING_WISH', 'LUNAR_DANCE',
  'HEAL_PULSE', 'SHORE_UP', 'FLORAL_HEALING', 'STRENGTH_SAP', 'LIFE_DEW', 'JUNGLE_HEALING', 'PURIFY', 'LUNAR_BLESSING',
  'ABSORB', 'ABSORB_MOST', 'DREAM_EATER', 'MATCHA_GOTCHA',
]);
/** Jump Kick, High Jump Kick, Splash, Fly, Bounce, Magnet Rise, Telekinesis, Sky Drop, Flying Press. */
const AIRBORNE_MOVES = new Set([26, 136, 150, 19, 340, 393, 477, 507, 560]);

/**
 * Why Heal Block, Gravity or Throat Chop stops a battler from using a move, or null. Checked at the choice and
 * again when the move is about to run.
 * @returns {null|'healBlock'|'gravity'|'throatChop'}
 */
export function effectBlock(battle, b, move) {
  if (b.hasTag(VOLATILE.HEAL_BLOCK) && HEAL_EFFECTS.has(move.effect) && (!move.power || battle.generation >= 6)) return 'healBlock';
  if (battle.field.conditions[FIELD_CONDITION.GRAVITY] && AIRBORNE_MOVES.has(move.id)) return 'gravity';
  if (b.hasTag(VOLATILE.THROAT_CHOP) && hasFlag(move, MOVE_FLAG.SOUND)) return 'throatChop';
  return null;
}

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
 * @returns {null|'pp'|'disabled'|'torment'|'taunt'|'imprison'|'encore'|'choice'|'healBlock'|'gravity'|'throatChop'|'belch'|'twice'}
 */
export function moveRestriction(battle, b, moveIndex, opts = {}) {
  const slot = b.moves[moveIndex];
  if (!slot) return 'pp';
  if (slot.pp <= 0 && !opts.ignorePp) return 'pp';
  if (b.getTag(VOLATILE.DISABLED)?.moveId === slot.id) return 'disabled';
  if (b.hasTag(VOLATILE.TORMENT) && b.summon.lastMoveId === slot.id) return 'torment';
  if (b.hasTag(VOLATILE.TAUNT) && tauntBlocks(slot.def)) return 'taunt';
  const blocked = effectBlock(battle, b, slot.def);
  if (blocked) return blocked;
  if (slot.id === BELCH && !b.battleData.ateBerry) return 'belch';
  if (NOT_TWICE.has(slot.id) && b.summon.lastMoveId === slot.id) return 'twice';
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
