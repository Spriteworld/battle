import { moveEffectiveness } from './labels.js';

const rate = (id, foes, gen = 3) => moveEffectiveness({ id }, foes, gen);

describe('moveEffectiveness', () => {
  test('goes by the type chart', () => {
    expect(rate('ember', [{ types: ['GRASS'] }])).toBe('super');
    expect(rate('ember', [{ types: ['WATER'] }])).toBe('resisted');
    expect(rate('ember', [{ types: ['NORMAL'] }])).toBeNull();
    expect(rate('tackle', [{ types: ['GHOST'] }])).toBe('none');
    expect(rate('tackle', [{ types: ['GHOST'], tags: ['FORESIGHT'] }])).toBeNull();
  });

  test('a status move, set damage and a typeless move only say what is true of them', () => {
    expect(rate('growl', [{ types: ['GHOST'] }])).toBeNull();
    expect(rate('dragon_rage', [{ types: ['DRAGON'] }])).toBeNull();
    expect(rate('seismic_toss', [{ types: ['GHOST'] }])).toBe('none');
    expect(rate('future_sight', [{ types: ['DARK'] }])).toBeNull();
    expect(rate('struggle', [{ types: ['GHOST'] }])).toBeNull();
  });

  test('Hidden Power goes by the type it has for its user', () => {
    const ice = { id: 'hidden_power', type: 'NORMAL', hiddenPower: { type: 'ICE', power: 64 } };
    expect(moveEffectiveness(ice, [{ types: ['DRAGON', 'FLYING'] }], 3)).toBe('super');
    expect(moveEffectiveness(ice, [{ types: ['WATER'] }], 3)).toBe('resisted');
    expect(moveEffectiveness(ice, [{ types: ['GHOST', 'POISON'] }], 3)).toBeNull();
  });

  test('several foes: only what holds for all of them; an unidentified ghost gives nothing away', () => {
    expect(rate('ember', [{ types: ['GRASS'] }, { types: ['BUG'] }])).toBe('super');
    expect(rate('ember', [{ types: ['GRASS'] }, { types: ['WATER'] }])).toBeNull();
    expect(rate('tackle', [{ types: ['GHOST'], ghost: true }])).toBeNull();
    expect(rate('ember', [])).toBeNull();
  });
});
