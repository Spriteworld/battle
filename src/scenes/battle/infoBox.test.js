import { statusBadge, genderMark, showsCaught, hpTooltip, infoLayout, typeIconSpots, hpTweenMs, expTweenMs, expRatio } from './infoBox.js';

describe('statusBadge', () => {
  test('uses the mainline abbreviations; toxic shows as PSN', () => {
    expect(statusBadge('BURN').label).toBe('BRN');
    expect(statusBadge('TOXIC').label).toBe('PSN');
    // the engine's statuses are data's STATUS values
    expect(['POISONED', 'BURNED', 'PARALYZED', 'FROZEN', 'SLEEP'].map(s => statusBadge(s).label))
      .toEqual(['PSN', 'BRN', 'PAR', 'FRZ', 'SLP']);
    expect(statusBadge('BURNED')).toBe(statusBadge('BURN'));
    expect(statusBadge(null)).toBeNull();
    expect(statusBadge('weird').label).toBe('WEI');
  });
});

describe('genderMark', () => {
  test('gives ♂ / ♀ and nothing for genderless', () => {
    expect(genderMark('MALE').char).toBe('♂');
    expect(genderMark('f').char).toBe('♀');
    expect(genderMark(null)).toBeNull();
  });

  test('a name already ending in the symbol gets none (NIDORAN♀); a nickname without it keeps it', () => {
    expect(genderMark('FEMALE', 'NIDORAN♀')).toBeNull();
    expect(genderMark('MALE', 'NIDORAN♂')).toBeNull();
    expect(genderMark('MALE', 'NIDORAN♀')?.char).toBe('♂');
    expect(genderMark('FEMALE', 'NIDDY')?.char).toBe('♀');
  });

  test('labels each mark for its tooltip', () => {
    expect(genderMark('MALE').label).toBe('Male');
    expect(genderMark('FEMALE').label).toBe('Female');
  });
});

describe('showsCaught', () => {
  const foe = over => ({ side: 1, species: 16, speciesName: 'Pidgey', ...over });

  test('marks a wild foe whose species is caught, by number or name', () => {
    expect(showsCaught(foe(), { type: 'wild', caughtSpecies: [1, 16] })).toBe(true);
    expect(showsCaught(foe(), { type: 'wild', caughtSpecies: ['PIDGEY'] })).toBe(true);
    expect(showsCaught(foe(), { type: 'wild', caughtSpecies: [19] })).toBe(false);
    expect(showsCaught(foe(), { type: 'wild' })).toBe(false);
  });

  test('never marks a trainer\'s, the player\'s own, or an unidentified ghost', () => {
    expect(showsCaught(foe(), { type: 'trainer', caughtSpecies: [16] })).toBe(false);
    expect(showsCaught(foe({ side: 0 }), { type: 'wild', caughtSpecies: [16] })).toBe(false);
    expect(showsCaught(foe({ ghost: true }), { type: 'wild', caughtSpecies: [16] })).toBe(false);
  });
});

describe('hpTooltip', () => {
  test('gives the HP as numbers and a percentage', () => {
    expect(hpTooltip(125, 140)).toBe('HP 125/140 (89%)');
    expect(hpTooltip(140, 140)).toBe('HP 140/140 (100%)');
  });

  test('never shows 0% while HP is left, nor below 0', () => {
    expect(hpTooltip(1, 400)).toBe('HP 1/400 (1%)');
    expect(hpTooltip(-5, 40)).toBe('HP 0/40 (0%)');
  });
});

describe('infoLayout', () => {
  test('only the player\'s full box has HP numbers and an EXP bar', () => {
    expect(infoLayout('full', 0, 128, 36)).toMatchObject({ hpText: expect.any(Object), exp: expect.any(Object) });
    expect(infoLayout('full', 1, 128, 30)).toMatchObject({ hpText: null, exp: null });
    for (const v of ['compact', 'mini', 'boss']) expect(infoLayout(v, 0, 100, 24).exp).toBeNull();
  });

  test('keeps the HP bar inside the box', () => {
    for (const v of ['full', 'compact', 'mini', 'boss']) {
      const { bar } = infoLayout(v, 1, 100, 24);
      expect(bar.x).toBeGreaterThanOrEqual(0);
      expect(bar.x + bar.width).toBeLessThanOrEqual(100);
      expect(bar.y + bar.height).toBeLessThanOrEqual(24);
    }
  });
});

describe('typeIconSpots', () => {
  test('two types run right to left, ending just before the level text, in type order', () => {
    const spots = typeIconSpots(['GRASS', 'POISON'], { size: 9, gap: 1, y: 4 }, 100);
    expect(spots).toEqual([{ type: 'GRASS', x: 79, y: 4, size: 9 }, { type: 'POISON', x: 89, y: 4, size: 9 }]);
    expect(spots[1].x + spots[1].size).toBeLessThan(100);
  });

  test('duplicates and blanks drop out', () => {
    expect(typeIconSpots(['FIRE', 'FIRE', null], { size: 7, gap: 1, y: 2 }, 50).map(s => s.type)).toEqual(['FIRE']);
  });

  test('every variant sizes its icons to fit its name row', () => {
    for (const v of ['full', 'compact', 'mini', 'boss']) {
      const L = infoLayout(v, 1, 128, 28);
      expect(L.types.y + L.types.size).toBeLessThanOrEqual(L.name.y + L.nameSize + 2);
    }
  });
});

describe('bar timings', () => {
  test('HP: 5 ms a point, 250–5000 ms, divided by speed', () => {
    expect(hpTweenMs(100, 90)).toBe(250);
    expect(hpTweenMs(300, 100)).toBe(1000);
    expect(hpTweenMs(5000, 0)).toBe(5000);
    expect(hpTweenMs(300, 100, 2)).toBe(500);
  });

  test('EXP: 1650 ms for a full bar, at least 100 ms', () => {
    expect(expTweenMs(0, 1)).toBe(1650);
    expect(expTweenMs(0.5, 0.5)).toBe(100);
  });

  test('expRatio clamps to the level\'s range', () => {
    expect(expRatio(150, 100, 200)).toBe(0.5);
    expect(expRatio(250, 100, 200)).toBe(1);
    expect(expRatio(null, 100, 200)).toBe(0);
    expect(expRatio(100, 100, 100)).toBe(0);
  });
});
