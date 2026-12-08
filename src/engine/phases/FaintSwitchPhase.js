import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';
import { aiReplacement } from '../ai/EnemyAI.js';

/**
 * Player picks replacements for fainted battlers (`request.kind === 'switch'`).
 * Response: `{ switches: [{ slot, partyIndex }] }`, or `{ partyIndex }` for one slot.
 *
 * Several trainers on the player's side: each slot is refilled from its own trainer's Pokémon (its `options`;
 * `owner` on the entry when trainers were given). Only human-played slots are asked; an AI-played slot sends its
 * trainer's first benched Pokémon, like an enemy trainer. With no human slot the phase doesn't ask.
 */
export default class FaintSwitchPhase extends Phase {
  static key = 'FaintSwitch';

  /** @param {number[]} slots */
  constructor(slots) {
    super();
    this.slots = slots;
  }

  /** The slots still empty that a person picks for. */
  humanSlots(battle) {
    const side = battle.field.player;
    return this.slots.filter(slot => side.slots[slot] < 0 && !side.isAi(slot));
  }

  request(battle) {
    const side = battle.field.player;
    return {
      kind: 'switch', reason: 'faint',
      slots: this.humanSlots(battle).map(slot => ({ slot, ...side.ownerTag(slot), options: side.benchable(slot).map(b => b.partyIndex) })),
    };
  }

  start(battle) {
    return this.refreshRequest(battle);
  }

  refreshRequest(battle) {
    if (this.humanSlots(battle).length === 0) {
      this.sendAi(battle);
      return undefined;
    }
    return { request: this.request(battle) };
  }

  resume(battle, response) {
    const side = battle.field.player;
    const slots = this.humanSlots(battle);
    let list = response?.switches ?? [response];
    if (slots.length === 1) list = list.map(s => ({ slot: slots[0], ...s }));
    const used = new Set();
    const picks = slots.map(slot => {
      const s = list.find(x => x?.slot === slot);
      if (!s) throw new BattleError(`Missing replacement for slot ${slot}`);
      const options = side.benchable(slot).map(b => b.partyIndex);
      if (!options.includes(s.partyIndex) || used.has(s.partyIndex)) throw new BattleError(`Can't send out party index ${s.partyIndex}`);
      used.add(s.partyIndex);
      return s;
    });
    for (const s of picks) battle.sendOut(side, s.slot, s.partyIndex);
    this.sendAi(battle);
  }

  /** AI-played empty slots: the trainer's AI picks (the first benched Pokémon, or by matchup with `switching`). */
  sendAi(battle) {
    const side = battle.field.player;
    for (const slot of this.slots) {
      if (side.slots[slot] >= 0 || !side.isAi(slot)) continue;
      const next = aiReplacement(battle, side, slot);
      if (next) battle.sendOut(side, slot, next.partyIndex);
    }
  }
}
