import { Mechanics, givePokerusRandomly, spreadPokerus } from '@spriteworld/data';
import Phase from '../core/Phase.js';
import { trainerSays } from '../field/trainerLines.js';

/**
 * Final text, money, Pickup and the `battle:end` event. Battle.result is built here.
 *
 * On a win (pokeemerald BattleScript_LocalTrainerBattleWon / BattleScript_PayDayMoneyAndPickUpItems,
 * pokered EndOfBattle, pokecrystal CheckPayDay): the trainer's prize money, then the Pay Day coins, both
 * ×prizeMultiplier (Amulet Coin), then Pickup. Losing costs no money here: the game charges it after the
 * battle (pokeemerald DoWhiteOut).
 *
 * A trainer battle won or lost first emits `trainer:return` (the trainer comes back on screen), then the trainer's
 * `enemy.text.defeat` / `enemy.text.victory` line (field/trainerLines.js; the mid-battle lines are said there too).
 * A loss then says the player whited out, unless `options.whiteOut` is false (a battle the story goes on from).
 *
 * Then, whatever the outcome, Pokérus (pokeemerald ReturnFromBattleToOverworld: RandomlyGivePartyPokerus, then
 * PartySpreadPokerus) on the player's party, Gen 2+, unless `options.pokerus` is false. New infections emit
 * `pokemon:pokerus` and come back in `result.party[i].pokerus`.
 */
export default class BattleEndPhase extends Phase {
  static key = 'BattleEnd';

  constructor(outcome) {
    super();
    this.outcome = outcome;
  }

  start(battle) {
    const { enemy } = battle.field;
    const lost = this.outcome === 'lose' || this.outcome === 'draw';
    if (!enemy.wild && (this.outcome === 'win' || lost)) battle.emit('trainer:return', { side: 1 });
    if (this.outcome === 'win') {
      if (!enemy.wild) {
        battle.message('playerDefeatedTrainer', { trainer: enemy.name ?? 'TRAINER' });
        trainerSays(battle, 'defeat');
      }
      this.giveMoney(battle);
      this.pickup(battle);
    }
    if (lost) {
      if (!enemy.wild) trainerSays(battle, 'victory');
      // `options.whiteOut: false` is a battle the story carries on from (pokefirered's early rival battle,
      // BATTLE_TYPE_TRAINER + early rival: no white-out text, the game handles the loss).
      if (battle.config.options.whiteOut !== false) battle.message('playerWhitedOut', { player: battle.playerName });
    }
    this.pokerus(battle);
    battle.result = battle.buildResult(this.outcome);
    for (const e of battle.result.pendingEvolutions) battle.emit('evolution:pending', { ...e });
    battle.emit('battle:end', { outcome: this.outcome, turns: battle.turn });
  }

  /** Prize money (enemy.prizeMoney, trainer battles) and Pay Day coins, each doubled by an Amulet Coin. */
  giveMoney(battle) {
    const prize = battle.field.enemy.wild ? 0 : (battle.config.enemy.prizeMoney ?? 0) * battle.prizeMultiplier;
    if (prize > 0) {
      battle.prizeMoney = prize;
      battle.emit('money:gain', { source: 'prize', amount: prize });
      battle.message('playerGotMoney', { player: battle.playerName, amount: prize });
    }
    const payDay = battle.money * battle.prizeMultiplier;
    if (payDay > 0) {
      battle.payDayMoney = payDay;
      battle.emit('money:gain', { source: 'payDay', amount: payDay });
      battle.message('pickedUpPayDayMoney', { player: battle.playerName, amount: payDay });
    }
  }

  /**
   * Pokérus after the battle, on each human player's own party in party order (data givePokerusRandomly and
   * spreadPokerus, on the `pokerus` port of the battle stream). AI-played partner trainers are skipped.
   */
  pokerus(battle) {
    if (battle.config.options.pokerus === false || battle.generation < 2) return;
    const side = battle.field.player;
    const owners = battle.config.ownersTagged
      ? side.trainers.filter(t => t.controller !== 'ai').map(t => t.id)
      : [null];
    const rng = battle.rng.port('pokerus');
    for (const owner of owners) {
      const members = side.party
        .filter(b => owner === null || b.owner === owner)
        .sort((a, b) => a.partyIndex - b.partyIndex);
      const specs = members.map(b => ({ pokerus: b.spec.pokerus ?? null }));
      const given = givePokerusRandomly(specs, rng, battle.rules);
      const spread = spreadPokerus(given.party, rng, battle.rules);
      const infected = new Set([given.infected, ...spread.infected].filter(i => i != null));
      for (const i of infected) {
        const b = members[i];
        b.spec = { ...b.spec, pokerus: spread.party[i].pokerus };
        battle.emit('pokemon:pokerus', { side: 0, partyIndex: b.partyIndex, pokerus: { ...b.spec.pokerus } });
      }
    }
  }

  /**
   * Pickup (pokeemerald / pokefirered Cmd_pickup): each party Pokémon whose own ability is Pickup and that
   * holds nothing may find an item (fainted ones too). It becomes the Pokémon's held item; no text.
   */
  pickup(battle) {
    const rng = battle.rng.port('pickup');
    for (const b of battle.field.player.party) {
      const saved = b.summon?.saved;
      const ability = saved && 'ability' in saved ? saved.ability : b.ability;
      const passive = saved && 'passive' in saved ? saved.passive : b.passive;
      if ((ability !== 'PICKUP' && passive !== 'PICKUP') || b.partyItem) continue;
      const item = Mechanics.rollPickup({ level: b.ownLevel }, rng, battle.rules);
      if (!item) continue;
      b.partyItem = item;
      battle.emit('item:pickup', { side: 0, partyIndex: b.partyIndex, item });
    }
  }
}
