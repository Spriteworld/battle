import { MOVE_TARGET, VOLATILE } from '@spriteworld/pokemon-data';
import BattleHarness, { mon } from './testing/BattleHarness.js';
import { resolveTargets, choosableTargets, lightningRodTarget } from './moves/targeting.js';

/**
 * Triple battles (M7b): adjacency, the Shift command and auto-centring, after Showdown (sim/battle.ts
 * isAdjacent / getRandomTarget, side.ts chooseShift, battle.ts endTurn). Battler indexes: player 0 / 2 / 4,
 * enemy 1 / 3 / 5; each edge faces the far edge, so 0 reaches 2, 3 and 5 but not 1 or 4.
 */
const T = MOVE_TARGET;
const triple = ({ player, enemy, ...config } = {}) => new BattleHarness({
  generation: 3, format: 'triple', type: 'trainer', seed: 1,
  player: player ?? [0, 1, 2].map(() => mon('pikachu', 50, ['tackle'])),
  enemy: enemy ?? [0, 1, 2].map(() => mon('rattata', 50, ['tackle'])),
  ...config,
}).start();
const rng = { pick: list => list[list.length - 1] };
const hits = (f, user, target, chosen) => resolveTargets(f, f.battler(user), target, chosen, rng).map(b => b.battlerIndex);

describe('triple targeting', () => {
  // target: [choosable from 0, hits from 0 with no pick, with 1 (the far foe) picked, choosable from 2 (centre), hits from 2]
  const TRIPLES = {
    [T.NEAR_OTHER]:        [[3, 5, 2], [5], [5], [1, 3, 5, 0, 4], [5]],
    [T.OTHER]:             [[1, 3, 5, 2, 4], [5], [1], [1, 3, 5, 0, 4], [5]],
    [T.NEAR_ENEMY]:        [[3, 5], [5], [5], [1, 3, 5], [5]],
    [T.RANDOM_NEAR_ENEMY]: [[], [5], [5], [], [5]],
    [T.ATTACKER]:          [[], [5], [1], [], [5]],
    [T.ALL_NEAR_ENEMIES]:  [[], [3, 5], [3, 5], [], [1, 3, 5]],
    [T.ALL_ENEMIES]:       [[], [1, 3, 5], [1, 3, 5], [], [1, 3, 5]],
    [T.ALL_NEAR_OTHERS]:   [[], [2, 3, 5], [2, 3, 5], [], [0, 1, 3, 4, 5]],
    [T.ALL_OTHERS]:        [[], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [], [0, 1, 3, 4, 5]],
    [T.NEAR_ALLY]:         [[2], [2], [2], [0, 4], [0]],
    [T.ALLY]:              [[], [2], [2], [], [0]],
    [T.USER_AND_ALLIES]:   [[], [0, 2, 4], [0, 2, 4], [], [0, 2, 4]],
  };

  test.each(Object.entries(TRIPLES))('%s', (target, [pick0, none, chose1, pick2, from2]) => {
    const f = triple().battle.field;
    expect(choosableTargets(f, f.battler(0), target)).toEqual(pick0);
    expect(hits(f, 0, target, undefined)).toEqual(none);
    expect(hits(f, 0, target, 1)).toEqual(chose1);
    expect(choosableTargets(f, f.battler(2), target)).toEqual(pick2);
    expect(hits(f, 2, target, undefined)).toEqual(from2);
  });

  test('a far ally isn\'t a NEAR_ALLY pick: the move goes to the adjacent one', () => {
    const f = triple().battle.field;
    expect(hits(f, 0, T.NEAR_ALLY, 4)).toEqual([2]);
  });

  test('Surf from an edge hits the two foes it faces', () => {
    const b = triple({ player: [0, 1, 2].map(() => mon('pikachu', 50, ['surf'])) });
    b.fight(0, 0, 0);
    expect(b.events('move:use').find(e => e.battlerIndex === 0).targets).toEqual([3, 5]);
  });

  test('Follow Me draws only moves that can reach its user', () => {
    const f = triple().battle.field;
    f.battler(1).summon.tags[VOLATILE.FOLLOW_ME] = { turns: 1 };
    expect(hits(f, 0, T.NEAR_OTHER, 3)).toEqual([3]); // the far foe can't draw a near move
    expect(hits(f, 0, T.OTHER, 3)).toEqual([1]); // … but draws one that reaches anyone
    expect(hits(f, 4, T.NEAR_OTHER, 3)).toEqual([1]); // 4 faces 1
  });

  test('Lightning Rod draws only an Electric move that can reach the holder', () => {
    const f = triple({ enemy: [mon('pikachu', 50, ['tackle'], { ability: 'LIGHTNING_ROD' }), mon('rattata', 50, ['tackle']), mon('rattata', 50, ['tackle'])] }).battle.field;
    const order = [0, 1, 2, 3, 4, 5];
    const shock = { type: 'ELECTRIC', target: T.NEAR_OTHER };
    expect(lightningRodTarget(f, f.battler(0), shock, 3, order)).toBeNull();
    expect(lightningRodTarget(f, f.battler(4), shock, 3, order)?.battlerIndex).toBe(1);
    expect(lightningRodTarget(f, f.battler(0), { type: 'ELECTRIC', target: T.OTHER }, 3, order)?.battlerIndex).toBe(1);
  });
});

describe('the Shift command', () => {
  test('only a triple\'s edge slots may shift', () => {
    expect(triple().request.slots.map(s => !!s.canShift)).toEqual([true, false, true]);
    const double = new BattleHarness({
      generation: 3, format: 'double', type: 'trainer',
      player: [mon('pikachu', 50, ['tackle']), mon('pikachu', 50, ['tackle'])],
      enemy: [mon('rattata', 50, ['tackle']), mon('rattata', 50, ['tackle'])],
    }).start();
    expect(double.request.slots.some(s => s.canShift)).toBe(false);
    expect(() => triple().fight(0, { type: 'shift' }, 0)).toThrow(/can't shift/);
  });

  test('an edge Pokémon swaps places with the centre one', () => {
    const b = triple({ player: ['jolteon', 'pikachu', 'raichu'].map(s => mon(s, 50, ['splash'])) });
    const [jolteon, pikachu] = b.players();
    b.fight({ type: 'shift' }, 0, 0);
    expect(b.messages()).toContain('JOLTEON moved to the center!');
    expect(b.events('switch:shift')).toEqual([expect.objectContaining({
      battlerIndex: 2, from: 0, side: 0, slot: 1, partyIndex: 0, otherPartyIndex: 1,
    })]);
    expect(b.players()).toEqual([pikachu, jolteon, expect.anything()]);
    expect([jolteon.battlerIndex, pikachu.battlerIndex]).toEqual([2, 0]);
    expect(b.request.slots.map(s => [s.name, !!s.canShift])).toEqual([['PIKACHU', true], ['JOLTEON', false], ['RAICHU', true]]);
  });

  test('a shift is ordered like a priority-0 move: after Quick Attack, before a slower Tackle', () => {
    const b = triple({
      player: [mon('jolteon', 50, ['splash']), mon('pikachu', 5, ['splash']), mon('pikachu', 5, ['splash'])],
      enemy: [mon('rattata', 5, ['quick attack']), mon('rattata', 5, ['splash']), mon('rattata', 5, ['splash'])],
    });
    b.fight({ type: 'shift' }, 0, 0);
    const seq = b.events().filter(e => e.type === 'switch:shift' || (e.type === 'move:use' && e.side === 1)).map(e => e.type === 'switch:shift' ? 'shift' : e.battlerIndex);
    expect(seq).toEqual([1, 'shift', 3, 5]);
  });

  test('effects follow the Pokémon: stored battler indexes swap with it', () => {
    const b = triple();
    const { field } = b.battle;
    const [left] = b.players();
    b.enemy(0).summon.tags[VOLATILE.TRAPPED] = { sourceIndex: 0 };
    b.enemy(1).summon.tags[VOLATILE.INFATUATED] = { sourceIndex: 2 };
    left.turn.lastHitBy = 3;
    b.battle.shift(left, 1);
    expect(b.enemy(0).getTag(VOLATILE.TRAPPED).sourceIndex).toBe(2);
    expect(b.enemy(1).getTag(VOLATILE.INFATUATED).sourceIndex).toBe(0);
    expect(left.turn.lastHitBy).toBe(3);
    expect(field.battler(2)).toBe(left);
  });

  test('a Pokémon may shift into an empty centre', () => {
    const b = triple();
    const { field } = b.battle;
    const [left] = b.players();
    field.vacate(field.player, 1);
    b.battle.shift(left, 1);
    expect(b.players()).toEqual([null, left, expect.anything()]);
    expect(b.events('switch:shift').at(-1)).toMatchObject({ battlerIndex: 2, from: 0, otherPartyIndex: null });
  });
});

describe('auto-centring', () => {
  test('the last two Pokémon, out of reach of each other, both move to the centre', () => {
    // The centre's Self-Destruct takes out everyone but the two sturdy edge Pokémon, which can't reach each other.
    const b = triple({
      player: [mon('snorlax', 100, ['tackle']), mon('voltorb', 5, ['self-destruct']), mon('pikachu', 5, ['splash'], { hp: 1 })],
      enemy: [mon('snorlax', 100, ['tackle']), mon('rattata', 5, ['splash'], { hp: 1 }), mon('rattata', 5, ['splash'], { hp: 1 })],
    });
    b.fight(0, 0, 0);
    expect(b.messages().filter(m => m.endsWith('moved to the center!'))).toEqual(['SNORLAX moved to the center!', 'Foe SNORLAX moved to the center!']);
    expect(b.players()[1]?.species).toBe(b.enemies()[1]?.species);
    expect(b.request.slots.map(s => s.slot)).toEqual([1]);
    b.fight({ moveIndex: 0, slot: 1 });
    expect(b.events('move:use').at(-1).targets).toHaveLength(1);
  });

  test('not while either side has a Pokémon left to send in', () => {
    const b = triple({
      player: [mon('snorlax', 100, ['tackle']), mon('voltorb', 5, ['self-destruct']), mon('pikachu', 5, ['splash'], { hp: 1 }), mon('pidgey', 5, ['splash'])],
      enemy: [mon('snorlax', 100, ['tackle']), mon('rattata', 5, ['splash'], { hp: 1 }), mon('rattata', 5, ['splash'], { hp: 1 })],
    });
    b.fight(0, 0, 0);
    expect(b.events('switch:shift')).toEqual([]);
  });
});
