import Phase from '../core/Phase.js';
import { useBagItem, useTrainerItem } from '../items/bagItems.js';

/**
 * A bag item (`{type:'item'}` command; see items/bagItems.js), or an AI trainer's item (`trainerItem: true`,
 * ai/trainerItems.js). Runs with switching and running, before any move.
 */
export default class ItemPhase extends Phase {
  static key = 'Item';

  constructor(battler, command) {
    super();
    this.battler = battler;
    this.command = command;
  }

  start(battle) {
    if (this.battler.isFainted() || !this.battler.isActive()) return;
    if (this.command.trainerItem) useTrainerItem(battle, this.battler, this.command);
    else useBagItem(battle, this.battler, this.command);
  }
}
