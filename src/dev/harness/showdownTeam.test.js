import { parseTeam, formatTeam } from './showdownTeam.js';
import { PRESETS } from './presets.js';
import Battler from '@Engine/field/Battler.js';

const SET = `Sparky (Pikachu) (M) @ Light Ball
Ability: Static
Level: 50
Shiny: Yes
Happiness: 255
EVs: 252 SpA / 4 SpD / 252 Spe
Timid Nature
IVs: 0 Atk
- Thunderbolt
- Hidden Power [Ice]`;

describe('parseTeam', () => {
  test('reads a full Showdown set', () => {
    const [spec] = parseTeam(SET);
    expect(spec).toEqual({
      species: 'Pikachu', nickname: 'Sparky', gender: 'MALE', item: 'light_ball',
      ability: 'STATIC', level: 50, shiny: true, friendship: 255, nature: 'TIMID',
      moves: ['Thunderbolt', 'Hidden Power'],
      ivs: { hp: 31, attack: 0, defense: 31, spAttack: 31, spDefense: 31, speed: 31 },
      evs: { hp: 0, attack: 0, defense: 0, spAttack: 252, spDefense: 4, speed: 252 },
    });
  });

  test('applies Showdown defaults: level 100, IVs 31, EVs 0', () => {
    const [spec] = parseTeam('Bulbasaur\n- Tackle');
    expect(spec.level).toBe(100);
    expect(Object.values(spec.ivs)).toEqual([31, 31, 31, 31, 31, 31]);
    expect(Object.values(spec.evs)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  test('splits blocks on blank lines and skips === headers', () => {
    const specs = parseTeam('=== [gen3] Team ===\n\nBulbasaur\n- Tackle\n\n\nPidgey @ Leftovers\n- Gust\n- Sand Attack\n');
    expect(specs.map(s => s.species)).toEqual(['Bulbasaur', 'Pidgey']);
    expect(specs[1]).toMatchObject({ item: 'leftovers', moves: ['Gust', 'Sand Attack'] });
  });

  test('reads species names with brackets and gender correctly', () => {
    expect(parseTeam('Nidoran-F (F)\n- Scratch')[0]).toMatchObject({ species: 'Nidoran-F', gender: 'FEMALE' });
    expect(parseTeam('Bob (Mr. Mime)\n- Psychic')[0]).toMatchObject({ species: 'Mr. Mime', nickname: 'Bob' });
  });

  test('Gen 1/2: IVs become DVs, EVs become stat experience, default EVs are 252', () => {
    const [spec] = parseTeam('Pikachu\nIVs: 19 Atk / 21 Spc\n- Thunder Shock', { generation: 1 });
    expect(spec.ivs).toEqual({ hp: 15, attack: 9, defense: 15, spAttack: 10, spDefense: 10, speed: 15 });
    expect(spec.evs.speed).toBe(252 * 252);
    const [two] = parseTeam('Pikachu\nEVs: 100 Atk\n- Thunder Shock', { generation: 2 });
    expect(two.evs).toEqual({ hp: 0, attack: 10000, defense: 0, spAttack: 0, spDefense: 0, speed: 0 });
  });

  test('stats match Showdown: 252 EV / 31 IV Timid Pikachu at 50', () => {
    const [spec] = parseTeam(SET);
    const b = new Battler(spec, 3);
    expect(b.stats).toMatchObject({ hp: 110, spAttack: 102, speed: 156 });
  });

  test('Gen 1 max DVs and stat experience give the max stats', () => {
    const [spec] = parseTeam('Pikachu\nLevel: 100\n- Thunder Shock', { generation: 1 });
    const b = new Battler(spec, 1);
    expect(b.stats).toMatchObject({ hp: 273, speed: 278 });
  });

  test('harness lines set HP and status', () => {
    const [spec] = parseTeam('Pidgey\nHP: 3\nStatus: par\n- Gust');
    expect(spec).toMatchObject({ hp: 3, status: 'PARALYZED' });
    expect(parseTeam('Pidgey\nStatus: Toxic\n- Gust')[0].status).toBe('TOXIC');
  });

  test('Boss: N sets boss segments, and formats back', () => {
    const [spec] = parseTeam('Aggron\nBoss: 3\n- Tackle');
    expect(spec.boss).toBe(3);
    expect(formatTeam([spec])).toContain('Boss: 3');
    expect(formatTeam([{ species: 'aggron', level: 50, moves: ['tackle'], boss: { segments: 4 } }])).toContain('Boss: 4');
    const [two] = parseTeam('Aggron\nBoss: 5 (2 actions)\n- Tackle');
    expect(two.boss).toEqual({ segments: 5, actionsPerTurn: 2 });
    expect(formatTeam([two])).toContain('Boss: 5 (2 actions)');
    expect(parseTeam('Aggron\nBoss: 5 (1 action)\n- Tackle')[0].boss).toBe(5);
    expect(() => parseTeam('Aggron\nBoss: lots\n- Tackle')).toThrow(/Line 2: expected "3" or "3 \(2 actions\)"/);
  });

  test('Passive: X sets a PokeRogue passive; Passive: None turns it off; both format back', () => {
    const [spec] = parseTeam('Mew\nPassive: Huge Power\n- Tackle');
    expect(spec.passive).toBe('HUGE_POWER');
    expect(formatTeam([spec])).toContain('Passive: Huge Power');
    const [off] = parseTeam('Zubat\nPassive: none\n- Tackle');
    expect(off.passive).toBe(false);
    expect(formatTeam([off])).toContain('Passive: None');
  });

  test('ignores Showdown lines the engine has no use for', () => {
    expect(() => parseTeam('Pidgey\nDynamax Level: 10\nPokeball: Poke Ball\n- Gust')).not.toThrow();
  });

  test.each([
    ['Pidgey', /needs at least one move/],
    ['Pidgey\n- A\n- B\n- C\n- D\n- E', /more than 4 moves/],
    ['Pidgey\nLevel: ten\n- Gust', /Line 2: expected a number/],
    ['Pidgey\nEVs: 252 Attack\n- Gust', /Line 2: expected "252 Atk/],
    ['Pidgey\nStatus: sad\n- Gust', /Line 2: unknown status/],
    ['Pidgey\nWeight: 3\n- Gust', /Line 2: unknown line/],
    ['Pidgey\nPokerus: maybe\n- Gust', /Line 2: Pokérus is Infected, Cured or None/],
    ['Pidgey\nfoo\n- Gust', /Line 2: unexpected "foo"/],
    ['Pidgey\nTera Type: Sound\n- Gust', /Line 2: unknown Tera type "Sound"/],
  ])('rejects %j', (text, msg) => {
    expect(() => parseTeam(text)).toThrow(msg);
  });
});

describe('parseTeam Tera Type', () => {
  test('Tera Type: sets spec.teraType (Stellar too), which round-trips and the battler takes', () => {
    const [pidgey, zubat] = parseTeam('Pidgey\nTera Type: Flying\n- Gust\n\nZubat\nTera Type: stellar\n- Leech Life');
    expect(pidgey.teraType).toBe('FLYING');
    expect(zubat.teraType).toBe('STELLAR');
    expect(formatTeam([pidgey, zubat])).toMatch(/Tera Type: Flying[\s\S]*Tera Type: Stellar/);
    expect(parseTeam(formatTeam([pidgey, zubat]))).toEqual([pidgey, zubat]);
    expect(new Battler(zubat, 9).ownTeraType).toBe('STELLAR');
  });
});

describe('parseTeam Pokérus', () => {
  test('Pokerus: Infected / Cured / None set the stored value, which round-trips', () => {
    const [infected, cured, none] = parseTeam('Pidgey\nPokerus: Infected\n- Gust\n\nRattata\nPokérus: cured\n- Tackle\n\nZubat\nPokerus: None\n- Leech Life');
    expect(infected.pokerus).toEqual({ strain: 1, days: 4 });
    expect(cured.pokerus).toEqual({ strain: 1, days: 0 });
    expect(none.pokerus).toBeUndefined();
    expect(formatTeam([infected, cured, none])).toMatch(/Pokerus: Infected[\s\S]*Pokerus: Cured/);
    expect(parseTeam(formatTeam([infected, cured, none]))).toEqual([infected, cured, none]);
    expect(new Battler(infected, 3).view().pokerus).toBe('infected');
  });
});

describe('formatTeam', () => {
  test('round-trips a full set', () => {
    const specs = parseTeam(SET);
    expect(parseTeam(formatTeam(specs))).toEqual(specs);
    expect(formatTeam(specs)).toBe(`Sparky (Pikachu) (M) @ Light Ball
Ability: Static
Level: 50
Shiny: Yes
Happiness: 255
EVs: 252 SpA / 4 SpD / 252 Spe
Timid Nature
IVs: 0 Atk
- Thunderbolt
- Hidden Power`);
  });

  test.each(PRESETS.map(p => [p.id, p]))('round-trips preset %s', (_, p) => {
    for (const text of [p.player, p.enemy]) {
      const specs = parseTeam(text, { generation: p.generation });
      expect(parseTeam(formatTeam(specs, { generation: p.generation }), { generation: p.generation })).toEqual(specs);
    }
  });

  test('writes out IVs/EVs a spec leaves at the engine default of 0', () => {
    const spec = { species: 'bulbasaur', level: 5, moves: ['tackle'], hp: 2, status: 'BURNED' };
    const text = formatTeam([spec]);
    expect(text).toBe('Bulbasaur\nLevel: 5\nIVs: 0 HP / 0 Atk / 0 Def / 0 SpA / 0 SpD / 0 Spe\nHP: 2\nStatus: brn\n- Tackle');
    expect(new Battler(parseTeam(text)[0], 3).stats).toEqual(new Battler(spec, 3).stats);
  });

  test('Gen 1 specs without stat experience keep their stats', () => {
    const spec = { species: 'pikachu', level: 30, moves: ['thunder shock'], ivs: { attack: 9 } };
    const back = parseTeam(formatTeam([spec], { generation: 1 }), { generation: 1 })[0];
    expect(new Battler(back, 1).stats).toEqual(new Battler(spec, 1).stats);
  });

  test('numeric species and move ids are written as names', () => {
    expect(formatTeam([{ species: 1, level: 100, moves: [33] }])).toBe('Bulbasaur\nIVs: 0 HP / 0 Atk / 0 Def / 0 SpA / 0 SpD / 0 Spe\n- Tackle');
  });
});
