import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Golden: a fixed-seed wild single played to the end with scripted commands.
 * If this snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

describe('golden: wild single', () => {
  test('Gen 3 Treecko vs wild Poochyena, seed 2024', () => {
    const h = new BattleHarness({
      seed: 2024, generation: 3,
      player: [mon('treecko', 7, ['pound', 'leer', 'absorb'], { nature: 'ADAMANT', ivs: { attack: 31, speed: 31, hp: 20 } })],
      enemy: [mon('poochyena', 6, ['tackle', 'howl'])],
    }).start();
    h.autoFight(30);
    expect(h.request.kind).toBe('end');
    expect(h.log.map(compact)).toMatchSnapshot();
  });

  test('Gen 1 Pikachu vs wild Rattata, seed 7', () => {
    const h = new BattleHarness({
      seed: 7, generation: 1,
      player: [mon('pikachu', 9, ['thunder shock', 'growl'], { ivs: { attack: 9, defense: 8, speed: 12, special: 10 } })],
      enemy: [mon('rattata', 8, ['tackle', 'tail whip'])],
    }).start();
    h.autoFight(30);
    expect(h.request.kind).toBe('end');
    expect(h.log.map(compact)).toMatchSnapshot();
  });

  test('Gen 3 wild catch: Leer, then Poké Balls until caught, seed 99', () => {
    const bag = { poke_ball: 10 };
    const h = new BattleHarness({
      seed: 99, generation: 3,
      player: [mon('treecko', 10, ['pound', 'leer'], { nature: 'MODEST' })],
      enemy: [mon('zigzagoon', 4, ['tackle', 'growl'])],
      playerSide: { name: 'MAY', bag },
    }).start();
    h.fight(1);
    for (let i = 0; i < 10 && h.request.kind === 'commands'; i++) h.throwBall();
    expect(h.request.result.outcome).toBe('caught');
    expect(h.request.result.caught.spec.species).toBe('zigzagoon');
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
