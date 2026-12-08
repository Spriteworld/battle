import { Mechanics } from '@spriteworld/pokemon-data';
import BattleHarness, { mon } from './BattleHarness.js';

describe('BattleHarness.autoFight', () => {
  test('gives up new moves and sends in the next Pokémon until the battle ends', () => {
    // Bulbasaur is one EXP short of 15 (PoisonPowder, Sleep Powder) with four moves; Caterpie faints first.
    const h = new BattleHarness({
      generation: 3, seed: 1, type: 'trainer', enemySide: { name: 'JOEY' },
      player: [mon('caterpie', 2, ['string_shot'], { hp: 1 }),
        mon('bulbasaur', 14, ['tackle', 'growl', 'leech_seed', 'vine_whip'], { exp: Mechanics.expForLevel('MEDIUM_SLOW', 15) - 1 })],
      enemy: [mon('rattata', 3, ['tackle']), mon('rattata', 3, ['tackle'])],
    }).start();
    h.autoFight(50);
    expect(h.request.kind).toBe('end');
    expect(h.messages()).toEqual(expect.arrayContaining(['Go! BULBASAUR!', 'BULBASAUR did not learn POISON POWDER.']));
    expect(h.battle.outcome).toBe('win');
  });
});
