import Phase from '../core/Phase.js';
import { chooseCommand } from '../ai/EnemyAI.js';
import { bindingCommand, lockedCommand } from './CommandPhase.js';
import { roamerCommand } from './WildFleePhase.js';

/**
 * Picks a command for every active enemy battler. A boss with `actionsPerTurn` > 1 (boss
 * segments) that chose freely picks that many fight commands: the extras go in
 * `battle.extraCommands` with `extra: true`, and TurnStartPhase orders each on its own.
 * A Gen 1 partial-trapping enemy keeps
 * attacking (pokered SelectEnemyMove returns early), unless its target is switching out: the
 * player's switch happens before SelectEnemyMove and resets the bit, so it chooses freely.
 * A roaming Pokémon (`config.roamer`) flees instead of choosing a move, unless it is held.
 */
export default class EnemyCommandPhase extends Phase {
  static key = 'EnemyCommand';

  start(battle) {
    for (const b of battle.field.enemy.activeBattlers()) {
      const binding = bindingCommand(b);
      const targetSwitching = binding && battle.commands.get(binding.target)?.type === 'switch';
      const cmd = lockedCommand(b) ?? (targetSwitching ? null : binding)
        ?? roamerCommand(battle, b) ?? { ...chooseCommand(battle, b), battlerIndex: b.battlerIndex };
      battle.commands.set(b.battlerIndex, cmd);
      const free = cmd.type === 'fight' && !lockedCommand(b) && !binding;
      for (let i = 1; free && i < (b.boss?.actionsPerTurn ?? 1); i++) {
        const extra = chooseCommand(battle, b, { fightOnly: true });
        if (extra.type === 'fight') battle.extraCommands.push({ ...extra, battlerIndex: b.battlerIndex, extra: true });
      }
    }
  }
}
