import { natureEffect, ivMax, natureName, statRows, battlerToMonView, otIdText, itemText, STAT_LABELS } from './monView.js';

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

  test('upper-cases a nature', () => {
    expect([natureName('bold'), natureName(null)]).toEqual(['BOLD', null]);
  });
});

describe('statRows', () => {
  const mon = { maxHp: 40, nature: 'ADAMANT', stats: { attack: 20, defense: 15, spAttack: 10, spDefense: 12, speed: 18 },
    ivs: { hp: 31, attack: 30, defense: 1, spAttack: 2, spDefense: 3, speed: 4 } };

  test('lists HP and the five stats with values, IVs and nature marks', () => {
    const rows = statRows(mon, 3);
    expect(rows.map(r => r.key)).toEqual(['hp', 'attack', 'defense', 'spAttack', 'spDefense', 'speed']);
    expect(rows[0]).toEqual({ key: 'hp', label: STAT_LABELS.hp, value: 40, iv: 31, mark: null });
    expect(rows[1].mark).toBe('up');
    expect(rows[3].mark).toBe('down');
  });

  test('Gen 1 has one SPECIAL and no nature marks; missing data gives nulls', () => {
    const rows = statRows(mon, 1);
    expect(rows.map(r => r.label)).toEqual(['HP', 'ATTACK', 'DEFENSE', 'SPECIAL', 'SPEED']);
    expect(rows[3]).toMatchObject({ value: 10, iv: 2, mark: null });
    expect(statRows({}, 3)[1]).toMatchObject({ value: null, iv: null });
  });
});

describe('battlerToMonView', () => {
  const view = {
    partyIndex: 2, name: 'TREECKO', species: 252, level: 7, gender: 'male', hp: 0, maxHp: 22, status: null,
    types: ['GRASS'], exp: 100, expLevel: 90, expNext: 160, stats: { attack: 12 }, ivs: { hp: 5 }, nature: 'ADAMANT',
    ability: 'overgrow', item: 'oran_berry', selectable: false,
    moves: [{ id: 'pound', pp: 30, maxPp: 35 }],
  };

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

  test('the OT ID and ball become the INFO page\'s ID No. and BALL (null without)', () => {
    expect(battlerToMonView({ ...view, otId: 42, ball: 'GREAT_BALL' }, 3)).toMatchObject({ otId: '00042', ball: 'GREAT BALL' });
    expect(battlerToMonView(view, 3)).toMatchObject({ otId: null, ball: null });
  });
});

describe('otIdText / itemText', () => {
  test('pads a trainer ID to five digits', () => {
    expect([otIdText(42), otIdText(0), otIdText(61234), otIdText(null)]).toEqual(['00042', '00000', '61234', null]);
  });

  test('names an item or ball, and shows an unknown id as itself', () => {
    expect(itemText('oran_berry', 3)).toMatch(/ORAN BERRY/);
    expect(itemText('not_an_item', 3)).toBe('NOT AN ITEM');
    expect(itemText(null, 3)).toBeNull();
  });
});
