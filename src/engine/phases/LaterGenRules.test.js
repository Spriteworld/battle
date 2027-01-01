import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { viewOf } from '../field/BattlerView.js';

/** Move rules that change in Gens 4–8 (and binding turns in every generation from 2), in real battles (data's laterGenAttrs.test.js covers each rule alone). */

/** The player's Mew (level 60) against a slower level 50 foe. */
const duel = (generation, moves, foe = {}, spec = {}) => new BattleHarness({
  generation, type: 'wild', seed: 1,
  player: [mon('mew', 60, moves, spec)],
  enemy: [mon(foe.species ?? 'snorlax', 50, foe.moves ?? ['splash'], foe.spec ?? {})],
}).start();
const steady = h => h.forceHit(6).forceNoCrit(6).forceRoll(...Array(6).fill(0));
const dealt = (h, index, cause = 'move') => h.events('damage')
  .filter(e => e.battlerIndex === index && e.cause === cause).map(e => e.amount);

describe('binding moves', () => {
  // [generation, lowest roll, highest roll]: how often the target is hurt
  test.each([[2, 2, 5], [3, 2, 5], [4, 2, 5], [5, 4, 5]])('Gen %i: hurt %i to %i times', (gen, least, most) => {
    const times = roll => {
      const h = duel(gen, ['wrap', 'splash']);
      h.forceHit().forceNoCrit().forceRoll(gen === 2 ? 255 : 0).force('bindTurns', roll).fight(0);
      for (let i = 0; i < 7; i++) h.fight(1);
      expect(h.enemy().hasTag('BOUND')).toBe(false);
      return dealt(h, 1, 'bind').length;
    };
    expect([times(0), times(gen >= 5 ? 1 : 3)]).toEqual([least, most]);
  });

  test.each([[5, 16], [6, 8]])('Gen %i: 1/%i of max HP a turn', (gen, part) => {
    const h = steady(duel(gen, ['wrap']));
    h.fight(0);
    const tick = Math.floor(h.enemy().maxHp / part);
    expect(h.events('damage').filter(e => e.battlerIndex === 1).map(e => e.amount)).toContain(tick);
  });
});

describe('sound moves and Substitute', () => {
  const shout = gen => {
    const h = steady(duel(gen, ['hyper voice']));
    h.battle.ctx.addTag(viewOf(h.enemy()), 'SUBSTITUTE', { hp: 20 }, { silent: true });
    h.fight(0);
    return h;
  };

  test('Gen 5: the Substitute takes it', () => {
    const h = shout(5);
    expect(h.enemy().hp).toBe(h.enemy().maxHp);
    expect(h.events('substitute:damage')).toHaveLength(1);
  });

  test('Gen 6: it goes through and leaves the Substitute up', () => {
    const h = shout(6);
    expect(dealt(h, 1)).toHaveLength(1);
    expect(h.events('substitute:damage')).toHaveLength(0);
    expect(h.enemy().getTag('SUBSTITUTE').hp).toBe(20);
  });
});

describe('Jump Kick into an immune target', () => {
  const kick = gen => {
    const h = steady(duel(gen, ['jump kick'], { species: 'gengar' }));
    h.fight(0);
    return h;
  };

  test('Gen 3: no crash', () => {
    expect(dealt(kick(3), 0, 'crash')).toEqual([]);
  });

  test('Gen 4: half the target\'s max HP; Gen 5: half the user\'s', () => {
    const four = kick(4);
    expect(dealt(four, 0, 'crash')).toEqual([Math.floor(four.enemy().maxHp / 2)]);
    const five = kick(5);
    expect(dealt(five, 0, 'crash')).toEqual([Math.floor(five.player().maxHp / 2)]);
  });
});

test('Struggle costs a quarter of max HP in Gen 4, even with Magic Guard', () => {
  const h = steady(duel(4, ['struggle'], {}, { ability: 'MAGIC_GUARD' }));
  h.fight(0);
  expect(dealt(h, 0, 'recoil')).toEqual([Math.floor(h.player().maxHp / 4)]);
});

test('Spit Up is stronger with more stored', () => {
  const hit = count => {
    const h = steady(duel(4, ['spit up']));
    h.battle.ctx.addTag(viewOf(h.player()), 'STOCKPILE', { count, defense: 0, spDefense: 0 }, { silent: true });
    h.fight(0);
    return dealt(h, 1)[0];
  };
  expect(hit(3)).toBeGreaterThan(hit(1) * 2);
});

test('Sheer Cold has no effect on Ice types from Gen 7', () => {
  const h = duel(7, ['sheer cold'], { species: 'lapras' });
  h.forceHit(2).fight(0);
  expect(h.enemy().hp).toBe(h.enemy().maxHp);
});
