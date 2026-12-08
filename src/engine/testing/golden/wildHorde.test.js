import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Golden: a fixed-seed wild horde (1v5) under a world ruleset that allows hordes in Gen 3: Surf clears
 * the horde down to one, then balls are thrown at the last one (ruleset horde.catchWhenOneLeft).
 * If this snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

describe('golden: wild horde', () => {
  test('Gen 3 Swampert vs four Zigzagoon and a Lotad (Surf does it a quarter), caught once it is the last, seed 64', () => {
    const h = new BattleHarness({
      seed: 64, generation: 3, format: 'horde', type: 'wild',
      ruleset: { formats: ['single', 'double', 'horde'], horde: { catchWhenOneLeft: true } },
      player: [mon('swampert', 40, ['surf', 'tackle'])],
      enemy: [...Array.from({ length: 4 }, () => mon('zigzagoon', 7, ['tackle', 'growl'])), mon('lotad', 24, ['astonish', 'growl'])],
      playerSide: { bag: { great_ball: 10 } },
    }).start();
    const standing = () => h.enemies().filter(e => e && !e.isFainted()).length;
    for (let i = 0; i < 10 && standing() > 1 && h.request.kind === 'commands'; i++) {
      expect(() => h.throwBall('great_ball')).toThrow(/more than one wild Pokémon/);
      h.fight(0);
    }
    expect(standing()).toBe(1);
    for (let i = 0; i < 10 && h.request.kind === 'commands'; i++) h.throwBall('great_ball');
    expect(h.request.kind).toBe('end');
    expect(h.events('catch:success')).toHaveLength(1);
    expect(h.events('catch:success')[0]).toMatchObject({ target: 9, species: 'lotad' });
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
