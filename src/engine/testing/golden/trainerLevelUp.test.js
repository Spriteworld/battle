import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Golden: a fixed-seed Gen 3 trainer single through the M6e/M9 end-of-battle flow: badge boosts, a
 * level-up mid-battle with a move to learn (Leer forgotten for the new move), the next trainer
 * Pokémon sent out, prize money doubled by an Amulet Coin, and Pickup on a benched Zigzagoon.
 * If this snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

describe('golden: trainer level-up', () => {
  test('Grovyle (Amulet Coin) and Zigzagoon vs Poochyena and Wurmple, seed 616', () => {
    const h = new BattleHarness({
      seed: 616, generation: 3, type: 'trainer',
      player: [
        mon('grovyle', 16, ['pound', 'leer', 'absorb', 'quick attack'], { item: 'amulet_coin', exp: 1e9, ability: 'OVERGROW' }),
        mon('zigzagoon', 12, ['tackle', 'growl'], { ability: 'PICKUP' }),
      ],
      playerSide: { badges: [1, 2, 3] },
      enemy: [mon('poochyena', 14, ['tackle', 'howl']), mon('wurmple', 13, ['tackle', 'string shot'])],
      enemySide: { name: 'CALVIN', prizeMoney: 224 },
    }).start();
    h.force('pickup', 0, 45);
    for (let i = 0; i < 60 && h.request.kind !== 'end'; i++) {
      if (h.request.kind === 'learnMove') h.learnMove(1);
      else h.autoFight(1);
    }
    expect(h.request.kind).toBe('end');
    const log = h.log.map(compact);
    expect(h.events('move:learned')).toHaveLength(1);
    expect(h.request.result).toMatchObject({ outcome: 'win', prizeMoney: 448, prizeMultiplier: 2 });
    expect(h.request.result.party[1].item).toBe('great_ball');
    expect(log).toMatchSnapshot();
  });
});
