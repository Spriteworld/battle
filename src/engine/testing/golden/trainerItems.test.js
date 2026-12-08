import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Golden: a fixed-seed Gen 3 trainer battle against the `trainer` AI with items (enemy.items, ai/trainerItems.js),
 * played to the end: an X item on the lead's first turn, a heal low on HP, and the later items kept until the
 * trainer is down to its last Pokémon.
 * If this snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

describe('golden: trainer items', () => {
  test('Gen 3 single vs a trainer with X Defend, Super Potion, Full Heal and Hyper Potion, seed 4', () => {
    const h = new BattleHarness({
      seed: 4, generation: 3, format: 'single', type: 'trainer',
      player: [mon('blaziken', 40, ['blaze kick', 'sky uppercut', 'slash'])],
      enemy: [
        mon('graveler', 30, ['rock throw', 'magnitude']),
        mon('nosepass', 30, ['rock throw', 'thunder wave']),
        mon('onix', 32, ['rock tomb', 'bind']),
      ],
      enemySide: { name: 'ROXANNE', ai: 'gym_leader', items: ['x_defend', 'super_potion', 'full_heal', 'hyper_potion'] },
    }).start();
    h.autoFight(40);
    expect(h.request.result.outcome).toBe('win');
    expect(h.events('item:use').map(e => e.item)).toMatchSnapshot();
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
