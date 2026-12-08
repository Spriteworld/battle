import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';
import { aiReplacement } from '../ai/EnemyAI.js';

/**
 * Baton Pass: the user leaves and a party member takes its place with its stat stages and
 * passable volatiles (BattleField.place `batonPass`). There is no "come back" text, only
 * "Go! X!" (pokeemerald BattleScript_EffectBatonPass: openpartyscreen, switchoutabilities,
 * returntoball, switchindataupdate, switchinanim, switchineffects).
 *
 * The player picks the replacement (`request.kind === 'switch'`, `reason: 'batonPass'`;
 * response `{ partyIndex }` or `{ switches: [{ slot, partyIndex }] }`); the enemy sends its
 * first benched Pokémon. Several trainers on the player's side: the replacement comes from the user's trainer, and
 * an AI-played trainer passes to its first benched Pokémon.
 */
export default class BatonPassPhase extends Phase {
  static key = 'BatonPass';

  /** @param {import('../field/Battler.js').default} battler */
  constructor(battler) {
    super();
    this.battler = battler;
  }

  start(battle) {
    const b = this.battler;
    if (b.isFainted() || !b.isActive()) return undefined;
    this.side = b.side;
    this.slot = this.side.slots.indexOf(b.partyIndex);
    if (this.side.benchable(this.slot).length === 0) return undefined;
    return this.refreshRequest(battle);
  }

  refreshRequest(battle) {
    const options = this.side.benchable(this.slot).map(m => m.partyIndex);
    if (!this.side.isPlayer || this.side.isAi(this.slot)) {
      this.pass(battle, aiReplacement(battle, this.side, this.slot).partyIndex);
      return undefined;
    }
    return { request: { kind: 'switch', reason: 'batonPass', slots: [{ slot: this.slot, ...this.side.ownerTag(this.slot), options }] } };
  }

  resume(battle, response) {
    const pick = response?.switches?.find(s => s.slot === this.slot) ?? response?.switches?.[0] ?? response;
    const options = new Set(this.side.benchable(this.slot).map(m => m.partyIndex));
    if (!options.has(pick?.partyIndex)) throw new BattleError(`Can't send out party index ${pick?.partyIndex}`);
    this.pass(battle, pick.partyIndex);
  }

  pass(battle, partyIndex) {
    const out = this.battler;
    battle.emit('switch:out', { battlerIndex: out.battlerIndex, side: this.side.index, partyIndex: out.partyIndex, batonPass: true });
    battle.sendOut(this.side, this.slot, partyIndex, { batonPass: true });
  }
}
