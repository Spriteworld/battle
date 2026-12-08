import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * M4b reactive moves: Counter, Mirror Coat, Bide, Rage, Uproar and Focus Punch (damage
 * records, multi-turn locks, end-of-turn Uproar, turn-start Focus Punch). Gen 3 (pokeemerald)
 * unless noted. The player's Bulbasaur outspeeds the enemy unless a test says otherwise.
 */
const duel = (playerMoves, enemy = {}, extra = {}) => new BattleHarness({
  generation: extra.generation ?? 3,
  player: [mon('bulbasaur', extra.playerLevel ?? 50, playerMoves, extra.player ?? {})],
  enemy: [mon(enemy.species ?? 'rattata', enemy.level ?? 20, enemy.moves ?? ['splash'], enemy.spec ?? {})],
  seed: 1,
}).start();

const texts = h => h.messages();
const count = (h, text) => texts(h).filter(t => t === text).length;
/** Move damage dealt to a battler, in order. */
const hits = (h, battlerIndex) => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === 'move').map(e => e.amount);

// ─── Counter / Mirror Coat ──────────────────────────────────────────────────

describe('Counter', () => {
  test('moves last and returns twice the physical damage taken', () => {
    const h = duel(['counter'], { species: 'snorlax', level: 30, moves: ['tackle'] });
    h.forceHit(2).forceNoCrit().fight(0);
    const [taken] = hits(h, 0);
    expect(taken).toBeGreaterThan(0);
    expect(hits(h, 1)).toEqual([taken * 2]);
    expect(texts(h).indexOf('Wild SNORLAX used TACKLE!')).toBeLessThan(texts(h).indexOf('BULBASAUR used COUNTER!'));
  });

  test('fails against special damage', () => {
    const h = duel(['counter'], { species: 'snorlax', level: 30, moves: ['ember'] });
    h.forceHit(2).forceNoCrit().fight(0);
    expect(texts(h)).toContain('But it failed!');
    expect(hits(h, 1)).toEqual([]);
  });

  test('fails when the user was not hit', () => {
    const h = duel(['counter']);
    h.forceHit().fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('Gen 1: returns the last damage dealt after a Normal attack', () => {
    const h = duel(['counter'], { species: 'snorlax', level: 30, moves: ['tackle'] }, { generation: 1 });
    h.forceHit(2).forceNoCrit().fight(0);
    const [taken] = hits(h, 0);
    expect(hits(h, 1)).toEqual([taken * 2]);
  });
});

describe('Mirror Coat', () => {
  test('returns twice the special damage taken', () => {
    const h = duel(['mirror coat'], { species: 'snorlax', level: 30, moves: ['ember'] });
    h.forceHit(2).forceNoCrit().fight(0);
    const [taken] = hits(h, 0);
    expect(hits(h, 1)).toEqual([taken * 2]);
  });
});

// ─── Bide ───────────────────────────────────────────────────────────────────

describe('Bide', () => {
  test('stores energy for two turns, then unleashes twice the damage taken', () => {
    const h = duel(['bide'], { species: 'snorlax', level: 30, moves: ['tackle'] });
    h.forceHit(6).forceNoCrit(3).fight(0);
    expect(count(h, 'BULBASAUR used BIDE!')).toBe(1);
    expect(count(h, 'BULBASAUR is storing energy!')).toBe(1);
    expect(texts(h)).toContain('BULBASAUR unleashed energy!');
    const taken = hits(h, 0);
    // Turn 3: Bulbasaur unleashes before Snorlax's third Tackle.
    expect(hits(h, 1)).toEqual([2 * (taken[0] + taken[1])]);
    expect(h.player().hasTag('BIDE')).toBe(false);
    expect(h.player().moves[0].pp).toBe(h.player().moves[0].maxPp - 1);
  });

  test('fails when no damage was stored', () => {
    const h = duel(['bide']);
    h.forceHit(2).fight(0);
    expect(texts(h)).toContain('BULBASAUR unleashed energy!');
    expect(texts(h)).toContain('But it failed!');
  });
});

// ─── Rage ───────────────────────────────────────────────────────────────────

describe('Rage', () => {
  test("a foe's hit raises Attack until the user picks another move", () => {
    const h = duel(['rage', 'splash'], { species: 'snorlax', level: 30, moves: ['tackle'] });
    h.forceHit(2).forceNoCrit(2).fight(0);
    expect(texts(h)).toContain("BULBASAUR's RAGE is building!");
    expect(h.player().stages.attack).toBe(1);
    h.forceHit().forceNoCrit().fight(1);
    expect(h.player().hasTag('RAGE')).toBe(false);
    expect(count(h, "BULBASAUR's RAGE is building!")).toBe(1);
  });
});

// ─── Uproar ─────────────────────────────────────────────────────────────────

describe('Uproar', () => {
  test('locks the user in, wakes sleepers, blocks sleep, then calms down', () => {
    const h = duel(['uproar'], { species: 'snorlax', level: 60, moves: ['hypnosis'], spec: { status: 'SLEEP', statusTurns: 5 } }, { playerLevel: 20 });
    h.forceHit(4).forceNoCrit(2).force('uproarTurns', 0).fight(0);
    expect(texts(h)).toContain('BULBASAUR caused an UPROAR!');
    expect(texts(h)).toContain('Wild SNORLAX woke up in the UPROAR!');
    expect(texts(h)).toContain('BULBASAUR is making an UPROAR!');
    expect(texts(h)).toContain("But BULBASAUR can't sleep in an UPROAR!");
    expect(texts(h)).toContain('BULBASAUR calmed down.');
    expect(count(h, 'BULBASAUR used UPROAR!')).toBe(2);
    expect(h.player().status).toBeNull();
    // Only the first turn uses PP.
    expect(h.player().moves[0].pp).toBe(h.player().moves[0].maxPp - 1);
  });
});

// ─── Focus Punch ────────────────────────────────────────────────────────────

describe('Focus Punch', () => {
  test('tightens focus at turn start and lands when the user was not hit', () => {
    const h = duel(['focus punch']);
    h.forceHit().forceNoCrit().fight(0);
    const t = texts(h);
    expect(t.indexOf('BULBASAUR is tightening its focus!')).toBeLessThan(t.indexOf('Wild RATTATA used SPLASH!'));
    expect(t).toContain('BULBASAUR used FOCUS PUNCH!');
  });

  test('loses focus when hit first, still using PP', () => {
    const h = duel(['focus punch'], { species: 'snorlax', level: 30, moves: ['tackle'] });
    h.forceHit(2).forceNoCrit().fight(0);
    expect(texts(h)).toContain("BULBASAUR lost its focus and couldn't move!");
    expect(texts(h)).not.toContain('BULBASAUR used FOCUS PUNCH!');
    expect(h.player().moves[0].pp).toBe(h.player().moves[0].maxPp - 1);
  });
});
