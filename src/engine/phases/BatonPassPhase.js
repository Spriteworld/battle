import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';
import { VOLATILE } from '@spriteworld/data';
import { aiReplacement } from '../ai/EnemyAI.js';

/**
 * Baton Pass: the user leaves and a party member takes its place with its stat stages and
 * passable volatiles (BattleField.place `batonPass`). There is no "come back" text, only
 * "Go! X!" (pokeemerald BattleScript_EffectBatonPass: openpartyscreen, switchoutabilities,
 * returntoball, switchindataupdate, switchinanim, switchineffects).
 *
 * U-turn, Volt Switch, Flip Turn, Parting Shot and Gen 8 Teleport use it with `batonPass: false`: a plain
 * switch ("X went back!", `reason: 'pivot'`).
 *
 * Shed Tail (`shedTail`) hands on nothing but the substitute it made.
 *
 * The player picks the replacement (`request.kind === 'switch'`, `reason: 'batonPass'`;
 * response `{ partyIndex }` or `{ switches: [{ slot, partyIndex }] }`); the enemy's
 * AI picks its own (`aiReplacement`). Several trainers on the player's side: the replacement comes from the user's
 * trainer, and an AI-played one picks as the enemy's does.
 */
export default class BatonPassPhase extends Phase {
  static key = 'BatonPass';

  /**
   * @param {import('../field/Battler.js').default} battler
   * @param {{batonPass?: boolean, shedTail?: boolean}} [opts] - batonPass false: U-turn and its kin, which hand
   *   nothing on; shedTail: only the substitute
   */
  constructor(battler, { batonPass = true, shedTail = false } = {}) {
    super();
    this.battler = battler;
    this.batonPass = batonPass;
    this.shedTail = shedTail;
  }

  start(battle) {
    const b = this.battler;
    if (b.isFainted() || !b.isActive()) return undefined;
    // U-turn took the last foe down: the battle is over, nobody is asked.
    if (!this.batonPass && battle.field.sides[1 - b.side.index].party.every(m => m.isFainted())) return undefined;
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
    return { request: { kind: 'switch', reason: this.batonPass ? 'batonPass' : 'pivot', slots: [{ slot: this.slot, ...this.side.ownerTag(this.slot), options }] } };
  }

  resume(battle, response) {
    const pick = response?.switches?.find(s => s.slot === this.slot) ?? response?.switches?.[0] ?? response;
    const options = new Set(this.side.benchable(this.slot).map(m => m.partyIndex));
    if (!options.has(pick?.partyIndex)) throw new BattleError(`Can't send out party index ${pick?.partyIndex}`);
    this.pass(battle, pick.partyIndex);
  }

  pass(battle, partyIndex) {
    const out = this.battler;
    if (!this.batonPass) battle.message('wentBack', { pokemon: battle.nameOf(out) });
    battle.emit('switch:out', { battlerIndex: out.battlerIndex, side: this.side.index, partyIndex: out.partyIndex, ...(this.batonPass ? { batonPass: true } : {}) });
    const substitute = this.shedTail ? out.getTag(VOLATILE.SUBSTITUTE) : null;
    battle.sendOut(this.side, this.slot, partyIndex, { batonPass: this.batonPass, substitute });
  }
}
