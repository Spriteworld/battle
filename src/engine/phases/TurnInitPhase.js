import Phase from '../core/Phase.js';
import CommandPhase from './CommandPhase.js';
import EnemyCommandPhase from './EnemyCommandPhase.js';
import TurnStartPhase from './TurnStartPhase.js';
import SafariPhase from './SafariPhase.js';
import { turnStartItems } from '../items/heldItems.js';
import { slotOfIndex } from '../field/BattleField.js';
import { startLine } from '../field/trainerLines.js';

/**
 * Starts a turn: resets per-turn data and queues command collection (a Safari battle's whole turn is SafariPhase).
 * Triples first auto-centre (Showdown endTurn): when each side has one Pokémon left in all and the two
 * can't reach each other, both move to the centre.
 */
export default class TurnInitPhase extends Phase {
  static key = 'TurnInit';

  start(battle) {
    autoCentre(battle);
    battle.turn += 1;
    // The enemy trainer's `start` line, once both leads are out (field/trainerLines.js).
    if (battle.turn === 1) startLine(battle);
    battle.log.turn = battle.turn;
    battle.commands.clear();
    battle.extraCommands = [];
    for (const b of battle.field.activeBattlers()) {
      b.resetTurnData();
      if (b.summon.firstTurn > 0) b.summon.firstTurn -= 1;
    }
    battle.emit('turn:start', {});
    if (battle.safari) {
      battle.queue.add(new SafariPhase());
      return;
    }
    // Gen 2 Berserk Gene / Amulet Coin before the commands (pokecrystal HandleBerserkGene).
    turnStartItems(battle);
    battle.queue.add(new CommandPhase(), new EnemyCommandPhase(), new TurnStartPhase());
  }
}

/** Triples: "X moved to the center!" for each of the last two Pokémon when they aren't adjacent. */
export function autoCentre(battle) {
  const { field } = battle;
  if (field.adjacency !== 'line') return;
  const last = field.sides.map(s => (s.benchable().length === 0 ? s.activeBattlers() : []));
  if (!last.every(l => l.length === 1)) return;
  const [p, e] = last.map(l => l[0]);
  if (field.isAdjacent(p, e)) return;
  for (const b of [p, e]) {
    const centre = Math.floor(b.side.slots.length / 2);
    if (slotOfIndex(b.battlerIndex) !== centre) battle.shift(b, centre);
  }
}
