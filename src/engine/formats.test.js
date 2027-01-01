import BattleHarness, { mon } from './testing/BattleHarness.js';

// The triple, horde, boss and raid formats' field layouts. Triple adjacency, Shift and auto-centring are in triples.test.js.
// Raid trainers, controllers and rules are in raid.test.js.

const team = (n, species = 'pikachu', moves = ['thundershock', 'surf']) => Array.from({ length: n }, () => mon(species, 50, moves));
const indexes = list => list.map(b => b?.battlerIndex ?? null);

describe('triple battles', () => {
  const h = () => new BattleHarness({
    format: 'triple', type: 'trainer',
    player: team(4), enemy: team(4, 'rattata', ['tackle']), enemySide: { name: 'ACE' },
  }).start();

  test('three slots a side: 0, 2, 4 against 1, 3, 5', () => {
    const b = h();
    expect(indexes(b.players())).toEqual([0, 2, 4]);
    expect(indexes(b.enemies())).toEqual([1, 3, 5]);
    expect(b.request.slots.map(s => [s.slot, s.battlerIndex])).toEqual([[0, 0], [1, 2], [2, 4]]);
  });

  test('from the centre a one-target move may aim at anyone; Surf hits every foe in field order', () => {
    const b = h();
    expect(b.request.slots[1].moves[0].targets).toEqual([1, 3, 5, 0, 4]);
    b.fight(0, 1, 0);
    expect(b.events('move:use').find(e => e.battlerIndex === 2).targets).toEqual([1, 3, 5]); // Surf: every foe
  });
});

describe('horde battles', () => {
  const h = () => new BattleHarness({ format: 'horde', type: 'wild', player: team(2), enemy: team(5, 'zigzagoon', ['tackle']) }).start();

  test('one player slot against five wild Pokémon at 1, 3, 5, 7, 9', () => {
    const b = h();
    expect(indexes(b.players())).toEqual([0]);
    expect(indexes(b.enemies())).toEqual([1, 3, 5, 7, 9]);
    expect(b.messages()[0]).toBe('A horde of wild POKéMON appeared!');
    expect(b.events('switch:in').map(e => [e.side, e.slot])).toEqual([[1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [0, 0]]);
  });

  test('the lone player Pokémon picks one of the five foes', () => {
    const b = h();
    const [slot] = b.request.slots;
    expect(slot.moves[0].targets).toEqual([1, 3, 5, 7, 9]);
    expect(slot.moves[0].targetPositions.map(p => p.slot)).toEqual([0, 1, 2, 3, 4]);
    expect(slot.canRun).toBe(true);
    b.forceHit().fight({ moveIndex: 0, target: 7 });
    expect(b.events('move:hit').find(e => e.battlerIndex === 0)).toMatchObject({ target: 7, targetSide: 1, targetSlot: 3 });
  });

  test('a spread move is cut for every target while more than one foe stands', () => {
    const b = h();
    b.forceHit(5).forceNoCrit(5).forceRoll(0, 0, 0, 0, 0).fight(1);
    const hits = b.events('damage').filter(e => e.source === 0 && e.cause === 'move');
    expect(hits.map(e => e.battlerIndex)).toEqual([1, 3, 5, 7, 9]);
    const solo = new BattleHarness({ format: 'single', type: 'wild', player: team(1), enemy: team(1, 'zigzagoon', ['tackle']) }).start();
    solo.forceHit().forceNoCrit().forceRoll(0).fight(1);
    const full = solo.events('damage').find(e => e.source === 0).amount;
    for (const e of hits) expect(e.amount).toBeLessThan(full);
  });
});

describe('boss battles', () => {
  test('two player slots (0, 2) against one boss (1)', () => {
    const b = new BattleHarness({ format: 'boss', type: 'wild', player: team(2), enemy: [mon('snorlax', 60, ['tackle'])] }).start();
    expect(indexes(b.players())).toEqual([0, 2]);
    expect(indexes(b.enemies())).toEqual([1]);
    expect(b.request.slots[0].moves[0].targets).toEqual([1, 2]);
  });

  test('a boss\'s spread moves hit every player Pokémon, as in any double battle', () => {
    const b = new BattleHarness({
      format: 'boss', type: 'wild', player: team(2, 'snorlax', ['splash']), enemy: [mon('walrein', 60, ['surf'])],
    }).start();
    b.forceHit(2).fight(0, 0);
    expect(b.events('move:use').find(e => e.battlerIndex === 1).targets).toEqual([0, 2]);
    expect(b.events('damage').filter(e => e.side === 0).map(e => e.battlerIndex)).toEqual([0, 2]);
  });

  test('a trainer boss sends its Pokémon out one at a time', () => {
    const b = new BattleHarness({
      format: 'boss', type: 'trainer', player: team(2), enemy: [mon('magikarp', 5, ['splash']), mon('snorlax', 60, ['tackle'])],
    }).start();
    expect(indexes(b.enemies())).toEqual([1]);
    b.forceHit(2).fight({ moveIndex: 0, target: 1 }, { moveIndex: 0, target: 1 });
    expect(b.enemy(0).name).toMatch(/snorlax/i);
  });
});

describe('sextuple battles (6v6 on the field)', () => {
  test('six slots a side: 0, 2 … 10 against 1, 3 … 11, all sent out at the start', () => {
    const b = new BattleHarness({
      format: 'sextuple', type: 'trainer', player: team(6), enemy: team(6, 'rattata', ['tackle']), enemySide: { name: 'ACE' },
    }).start();
    expect(indexes(b.players())).toEqual([0, 2, 4, 6, 8, 10]);
    expect(indexes(b.enemies())).toEqual([1, 3, 5, 7, 9, 11]);
    expect(b.request.slots.map(s => s.battlerIndex)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(b.request.slots[0].moves[0].targets).toEqual([1, 3, 5, 7, 9, 11, 2, 4, 6, 8, 10]);
    b.forceHit(6).fight(1, 0, 0, 0, 0, 0);
    expect(b.events('move:use').find(e => e.battlerIndex === 0).targets).toEqual([1, 3, 5, 7, 9, 11]); // Surf
  });
});

describe('raid battles', () => {
  const h = () => new BattleHarness({ format: 'raid', type: 'wild', player: team(4), enemy: [mon('snorlax', 70, ['tackle'])] }).start();

  test('four player slots (0, 2, 4, 6) against one boss (1)', () => {
    const b = h();
    expect(indexes(b.players())).toEqual([0, 2, 4, 6]);
    expect(indexes(b.enemies())).toEqual([1]);
    expect(b.request.slots.map(s => s.battlerIndex)).toEqual([0, 2, 4, 6]);
  });

  test('raids can not be run from', () => {
    const b = h();
    expect(b.request.slots.every(s => !s.canRun)).toBe(true);
    expect(() => b.run()).toThrow("Can't run from a boss battle");
  });
});

describe('a wild Pokémon beside a trainer (enemy.wildPartner)', () => {
  const h = (player = team(2), opts = {}) => new BattleHarness({
    format: 'double', type: 'trainer', player, enemy: team(2, 'rattata', ['splash']),
    enemySide: { name: 'JOEY', wildPartner: mon('zigzagoon', 5, ['splash']), prizeMoney: 100 }, ...opts,
  }).start();

  test('takes slot 1 as the trainer sends out slot 0, and is called wild', () => {
    const b = h();
    expect(b.enemies().map(e => [e.species.species.toLowerCase(), e.wild])).toEqual([['rattata', false], ['zigzagoon', true]]);
    expect(b.messages().some(m => /^Wild ZIGZAGOON joined in!$/i.test(m))).toBe(true);
    expect(b.events('battle:start')[0].sides[1].partySize).toBe(2);
    b.fight(0, 0);
    expect(b.messages().some(m => /Wild ZIGZAGOON used SPLASH/i.test(m))).toBe(true);
    expect(b.messages().some(m => /Foe RATTATA used SPLASH/i.test(m))).toBe(true);
  });

  test('beaten, its slot stays empty: the trainer goes on with one at a time, and both have to be beaten', () => {
    const b = h();
    b.battle.field.enemy.wildPartner.hp = 1;
    b.forceHit(4).fight({ moveIndex: 0, target: 3 }, { moveIndex: 0, target: 3 });
    expect(b.battle.field.enemy.active(1)).toBeNull();
    expect(b.battle.ended).toBe(false);
    b.battle.field.enemy.party[0].hp = 1;
    b.forceHit(4).fight({ moveIndex: 0, target: 1 }, { moveIndex: 0, target: 1 });
    expect(indexes(b.enemies())).toEqual([1, null]);
    expect(b.battle.field.enemy.active(0).partyIndex).toBe(1);
  });

  test('one Pokémon can face them both', () => {
    const b = h(team(1));
    expect(b.request.slots).toHaveLength(1);
    expect(b.request.slots[0].moves[0].targets).toEqual(expect.arrayContaining([1, 3]));
    b.fight(0);
    expect(b.battle.ended).toBe(false);
  });

  test('only in a trainer double', () => {
    expect(() => h(team(2), { format: 'single' })).toThrow(/wildPartner/);
    expect(() => h(team(2), { type: 'wild' })).toThrow();
  });
});
