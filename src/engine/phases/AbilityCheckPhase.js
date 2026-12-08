import Phase from '../core/Phase.js';
import { flushPendingAbilities } from '../abilities/abilities.js';
import { actionEndItems } from '../items/heldItems.js';

/**
 * After an action, once its faints are handled (pokeemerald HandleFaintedMonActions case 6):
 * pending Intimidate, then Trace, then battler 0's held item (ITEMEFFECT_NORMAL, moveTurn TRUE),
 * then Forecast. Gen 3+ only.
 */
export default class AbilityCheckPhase extends Phase {
  static key = 'AbilityCheck';

  start(battle) {
    if (battle.ended) return;
    flushPendingAbilities(battle);
    actionEndItems(battle);
  }
}
