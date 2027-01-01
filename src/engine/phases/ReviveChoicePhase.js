import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';

/**
 * Revival Blessing: the user's trainer picks a fainted party member, which comes back with half its max HP
 * and no status. It stays on the bench.
 *
 * The player picks (`request.kind === 'switch'`, `reason: 'revive'`, the fainted members as `options`; response
 * `{ partyIndex }` or `{ switches: [{ slot, partyIndex }] }`); an AI takes its highest-level one.
 */
export default class ReviveChoicePhase extends Phase {
  static key = 'ReviveChoice';

  /** @param {import('../field/Battler.js').default} battler - the move's user */
  constructor(battler) {
    super();
    this.battler = battler;
  }

  /** Fainted members a battler's trainer can bring back (one still on the field is waiting for its faint text). */
  static candidates(battler) {
    const { side } = battler;
    const several = side.trainers?.length > 1;
    return side.party.filter(b => b.isFainted() && !b.caught && !b.isActive() && (!several || b.owner === battler.owner));
  }

  start(battle) {
    this.side = this.battler.side;
    this.slot = this.side.slots.indexOf(this.battler.partyIndex);
    if (!ReviveChoicePhase.candidates(this.battler).length) return undefined;
    return this.refreshRequest(battle);
  }

  refreshRequest(battle) {
    const fainted = ReviveChoicePhase.candidates(this.battler);
    if (this.slot < 0 || !this.side.isPlayer || this.side.isAi(this.slot)) {
      this.revive(battle, fainted.reduce((best, b) => (b.level > best.level ? b : best)));
      return undefined;
    }
    const options = fainted.map(b => b.partyIndex);
    return { request: { kind: 'switch', reason: 'revive', slots: [{ slot: this.slot, ...this.side.ownerTag(this.slot), options }] } };
  }

  resume(battle, response) {
    const pick = response?.switches?.find(s => s.slot === this.slot) ?? response?.switches?.[0] ?? response;
    const b = ReviveChoicePhase.candidates(this.battler).find(m => m.partyIndex === pick?.partyIndex);
    if (!b) throw new BattleError(`Can't revive party index ${pick?.partyIndex}`);
    this.revive(battle, b);
  }

  revive(battle, b) {
    b.hp = Math.max(1, Math.floor(b.maxHp / 2));
    b.status = null;
    b.statusTurns = 0;
    battle.emit('heal', {
      battlerIndex: b.battlerIndex, side: b.side.index, partyIndex: b.partyIndex, amount: b.hp, hp: b.hp, maxHp: b.maxHp,
      cause: 'revive', source: null,
    });
    battle.message('revivedAndReady', { pokemon: b.name });
  }
}
