import Battler from './Battler.js';

describe('Battler.view', () => {
  test('carries the summary fields: stats without HP, IVs, nature, ability, item and move details', () => {
    const b = new Battler({ species: 'treecko', level: 10, nature: 'ADAMANT', item: 'oran_berry',
      ivs: { hp: 20, attack: 31, speed: 31 }, moves: ['pound', 'leer'] }, 3);
    const v = b.view();
    expect(Object.keys(v.stats)).toEqual(['attack', 'defense', 'spAttack', 'spDefense', 'speed']);
    expect(v.stats.attack).toBe(b.stats.attack);
    expect(v.ivs).toEqual({ hp: 20, attack: 31, defense: 0, spAttack: 0, spDefense: 0, speed: 31 });
    expect([v.nature, v.ability, v.item]).toEqual(['ADAMANT', b.ability, 'oran_berry']);
    expect(v.moves[0]).toMatchObject({ name: b.moves[0].name, category: expect.any(String), power: 40, accuracy: 100 });
    expect(v.moves[1].power).toBeNull();
  });

  test('Gen 1/2 IVs are DVs; Gen 1 has no ability', () => {
    const v = new Battler({ species: 'pikachu', level: 10, ivs: { attack: 31 }, moves: ['tackle'] }, 1).view();
    expect(v.ivs.attack).toBe(15);
    expect(v.ability).toBeNull();
  });

  test('Pokérus: infected while days are left, cured after, null if never; Gen 1 has none', () => {
    const view = (pokerus, gen = 3) => new Battler({ species: 'pikachu', level: 10, moves: ['tackle'], pokerus }, gen).view().pokerus;
    expect(view({ strain: 2, days: 3 })).toBe('infected');
    expect(view({ strain: 2, days: 0 })).toBe('cured');
    expect(view(true)).toBe('infected');
    expect(view(null)).toBeNull();
    expect(view(undefined)).toBeNull();
    expect(view({ strain: 2, days: 3 }, 2)).toBe('infected');
    expect(view({ strain: 2, days: 3 }, 1)).toBeNull();
  });
});
