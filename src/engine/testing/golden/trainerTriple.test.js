import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Golden: a fixed-seed Gen 3 trainer triple (M7b). Pikachu Shifts to the centre (ordered like a
 * priority-0 move, so after the faster Surf), Surf hits only the foes its user faces (3 and 5 from the
 * left edge, then 1 and 3 from the right once Marshtomp has moved there), and the left edge's Surf
 * finds no target once only the far foe is left. Auto-centring is in triples.test.js.
 * If this snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

describe('golden: trainer triple', () => {
  test('Lapras, Marshtomp and Pikachu vs Poochyena, Zigzagoon and Sandshrew; seed 333', () => {
    const h = new BattleHarness({
      seed: 333, generation: 3, format: 'triple', type: 'trainer',
      player: [
        mon('lapras', 30, ['surf', 'ice beam'], { ability: 'WATER_ABSORB' }),
        mon('marshtomp', 30, ['surf', 'mud shot'], { ability: 'TORRENT' }),
        mon('pikachu', 18, ['thundershock', 'quick attack'], { ability: 'STATIC' }),
      ],
      enemy: [
        mon('poochyena', 24, ['bite', 'tackle'], { ability: 'RUN_AWAY' }),
        mon('zigzagoon', 22, ['headbutt', 'tackle'], { ability: 'PICKUP' }),
        mon('sandshrew', 34, ['slash', 'sand attack'], { ability: 'SAND_VEIL' }),
      ],
      enemySide: { name: 'TRIPLETS', prizeMoney: 1440 },
    }).start();
    const requests = [];
    for (let turn = 0; turn < 40 && h.request.kind !== 'end'; turn++) {
      requests.push(`${h.request.kind} ${h.request.slots?.map(s => s.slot).join(',') ?? ''}`.trim());
      const cmds = h.request.slots.map(s => {
        if (turn === 0 && s.slot === 2) return { type: 'shift', slot: 2 };
        const m = s.moves[0];
        return { type: 'fight', slot: s.slot, moveIndex: 0, ...(m.targets.length ? { target: m.targets.find(t => t % 2 === 1) } : {}) };
      });
      h.submit({ commands: cmds });
    }
    expect(h.request.kind).toBe('end');
    expect(requests).toMatchSnapshot();
    expect(h.messages()).toContain('PIKACHU moved to the center!');
    expect(h.events('move:use').filter(e => e.moveName === 'surf').map(e => [e.battlerIndex, e.targets])).toEqual([[0, [3, 5]], [4, [1, 3]], [0, []]]);
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
