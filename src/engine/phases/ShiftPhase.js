import Phase from '../core/Phase.js';
import { slotOfIndex } from '../field/BattleField.js';

/**
 * Triple battles: the Shift command. An edge Pokémon swaps places with the centre ally (or moves to an
 * empty centre), and that is its turn (Showdown `case 'shift'`: nothing happens when it has fainted
 * or left the field). See Battle.shift.
 */
export default class ShiftPhase extends Phase {
  static key = 'Shift';

  /** @param {import('../field/Battler.js').default} battler */
  constructor(battler) {
    super();
    this.battler = battler;
  }

  start(battle) {
    const b = this.battler;
    if (!b.isActive() || b.isFainted()) return;
    const centre = Math.floor(b.side.slots.length / 2);
    if (slotOfIndex(b.battlerIndex) === centre) return;
    battle.shift(b, centre);
  }
}
