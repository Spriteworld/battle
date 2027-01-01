import { Abilities, STATUS } from '@spriteworld/data';
import Phase from '../core/Phase.js';
import { viewOf } from '../field/BattlerView.js';
import MovePhase from './MovePhase.js';

/**
 * Voluntary switch: withdraw the active battler and send in a party member.
 *
 * Pursuit: after the "come back" text, a foe that chose Pursuit against the switcher uses it
 * now, at double power, and loses its later turn (pokeemerald BattleScript_ActionSwitch →
 * jumpifnopursuitswitchdmg; pokecrystal BattleMonEntrance → PursuitSwitch).
 * - Gen 2: a full turn (it can still be fully paralysed, miss …).
 * - Gen 3: a sleeping or frozen pursuer waits for its turn; otherwise no cancel checks and no
 *   accuracy check.
 * If the switcher faints, the switch doesn't happen (a replacement comes in the usual way).
 */
export default class SwitchPhase extends Phase {
  static key = 'Switch';

  constructor(side, slot, partyIndex) {
    super();
    this.side = side;
    this.slot = slot;
    this.partyIndex = partyIndex;
  }

  start(battle) {
    const out = this.side.active(this.slot);
    const incoming = this.side.party[this.partyIndex];
    if (!out || out.isFainted() || incoming.isFainted() || incoming.isActive()) return;
    if (this.side.isPlayer) battle.message('playerWithdrew', { pokemon: out.name });
    else battle.message('trainerWithdrew', { trainer: this.side.name ?? 'TRAINER', pokemon: out.name });
    this.pursuit(battle, out);
    if (out.isFainted() || battle.ended) return;
    battle.emit('switch:out', { battlerIndex: out.battlerIndex, side: this.side.index, partyIndex: out.partyIndex });
    battle.sendOut(this.side, this.slot, this.partyIndex);
  }

  /** Run every queued foe Pursuit aimed at `out` now (in turn order). */
  pursuit(battle, out) {
    const phases = battle.queue.pending().filter(p => p instanceof MovePhase && isPursuitAt(battle, p, out));
    for (const phase of phases) {
      if (out.isFainted() || battle.ended) break;
      const pursuer = phase.battler;
      if (pursuer.isFainted() || !pursuer.isActive()) continue;
      if (battle.generation >= 3 && !battle.features.legendsStatus && (pursuer.status === STATUS.SLEEP || pursuer.status === STATUS.FROZEN)) continue;
      if (Abilities.isLoafing(viewOf(pursuer))) continue;
      battle.queue.removeWhere(p => p === phase);
      phase.command = { ...phase.command, pursuit: true, target: out.battlerIndex };
      phase.start(battle);
    }
  }
}

/** A foe's queued MovePhase whose chosen move is Pursuit, aimed at `out` (any foe in singles). */
function isPursuitAt(battle, phase, out) {
  if (phase.battler.side === out.side || phase.command?.type === 'run') return false;
  const slot = phase.command?.moveIndex >= 0 ? phase.battler.moves[phase.command.moveIndex] : null;
  if (slot?.def?.effect !== 'PURSUIT') return false;
  return battle.field.opponentsOf(phase.battler).length <= 1 || phase.command.target == null
    || phase.command.target === out.battlerIndex;
}
