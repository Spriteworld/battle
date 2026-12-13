import Phase from '../core/Phase.js';
import BattleError from '../core/BattleError.js';

/**
 * Battle style SHIFT (`options.battleStyle: 'shift'`): in a single trainer battle, when the foe's Pokémon faints and
 * the trainer has another, the player is told which one comes next and may switch first, for free
 * (pokeemerald BattleScript_FaintedMonTryChooseAnother: "{trainer} is about to use {pokemon}." /
 * "Will {player} change POKéMON?"). Then the trainer sends its Pokémon out. Queued by ReplaceFaintedPhase, which
 * decides when the offer applies (`shiftOffered`) and has already picked the trainer's replacements.
 *
 * Request: `{ kind: 'switch', reason: 'shift', optional: true, player, incoming: { partyIndex, name },
 * slots: [{ slot, options }] }`. Response: `{ switches: [{ slot, partyIndex }] }` (or `{ partyIndex }`) to switch,
 * `{ switches: [] }` (or `{ partyIndex: null }`) to keep the Pokémon in.
 */
export default class ShiftOfferPhase extends Phase {
  static key = 'ShiftOffer';

  /** @param {Array<{slot:number, partyIndex:number}>} sends - the enemy trainer's picked replacements */
  constructor(sends) {
    super();
    this.sends = sends;
  }

  start(battle) {
    const enemy = battle.field.enemy;
    const next = enemy.party[this.sends[0].partyIndex];
    battle.message('trainerAboutToUse', { trainer: enemy.name ?? 'TRAINER', pokemon: next.name });
    return this.refreshRequest(battle);
  }

  /** Re-asked after `setController`: an AI-played slot isn't offered the switch. */
  refreshRequest(battle) {
    if (!this.options(battle).length) {
      this.sendEnemy(battle);
      return undefined;
    }
    return { request: this.request(battle) };
  }

  /** The bench the player may switch to. */
  options(battle) {
    return switchOptions(battle);
  }

  request(battle) {
    const { partyIndex } = this.sends[0];
    return {
      kind: 'switch', reason: 'shift', optional: true,
      player: battle.playerName,
      incoming: { partyIndex, name: battle.field.enemy.party[partyIndex].name },
      slots: [{ slot: 0, options: this.options(battle) }],
    };
  }

  resume(battle, response) {
    const pick = (response?.switches ?? [response])[0];
    const partyIndex = pick?.partyIndex;
    if (partyIndex != null) {
      if (!this.options(battle).includes(partyIndex)) throw new BattleError(`Can't send out party index ${partyIndex}`);
      const side = battle.field.player;
      const out = side.active(0);
      battle.message('playerWithdrew', { pokemon: out.name });
      battle.emit('switch:out', { battlerIndex: out.battlerIndex, side: side.index, partyIndex: out.partyIndex });
      battle.sendOut(side, 0, partyIndex);
    }
    if (!battle.ended) this.sendEnemy(battle);
  }

  sendEnemy(battle) {
    const enemy = battle.field.enemy;
    for (const { slot, partyIndex } of this.sends) {
      if (enemy.slots[slot] < 0) battle.sendOut(enemy, slot, partyIndex);
    }
  }
}

/**
 * Whether the SHIFT offer applies: battle style `shift`, a single trainer battle, and the player's Pokémon is still
 * standing (a fainted one is replaced the usual way) with someone to switch to (pokeemerald jumpifcantswitch:
 * otherwise there's no "about to use" text either). Trapping doesn't stop it.
 */
export function shiftOffered(battle) {
  const { config } = battle;
  if (config.options.battleStyle !== 'shift' || config.type !== 'trainer' || config.format !== 'single') return false;
  return switchOptions(battle).length > 0;
}

/** The bench the player may switch to (none when the slot is AI-played or its Pokémon is gone). */
function switchOptions(battle) {
  const side = battle.field.player;
  const active = side.active(0);
  if (!active || active.isFainted() || side.isAi(0)) return [];
  return side.benchable(0).map(b => b.partyIndex);
}
