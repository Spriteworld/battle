import Phase from '../core/Phase.js';
import { viewOf } from '../field/BattlerView.js';
import { bossBoosts } from '../field/bossSegments.js';

/**
 * A wild boss's stat boosts for the shields it lost (boss segments; PokeRogue unshifts a
 * StatStageChangePhase the same way). Queued by BattleContext.damage, so it runs after the
 * action that broke them. Each shield raises a stat picked by weight (the boss's stats) by 1, or 2
 * for the last shields (data's bossSegmentBoostStages). Nothing happens if the boss fainted or left.
 */
export default class BossBoostPhase extends Phase {
  static key = 'BossBoost';

  /**
   * @param {import('../field/Battler.js').default} battler
   * @param {number[]} broken - The segment index after each broken shield
   */
  constructor(battler, broken) {
    super();
    this.battler = battler;
    this.broken = [...broken];
  }

  start(battle) {
    const b = this.battler;
    if (battle.ended || b.isFainted() || !b.isActive()) return;
    const changes = bossBoosts(battle, b, this.broken);
    if (Object.keys(changes).length) battle.ctx.changeStatStages(viewOf(b), changes, { self: true, certain: true });
  }
}
