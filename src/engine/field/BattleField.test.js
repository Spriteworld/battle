import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import BattleField, {
  battlerIndexOf, sideOfIndex, slotOfIndex, positionOf, compareFieldIndex, byFieldOrder, byPlayerFirst,
} from './BattleField.js';
import BattleSide from './BattleSide.js';

const mon = species => ({ species, level: 50, moves: ['tackle'] });

/** A field with `playerSlots` against `enemySlots`, every slot filled. */
function field(playerSlots, enemySlots) {
  const player = new BattleSide({ index: 0, party: Array.from({ length: playerSlots }, () => mon('pikachu')) }, playerSlots, 3);
  const enemy = new BattleSide({ index: 1, party: Array.from({ length: enemySlots }, () => mon('rattata')) }, enemySlots, 3);
  const f = new BattleField([player, enemy]);
  player.slots.forEach((_, s) => f.place(player, s, s));
  enemy.slots.forEach((_, s) => f.place(enemy, s, s));
  return f;
}

describe('BattleField indexes', () => {
  test('battlerIndex = slot * 2 + side, decoded by the helpers', () => {
    expect([0, 1, 2, 3].map(positionOf)).toEqual([
      { side: 0, slot: 0 }, { side: 1, slot: 0 }, { side: 0, slot: 1 }, { side: 1, slot: 1 },
    ]);
    for (let i = 0; i < 12; i++) expect(battlerIndexOf(sideOfIndex(i), slotOfIndex(i))).toBe(i);
  });

  test('a 1v5 horde has gaps: player 0, enemies 1, 3, 5, 7, 9', () => {
    const f = field(1, 5);
    expect(f.activeBattlers().map(b => b.battlerIndex)).toEqual([0, 1, 3, 5, 7, 9]);
    expect(f.battler(2)).toBeNull();
    expect(f.battler(9).side.index).toBe(1);
    expect(f.battler(-1)).toBeNull();
  });

  test('a 4v1 raid: players 0, 2, 4, 6, boss 1', () => {
    const f = field(4, 1);
    expect(f.activeBattlers().map(b => b.battlerIndex)).toEqual([0, 1, 2, 4, 6]);
  });
});

describe('BattleField field order', () => {
  test('is slot by slot, player first, which is numeric battlerIndex order', () => {
    const indexes = [9, 2, 7, 0, 5, 1, 4, 3, 6, 8];
    expect([...indexes].sort(compareFieldIndex)).toEqual([...indexes].sort((a, b) => a - b));
  });

  test('activeBattlers is in field order for every layout', () => {
    for (const [p, e] of [[1, 1], [2, 2], [3, 3], [1, 5], [2, 1], [4, 1]]) {
      const list = field(p, e).activeBattlers();
      expect(list).toEqual([...list].sort(byFieldOrder));
    }
  });

  test('Gen 2 player-first order puts every player battler first', () => {
    const list = field(2, 2).activeBattlers().sort(byPlayerFirst);
    expect(list.map(b => b.battlerIndex)).toEqual([0, 2, 1, 3]);
  });
});

// ─── Guard ──────────────────────────────────────────────────────────────────

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.js') && !p.endsWith('.test.js')) out.push(p);
  }
  return out;
}

describe('battlerIndex use in src/', () => {
  const SRC = join(__dirname, '../..');
  const files = walk(SRC).filter(f => !f.endsWith('field/BattleField.js'));
  const offending = re => files.flatMap(f => readFileSync(f, 'utf8').split('\n')
    .map((line, i) => (re.test(line) ? `${f.slice(SRC.length + 1)}:${i + 1}` : null)).filter(Boolean));

  test('nothing decodes a battlerIndex by hand (use sideOfIndex / slotOfIndex)', () => {
    expect(offending(/battlerIndex\s*(%|>>)\s*[12]\b|\bslot\s*\*\s*2\s*\+/)).toEqual([]);
  });

  test('nothing sorts battlers by raw battlerIndex (use byFieldOrder / compareFieldIndex)', () => {
    expect(offending(/battlerIndex\s*-\s*\w+(\.\w+)*\.battlerIndex/)).toEqual([]);
  });
});
