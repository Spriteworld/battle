import { GALLERY_TEAMS, galleryParty, galleryState } from './fixtures.js';

// ─── galleryParty ───────────────────────────────────────────────────────────

describe('galleryParty', () => {
  test('builds every team into mon views', () => {
    for (const id of Object.keys(GALLERY_TEAMS)) {
      const party = galleryParty(id);
      expect(party.length).toBeGreaterThan(0);
      for (const mon of party) {
        expect(mon.name).toEqual(expect.any(String));
        expect(mon.maxHp).toBeGreaterThan(0);
        expect(mon.moves.length).toBeGreaterThan(0);
      }
    }
  });

  test('sizes: male, female and genderless; Wailord and Natu shiny', () => {
    const party = galleryParty('sizes');
    expect(party.map(m => m.level)).toEqual([10, 50, 5, 50, 15, 70]);
    expect(party.map(m => m.shiny)).toEqual([false, true, false, false, true, false]);
  });

  test('status: badges, Pokérus and a fainted Pokémon', () => {
    const party = galleryParty('status');
    expect(party.map(m => m.pokerus)).toEqual(['infected', 'infected', 'cured', null, 'cured', null]);
    expect(party[5].hp).toBe(0);
    expect(party.slice(1, 5).every(m => m.status)).toBe(true);
  });

  test('moves: the lead\'s PP run from empty to full', () => {
    const [lead, , , tyranitar] = galleryParty('moves');
    expect(lead.moves.map(m => m.pp)).toEqual([0, 2, 9, lead.moves[3].maxPp]);
    expect(lead.level).toBe(100);
    expect(tyranitar.level).toBe(1);
    expect(tyranitar.moves).toHaveLength(3);
    expect([lead.otId, lead.ball, lead.shiny]).toEqual(['00042', 'great_ball', false]);
    expect(lead).toMatchObject({ otName: 'RED', metLevel: 5, metLocation: 'ROUTE 102' });
    expect(lead.evs).toMatchObject({ hp: 4, spAttack: 252, speed: 252 });
    expect([tyranitar.otId, tyranitar.ball]).toEqual([null, null]);
  });

  test('names the teams when asked for one it lacks', () => {
    expect(() => galleryParty('nope')).toThrow('No gallery team "nope" (sizes, status, moves)');
  });
});

// ─── galleryState ───────────────────────────────────────────────────────────

describe('galleryState', () => {
  test('one side holding every team\'s Pokémon, for the preloader', () => {
    const { sides } = galleryState();
    const count = Object.keys(GALLERY_TEAMS).reduce((n, id) => n + galleryParty(id).length, 0);
    expect(sides).toHaveLength(1);
    expect(sides[0].party).toHaveLength(count);
  });
});
