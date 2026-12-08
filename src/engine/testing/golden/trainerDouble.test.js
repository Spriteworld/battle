import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Golden: a fixed-seed Gen 3 trainer double (M7). Helping Hand, Follow Me drawing a Thunderbolt,
 * Lightning Rod drawing the next one, Magnitude hitting all others, fainted Pokémon replaced in their
 * own slot (the player's through a two-slot `switch` request), and the two-slot command requests.
 * If this snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

describe('golden: trainer double', () => {
  test('Pikachu and Plusle vs Clefairy and Manectric, then Graveler; seed 707', () => {
    const h = new BattleHarness({
      seed: 707, generation: 3, format: 'double', type: 'trainer',
      player: [
        mon('pikachu', 30, ['thunderbolt', 'quick attack'], { ability: 'STATIC' }),
        mon('plusle', 28, ['helping hand', 'quick attack'], { ability: 'PLUS' }),
        mon('marill', 27, ['water gun', 'tackle'], { ability: 'THICK_FAT' }),
        mon('wingull', 27, ['wing attack', 'water gun'], { ability: 'KEEN_EYE' }),
      ],
      enemy: [
        mon('clefairy', 20, ['follow me'], { ability: 'CUTE_CHARM' }),
        mon('manectric', 28, ['spark'], { ability: 'LIGHTNING_ROD' }),
        mon('graveler', 27, ['magnitude'], { ability: 'ROCK_HEAD' }),
      ],
      enemySide: { name: 'TWINS', prizeMoney: 1120 },
    }).start();
    const requests = [];
    for (let turn = 0; turn < 40 && h.request.kind !== 'end'; turn++) {
      requests.push(`${h.request.kind} ${h.request.slots?.map(s => s.slot).join(',') ?? ''}`.trim());
      if (h.request.kind === 'switch') {
        h.submit({ switches: h.request.slots.map((s, k) => ({ slot: s.slot, partyIndex: s.options[k] })) });
        continue;
      }
      const cmds = h.request.slots.map(s => {
        if (turn === 0) return s.slot === 0 ? { type: 'fight', slot: 0, moveIndex: 0, target: 3 } : { type: 'fight', slot: 1, moveIndex: 0 };
        return { type: 'fight', slot: s.slot, moveIndex: s.slot === 0 ? 0 : 1, target: 1 };
      });
      h.submit({ commands: cmds });
    }
    expect(h.request.kind).toBe('end');
    expect(requests).toEqual(['commands 0,1', 'commands 0,1', 'switch 0,1', 'commands 0,1']);
    const texts = h.messages();
    expect(texts).toContain('Foe CLEFAIRY became the center of attention!');
    expect(texts).toContain("Foe MANECTRIC's LIGHTNING ROD took the attack!");
    // Turn 1: Thunderbolt aimed at Manectric (3) went to Clefairy (1); turn 2: aimed at Graveler (1), to Manectric.
    const bolts = h.events('move:use').filter(e => e.battlerIndex === 0).map(e => e.targets);
    expect(bolts).toEqual([[1], [3]]);
    expect(h.request.result).toMatchObject({ outcome: 'win', prizeMoney: 1120 });
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
