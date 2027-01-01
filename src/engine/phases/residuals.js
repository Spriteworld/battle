import { Mechanics, STATUS } from '@spriteworld/data';
import { viewOf } from '../field/BattlerView.js';

/**
 * Residual-damage steps shared by the Gen 1/2 ResidualPhase and the Gen 3+ EndTurnPhase. Each
 * caller keeps its generation's order and conditions (when it runs, where the text goes); the
 * amounts and effects live here once.
 */

/** Whether a battler has frostbite: frozen, with the `legendsStatus` feature. */
export const hasFrostbite = (battle, b) => b.status === STATUS.FROZEN && !!battle.features.legendsStatus;

/**
 * Poison / Toxic / burn / frostbite damage for this tick. Toxic raises the counter first (n/16, max 15).
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} b
 * @returns {number}
 */
export function statusDamage(battle, b) {
  if (b.status === STATUS.TOXIC) {
    b.summon.toxicCounter = Math.min(15, b.summon.toxicCounter + 1);
    return Mechanics.residualDamage('TOXIC', b.maxHp, battle.rules, b.summon.toxicCounter);
  }
  if (b.status === STATUS.FROZEN) return Math.max(1, Math.floor(b.maxHp / 16)); // frostbite (hasFrostbite)
  return Mechanics.residualDamage(b.status === STATUS.BURN ? 'BURN' : 'POISON', b.maxHp, battle.rules);
}

/**
 * Leech Seed's drain: `dmg` off the seeded battler, then the seeder heals what it lost, or with
 * Liquid Ooze (pokeemerald BattleScript_LeechSeedTurnDrain) takes that much damage instead.
 * Gen 3 says "sapped" first (`textFirst`); Gen 1/2 say it after the drain.
 * @param {import('../Battle.js').default} battle
 * @param {import('../field/Battler.js').default} b - the seeded battler
 * @param {import('../field/Battler.js').default|null|undefined} seeder
 * @param {number} dmg
 * @param {{textFirst?: boolean}} [opts]
 * @returns {number} HP the seeded battler lost
 */
export function drainLeechSeed(battle, b, seeder, dmg, { textFirst = false } = {}) {
  const ctx = battle.ctx;
  const v = viewOf(b);
  const sapped = () => ctx.message('sappedBySeed', { pokemon: v });
  if (textFirst) sapped();
  const lost = ctx.damage(v, dmg, { cause: 'leechSeed', source: seeder ? viewOf(seeder) : undefined });
  const seederIn = seeder && !seeder.isFainted();
  if (seederIn && b.hasAbility('LIQUID_OOZE')) {
    if (!textFirst) sapped();
    ctx.message('suckedUpOoze');
    ctx.damage(viewOf(seeder), lost, { cause: 'liquidOoze', source: v });
    return lost;
  }
  if (seederIn) ctx.heal(viewOf(seeder), lost, { cause: 'leechSeed', source: v, silent: true });
  if (!textFirst) sapped();
  return lost;
}
