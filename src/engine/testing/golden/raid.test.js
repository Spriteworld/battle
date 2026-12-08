import BattleHarness, { mon } from '../BattleHarness.js';
import { TEST_RULESET } from '../testRuleset.js';

/**
 * Golden: a fixed-seed raid (one human trainer, three AI) with the raid rules on, played to the end: a revival,
 * the boss beaten, then everyone with a ball throws one at it.
 * The AI trainers use `ai: 'random'`: their own AI (smart) is covered in ai/ai.test.js.
 * If this snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

describe('golden: raid', () => {
  test('Gen 3 four trainers (one human) vs a 2-bar Snorlax, revive after 1 turn, seed 2', () => {
    const h = new BattleHarness({
      seed: 2, generation: 3, format: 'raid', type: 'wild',
      ruleset: { ...TEST_RULESET, raid: { turnLimit: 10, reviveAfter: 1, faintLimit: 4 } },
      playerSide: {
        trainers: [
          { id: 'red', party: [mon('machamp', 42, ['cross chop', 'rock slide'])], bag: { poke_ball: 3, great_ball: 1 } },
          { id: 'blue', party: [mon('alakazam', 40, ['psychic', 'recover'])], bag: { ultra_ball: 1 }, controller: 'ai', ai: 'random' },
          { id: 'green', party: [mon('jolteon', 40, ['thunderbolt', 'double kick'])], controller: 'ai', ai: 'random' },
          { id: 'yellow', party: [mon('pikachu', 38, ['thunderbolt', 'quick attack'])], bag: { poke_ball: 1 }, controller: 'ai', ai: 'random' },
        ],
      },
      // The partners keep the M2 random AI so this golden follows the raid rules, not AI changes (docs/AI.md).
      enemy: [mon('snorlax', 60, ['body slam', 'earthquake', 'yawn'], { boss: { segments: 2 } })],
    }).start();
    h.autoFight(40);
    const { result } = h.request;
    expect(result.outcome).toBe('win');
    expect(h.events('raid:revive')).toHaveLength(1);
    expect(result.trainers.map(t => [t.id, t.caught.length])).toEqual([['red', 0], ['blue', 0], ['green', 0], ['yellow', 1]]);
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
