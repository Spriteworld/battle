import Phase from '../core/Phase.js';
import FaintSwitchPhase from './FaintSwitchPhase.js';
import ShiftOfferPhase, { shiftOffered } from './ShiftOfferPhase.js';
import { flushPendingAbilities } from '../abilities/abilities.js';
import { raidTurnEnd } from '../field/raid.js';
import { aiReplacement } from '../ai/EnemyAI.js';

/**
 * Last step of a turn, queued by EndTurnPhase after any residual faints: emits `turn:end`,
 * then refills empty slots. The player chooses (FaintSwitchPhase); the enemy trainer sends
 * its next Pokémon (with battle style SHIFT, after offering the player a switch: ShiftOfferPhase). A replacement can faint on arrival (Spikes), so each round queues another
 * refill (without `turn:end`) until no slot that can be filled is empty. The enemy's AI picks its replacements. Several trainers on the player's side:
 * a slot is refilled from its own trainer's party. A raid checks its turn limit and revives first (field/raid.js).
 */
export default class ReplaceFaintedPhase extends Phase {
  static key = 'ReplaceFainted';

  /** @param {{refill?: boolean}} [opts] - refill: a follow-up round (no `turn:end`) */
  constructor({ refill = false } = {}) {
    super();
    this.refill = refill;
  }

  start(battle) {
    if (!this.refill) battle.emit('turn:end', {});
    if (battle.ended) return;
    if (!this.refill && raidTurnEnd(battle)) return;

    const { player, enemy } = battle.field;
    const playerSlots = emptySlots(player);
    const enemySlots = emptySlots(enemy);
    if (!playerSlots.length && !enemySlots.length) {
      // Every slot is settled: pending Intimidate / Trace, then Forecast.
      flushPendingAbilities(battle);
      return;
    }
    if (playerSlots.length) battle.queue.add(new FaintSwitchPhase(playerSlots));

    // The enemy's AI picks each replacement (ai/switching.js): the first benched one, or by matchup with `switching`.
    const taken = new Set();
    const sends = [];
    for (const slot of enemySlots) {
      const next = aiReplacement(battle, enemy, slot, taken);
      if (!next) continue;
      taken.add(next.partyIndex);
      sends.push({ slot, partyIndex: next.partyIndex });
    }
    // Battle style SHIFT: the player hears who comes next and may switch first (ShiftOfferPhase sends them).
    if (sends.length && !playerSlots.length && shiftOffered(battle)) battle.queue.add(new ShiftOfferPhase(sends));
    else for (const { slot, partyIndex } of sends) battle.sendOut(enemy, slot, partyIndex);
    // Runs after the switch-ins and any faints they caused.
    battle.queue.add(new ReplaceFaintedPhase({ refill: true }));
  }
}

/** Empty slots that the side can refill: each needs a benched Pokémon (its trainer's) not already counted. */
function emptySlots(side) {
  const counted = new Set();
  const out = [];
  side.slots.forEach((p, slot) => {
    if (p >= 0) return;
    const next = side.benchable(slot).find(b => !counted.has(b.partyIndex));
    if (!next) return;
    counted.add(next.partyIndex);
    out.push(slot);
  });
  return out;
}
