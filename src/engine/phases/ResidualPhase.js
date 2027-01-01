import { Mechanics, STATUS, VOLATILE } from '@spriteworld/data';
import Phase from '../core/Phase.js';
import { viewOf } from '../field/BattlerView.js';
import { statusDamage, hasFrostbite, drainLeechSeed } from './residuals.js';

/**
 * Gen 1/2 residual damage after each action (TurnStartPhase queues one after every move,
 * switch or failed run, for the side's Pokémon in that slot at the time).
 * - Gen 1 (pokered HandlePoisonBurnLeechSeed): poison / burn (1/16, Toxic × counter), then
 *   Leech Seed (1/16, and × the Toxic counter, which goes up again: the Leech Seed glitch).
 * - Gen 2 (pokecrystal ResidualDamage): poison / burn (1/8, Toxic 1/16 × counter), Leech Seed
 *   (1/8), Nightmare (1/4), Curse (1/4).
 * Poison / burn text comes before the damage; the others after it. Skipped when either side's
 * Pokémon has fainted (both games jump to the faint handler first). Gen 3+ does all of this in
 * EndTurnPhase.
 */
export default class ResidualPhase extends Phase {
  static key = 'Residual';

  /**
   * @param {import('../field/BattleSide.js').default} side
   * @param {number} slot
   */
  constructor(side, slot) {
    super();
    this.side = side;
    this.slot = slot;
  }

  start(battle) {
    if (battle.ended) return;
    const b = this.side.active(this.slot);
    if (!b || b.isFainted() || battle.field.opponentsOf(b).length === 0) return;
    const ctx = battle.ctx;
    const gen = battle.generation;
    const v = viewOf(b);
    const alive = () => !b.isFainted() && b.isActive();
    const toxic = b.status === STATUS.TOXIC;

    if (b.status === STATUS.POISON || toxic || b.status === STATUS.BURN) {
      const burn = b.status === STATUS.BURN;
      const dmg = statusDamage(battle, b);
      ctx.message(burn ? 'hurtByBurn' : 'hurtByPoison', { pokemon: v });
      ctx.damage(v, dmg, { cause: burn ? 'burn' : 'poison' });
    }

    if (hasFrostbite(battle, b)) {
      ctx.message('hurtByFrostbite', { pokemon: v });
      ctx.damage(v, statusDamage(battle, b), { cause: 'frostbite' });
    }

    if (alive() && b.hasTag(VOLATILE.SEEDED)) {
      const seeder = battle.field.battler(b.getTag(VOLATILE.SEEDED).sourceIndex);
      const dmg = toxic && Mechanics.feature(battle.rules, 'faithfulBugsGen1') // the Leech Seed glitch
        ? statusDamage(battle, b)
        : Math.max(1, Math.floor(b.maxHp / (gen === 1 ? 16 : 8)));
      drainLeechSeed(battle, b, seeder, dmg);
    }

    if (gen < 2) return;

    if (alive() && b.hasTag(VOLATILE.NIGHTMARE)) {
      if (b.status === STATUS.SLEEP) {
        ctx.damage(v, Math.max(1, Math.floor(b.maxHp / 4)), { cause: 'nightmare' });
        ctx.message('lockedInNightmare', { pokemon: v });
      } else {
        ctx.removeTag(v, VOLATILE.NIGHTMARE, { silent: true });
      }
    }

    if (alive() && b.hasTag(VOLATILE.CURSED)) {
      ctx.damage(v, Math.max(1, Math.floor(b.maxHp / 4)), { cause: 'curse' });
      ctx.message('afflictedByCurse', { pokemon: v });
    }
  }
}
