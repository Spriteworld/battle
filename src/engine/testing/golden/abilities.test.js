import BattleHarness, { mon } from '../BattleHarness.js';

/**
 * Golden: a fixed-seed Gen 3 trainer single in permanent rain through the M5 ability hooks:
 * battle-start Intimidate, Volt Absorb, Static (Lanturn paralysed by a contact move), Rough Skin
 * on a fainting holder. Scripted opening turns, then the first usable move until the battle ends.
 * If this snapshot changes, the event stream changed: check the diff is intended.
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

describe('golden: Gen 3 abilities', () => {
  test('Lanturn and Ludicolo vs Gyarados, Raichu, Sharpedo and Ninjask, seed 386', () => {
    const h = new BattleHarness({
      seed: 386, generation: 3, type: 'trainer',
      player: [
        mon('lanturn', 42, ['spark', 'surf', 'thunder wave', 'confuse ray'], { ability: 'VOLT_ABSORB' }),
        mon('ludicolo', 42, ['giga drain', 'surf', 'leech seed'], { ability: 'RAIN_DISH' }),
      ],
      enemy: [
        mon('gyarados', 38, ['bite', 'thrash'], { ability: 'INTIMIDATE' }),
        mon('raichu', 38, ['thunderbolt', 'quick attack'], { ability: 'STATIC' }),
        mon('sharpedo', 38, ['bite', 'crunch'], { ability: 'ROUGH_SKIN' }),
        mon('ninjask', 38, ['fury cutter', 'scratch'], { ability: 'SPEED_BOOST' }),
      ],
      field: { weather: 'RAIN' },
      enemySide: { name: 'ARCHIE' },
    }).start();
    play(h, ['thunder wave', 'spark', 'spark', 'spark', 'spark', 'spark', 'spark', 'spark']);
    expect(h.request.kind).toBe('end');
    expect(h.log.map(compact)).toMatchSnapshot();
  });
});
