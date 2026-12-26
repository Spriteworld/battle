import { VOLATILE } from '@spriteworld/data';
import Battle from './Battle.js';
import BattleError from './core/BattleError.js';
import BattleHarness, { mon } from './testing/BattleHarness.js';

/** Reordering moves in battle (the party summary's MOVES page): Battle.swapMoves / Battler.swapMoves. */

const duel = () => new BattleHarness({
  generation: 3, type: 'wild',
  player: [mon('bulbasaur', 10, ['tackle', 'growl', 'vine whip']), mon('pidgey', 8, ['gust', 'sand attack'])],
  enemy: [mon('rattata', 3, ['tail whip'])],
}).start();

const ids = moves => moves.map(m => m.id);

describe('Battle.swapMoves', () => {
  test('swaps the active Pokémon\'s moves with their PP, takes no turn, and the menu\'s request follows', () => {
    const h = duel();
    const b = h.battle.field.player.party[0];
    const [tackle, growl] = b.moves;
    tackle.pp = 7;
    const request = h.battle.request;
    const turn = h.battle.turn;
    h.battle.swapMoves(0, 0, 1);
    expect(ids(b.moves)).toEqual([growl.id, tackle.id, b.moves[2].id]);
    expect(b.moves[1].pp).toBe(7);
    expect(h.battle.turn).toBe(turn);
    // The request a menu already holds shows the new order.
    expect(request.slots[0].moves.map(m => m.id)).toEqual(ids(b.moves));
    expect(request.slots[0].moves[1]).toMatchObject({ moveIndex: 1, pp: 7 });
    // Slot 0 is Growl now.
    h.forceHit(1).fight(0);
    expect(h.messages().join(' ')).toMatch(/used GROWL/i);
  });

  test('a benched Pokémon\'s moves, kept in the result', () => {
    const h = duel();
    const pidgey = h.battle.field.player.party[1];
    const before = ids(pidgey.moves);
    h.battle.swapMoves(1, 1, 0);
    expect(ids(pidgey.moves)).toEqual([before[1], before[0]]);
    h.run();
    expect(ids(h.battle.result.party[1].moves)).toEqual([before[1], before[0]]);
  });

  test('the swap is in the command log, so a replay has it', () => {
    const h = duel();
    h.battle.swapMoves(0, 0, 2);
    h.forceHit(1).fight(0);
    const { config, commandLog } = h.battle.serialize();
    const again = Battle.replay(config, commandLog);
    expect(ids(again.field.player.party[0].moves)).toEqual(ids(h.battle.field.player.party[0].moves));
    expect(again.turn).toBe(h.battle.turn);
  });

  test('Encore and a locked-in move follow the move they point at', () => {
    const h = duel();
    const b = h.battle.field.player.party[0];
    b.summon.tags[VOLATILE.ENCORE] = { moveId: b.moves[0].id, moveIndex: 0, turns: 2 };
    b.summon.lastCommand = { type: 'fight', moveIndex: 2 };
    h.battle.swapMoves(0, 0, 2);
    expect(b.summon.tags[VOLATILE.ENCORE].moveIndex).toBe(2);
    expect(b.summon.lastCommand.moveIndex).toBe(0);
  });

  test('a transformed Pokémon reorders only its own moves, not the copied ones', () => {
    const h = duel();
    const b = h.battle.field.player.party[0];
    const own = ids(b.moves);
    b.saveForSummon('species');
    b.saveForSummon('moves');
    b.moves = [b.moves[2], b.moves[0]];
    const copied = ids(b.moves);
    h.battle.swapMoves(0, 0, 1);
    expect(ids(b.baseMoves)).toEqual([own[1], own[0], own[2]]);
    expect(ids(b.moves)).toEqual(copied);
  });

  test('refused outside the command choice, for a bad slot or Pokémon, changing nothing', () => {
    const h = duel();
    const b = h.battle.field.player.party[0];
    const before = ids(b.moves);
    expect(() => h.battle.swapMoves(0, 0, 3)).toThrow(BattleError);
    expect(() => h.battle.swapMoves(5, 0, 1)).toThrow('No Pokémon at party index 5');
    expect(ids(b.moves)).toEqual(before);
    expect(h.battle.commandLog).toEqual([]);
    h.run();
    expect(() => h.battle.swapMoves(0, 0, 1)).toThrow('only be reordered while choosing commands');
  });
});
