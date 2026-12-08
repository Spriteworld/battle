import { MOVE_TARGET } from '@spriteworld/pokemon-data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { resolveTargets, choosableTargets } from './targeting.js';

/**
 * Targeting tables (M7): what the player may pick and what each MOVE_TARGET hits in a double,
 * from a player position (0) and an enemy position (3). Battler indexes: 0 / 2 player, 1 / 3 enemy.
 * The rng stub picks the last foe, so "random" targets are fixed.
 */
const field = format => new BattleHarness({
  generation: 3, format, type: 'trainer',
  player: format === 'double' ? [mon('pikachu', 50, ['tackle']), mon('pikachu', 50, ['tackle'])] : [mon('pikachu', 50, ['tackle'])],
  enemy: format === 'double' ? [mon('rattata', 50, ['tackle']), mon('rattata', 50, ['tackle'])] : [mon('rattata', 50, ['tackle'])],
}).start().battle.field;
const rng = { pick: list => list[list.length - 1] };
const hits = (f, user, target, chosen) => resolveTargets(f, f.battler(user), target, chosen, rng).map(b => b.battlerIndex);

// target: [choosable from 0, hits from 0 with no pick, with 2 picked, with 3 picked, choosable from 3, hits from 3]
const T = MOVE_TARGET;
const DOUBLES = {
  [T.USER]:              [[], [0], [0], [0], [], [3]],
  [T.OTHER]:             [[1, 3, 2], [3], [2], [3], [0, 2, 1], [2]],
  [T.ALL_OTHERS]:        [[], [1, 2, 3], [1, 2, 3], [1, 2, 3], [], [0, 1, 2]],
  [T.NEAR_OTHER]:        [[1, 3, 2], [3], [2], [3], [0, 2, 1], [2]],
  [T.ALL_NEAR_OTHERS]:   [[], [1, 2, 3], [1, 2, 3], [1, 2, 3], [], [0, 1, 2]],
  [T.NEAR_ENEMY]:        [[1, 3], [3], [2], [3], [0, 2], [2]],
  [T.ALL_NEAR_ENEMIES]:  [[], [1, 3], [1, 3], [1, 3], [], [0, 2]],
  [T.RANDOM_NEAR_ENEMY]: [[], [3], [3], [3], [], [2]],
  [T.ALL_ENEMIES]:       [[], [1, 3], [1, 3], [1, 3], [], [0, 2]],
  [T.ATTACKER]:          [[], [3], [2], [3], [], [2]],
  [T.NEAR_ALLY]:         [[2], [2], [2], [2], [1], [1]],
  [T.ALLY]:              [[], [2], [2], [2], [], [1]],
  [T.USER_OR_NEAR_ALLY]: [[0, 2], [0], [2], [0], [3, 1], [3]],
  [T.USER_AND_ALLIES]:   [[], [0, 2], [0, 2], [0, 2], [], [1, 3]],
  [T.ALL]:               [[], [0, 1, 2, 3], [0, 1, 2, 3], [0, 1, 2, 3], [], [0, 1, 2, 3]],
  [T.USER_SIDE]:         [[], [0], [0], [0], [], [3]],
  [T.ENEMY_SIDE]:        [[], [0], [0], [0], [], [3]],
  [T.BOTH_SIDES]:        [[], [0], [0], [0], [], [3]],
  [T.PARTY]:             [[], [0], [0], [0], [], [3]],
  [T.CURSE]:             [[], [3], [2], [3], [], [2]],
};

describe('targeting tables', () => {
  test('every MOVE_TARGET is in the doubles table', () => {
    expect(Object.keys(DOUBLES).sort()).toEqual(Object.values(MOVE_TARGET).sort());
  });

  test.each(Object.entries(DOUBLES))('doubles: %s', (target, [pick0, none, chose2, chose3, pick3, from3]) => {
    const f = field('double');
    expect(choosableTargets(f, f.battler(0), target)).toEqual(pick0);
    expect(hits(f, 0, target, undefined)).toEqual(none);
    expect(hits(f, 0, target, 2)).toEqual(chose2);
    expect(hits(f, 0, target, 3)).toEqual(chose3);
    expect(choosableTargets(f, f.battler(3), target)).toEqual(pick3);
    expect(hits(f, 3, target, undefined)).toEqual(from3);
  });

  test('singles: nothing to pick, one-foe moves hit the foe, ally moves hit nothing', () => {
    const f = field('single');
    for (const target of Object.values(MOVE_TARGET)) expect(choosableTargets(f, f.battler(0), target)).toEqual([]);
    expect(hits(f, 0, T.NEAR_OTHER)).toEqual([1]);
    expect(hits(f, 0, T.ALL_NEAR_OTHERS)).toEqual([1]);
    expect(hits(f, 0, T.ALL)).toEqual([0, 1]);
    expect(hits(f, 0, T.NEAR_ALLY)).toEqual([]);
    expect(hits(f, 0, T.USER_OR_NEAR_ALLY)).toEqual([0]);
  });

  test('a fainted pick goes to the other foe, unless retargetFaintedTargets is off', () => {
    const f = field('double');
    f.battler(1).hp = 0;
    expect(hits(f, 0, T.NEAR_OTHER, 1)).toEqual([3]);
    expect(resolveTargets(f, f.battler(0), T.NEAR_OTHER, 1, rng, { retargetFaintedTargets: false })).toEqual([]);
  });
});
