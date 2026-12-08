import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * PokeRogue passives (docs/BattleTypes.md "Passives"): a second ability next to the Pokémon's own,
 * on with `options.extras.passives`, and always for bosses.
 */
const PASSIVES = { extras: { passives: true } };

const duel = (player, foe, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: 'wild',
  format: o.format,
  options: o.options ?? PASSIVES,
  player: [player],
  enemy: [foe],
  seed: 1,
}).start();

const hit = (h, i = 0) => h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(i);
const damageTo = (h, battlerIndex) => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === 'move').map(e => e.amount);

describe('passives: who has one', () => {
  test('spec.passive works next to the ability; its popup is marked passive', () => {
    const h = duel(mon('mew', 60, ['splash'], { ability: 'SYNCHRONIZE', passive: 'INTIMIDATE' }), mon('kangaskhan', 50, ['splash']));
    expect(h.player().passive).toBe('INTIMIDATE');
    expect(h.enemy().stages.attack).toBe(-1);
    expect(h.events('ability:show')).toContainEqual(expect.objectContaining({ battlerIndex: 0, ability: 'INTIMIDATE', passive: true }));
  });

  test('switch:in carries the passive only when there is one', () => {
    const h = duel(mon('mew', 60, ['splash'], { ability: 'SYNCHRONIZE', passive: 'LIMBER' }), mon('kangaskhan', 50, ['splash'], { passive: false }));
    const ins = h.events('switch:in');
    expect(ins.find(e => e.battlerIndex === 0).passive).toBe('LIMBER');
    expect(ins.find(e => e.battlerIndex === 1)).not.toHaveProperty('passive');
  });

  test('without options.extras.passives nobody has one (outside boss battles)', () => {
    const h = duel(mon('mew', 60, ['splash'], { ability: 'SYNCHRONIZE', passive: 'INTIMIDATE' }), mon('zubat', 50, ['splash']), { options: {} });
    expect(h.player().passive).toBeNull();
    expect(h.enemy().passive).toBeNull();
    expect(h.enemy().stages.attack).toBe(0);
  });

  test('the species table: Zubat\'s passive is Intimidate', () => {
    const h = duel(mon('mew', 60, ['splash'], { ability: 'SYNCHRONIZE', passive: false }), mon('zubat', 50, ['splash']));
    expect(h.player().passive).toBeNull();
    expect(h.enemy().passive).toBe('INTIMIDATE');
    expect(h.player().stages.attack).toBe(-1);
  });

  test('a later-gen passive, one equal to the ability, and Gen 1/2 give none', () => {
    // Bulbasaur's is Grassy Surge (Gen 7); data has no such ability for the battle.
    expect(duel(mon('bulbasaur', 60, ['splash']), mon('kangaskhan', 50, ['splash'])).player().passive).toBeNull();
    expect(duel(mon('mew', 60, ['splash'], { ability: 'INTIMIDATE', passive: 'INTIMIDATE' }), mon('kangaskhan', 50, ['splash'])).player().passive).toBeNull();
    expect(duel(mon('zubat', 60, ['splash']), mon('kangaskhan', 50, ['splash']), { generation: 2 }).player().passive).toBeNull();
  });

  test('a boss always has its passive, even with the extra off', () => {
    const h = duel(mon('mew', 60, ['splash'], { ability: 'SYNCHRONIZE' }), mon('zubat', 50, ['splash'], { boss: 2 }), { options: { extras: { bossSegments: true } } });
    expect(h.enemy().passive).toBe('INTIMIDATE');
    expect(h.player().passive).toBeNull();
    expect(h.player().stages.attack).toBe(-1);
  });

  test('the boss format gives the enemy side theirs without boss segments', () => {
    const h = new BattleHarness({
      generation: 3, format: 'boss', type: 'wild', seed: 1,
      player: [mon('mew', 60, ['splash'], { ability: 'SYNCHRONIZE' }), mon('mew', 60, ['splash'], { ability: 'SYNCHRONIZE' })],
      enemy: [mon('zubat', 50, ['splash'])],
    }).start();
    expect(h.enemy().passive).toBe('INTIMIDATE');
    expect(h.player().passive).toBeNull();
  });
});

describe('passives: in battle', () => {
  test('a Levitate passive dodges Ground moves', () => {
    const h = duel(mon('mew', 60, ['earthquake']), mon('kangaskhan', 50, ['splash'], { ability: 'EARLY_BIRD', passive: 'LEVITATE' }));
    hit(h);
    expect(damageTo(h, 1)).toEqual([]);
  });

  test('a Huge Power passive doubles Attack in the damage calc', () => {
    const plain = duel(mon('mew', 60, ['tackle'], { ability: 'SYNCHRONIZE', passive: false }), mon('kangaskhan', 50, ['splash']));
    const huge = duel(mon('mew', 60, ['tackle'], { ability: 'SYNCHRONIZE', passive: 'HUGE_POWER' }), mon('kangaskhan', 50, ['splash']));
    hit(plain);
    hit(huge);
    expect(damageTo(huge, 1)[0]).toBeGreaterThan(damageTo(plain, 1)[0] * 1.8);
  });

  test('a Limber passive stops paralysis', () => {
    const h = duel(mon('mew', 60, ['thunder wave']), mon('kangaskhan', 50, ['splash'], { ability: 'EARLY_BIRD', passive: 'LIMBER' }));
    hit(h);
    expect(h.enemy().status).toBeNull();
    const plain = duel(mon('mew', 60, ['thunder wave']), mon('kangaskhan', 50, ['splash'], { ability: 'EARLY_BIRD', passive: false }));
    hit(plain);
    expect(plain.enemy().status).not.toBeNull();
  });

  test('Skill Swap trades the abilities only; each keeps its passive', () => {
    const h = duel(
      mon('mew', 60, ['skill swap'], { ability: 'SYNCHRONIZE', passive: 'LIMBER' }),
      mon('kangaskhan', 50, ['splash'], { ability: 'EARLY_BIRD', passive: 'LEVITATE' }),
    );
    hit(h);
    expect(h.player()).toMatchObject({ ability: 'EARLY_BIRD', passive: 'LIMBER' });
    expect(h.enemy()).toMatchObject({ ability: 'SYNCHRONIZE', passive: 'LEVITATE' });
  });

  test('Transform copies the passive until the Pokémon leaves the field', () => {
    const h = duel(mon('ditto', 60, ['transform'], { passive: false }), mon('kangaskhan', 50, ['splash'], { ability: 'EARLY_BIRD', passive: 'LEVITATE' }));
    hit(h);
    expect(h.player()).toMatchObject({ ability: 'EARLY_BIRD', passive: 'LEVITATE' });
    h.player().restoreSummonChanges();
    expect(h.player().passive).toBeNull();
  });

  test('a Trace ability and an Intimidate passive both go off', () => {
    const h = duel(mon('mew', 60, ['splash'], { ability: 'TRACE', passive: 'INTIMIDATE' }), mon('kangaskhan', 50, ['splash'], { ability: 'EARLY_BIRD', passive: false }));
    expect(h.enemy().stages.attack).toBe(-1);
    expect(h.player().ability).toBe('EARLY_BIRD');
    expect(h.player().passive).toBe('INTIMIDATE');
  });
});
