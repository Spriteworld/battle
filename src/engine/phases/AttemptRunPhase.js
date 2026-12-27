import { Mechanics } from '@spriteworld/data';
import Phase from '../core/Phase.js';

/**
 * Wild-battle escape (data/ Mechanics.rollEscape). Compares the runner's Speed stat with
 * the first enemy's, as pokeemerald TryRunFromBattle does with gBattleMons[].speed.
 */
export default class AttemptRunPhase extends Phase {
  static key = 'AttemptRun';

  constructor(battler) {
    super();
    this.battler = battler;
  }

  start(battle) {
    const side = this.battler.side;
    const foe = battle.field.opponentsOf(this.battler)[0];
    // Running from a raid (ruleset raid.canRun) is leaving it: it always works. So does running from an
    // unidentified ghost (pokefirered TryRunFromBattle).
    const escaped = !foe || battle.format === 'raid' || battle.ghostVeiled || Mechanics.rollEscape({
      playerSpeed: this.battler.stats.speed,
      enemySpeed: foe.stats.speed,
      attempts: side.runAttempts,
      ability: this.battler.abilityKeys,
      holdEffect: this.battler.holdEffect,
    }, battle.rng.port('escape'), battle.rules);

    if (escaped) {
      battle.emit('run:success', { battlerIndex: this.battler.battlerIndex });
      battle.message('gotAwaySafely');
      battle.end('run');
      return;
    }
    side.runAttempts += 1;
    battle.emit('run:fail', { battlerIndex: this.battler.battlerIndex, attempts: side.runAttempts });
    battle.message('cantEscape');
  }
}
