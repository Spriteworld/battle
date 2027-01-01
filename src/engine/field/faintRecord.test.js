import BattleHarness, { mon } from '../testing/BattleHarness.js';

const battle = (o = {}) => new BattleHarness({
  generation: 3, type: 'wild', player: [mon('bulbasaur', 10, ['splash'], { hp: 1 }), mon('pikachu', 10, ['splash'])],
  enemy: [mon('raticate', 28, ['tackle'])], options: { exp: false }, seed: 1, ...o,
}).start();
const faints = h => h.battle.buildResult('run').faints;

describe('BattleResult.faints', () => {
  test('a foe\'s move: that foe, wild or a trainer\'s', () => {
    const h = battle();
    expect(faints(h)).toEqual([]);
    h.forceHit().forceNoCrit().fight(0);
    expect(faints(h)).toEqual([{ partyIndex: 0, cause: 'move', foe: { species: 20, level: 28, wild: true } }]);

    const t = battle({ type: 'trainer', enemySide: { name: 'ERIKA' } }).forceHit().forceNoCrit().fight(0);
    expect(faints(t)[0].foe).toMatchObject({ species: 20, wild: false });
  });

  test('a burn: the foe it was facing', () => {
    const h = battle({
      player: [mon('bulbasaur', 10, ['splash'], { hp: 1, status: 'BURNED' }), mon('pikachu', 10, ['splash'])],
      enemy: [mon('raticate', 28, ['splash'])],
    }).fight(0);
    expect(faints(h)).toEqual([{ partyIndex: 0, cause: 'burn', foe: { species: 20, level: 28, wild: true } }]);
  });
});
