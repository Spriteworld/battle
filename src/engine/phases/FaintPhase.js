import { VOLATILE } from '@spriteworld/data';
import Phase from '../core/Phase.js';
import { viewOf } from '../field/BattlerView.js';
import { slotOfIndex } from '../field/BattleField.js';
import ExpPhase from './ExpPhase.js';
import { raidFaint } from '../field/raid.js';
import { faintLine } from '../field/trainerLines.js';
import { tryClearPrimalWeather } from '../abilities/abilities.js';

/**
 * A battler faints: event, text, slot emptied. A foe's faint queues ExpPhase (options.exp), which does
 * the end check itself once EXP is handed out. Once no other faint (or EXP) is pending, checks
 * whether either side is out of Pokémon (both out = draw, pokeemerald B_OUTCOME_DREW).
 * Replacements are sent in by EndTurnPhase. In a raid a player-side faint counts toward `faintLimit` and sets up
 * `reviveAfter` (field/raid.js).
 */
export default class FaintPhase extends Phase {
  static key = 'Faint';

  constructor(battler) {
    super();
    this.battler = battler;
  }

  start(battle) {
    const b = this.battler;
    if (!b.isActive()) return;
    battle.emit('faint', { battlerIndex: b.battlerIndex, side: b.side.index, partyIndex: b.partyIndex });
    battle.message('fainted', { pokemon: battle.nameOf(b) });
    const side = b.side.isPlayer ? 'player' : 'enemy';
    const { memory } = battle.ctx;
    memory[`fainted:${side}`] = battle.turn; // Retaliate
    memory[`faints:${side}`] = (memory[`faints:${side}`] ?? 0) + 1; // Last Respects
    // Gen 1: a faint on either side ends partial trapping (pokered resets USING_TRAPPING_MOVE).
    for (const o of battle.field.opponentsOf(b)) battle.ctx.removeTag(viewOf(o), VOLATILE.BINDING, { silent: true });
    const participants = [...b.summon.participants];
    const slot = slotOfIndex(b.battlerIndex);
    battle.field.vacate(b.side, slot);
    tryClearPrimalWeather(battle);
    if (raidFaint(battle, b, slot)) return;
    faintLine(battle, b);
    if (b.side === battle.field.enemy && battle.config.options.exp !== false) battle.queue.add(new ExpPhase(b, participants));

    if (battle.queue.find(p => p.key === FaintPhase.key || p.key === ExpPhase.key)) return;
    battle.checkEnd();
  }
}
