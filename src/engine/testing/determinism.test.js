import Battle from '../Battle.js';
import { playRandom } from './fuzz.js';

describe('Battle determinism', () => {
  test.each([1, 2, 3])('same seed and responses give the same event log (gen %i)', gen => {
    const a = playRandom(Battle, { seed: 1234, generation: gen });
    const b = playRandom(Battle, { seed: 1234, generation: gen });
    expect(b.battle.log.all).toEqual(a.battle.log.all);
  });

  test('Battle.replay rebuilds the same log from config and command log', () => {
    const { battle } = playRandom(Battle, { seed: 99, format: 'double' });
    const { config, commandLog } = battle.serialize();
    const replayed = Battle.replay(config, commandLog);
    expect(replayed.log.all).toEqual(battle.log.all);
    expect(replayed.getState()).toEqual(battle.getState());
  });

  test('Battle.replay plays back trainers dropping out and joining back (raid)', () => {
    let flips = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { battle, responses } = playRandom(Battle, { seed, format: 'raid', type: 'wild', trainers: true });
      flips += responses.filter(r => r.setController).length;
      const { config, commandLog } = battle.serialize();
      expect(commandLog).toEqual(responses);
      expect(Battle.replay(config, commandLog).log.all).toEqual(battle.log.all);
    }
    expect(flips).toBeGreaterThan(0);
  });

  test('different seeds diverge', () => {
    const a = playRandom(Battle, { seed: 1 });
    const b = playRandom(Battle, { seed: 2 });
    expect(b.battle.log.all).not.toEqual(a.battle.log.all);
  });
});
