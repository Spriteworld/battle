import Phase from '../core/Phase.js';
import { trapState } from './CommandPhase.js';

/**
 * A roaming Pokémon (`config.roamer`) leaves the battle: outcome `fled`. Whatever caught hold of it earlier in the
 * turn (Mean Look, a binding move) stops it, with "Can't escape!" (pokefirered HandleAction_Run, the opponent's side).
 * A trapping ability doesn't: the foe's is asked only when it makes up its mind (`roamerCommand`).
 */
export default class WildFleePhase extends Phase {
  static key = 'WildFlee';

  constructor(battler) {
    super();
    this.battler = battler;
  }

  start(battle) {
    const { battler } = this;
    if (battler.isFainted()) return;
    if (trapState(battle, battler).run === 'fail') {
      battle.message('cantEscape');
      return;
    }
    battle.emit('run:success', { battlerIndex: battler.battlerIndex });
    battle.message('wildFled', { pokemon: battler.name });
    battle.end('fled');
  }
}

/**
 * A roaming Pokémon's command: to flee, every turn it isn't held (pokefirered AI_Roaming: bound, kept in by Mean Look,
 * or facing Shadow Tag or Arena Trap). Null when it is held, or the battle has no roamer: it then fights.
 * @returns {{type: 'flee', battlerIndex: number}|null}
 */
export function roamerCommand(battle, battler) {
  if (!battle.config.roamer || trapState(battle, battler).run) return null;
  return { type: 'flee', battlerIndex: battler.battlerIndex };
}
