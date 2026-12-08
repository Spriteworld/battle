import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Turn order extras: Quick Claw (pokeemerald gRandomTurnNumber < 0xFFFF·20/100; pokecrystal
 * rand(256) < 60, rolled per holder).
 */
const duel = (generation, spec = {}) => new BattleHarness({
  generation,
  seed: 1,
  player: [mon('slowpoke', 50, ['splash'], { item: 'quick_claw', ...spec })],
  enemy: [mon('jolteon', 50, ['splash'])],
}).start();

/** Who used a move first this turn. */
const first = h => h.messages().find(t => /used SPLASH/.test(t));

describe('TurnStartPhase.rollQuickClaws', () => {
  test('Gen 3: a low turn number lets the slower holder move first', () => {
    const h = duel(3);
    h.force('quickClaw', 0).fight(0);
    expect(first(h)).toBe('SLOWPOKE used SPLASH!');
  });

  test('Gen 3: a high turn number leaves it to Speed', () => {
    const h = duel(3);
    h.force('quickClaw', 0xffff * 20 / 100).fight(0); // the first number that misses
    expect(first(h)).toBe('Wild JOLTEON used SPLASH!');
  });

  test('Gen 2: each holder rolls rand(256) < 60', () => {
    const lucky = duel(2);
    lucky.force('quickClaw', 59).fight(0);
    expect(first(lucky)).toBe('SLOWPOKE used SPLASH!');
    const not = duel(2);
    not.force('quickClaw', 60).fight(0);
    expect(first(not)).toBe('Wild JOLTEON used SPLASH!');
  });

  test('without a holder nothing is rolled', () => {
    const h = duel(3, { item: null });
    h.force('quickClaw', 0).fight(0);
    expect(first(h)).toBe('Wild JOLTEON used SPLASH!');
    expect(h.rng.forced.get('quickClaw')).toEqual([0]); // still waiting
  });
});
