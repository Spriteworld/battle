import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { VOLATILE } from '@spriteworld/data';

/**
 * Engine glue for the Gen 4 and Gen 5 abilities: the hooks and formula inputs the engine feeds them
 * (data's attrs decide the effects; data/src/abilities/gen45Abilities.test.js tests those).
 * A Gen 3 battle; `features.abilityGen` picks the ability versions. The player's level-60 Mew is
 * faster than the level-50 wild foe unless noted.
 */
const duel = (moves, ability, foe = {}, o = {}) => new BattleHarness({
  generation: 3,
  type: 'wild',
  features: o.features,
  player: [mon(o.species ?? 'mew', o.level ?? 60, moves, { ability, ...(o.spec ?? {}) }), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], { ability: foe.ability, ...(foe.spec ?? {}) })],
  field: o.field,
  seed: 1,
}).start();

const modern = { abilityGen: 5 };
/** Fight with move `i`: hits, no crit, max roll. */
const hit = (h, i = 0) => h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(i);
const has = (h, fragment) => h.messages().some(m => m.includes(fragment));
const damageTo = (h, battlerIndex, cause = 'move') => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === cause).map(e => e.amount);
/** Index of the first message containing `fragment`. */
const at = (h, fragment) => h.messages().findIndex(m => m.includes(fragment));

// ─── Mold Breaker ───────────────────────────────────────────────────────────

describe('Mold Breaker', () => {
  test('announces itself and hits through Volt Absorb', () => {
    const h = duel(['thunderbolt'], 'MOLD_BREAKER', { ability: 'VOLT_ABSORB' });
    expect(h.messages()).toContain('MEW breaks the mold!');
    hit(h);
    expect(damageTo(h, 1)).toHaveLength(1);
  });

  test('hits through Soundproof', () => {
    const h = duel(['growl'], 'MOLD_BREAKER', { ability: 'SOUNDPROOF' });
    h.forceHit().fight(0);
    expect(h.enemy().stages.attack).toBe(-1);
  });

  test('ignores Magic Bounce and Gen 5 Sturdy', () => {
    const bounce = duel(['thunder wave'], 'MOLD_BREAKER', { ability: 'MAGIC_BOUNCE' }, { features: modern });
    bounce.forceHit().fight(0);
    expect(bounce.enemy().status).toBe('PARALYZED');
    const sturdy = duel(['psychic'], 'MOLD_BREAKER', { level: 5, ability: 'STURDY' }, { level: 100, features: modern });
    const foe = sturdy.enemy();
    hit(sturdy);
    expect(foe.hp).toBe(0);
  });
});

// ─── Damage, stages and items ───────────────────────────────────────────────

describe('stat stages: Simple, Contrary, Defiant', () => {
  test('Simple doubles a stage change from abilityGen 5', () => {
    const h = duel(['swords dance'], 'SIMPLE', {}, { features: modern });
    h.fight(0);
    expect(h.player().stages.attack).toBe(4);
  });

  test('Contrary inverts a stage change', () => {
    const h = duel(['swords dance'], 'CONTRARY', {}, { features: modern });
    h.fight(0);
    expect(h.player().stages.attack).toBe(-2);
  });

  test('Contrary turns first, then Mist: a foe\'s Growl raises Attack through Mist (pokeemerald-expansion ChangeStatBuffs)', () => {
    const h = duel(['mist'], 'CONTRARY', { moves: ['growl'] }, { features: modern });
    h.forceHit().fight(0);
    expect(h.player().stages.attack).toBe(1);
    expect(has(h, 'protected by MIST')).toBe(false);
  });

  test('Contrary turns first, then Mist: Mist stops a foe\'s Swagger, which would lower Attack', () => {
    const h = duel(['mist'], 'CONTRARY', { moves: ['swagger'] }, { features: modern });
    h.forceHit().fight(0);
    expect(h.player().stages.attack).toBe(0);
  });

  test('Defiant: Attack +2 after a foe lowers a stat', () => {
    const h = duel(['splash'], 'DEFIANT', { moves: ['growl'] });
    h.forceHit().fight(0);
    expect(h.player().stages.attack).toBe(1);
    expect(has(h, "MEW's DEFIANT raised its ATTACK!")).toBe(true);
  });

  test('Defiant ignores the holder\'s own drops', () => {
    const h = duel(['superpower'], 'DEFIANT');
    hit(h);
    expect(h.player().stages.attack).toBe(-1);
  });
});

describe('Magic Guard', () => {
  test('no poison damage, but direct hits still land', () => {
    const h = duel(['splash'], 'MAGIC_GUARD', { moves: ['tackle'] }, { spec: { status: 'POISONED' } });
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(damageTo(h, 0, 'poison')).toEqual([]);
    expect(damageTo(h, 0)).toHaveLength(1);
  });

  test('no sandstorm damage', () => {
    const h = duel(['splash'], 'MAGIC_GUARD', { ability: 'SAND_STREAM' });
    h.fight(0);
    expect(damageTo(h, 0, 'weather')).toEqual([]);
  });
});

describe('end of turn', () => {
  test('Poison Heal heals maxHP/8 instead of losing HP to poison', () => {
    const h = duel(['splash'], 'POISON_HEAL', {}, { spec: { status: 'POISONED', hp: 50 } });
    h.fight(0);
    expect(damageTo(h, 0, 'poison')).toEqual([]);
    expect(h.player().hp).toBe(50 + Math.floor(h.player().maxHp / 8));
    expect(has(h, "MEW's POISON HEAL restored its HP a little!")).toBe(true);
  });

  test('Heatproof halves burn damage', () => {
    const plain = duel(['splash'], null, {}, { spec: { status: 'BURNED' } });
    plain.fight(0);
    const h = duel(['splash'], 'HEATPROOF', {}, { spec: { status: 'BURNED' } });
    h.fight(0);
    expect(damageTo(h, 0, 'burn')).toEqual([Math.floor(damageTo(plain, 0, 'burn')[0] / 2)]);
  });

  test('Sand Veil stops sandstorm damage from abilityGen 4', () => {
    const gen3 = duel(['splash'], 'SAND_VEIL', { ability: 'SAND_STREAM' });
    gen3.fight(0);
    expect(damageTo(gen3, 0, 'weather')).toHaveLength(1);
    const gen4 = duel(['splash'], 'SAND_VEIL', { ability: 'SAND_STREAM' }, { features: { abilityGen: 4 } });
    gen4.fight(0);
    expect(damageTo(gen4, 0, 'weather')).toEqual([]);
  });

  test('Ice Body heals in hail and takes no hail damage', () => {
    const h = duel(['splash'], 'ICE_BODY', { ability: 'SNOW_WARNING' }, { spec: { hp: 50 } });
    expect(h.battle.field.weather).toBe('HAIL');
    h.fight(0);
    expect(damageTo(h, 0, 'weather')).toEqual([]);
    expect(h.player().hp).toBeGreaterThan(50);
  });
});

describe('held items: Klutz, Unnerve, Unburden', () => {
  test('Klutz: the holder\'s Leftovers do nothing', () => {
    const h = duel(['splash'], 'KLUTZ', {}, { spec: { item: 'leftovers', hp: 50 } });
    h.fight(0);
    expect(h.player().hp).toBe(50);
  });

  test('Unnerve: the foe can\'t eat its Berry', () => {
    const h = duel(['splash'], 'UNNERVE', { spec: { item: 'oran_berry', hp: 20 } });
    expect(h.messages()).toContain('MEW makes its foes too nervous to eat BERRIES!');
    h.fight(0);
    expect(h.enemy().item).toBe('oran_berry');
  });

  test('Unburden doubles Speed once the held item is used up', () => {
    const h = duel(['splash'], 'UNBURDEN', {}, { spec: { item: 'oran_berry', hp: 20 } });
    const before = h.player().effectiveSpeed({});
    h.fight(0);
    expect(h.player().item).toBeNull();
    expect(h.player().hasTag(VOLATILE.UNBURDEN)).toBe(true);
    expect(h.player().effectiveSpeed({})).toBe(before * 2);
  });
});

// ─── Moves and hits ─────────────────────────────────────────────────────────

describe('move use', () => {
  test('Normalize: every move is Normal (Ember can\'t touch a Ghost)', () => {
    const h = duel(['ember'], 'NORMALIZE', { species: 'gengar' });
    hit(h);
    expect(damageTo(h, 1)).toEqual([]);
    expect(h.events('move:no-effect')).toHaveLength(1);
  });

  test('Magic Bounce sends a status move back', () => {
    const h = duel(['thunder wave'], 'INNER_FOCUS', { ability: 'MAGIC_BOUNCE' });
    h.forceHit().fight(0);
    expect(h.messages()).toContain("MEW's THUNDER WAVE was bounced back by MAGIC BOUNCE!");
    expect(h.enemy().status).toBeNull();
    expect(h.player().status).toBe('PARALYZED');
    expect(h.events('move:bounce')).toHaveLength(1);
  });

  test('Sturdy (abilityGen 5): survives a knockout hit from full HP with 1 HP', () => {
    const h = duel(['psychic'], null, { level: 5, ability: 'STURDY' }, { level: 100, features: modern });
    hit(h);
    expect(h.enemy().hp).toBe(1);
    expect(has(h, 'endured the hit')).toBe(true);
    const gen4 = duel(['psychic'], null, { level: 5, ability: 'STURDY' }, { level: 100, features: { abilityGen: 4 } });
    const foe = gen4.enemy();
    hit(gen4);
    expect(foe.hp).toBe(0);
  });

  test('Anger Point maxes Attack after a critical hit', () => {
    const h = duel(['tackle'], null, { ability: 'ANGER_POINT' });
    h.forceHit().forceCrit().forceRoll(0).fight(0);
    expect(h.enemy().stages.attack).toBe(6);
    expect(has(h, 'ANGER POINT maxed its ATTACK')).toBe(true);
  });

  test('Steadfast: Speed +1 when the holder flinches', () => {
    const h = duel(['fake out'], null, { ability: 'STEADFAST' });
    h.forceHit().forceNoCrit().forceRoll(0).forceEffect(true).fight(0);
    expect(has(h, 'flinched')).toBe(true);
    expect(h.enemy().stages.speed).toBe(1);
  });

  test('Fake Out works again on the first turn after switching back in, and only then', () => {
    const h = duel(['fake out'], null, { level: 100 }, { level: 20, bench: [mon('rattata', 20, ['splash'])] });
    const fails = () => h.messages().filter(m => m.includes('But it failed')).length;
    h.forceHit().fight(0);
    expect(fails()).toBe(0);
    h.fight(0);
    expect(fails()).toBe(1);
    h.switchTo(1).switchTo(0);
    h.forceHit().fight(0);
    expect(fails()).toBe(1);
    h.fight(0);
    expect(fails()).toBe(2);
  });

  test('Weak Armor reads the hit as physical', () => {
    const h = duel(['tackle'], null, { ability: 'WEAK_ARMOR' });
    hit(h);
    expect(h.enemy().stages).toMatchObject({ defense: -1, speed: 1 });
  });

  test('Mummy spreads to a contact attacker', () => {
    const h = duel(['tackle'], 'SYNCHRONIZE', { ability: 'MUMMY' });
    hit(h);
    expect(h.player().ability).toBe('MUMMY');
    expect(h.messages()).toContain("MEW's ABILITY became MUMMY!");
  });

  test('Moxie (afterAttack): Attack +1 for a knockout', () => {
    const h = duel(['psychic'], 'MOXIE', { level: 5 }, { level: 100 });
    const foe = h.enemy();
    hit(h);
    expect(foe.hp).toBe(0);
    expect(h.player().stages.attack).toBe(1);
  });

  test('Poison Touch (afterAttack) poisons on contact', () => {
    const h = duel(['tackle'], 'POISON_TOUCH');
    h.rng.force('contactAbility', 0);
    hit(h);
    expect(h.enemy().status).toBe('POISONED');
    expect(h.events().filter(e => e.type === 'ability:show')).toEqual([expect.objectContaining({ battlerIndex: 0, ability: 'POISON_TOUCH' })]);
  });
});

// ─── Turn order ─────────────────────────────────────────────────────────────

describe('turn order', () => {
  test('Prankster: a slower holder\'s status move goes first', () => {
    const h = duel(['growl'], 'PRANKSTER', { level: 60, moves: ['tackle'] }, { level: 5 });
    h.forceHit(2).forceNoCrit().forceRoll(0).fight(0);
    expect(at(h, 'MEW used GROWL')).toBeLessThan(at(h, 'KANGASKHAN used TACKLE'));
  });

  test('Stall: a faster holder moves last', () => {
    const h = duel(['tackle'], 'STALL', { moves: ['growl'] });
    h.forceHit(2).forceNoCrit().forceRoll(0).fight(0);
    expect(at(h, 'KANGASKHAN used GROWL')).toBeLessThan(at(h, 'MEW used TACKLE'));
  });

  test('Slow Start halves Speed for five turns', () => {
    const h = duel(['splash'], 'SLOW_START');
    expect(h.messages()).toContain("MEW can't get it going!");
    expect(h.player().hasTag(VOLATILE.SLOW_START)).toBe(true);
    const halved = h.player().effectiveSpeed({});
    for (let i = 0; i < 5; i++) h.fight(0);
    expect(h.player().hasTag(VOLATILE.SLOW_START)).toBe(false);
    expect(Math.floor(h.player().effectiveSpeed({}) / 2)).toBe(halved);
    expect(h.messages()).toContain('MEW finally got its act together!');
  });
});

// ─── Doubles ────────────────────────────────────────────────────────────────

describe('Storm Drain', () => {
  const drain = features => new BattleHarness({
    generation: 3,
    features,
    format: 'double',
    type: 'trainer',
    enemySide: { name: 'TWINS' },
    player: [mon('mew', 60, ['water gun']), mon('geodude', 60, ['splash'])],
    enemy: [mon('snorlax', 55, ['splash']), mon('whiscash', 55, ['splash'], { ability: 'STORM_DRAIN' })],
    seed: 1,
  }).start();

  test('draws a Water move aimed at the other foe (abilityGen 4: still hit)', () => {
    const h = drain({ abilityGen: 4 });
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, 0);
    expect(h.messages()).toContain("Foe WHISCASH's STORM DRAIN took the attack!");
    expect(h.enemy(0).hp).toBe(h.enemy(0).maxHp);
    expect(h.enemy(1).hp).toBeLessThan(h.enemy(1).maxHp);
  });

  test('abilityGen 5: absorbs it and raises Sp. Atk', () => {
    const h = drain(modern);
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight({ moveIndex: 0, target: 1 }, 0);
    expect(h.enemy(1).hp).toBe(h.enemy(1).maxHp);
    expect(h.enemy(1).stages.spAttack).toBe(1);
  });
});

// ─── Illusion ───────────────────────────────────────────────────────────────

describe('Illusion', () => {
  test('takes the last party member\'s name until a hit breaks it', () => {
    const h = duel(['splash'], 'ILLUSION', { moves: ['tackle'] }, {
      species: 'mightyena', level: 80, bench: [mon('pikachu', 30, ['splash'])],
    });
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(h.messages()).toContain('PIKACHU used SPLASH!');
    expect(h.messages()).toContain("MIGHTYENA's illusion wore off!");
    expect(h.player().hasTag(VOLATILE.ILLUSION)).toBe(false);
  });
});

// ─── No Guard ───────────────────────────────────────────────────────────────

describe('No Guard', () => {
  // The level-100 foe is faster: it flies up before the player's Tackle.
  const flyer = { level: 100, moves: ['fly'] };

  test('hits a foe in the sky', () => {
    const h = duel(['tackle'], 'NO_GUARD', flyer);
    hit(h);
    expect(h.enemy().hasTag(VOLATILE.SEMI_INVULNERABLE)).toBe(true);
    expect(damageTo(h, 1)).toHaveLength(1);
  });

  test('without it the Tackle misses', () => {
    const h = duel(['tackle'], 'INNER_FOCUS', flyer);
    hit(h);
    expect(damageTo(h, 1)).toHaveLength(0);
  });
});

// ─── Imposter / Regenerator ─────────────────────────────────────────────────

describe('Imposter', () => {
  test('transforms into the foe on switch-in', () => {
    const h = duel(['splash'], 'IMPOSTER');
    expect(h.messages()).toContain('MEW transformed into KANGASKHAN!');
    expect(h.player().hasTag(VOLATILE.TRANSFORMED)).toBe(true);
  });
});

describe('Regenerator', () => {
  test('heals a third of its max HP on switching out', () => {
    const h = duel(['splash'], 'REGENERATOR', {}, { spec: { hp: 50 }, bench: [mon('pikachu', 30, ['splash'])] });
    const mew = h.player();
    h.switchTo(1);
    expect(mew.hp).toBe(50 + Math.floor(mew.maxHp / 3));
  });
});
