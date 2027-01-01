import { STATUS, VOLATILE, Mechanics, getHeldItem, restoredHp } from '@spriteworld/data';

/** Hold effect → the statuses it cures. */
const CURES = {
  CURE_PAR: [STATUS.PARALYZE],
  CURE_SLP: [STATUS.SLEEP],
  CURE_PSN: [STATUS.POISON, STATUS.TOXIC],
  CURE_BRN: [STATUS.BURN],
  CURE_FRZ: [STATUS.FROZEN],
};

/** Pinch berries → the stat they raise. */
const STAT_UP = {
  ATTACK_UP: 'attack', DEFENSE_UP: 'defense', SPEED_UP: 'speed', SP_ATTACK_UP: 'spAttack', SP_DEFENSE_UP: 'spDefense',
};

/**
 * A battler eats a Berry at once, whatever its HP: a stolen one (Pluck, Bug Bite), a flung one, or its own
 * (Stuff Cheeks, Teatime). A Berry with nothing to do is still eaten.
 * @param {import('../core/BattleContext.js').default} ctx
 * @param {import('../field/BattlerView.js').default} v - who eats it
 * @param {string} item - Berry item id
 */
export function eatBerry(ctx, v, item) {
  if (v.fainted) return;
  v.battler.battleData.ateBerry = true;
  const berry = getHeldItem(item, ctx.generation);
  const effect = berry?.holdEffect ?? '';
  const healed = amount => {
    if (v.hp >= v.maxHp || v.hasTag(VOLATILE.HEAL_BLOCK)) return;
    ctx.message('itemRestoredHealth', { pokemon: v, item });
    ctx.heal(v, Math.max(1, Math.floor(amount)), { cause: 'item', silent: true });
  };

  if (effect === 'RESTORE_HP') healed(restoredHp(berry, v.maxHp));
  else if (effect.startsWith('CONFUSE_')) healed(v.maxHp / berry.param);
  else if (CURES[effect]?.includes(v.status)) ctx.cureStatus(v);
  else if (effect === 'CURE_CONFUSION') ctx.removeTag(v, VOLATILE.CONFUSED);
  else if (effect === 'CURE_STATUS') {
    if (v.status) ctx.cureStatus(v);
    ctx.removeTag(v, VOLATILE.CONFUSED);
  } else if (STAT_UP[effect]) ctx.changeStatStages(v, { [STAT_UP[effect]]: 1 }, { self: true, source: v });
  else if (effect === 'CRITICAL_UP') ctx.addTag(v, VOLATILE.FOCUS_ENERGY);
  else if (effect === 'RANDOM_STAT_UP') {
    const stats = Object.values(STAT_UP).filter(s => (v.stages[s] ?? 0) < Mechanics.MAX_STAGE);
    if (stats.length) ctx.changeStatStages(v, { [stats[ctx.rng.int(stats.length, 'starfBerry')]]: 2 }, { self: true, source: v });
  } else if (effect === 'RESTORE_PP') {
    const slot = v.moveSlots.findIndex(m => m.id && m.pp < m.maxPp);
    if (slot >= 0) {
      ctx.restorePp(v, slot, berry.param);
      ctx.message('itemRestoredPp', { pokemon: v, item, move: v.moveSlots[slot].id });
    }
  }
}
