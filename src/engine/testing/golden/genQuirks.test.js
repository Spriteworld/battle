import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Goldens: fixed-seed Gen 1 and Gen 2 trainer singles through the M4 quirks: residual damage
 * after each action, Leech Seed, the Gen 1 partial-trap lock and Substitute, Gen 2 Toxic,
 * Substitute and Ghost Curse (which can make the user faint). Scripted opening turns, then the
 * first usable move until the battle ends.
 * If a snapshot changes, the event stream changed: check the diff is intended.
 */
const compact = e => {
  const { seq, turn, type, ...rest } = e;
  if (type === 'message') return `${turn} ${rest.text}`;
  if (type === 'switch:in') return `${turn} switch:in ${rest.battlerIndex} ${rest.speciesName} L${rest.level} ${rest.hp}/${rest.maxHp}`;
  if (type === 'battle:start') return `${turn} battle:start gen${rest.generation} ${rest.format} ${rest.battleType}`;
  return `${turn} ${type} ${JSON.stringify(rest)}`;
};

/** Play one turn per move name (falling back to the first usable move), then auto-fight to the end. */
function play(h, script) {
  for (const name of script) {
    if (h.request.kind === 'end') break;
    if (h.request.kind === 'switch') {
      h.submit({ switches: h.request.slots.map((s, k) => ({ slot: s.slot, partyIndex: s.options[k] })) });
      continue;
    }
    h.submit({
      commands: h.request.slots.map(s => {
        const usable = s.moves.filter(m => !m.disabled);
        const m = usable.find(x => x.name === name) ?? usable[0];
        return { type: 'fight', slot: s.slot, moveIndex: m ? m.moveIndex : -1 };
      }),
    });
  }
  return h.autoFight(100);
}

describe('golden: Gen 1/2 trainer singles', () => {
  test('Gen 1 Venusaur vs Arbok and Kangaskhan, seed 151', () => {
    const h = new BattleHarness({
      seed: 151, generation: 1, type: 'trainer',
      player: [mon('venusaur', 32, ['razor leaf', 'leech seed', 'toxic', 'substitute'])],
      enemy: [mon('arbok', 30, ['wrap', 'bite']), mon('kangaskhan', 30, ['rage', 'tail whip'])],
      enemySide: { name: 'JESSIE' },
    }).start();
    play(h, ['toxic', 'leech seed', 'substitute', 'razor leaf']);
    expect(h.request.kind).toBe('end');
    expect(h.log.map(compact)).toMatchSnapshot();
  });

  test('Gen 2 Gengar vs Primeape and Snorlax, seed 251', () => {
    const h = new BattleHarness({
      seed: 251, generation: 2, type: 'trainer',
      player: [mon('gengar', 34, ['shadow ball', 'curse', 'toxic', 'substitute'])],
      enemy: [mon('primeape', 32, ['rage', 'leer']), mon('snorlax', 32, ['body slam', 'rest'])],
      enemySide: { name: 'BRUNO' },
    }).start();
    play(h, ['toxic', 'substitute', 'curse', 'shadow ball']);
    expect(h.request.kind).toBe('end');
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
