import {
  natureEffect, ivMax, evMax, natureName, statRows, battlerToMonView, otIdText, trainerMemo, STAT_LABELS,
  eggHatchText, eggMonView, marksText,
} from './monView.js';

describe('natureEffect', () => {
  test('gives the raised and lowered stat fields', () => {
    expect(natureEffect('ADAMANT')).toEqual({ up: 'attack', down: 'spAttack' });
    expect(natureEffect('timid')).toEqual({ up: 'speed', down: 'attack' });
  });

  test('is null for a neutral, unknown or missing nature', () => {
    expect(natureEffect('HARDY')).toBeNull();
    expect(natureEffect('NOPE')).toBeNull();
    expect(natureEffect(null)).toBeNull();
  });
});

describe('ivMax / natureName', () => {
  test('Gen 1/2 DVs top out at 15, later IVs at 31', () => {
    expect([ivMax(1), ivMax(2), ivMax(3), ivMax()]).toEqual([15, 15, 31, 31]);
  });

  test('Gen 1/2 stat exp tops out at 65535, later EVs at 255', () => {
    expect([evMax(1), evMax(2), evMax(3), evMax()]).toEqual([65535, 65535, 255, 255]);
  });

  test('upper-cases a nature', () => {
    expect([natureName('bold'), natureName(null)]).toEqual(['BOLD', null]);
  });
});

describe('statRows', () => {
  const mon = { maxHp: 40, nature: 'ADAMANT', stats: { attack: 20, defense: 15, spAttack: 10, spDefense: 12, speed: 18 },
    ivs: { hp: 31, attack: 30, defense: 1, spAttack: 2, spDefense: 3, speed: 4 },
    evs: { hp: 252, attack: 6, defense: 0, spAttack: 0, spDefense: 0, speed: 252 } };

  test('lists HP and the five stats with values, IVs and nature marks', () => {
    const rows = statRows(mon, 3);
    expect(rows.map(r => r.key)).toEqual(['hp', 'attack', 'defense', 'spAttack', 'spDefense', 'speed']);
    expect(rows[0]).toEqual({ key: 'hp', label: STAT_LABELS.hp, value: 40, iv: 31, ev: 252, mark: null });
    expect(rows[5].ev).toBe(252);
    expect(rows[1].mark).toBe('up');
    expect(rows[3].mark).toBe('down');
  });

  test('Gen 1 has one SPECIAL and no nature marks; missing data gives nulls', () => {
    const rows = statRows(mon, 1);
    expect(rows.map(r => r.label)).toEqual(['HP', 'ATTACK', 'DEFENSE', 'SPECIAL', 'SPEED']);
    expect(rows[3]).toMatchObject({ value: 10, iv: 2, mark: null });
    expect(statRows({}, 3)[1]).toMatchObject({ value: null, iv: null, ev: null });
  });

  test('Gen 1/2 stat exp: one Special for SP. ATK and SP. DEF', () => {
    const gen2 = { ...mon, evs: { hp: 100, attack: 200, defense: 300, special: 400, speed: 500 } };
    expect(statRows(gen2, 2).map(r => r.ev)).toEqual([100, 200, 300, 400, 400, 500]);
    expect(statRows(gen2, 1).map(r => r.ev)).toEqual([100, 200, 300, 400, 500]);
  });
});

describe('battlerToMonView', () => {
  const view = {
    partyIndex: 2, name: 'TREECKO', species: 252, level: 7, gender: 'male', hp: 0, maxHp: 22, status: null,
    types: ['GRASS'], exp: 100, expLevel: 90, expNext: 160, stats: { attack: 12 }, ivs: { hp: 5 }, nature: 'ADAMANT',
    ability: 'overgrow', item: 'oran_berry', selectable: false,
    moves: [{ id: 'pound', pp: 30, maxPp: 35 }],
  };

  test('with moveInfo, Hidden Power says its type and power', () => {
    const v = { ...view, ivs: { hp: 31, attack: 30, defense: 31, speed: 30, spAttack: 30, spDefense: 31 }, moves: [{ id: 'hidden_power', pp: 15, maxPp: 15 }] };
    expect(battlerToMonView(v, 3, { moveInfo: true }).moves[0]).toMatchObject({ type: 'NORMAL', description: expect.stringMatching(/^FIRE \d+ · /), category: 'special' });
    expect(battlerToMonView(v, 3).moves[0].category).toBe('physical');
    expect(battlerToMonView(v, 3).moves[0].description).not.toContain('FIRE');
  });

  test('maps the engine view to display text', () => {
    const m = battlerToMonView(view, 3);
    expect(m).toMatchObject({ partyIndex: 2, name: 'TREECKO', gender: 'MALE', status: 'FAINT', hp: 0, nature: 'ADAMANT',
      ability: 'OVERGROW', selectable: false, types: ['GRASS'] });
    expect(typeof m.item).toBe('string');
    expect(m.moves[0]).toMatchObject({ pp: 30, maxPp: 35 });
    expect(m.moves[0].name).toMatch(/POUND/i);
  });

  test('carries the shiny state (false when the view has none)', () => {
    expect(battlerToMonView({ ...view, shiny: true }, 3).shiny).toBe(true);
    expect(battlerToMonView(view, 3).shiny).toBe(false);
  });

  test('a missing gender, ability and item stay null', () => {
    const m = battlerToMonView({ ...view, gender: 'genderless', ability: null, item: null, hp: 5, selectable: undefined }, 3);
    expect([m.gender, m.ability, m.item, m.status, m.selectable]).toEqual([null, null, null, null, true]);
  });

  test('the OT ID becomes the INFO page\'s ID No.; the ball stays its item id (null without)', () => {
    expect(battlerToMonView({ ...view, otId: 42, ball: 'GREAT_BALL' }, 3)).toMatchObject({ otId: '00042', ball: 'great_ball' });
    expect(battlerToMonView(view, 3)).toMatchObject({ otId: null, ball: null });
  });

  test('carries the OT name, met level and place, EVs, and the ability and move descriptions', () => {
    expect(marksText(battlerToMonView({ ...view, markings: 9 }, 3).markings)).toBe('●♥');
    expect(marksText(battlerToMonView(view, 3).markings)).toBe('');
    const m = battlerToMonView({ ...view, otName: 'RED', metLevel: 5, metLocation: 'ROUTE 1', evs: { hp: 4 } }, 3);
    expect(m).toMatchObject({ otName: 'RED', metLevel: 5, metLocation: 'ROUTE 1', evs: { hp: 4 },
      abilityDescription: 'Ups GRASS moves in a pinch.' });
    expect(m.moves[0].description).toBe('Pounds the foe with forelegs or tail.');
    expect(battlerToMonView(view, 3)).toMatchObject({ otName: null, metLevel: null, metLocation: null, evs: null });
    expect(battlerToMonView({ ...view, ability: null }, 3).abilityDescription).toBe('');
  });
});

describe('otIdText', () => {
  test('pads a trainer ID to five digits', () => {
    expect([otIdText(42), otIdText(0), otIdText(61234), otIdText(null)]).toEqual(['00042', '00000', '61234', null]);
  });
});

describe('trainerMemo', () => {
  test('says the nature, the met level and the place, in the Emerald expansion\'s words', () => {
    expect(trainerMemo({ nature: 'ADAMANT', metLevel: 5, metLocation: 'Route 1' }, 3))
      .toBe('ADAMANT nature,\nmet at Lv5,\nROUTE 1.');
    expect(trainerMemo({ nature: 'ADAMANT', metLevel: 5 }, 3)).toBe('ADAMANT nature,\nmet somewhere at Lv5.');
    expect(trainerMemo({ nature: 'ADAMANT' }, 3)).toBe('ADAMANT nature.');
  });

  test('Gen 1/2 have no nature: only where it was met, or nothing', () => {
    expect(trainerMemo({ nature: 'ADAMANT', metLevel: 5, metLocation: 'ROUTE 1' }, 2)).toBe('Met at Lv5,\nROUTE 1.');
    expect(trainerMemo({ metLevel: 5 }, 1)).toBe('Met somewhere at Lv5.');
    expect(trainerMemo({ nature: 'ADAMANT' }, 2)).toBe('');
  });

  test('a met level of 0 hatched from an egg', () => {
    expect(trainerMemo({ nature: 'ADAMANT', metLevel: 0, metLocation: 'Route 1' }, 3))
      .toBe('ADAMANT nature.\nHatched: ROUTE 1\nat Lv5.');
  });
});

describe('eggs', () => {
  test('the hatch text changes at 5, 10 and 40 cycles', () => {
    const texts = [0, 5, 6, 10, 11, 40, 41].map(eggHatchText);
    expect(new Set(texts).size).toBe(4);
    expect(texts[0]).toBe(texts[1]);
    expect(texts[2]).toBe(texts[3]);
    expect(texts[4]).toBe(texts[5]);
  });

  test('the view says nothing of the Pokémon inside', () => {
    expect(eggMonView(20)).toMatchObject({ name: 'EGG', species: 'egg', egg: eggHatchText(20), types: [], moves: [] });
  });
});
