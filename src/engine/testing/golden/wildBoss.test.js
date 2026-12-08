import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Golden: a fixed-seed wild boss battle (boss format, boss HP segments) played to the end.
 * If this snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

describe('golden: wild boss', () => {
  test('Gen 3 Metagross + Swampert vs a 3-bar, 2-action Aggron boss, seed 63', () => {
    const h = new BattleHarness({
      seed: 63, generation: 3, format: 'boss',
      player: [mon('metagross', 65, ['meteor mash', 'psychic']), mon('swampert', 65, ['water gun', 'protect'])],
      enemy: [mon('aggron', 88, ['iron tail', 'take down', 'protect'], { boss: { segments: 3, actionsPerTurn: 2 } })],
    }).start();
    h.autoFight(60);
    expect(h.request.kind).toBe('end');
    expect(h.events('boss:segment-break').map(e => e.shieldsLeft)).toEqual([1, 0]);
    expect(h.events('stat:change').some(e => e.battlerIndex === 1 && e.delta > 0)).toBe(true);
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
