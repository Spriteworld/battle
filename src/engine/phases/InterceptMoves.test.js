import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Follow Me, Magic Coat and Snatch (pokeemerald Cmd_setforcedtarget, Cmd_trysetmagiccoat,
 * Cmd_trysetsnatch, and their checks in Cmd_attackcanceler / HandleAction_UseMove).
 * Gen 3; the player's Mew (level 60) is faster than the wild Kangaskhan (level 50).
 */
const duel = (moves, foe = {}, o = {}) => new BattleHarness({
  generation: 3,
  type: 'wild',
  player: [mon('mew', 60, moves, o.spec ?? {})],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {})],
  features: o.features,
  seed: 1,
}).start();

/** Pikachu (0) and Geodude (2) against Snorlax (1, using `foe1`) and Snorlax (3, Splash). */
const doubles = (foe1 = ['follow me']) => new BattleHarness({
  generation: 3,
  format: 'double',
  type: 'trainer',
  enemySide: { name: 'TWINS' },
  player: [mon('pikachu', 60, ['thunderbolt', 'surf']), mon('geodude', 60, ['tackle', 'splash'])],
  enemy: [mon('snorlax', 55, foe1), mon('snorlax', 55, ['splash'])],
  seed: 1,
}).start();

const texts = h => h.messages();
const hitTargets = (h, battlerIndex) => h.events('move:hit').filter(e => e.battlerIndex === battlerIndex).map(e => e.target);

describe('Follow Me', () => {
  test('draws a move aimed at the other foe', () => {
    const h = doubles();
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 3 }, 1);
    expect(texts(h)).toContain('Foe SNORLAX became the center of attention!');
    expect(hitTargets(h, 0)).toEqual([1]);
  });

  test("draws a move aimed at the user's own ally", () => {
    const h = doubles();
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(1, { moveIndex: 0, target: 0 });
    expect(hitTargets(h, 2)).toEqual([1]);
  });

  test('does not draw spread moves', () => {
    const h = doubles();
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(1, 1);
    expect(hitTargets(h, 0).sort()).toEqual([1, 3]);
  });

  test('ends with the turn', () => {
    const h = doubles();
    h.fight(1, 1);
    expect(h.battle.field.battler(1).hasTag('CENTER_OF_ATTENTION')).toBe(false);
  });
});

/** Pikachu (0) and Geodude (2) against `foes` (1 and 3); Manectric has Lightning Rod. */
const rodDoubles = (foes, player, features) => new BattleHarness({
  generation: 3,
  features,
  format: 'double',
  type: 'trainer',
  enemySide: { name: 'TWINS' },
  player: player ?? [mon('pikachu', 60, ['thunderbolt', 'thunder wave', 'tackle']), mon('geodude', 60, ['tackle', 'splash'])],
  enemy: foes ?? [mon('snorlax', 55, ['splash']), rod(55)],
  seed: 1,
}).start();
const rod = (level, moves = ['splash']) => mon('manectric', level, moves, { ability: 'LIGHTNING_ROD' });
const pp = (h, moveIndex = 0) => h.player().moves[moveIndex].pp;
const useTargets = (h, battlerIndex) => h.events('move:use').filter(e => e.battlerIndex === battlerIndex).map(e => e.targets);

describe('Lightning Rod (Gen 3)', () => {
  test('draws an Electric move aimed at the other foe, after the "used" text', () => {
    const h = rodDoubles();
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, 1);
    const t = texts(h);
    expect(t.indexOf("Foe MANECTRIC's LIGHTNING ROD took the attack!")).toBe(t.indexOf('PIKACHU used THUNDERBOLT!') + 1);
    expect(useTargets(h, 0)).toEqual([[3]]);
    expect(hitTargets(h, 0)).toEqual([3]);
    expect(h.events('ability:show')).toEqual([expect.objectContaining({ battlerIndex: 3, ability: 'LIGHTNING_ROD' })]);
    // No Gen 3 immunity: the move does its damage.
    expect(h.enemy(1).hp).toBeLessThan(h.enemy(1).maxHp);
    expect(h.enemy(0).hp).toBe(h.enemy(0).maxHp);
  });

  test('draws status moves and moves aimed at the user\'s own ally', () => {
    const wave = rodDoubles();
    wave.forceHit(2).fight({ moveIndex: 1, target: 1 }, 1);
    expect(useTargets(wave, 0)).toEqual([[3]]);
    const ally = rodDoubles();
    ally.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 2 }, 1);
    expect(hitTargets(ally, 0)).toEqual([3]);
  });

  test('no text when the move is aimed at the holder; other types are not drawn', () => {
    const h = rodDoubles();
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 3 }, { moveIndex: 0, target: 1 });
    expect(texts(h).some(t => t.includes('took the attack'))).toBe(false);
    expect(hitTargets(h, 0)).toEqual([3]);
    expect(hitTargets(h, 2)).toEqual([1]);
  });

  test('the holder earliest in turn order wins', () => {
    const h = rodDoubles([rod(50), rod(58)]);
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 2 }, 1);
    expect(hitTargets(h, 0)).toEqual([3]);
  });

  test('Follow Me comes first', () => {
    const h = rodDoubles([mon('snorlax', 55, ['follow me']), rod(55)]);
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 3 }, 1);
    expect(hitTargets(h, 0)).toEqual([1]);
    expect(texts(h).some(t => t.includes('took the attack'))).toBe(false);
  });

  test("an ally's Lightning Rod doesn't draw it, nor does a lone holder in singles", () => {
    const ally = rodDoubles([mon('snorlax', 55, ['splash']), mon('snorlax', 55, ['splash'])], [mon('pikachu', 60, ['thunderbolt']), rod(60)]);
    ally.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, 0);
    expect(hitTargets(ally, 0)).toEqual([1]);
    const single = duel(['thunderbolt'], { species: 'manectric', spec: { ability: 'LIGHTNING_ROD' } });
    single.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(single).some(t => t.includes('took the attack'))).toBe(false);
  });

  test('Pressure reads the redirected target (Cmd_ppreduce reads gBattlerTarget)', () => {
    const pressure = mon('snorlax', 55, ['splash'], { ability: 'PRESSURE' });
    const h = rodDoubles([pressure, rod(55)]);
    const before = pp(h);
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, 1);
    expect(before - pp(h)).toBe(1);
    const center = rodDoubles([mon('snorlax', 55, ['follow me'], { ability: 'PRESSURE' }), mon('snorlax', 55, ['splash'])]);
    const start = pp(center, 2);
    // Aimed at the plain Snorlax, drawn to the Follow Me Snorlax with Pressure: 2 PP.
    center.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 2, target: 3 }, 1);
    expect(start - pp(center, 2)).toBe(2);
  });

  test('Pressure reads the foe a move was retargeted to after its pick fainted', () => {
    const h = rodDoubles(
      [mon('rattata', 2, ['splash'], { hp: 1 }), mon('snorlax', 55, ['splash'], { ability: 'PRESSURE' })],
      [mon('pikachu', 60, ['tackle']), mon('plusle', 60, ['quick attack'])],
    );
    const before = pp(h);
    // Plusle's Quick Attack faints Rattata (1) first; Pikachu's Tackle aimed at it goes to Snorlax (3).
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, { moveIndex: 0, target: 1 });
    expect(hitTargets(h, 0)).toEqual([3]);
    expect(before - pp(h)).toBe(2);
  });
});

describe('Lightning Rod: abilityGen 4 (allies\' moves drawn, no immunity)', () => {
  test("an ally's Lightning Rod draws the move, which hits it", () => {
    const h = rodDoubles(
      [mon('snorlax', 55, ['splash']), mon('snorlax', 55, ['splash'])],
      [mon('pikachu', 60, ['thunderbolt']), rod(60)],
      { abilityGen: 4 },
    );
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, 0);
    expect(useTargets(h, 0)).toEqual([[2]]);
    expect(texts(h)).toContain("MANECTRIC's LIGHTNING ROD took the attack!");
    expect(h.player(1).hp).toBeLessThan(h.player(1).maxHp);
    expect(h.player(1).stages.spAttack).toBe(0);
  });
});

describe('Lightning Rod: abilityGen 5+ (absorbs)', () => {
  const modern = { abilityGen: 5 };

  test("an ally's Lightning Rod draws the move too, and absorbs it", () => {
    const h = rodDoubles(
      [mon('snorlax', 55, ['splash']), mon('snorlax', 55, ['splash'])],
      [mon('pikachu', 60, ['thunderbolt']), rod(60)],
      modern,
    );
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, 0);
    expect(useTargets(h, 0)).toEqual([[2]]);
    expect(texts(h)).toContain("MANECTRIC's LIGHTNING ROD took the attack!");
    expect(h.player(1).hp).toBe(h.player(1).maxHp);
    expect(h.player(1).stages.spAttack).toBe(1);
  });

  test('a drawn move is absorbed and raises Sp. Atk', () => {
    const h = rodDoubles(undefined, undefined, modern);
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, 1);
    expect(useTargets(h, 0)).toEqual([[3]]);
    expect(hitTargets(h, 0)).toEqual([]);
    expect(h.enemy(1).hp).toBe(h.enemy(1).maxHp);
    expect(h.enemy(1).stages.spAttack).toBe(1);
    expect(texts(h)).toContain("Foe MANECTRIC's LIGHTNING ROD raised its SP. ATK!");
  });

  test('a holder is immune when aimed at directly, in singles too, Thunder Wave included', () => {
    const h = duel(['thunder wave'], { species: 'manectric', spec: { ability: 'LIGHTNING_ROD' } }, { features: modern });
    h.forceHit().fight(0);
    expect(h.enemy().status).toBeNull();
    expect(h.enemy().stages.spAttack).toBe(1);
  });
});


describe('Magic Coat', () => {
  test('bounces a status move back at its user', () => {
    const h = duel(['magic coat'], { moves: ['thunder wave'] });
    h.forceHit().fight(0);
    const t = texts(h);
    expect(t).toContain('MEW shrouded itself in MAGIC COAT!');
    expect(t).toContain("Wild KANGASKHAN's THUNDER WAVE was bounced back by MAGIC COAT!");
    expect(h.enemy().status).toBe('PARALYZED');
    expect(h.player().status).toBeNull();
    expect(h.events('move:bounce')).toEqual([expect.objectContaining({ battlerIndex: 0, target: 1 })]);
  });

  test('bounces stat-lowering moves', () => {
    const h = duel(['magic coat'], { moves: ['growl'] });
    h.forceHit().fight(0);
    expect(h.enemy().stages.attack).toBe(-1);
    expect(h.player().stages.attack).toBe(0);
  });

  test('leaves damaging moves alone', () => {
    const h = duel(['magic coat'], { moves: ['tackle'] });
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(h.events('move:bounce')).toEqual([]);
    expect(h.events('damage').filter(e => e.battlerIndex === 0)).toHaveLength(1);
  });

  test('fails when the user moves last', () => {
    const h = duel(['magic coat'], { species: 'jolteon', level: 60, moves: ['magic coat'] });
    h.fight(0);
    expect(texts(h)).toContain('Wild JOLTEON shrouded itself in MAGIC COAT!');
    expect(texts(h).at(-1)).toBe('But it failed!');
    expect(h.player().hasTag('MAGIC_COAT')).toBe(false);
  });
});

describe('Snatch', () => {
  test("steals a stat-raising move: the snatcher gets the boost", () => {
    const h = duel(['snatch'], { moves: ['swords dance'] });
    h.fight(0);
    const t = texts(h);
    expect(t).toContain('MEW waits for a target to make a move!');
    expect(t).toContain("MEW SNATCHED Wild KANGASKHAN's move!");
    expect(h.player().stages.attack).toBe(2);
    expect(h.enemy().stages.attack).toBe(0);
    expect(h.battle.field.enemy.party[0].moves[0].pp).toBe(h.battle.field.enemy.party[0].moves[0].maxPp - 1);
  });

  test('steals a healing move', () => {
    const h = duel(['snatch'], { moves: ['recover'], spec: { hp: 10 } }, { spec: { hp: 10 } });
    h.fight(0);
    expect(h.player().hp).toBeGreaterThan(10);
    expect(h.enemy().hp).toBe(10);
  });

  test('leaves other moves alone', () => {
    const h = duel(['snatch'], { moves: ['growl'] });
    h.forceHit().fight(0);
    expect(h.events('move:snatch')).toEqual([]);
    expect(h.player().stages.attack).toBe(-1);
  });

  test('fails when the user moves last', () => {
    const h = duel(['snatch'], { species: 'jolteon', level: 60, moves: ['snatch'] });
    h.fight(0);
    expect(texts(h).at(-1)).toBe('But it failed!');
  });
});

describe('Helping Hand (doubles)', () => {
  const pair = helper => new BattleHarness({
    generation: 3,
    format: 'double',
    type: 'trainer',
    enemySide: { name: 'TWINS' },
    player: [mon('pikachu', 40, ['thunderbolt']), mon('jolteon', 60, [helper])],
    enemy: [mon('snorlax', 55, ['splash']), mon('snorlax', 55, ['splash'])],
    seed: 1,
  }).start();
  const bolt = helper => {
    const h = pair(helper);
    h.forceHit().forceNoCrit().forceRoll(0).fight({ moveIndex: 0, target: 1 }, { moveIndex: 0, target: 0 });
    return h.events('damage').find(e => e.battlerIndex === 1 && e.cause === 'move').amount;
  };

  test("the faster ally's Helping Hand powers up the move by half", () => {
    const helped = pair('helping hand');
    helped.forceHit().forceNoCrit().forceRoll(0).fight({ moveIndex: 0, target: 1 }, { moveIndex: 0, target: 0 });
    expect(texts(helped)).toContain('JOLTEON is ready to help PIKACHU!');
    const plain = bolt('splash');
    const boosted = helped.events('damage').find(e => e.battlerIndex === 1 && e.cause === 'move').amount;
    expect(boosted).toBeGreaterThan(plain);
    expect(boosted).toBeLessThanOrEqual(Math.floor(plain * 1.5) + 2);
  });
});
