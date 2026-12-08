import { withPositions } from './eventPositions.js';
import Battle from '../Battle.js';
import { playRandom } from '../testing/fuzz.js';
import { positionOf } from '../field/BattleField.js';

describe('withPositions', () => {
  test('adds side and slot right after battlerIndex', () => {
    expect(Object.keys(withPositions({ battlerIndex: 3, amount: 5 }))).toEqual(['battlerIndex', 'side', 'slot', 'amount']);
    expect(withPositions({ battlerIndex: 9 })).toEqual({ battlerIndex: 9, side: 1, slot: 4 });
  });

  test('adds <field>Side / <field>Slot for target, source and from', () => {
    expect(withPositions({ battlerIndex: 0, target: 3, source: 2, from: 1 })).toEqual({
      battlerIndex: 0, side: 0, slot: 0, target: 3, targetSide: 1, targetSlot: 1,
      source: 2, sourceSide: 0, sourceSlot: 1, from: 1, fromSide: 1, fromSlot: 0,
    });
  });

  test('adds targetPositions for a targets list', () => {
    expect(withPositions({ targets: [1, 5] }).targetPositions).toEqual([{ side: 1, slot: 0 }, { side: 1, slot: 2 }]);
  });

  test('leaves benched Pokémon, null references and payloads without battlers alone', () => {
    expect(withPositions({ battlerIndex: -1, side: 0, partyIndex: 4 })).toEqual({ battlerIndex: -1, side: 0, partyIndex: 4 });
    expect(withPositions({ battlerIndex: 1, source: null })).toEqual({ battlerIndex: 1, side: 1, slot: 0, source: null });
    expect(withPositions({ weather: 'RAIN' })).toEqual({ weather: 'RAIN' });
    expect(withPositions(undefined)).toBeUndefined();
  });
});

describe('event positions in random battles', () => {
  const events = [];
  for (const generation of [1, 2, 3]) {
    for (const [format, type] of [['single', 'wild'], ['single', 'trainer'], ['double', 'trainer'], ['double', 'wild'],
      ['triple', 'trainer'], ['horde', 'wild'], ['boss', 'trainer'], ['raid', 'wild'], ['sextuple', 'trainer']]) {
      if (format !== 'single' && generation < 3) continue;
      for (let seed = 1; seed <= 4; seed++) events.push(...playRandom(Battle, { seed, generation, format, type }).battle.log.all);
    }
  }

  test('every battler reference carries the matching side and slot', () => {
    const wrong = [];
    for (const e of events) {
      const check = (index, side, slot, what) => {
        const pos = positionOf(index);
        if (side !== pos.side || slot !== pos.slot) wrong.push(`${e.seq} ${e.type} ${what}`);
      };
      if (e.battlerIndex >= 0) check(e.battlerIndex, e.side, e.slot, 'battlerIndex');
      for (const ref of ['target', 'source', 'from']) {
        if (Number.isInteger(e[ref]) && e[ref] >= 0) check(e[ref], e[`${ref}Side`], e[`${ref}Slot`], ref);
      }
      if (Array.isArray(e.targets)) {
        e.targets.forEach((t, i) => check(t, e.targetPositions?.[i]?.side, e.targetPositions?.[i]?.slot, 'targets'));
      }
    }
    expect(wrong).toEqual([]);
    expect(events.filter(e => e.battlerIndex >= 0).length).toBeGreaterThan(1000);
  });
});

describe('event positions in unequal layouts', () => {
  // Only the field's own positions appear: a horde is 0 against 1, 3, 5, 7, 9; a raid 0, 2, 4, 6 against 1.
  test.each([['horde', [0, 1, 3, 5, 7, 9]], ['raid', [0, 1, 2, 4, 6]], ['boss', [0, 1, 2]],
    ['sextuple', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]]])('%s', (format, indexes) => {
    const seen = new Set();
    for (let seed = 1; seed <= 6; seed++) {
      for (const e of playRandom(Battle, { seed, generation: 3, format, type: 'wild' }).battle.log.all) {
        for (const ref of ['battlerIndex', 'target', 'source', 'from']) if (Number.isInteger(e[ref]) && e[ref] >= 0) seen.add(e[ref]);
        for (const t of e.targets ?? []) seen.add(t);
      }
    }
    expect([...seen].sort((a, b) => a - b)).toEqual(indexes);
  });
});
