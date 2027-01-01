import { SIDE_CONDITION, STATUS, Mechanics } from '@spriteworld/data';

/**
 * What a battler meets as it comes in: a Healing Wish or Lunar Dance waiting in its slot, then the entry
 * hazards on its side.
 * @param {import('../Battle.js').default} battle
 * @param {import('./Battler.js').default} b
 */
export function entryHazards(battle, b) {
  if (b.isFainted()) return;
  healingWish(battle, b);
  for (const hazard of [spikes, stealthRock, toxicSpikes, stickyWeb]) {
    if (b.isFainted()) return;
    hazard(battle, b, battle.ctx);
  }
}

/** Healing Wish / Lunar Dance: full HP and no status; Lunar Dance (`pp`) refills PP too. */
function healingWish(battle, b) {
  const { ctx } = battle;
  const wish = ctx.slotEffect(b.battlerIndex, SIDE_CONDITION.HEALING_WISH);
  if (!wish) return;
  const v = ctx.view(b);
  const spentPp = !!wish.pp && b.moves.some(m => m.pp < m.maxPp);
  // Gen 8: it waits for one it can help.
  if (battle.generation >= 8 && b.hp >= b.maxHp && !b.status && !spentPp) return;
  ctx.removeSlotEffect(b.battlerIndex, SIDE_CONDITION.HEALING_WISH);
  ctx.message(wish.pp ? 'lunarDanceCame' : 'healingWishCame', { pokemon: v });
  ctx.heal(v, b.maxHp, { cause: 'healingWish', silent: true });
  if (b.status) ctx.cureStatus(v, { silent: true });
  if (spentPp) b.moves.forEach((m, slot) => ctx.restorePp(v, slot, m.maxPp));
}

/**
 * Spikes (pokeemerald: maxHp / (5 − layers) × … → 1/8, 1/6, 1/4; Gen 2 always 1/8). Only what stands on the
 * ground is hurt.
 */
function spikes(battle, b, ctx) {
  const state = b.side.conditions[SIDE_CONDITION.SPIKES];
  const v = ctx.view(b);
  if (!state || !ctx.isGrounded(v)) return;
  // One layer, 1/8; with the useModernSpikes battle feature, 1/8, 1/6, 1/4 by layers.
  const divisor = Mechanics.feature(battle.rules, 'useModernSpikes') ? [8, 6, 4][Math.min(3, state.layers ?? 1) - 1] : 8;
  ctx.message('hurtBySpikes', { pokemon: v });
  ctx.damage(v, Math.max(1, Math.floor(b.maxHp / divisor)), { cause: 'spikes' });
}

/** Stealth Rock: 1/8 of max HP times the Rock matchup. */
function stealthRock(battle, b, ctx) {
  if (!b.side.conditions[SIDE_CONDITION.STEALTH_ROCK]) return;
  const v = ctx.view(b);
  if (b.hasAbility('MAGIC_GUARD')) return;
  const matchup = Mechanics.getTypeEffectiveness('ROCK', b.types, battle.rules);
  ctx.message('hurtByStealthRock', { pokemon: v });
  ctx.damage(v, Math.max(1, Math.floor((b.maxHp * matchup) / 8)), { cause: 'stealthRock' });
}

/** Toxic Spikes: poison, or bad poison with two layers; a Poison type on the ground clears them. */
function toxicSpikes(battle, b, ctx) {
  const state = b.side.conditions[SIDE_CONDITION.TOXIC_SPIKES];
  const v = ctx.view(b);
  if (!state || !ctx.isGrounded(v)) return;
  if (b.types.includes('POISON')) {
    ctx.removeSideCondition(b.side.index, SIDE_CONDITION.TOXIC_SPIKES);
    return;
  }
  ctx.trySetStatus(v, (state.layers ?? 1) >= 2 ? STATUS.TOXIC : STATUS.POISON);
}

/** Sticky Web: Speed falls one stage. */
function stickyWeb(battle, b, ctx) {
  const state = b.side.conditions[SIDE_CONDITION.STICKY_WEB];
  const v = ctx.view(b);
  if (!state || !ctx.isGrounded(v)) return;
  ctx.message('caughtInStickyWeb', { pokemon: v });
  const source = ctx.battler(state.sourceIndex ?? -1);
  ctx.changeStatStages(v, { speed: -1 }, source && source.side !== v.side ? { source } : {});
}
