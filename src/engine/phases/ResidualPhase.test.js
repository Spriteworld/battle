import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Gen 1/2 residual damage after each action (pokered HandlePoisonBurnLeechSeed after
 * ExecutePlayerMove / ExecuteEnemyMove; pokecrystal ResidualDamage in Battle_PlayerFirst /
 * Battle_EnemyFirst). Gen 3 keeps it at the end of the turn.
 */
const duel = (gen, player, enemy, o = {}) => new BattleHarness({
  generation: gen,
  type: o.type ?? 'wild',
  player: [player, ...(o.bench ?? [])],
  enemy: [enemy, ...(o.foeBench ?? [])],
  enemySide: o.type === 'trainer' ? { name: 'BOB' } : {},
  seed: 1,
  features: o.features,
}).start();

const fast = (moves, spec = {}) => mon('jolteon', 50, moves, spec);
const slow = (moves, spec = {}) => mon('slowpoke', 50, moves, spec);
const at = (h, re) => h.messages().findIndex(t => re.test(t));
const damage = (h, cause) => h.events('damage').filter(e => e.cause === cause);

describe('ResidualPhase', () => {
  test.each([1, 2])('Gen %i: poison hurts right after its own move, before the foe moves', gen => {
    const h = duel(gen, fast(['splash'], { status: 'POISONED' }), slow(['splash']));
    h.fight(0);
    const poison = at(h, /JOLTEON is hurt by poison/);
    expect(poison).toBeGreaterThan(at(h, /JOLTEON used SPLASH/));
    expect(poison).toBeLessThan(at(h, /SLOWPOKE used SPLASH/));
  });

  test('Gen 3: poison waits for the end of the turn', () => {
    const h = duel(3, fast(['splash'], { status: 'POISONED' }), slow(['splash']));
    h.fight(0);
    expect(at(h, /JOLTEON is hurt by poison/)).toBeGreaterThan(at(h, /SLOWPOKE used SPLASH/));
  });

  test('Gen 2: the slower side takes its residual after its own move', () => {
    const h = duel(2, fast(['splash']), slow(['splash'], { status: 'BURNED' }));
    h.fight(0);
    expect(at(h, /SLOWPOKE is hurt by its burn/)).toBeGreaterThan(at(h, /SLOWPOKE used SPLASH/));
  });

  test('Gen 1 deals 1/16, Gen 2 deals 1/8', () => {
    for (const [gen, div] of [[1, 16], [2, 8]]) {
      const h = duel(gen, fast(['splash'], { status: 'POISONED' }), slow(['splash']));
      h.fight(0);
      expect(damage(h, 'poison')[0].amount).toBe(Math.floor(h.player().maxHp / div));
    }
  });

  test('a Pokémon that can\'t move (asleep) still takes its residual', () => {
    const h = duel(2, fast(['leech seed']), slow(['splash'], { status: 'SLEEP', statusTurns: 4 }));
    h.forceHit().fight(0);
    expect(h.messages().some(t => /SLOWPOKE is fast asleep/.test(t))).toBe(true);
    expect(damage(h, 'leechSeed')).toHaveLength(1);
  });

  test('no residual once the foe has fainted this turn', () => {
    const h = duel(2, mon('mewtwo', 100, ['psychic'], { status: 'POISONED' }), mon('magikarp', 5, ['splash']), {
      type: 'trainer', foeBench: [mon('magikarp', 5, ['splash'])],
    });
    h.forceHit().fight(0);
    expect(h.events('faint')).toHaveLength(1);
    expect(damage(h, 'poison')).toHaveLength(0);
  });

  test('Gen 2: a Pokémon switched in takes the residual right after the switch', () => {
    const h = duel(2, fast(['splash']), slow(['splash']), { bench: [mon('pikachu', 50, ['splash'], { status: 'POISONED' })] });
    h.switchTo(1);
    const poison = at(h, /PIKACHU is hurt by poison/);
    expect(poison).toBeGreaterThan(at(h, /Go! PIKACHU!/));
    expect(poison).toBeLessThan(at(h, /SLOWPOKE used SPLASH/));
  });

  test('Leech Seed: damage, heal, then the "sapped" text', () => {
    const h = duel(2, fast(['leech seed']), slow(['splash']));
    h.forceHit().fight(0);
    const sap = damage(h, 'leechSeed');
    expect(sap).toHaveLength(1);
    expect(sap[0].amount).toBe(Math.floor(h.enemy().maxHp / 8));
    expect(at(h, /SLOWPOKE's health is sapped/)).toBeGreaterThan(at(h, /SLOWPOKE used SPLASH/));
  });

  test('Gen 2 with abilities on: Liquid Ooze hurts the seeder, as in Gen 3', () => {
    const h = duel(2, fast(['leech seed'], { hp: 100 }), slow(['splash'], { ability: 'LIQUID_OOZE' }), { features: { abilities: true } });
    h.forceHit().fight(0);
    const lost = damage(h, 'leechSeed')[0].amount;
    expect(damage(h, 'liquidOoze')).toEqual([expect.objectContaining({ amount: lost })]);
    expect(h.events('heal').filter(e => e.cause === 'leechSeed')).toHaveLength(0);
    expect(at(h, /sucked up the LIQUID OOZE/)).toBeGreaterThan(at(h, /SLOWPOKE's health is sapped/));
  });

  test('Gen 1 Leech Seed glitch: a badly poisoned target loses 1/16 × the Toxic counter, which goes up again', () => {
    const h = duel(1, fast(['leech seed']), slow(['splash'], { status: 'TOXIC' }));
    h.forceHit().fight(0);
    const n = h.enemy().maxHp >> 4;
    expect(damage(h, 'poison')[0].amount).toBe(n);
    expect(damage(h, 'leechSeed')[0].amount).toBe(n * 2);
    expect(h.enemy().summon.toxicCounter).toBe(2);
  });

  test('Gen 2: Curse hurts after the cursed Pokémon\'s own move', () => {
    const h = duel(2, mon('gengar', 50, ['curse']), mon('jolteon', 70, ['splash']));
    h.fight(0);
    h.fight(0);
    const turn2 = h.messages().lastIndexOf('Wild JOLTEON used SPLASH!');
    const curse = h.messages().lastIndexOf('Wild JOLTEON is afflicted by the CURSE!');
    expect(curse).toBeGreaterThan(turn2);
    expect(curse).toBeLessThan(h.messages().lastIndexOf('GENGAR used CURSE!'));
  });
});
