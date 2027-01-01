import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Trapping on the player's run and switch commands (pokeemerald IsRunningFromBattleImpossible and the
 * B_ACTION_SWITCH check): data's escapeBlocker, read by buildCommandRequest.
 */
const wild = (lead, foe, o = {}) => new BattleHarness({
  generation: o.generation ?? 3, seed: 1,
  player: [lead, mon('pidgey', 10, ['tackle'])],
  enemy: [foe],
  ...(o.features ? { features: o.features } : {}),
}).start();

const slot = h => h.request.slots[0];

describe('trapping abilities', () => {
  test('Shadow Tag stops switching and running, and names the trapper', () => {
    const h = wild(mon('machamp', 30, ['splash']), mon('wobbuffet', 30, ['splash'], { ability: 'SHADOW_TAG' }));
    expect(slot(h)).toMatchObject({ switchOptions: [], canRun: false, trappedBy: { battlerIndex: 1, ability: 'SHADOW_TAG' } });
    expect(() => h.run()).toThrow(/prevents escape with SHADOW TAG!/);
    expect(() => h.switchTo(1)).toThrow(/prevents escape with SHADOW TAG!/);
  });

  test('Arena Trap: not a Flying type or a Levitate holder', () => {
    const dugtrio = () => mon('dugtrio', 30, ['splash'], { ability: 'ARENA_TRAP' });
    expect(slot(wild(mon('machamp', 30, ['splash']), dugtrio()))).toMatchObject({ switchOptions: [], canRun: false });
    expect(slot(wild(mon('pidgeot', 30, ['splash']), dugtrio()))).toMatchObject({ switchOptions: [1], canRun: true });
    expect(slot(wild(mon('gastly', 30, ['splash'], { ability: 'LEVITATE' }), dugtrio()))).toMatchObject({ canRun: true });
  });

  test('Magnet Pull: only Steel types', () => {
    const magneton = () => mon('magneton', 30, ['splash'], { ability: 'MAGNET_PULL' });
    expect(slot(wild(mon('skarmory', 30, ['splash']), magneton()))).toMatchObject({ switchOptions: [], canRun: false });
    expect(slot(wild(mon('machamp', 30, ['splash']), magneton()))).toMatchObject({ switchOptions: [1], canRun: true });
  });

  test('Gen 3: an ally\'s Magnet Pull traps a Steel type too (ABILITYEFFECT_CHECK_FIELD_EXCEPT_BATTLER)', () => {
    const h = new BattleHarness({
      generation: 3, format: 'double', type: 'trainer', seed: 1,
      player: [mon('skarmory', 30, ['splash']), mon('magneton', 30, ['splash'], { ability: 'MAGNET_PULL' }), mon('pidgey', 10, ['tackle'])],
      enemy: [mon('rattata', 30, ['splash']), mon('rattata', 30, ['splash'])],
    }).start();
    expect(h.request.slots[0]).toMatchObject({ switchOptions: [], trappedBy: { battlerIndex: 2, ability: 'MAGNET_PULL' } });
    expect(h.request.slots[1].switchOptions).toEqual([2]);
  });

  test('Smoke Ball and Run Away run from a trapper but can\'t switch out', () => {
    const wobbuffet = () => mon('wobbuffet', 30, ['splash'], { ability: 'SHADOW_TAG' });
    const smoke = wild(mon('machamp', 30, ['splash'], { item: 'smoke_ball' }), wobbuffet());
    expect(slot(smoke)).toMatchObject({ switchOptions: [], canRun: true });
    smoke.run();
    expect(smoke.request.result.outcome).toBe('run');
    expect(slot(wild(mon('ponyta', 30, ['splash'], { ability: 'RUN_AWAY' }), wobbuffet()))).toMatchObject({ switchOptions: [], canRun: true });
  });
});

describe('trapAndWonderGuard off', () => {
  const features = { trapAndWonderGuard: false };

  test.each([
    ['wobbuffet', 'SHADOW_TAG', 'machamp'], ['dugtrio', 'ARENA_TRAP', 'machamp'], ['magneton', 'MAGNET_PULL', 'skarmory'],
  ])('%s\'s %s doesn\'t stop switching or running', (foe, ability, lead) => {
    const start = o => wild(mon(lead, 30, ['splash']), mon(foe, 30, ['splash'], { ability }), o);
    expect(slot(start())).toMatchObject({ switchOptions: [], canRun: false });
    const h = start({ features });
    expect(slot(h)).toMatchObject({ switchOptions: [1], canRun: true });
    expect(slot(h).trappedBy).toBeUndefined();
    h.switchTo(1);
    expect(h.events('switch:in').some(e => e.battlerIndex === 0)).toBe(true);
  });

  test('Mean Look still holds', () => {
    const h = wild(mon('machamp', 30, ['splash']), mon('umbreon', 30, ['mean look']), { features });
    h.forceHit().fight(0);
    expect(slot(h)).toMatchObject({ switchOptions: [], canRun: false });
  });

  test('Wonder Guard doesn\'t block a hit', () => {
    const hits = o => {
      const h = wild(mon('machamp', 30, ['water gun']), mon('shedinja', 30, ['splash'], { ability: 'WONDER_GUARD' }), o);
      h.forceHit().fight(0);
      return h.events('damage').some(e => e.battlerIndex === 1);
    };
    expect(hits()).toBe(false);
    expect(hits({ features })).toBe(true);
  });
});

describe('trapping moves and running items', () => {
  const meanLook = (generation, item) => {
    const h = wild(mon('machamp', 30, ['splash'], item ? { item } : {}), mon('umbreon', 30, ['mean look']), { generation });
    h.forceHit().fight(0);
    return h;
  };

  test('Gen 3: a Smoke Ball still runs from Mean Look', () => {
    expect(slot(meanLook(3))).toMatchObject({ switchOptions: [], canRun: false });
    expect(slot(meanLook(3, 'smoke_ball'))).toMatchObject({ switchOptions: [], canRun: true });
  });

  test('Gen 2: it doesn\'t (pokecrystal checks Mean Look first)', () => {
    expect(slot(meanLook(2, 'smoke_ball'))).toMatchObject({ switchOptions: [], canRun: false });
  });
});
