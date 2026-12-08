import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * M4b move restrictions: Disable, Encore, Taunt, Torment, Imprison, Spite and Grudge
 * (command menu, move cancellers, end-of-turn countdowns). Gen 3 (pokeemerald) unless noted.
 * The player's Bulbasaur (Lv50) outspeeds the enemy's Rattata (Lv20); a Lv80 Jolteon
 * outspeeds the player.
 */
const duel = (playerMoves, enemy = {}, extra = {}) => new BattleHarness({
  generation: extra.generation ?? 3,
  player: [mon('bulbasaur', 50, playerMoves, extra.player ?? {}), ...(extra.bench ?? [])],
  enemy: [mon(enemy.species ?? 'rattata', enemy.level ?? 20, enemy.moves ?? ['splash'], enemy.spec ?? {})],
  seed: 1,
}).start();
const fastFoe = moves => ({ species: 'jolteon', level: 80, moves });

const texts = h => h.messages();
const count = (h, text) => texts(h).filter(t => t === text).length;
const slotMoves = h => h.request.slots[0].moves;

// ─── Disable ────────────────────────────────────────────────────────────────

describe('Disable', () => {
  test('fails when the target has not moved yet', () => {
    const h = duel(['disable']);
    h.forceHit().fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('a move chosen before Disable landed is cancelled, then counts down and ends', () => {
    const h = duel(['disable', 'splash'], { moves: ['tackle', 'growl'] });
    h.rng.force('aiMove', 0);
    h.fight(1); // enemy tackles
    h.rng.force('aiMove', 0);
    h.forceHit().force('disableTurns', 0).fight(0); // 2 turns: this one and the next
    expect(texts(h)).toContain("Wild RATTATA's TACKLE was disabled!");
    expect(texts(h)).toContain("Wild RATTATA's TACKLE is disabled!");
    expect(texts(h)).not.toContain('Wild RATTATA is disabled no more!');
    expect(h.enemy().summon.lastMoveId).toBeNull();
    h.fight(1);
    expect(texts(h)).toContain('Wild RATTATA is disabled no more!');
  });

  test('the AI does not pick a disabled move', () => {
    const h = duel(['disable', 'splash'], { moves: ['tackle', 'growl'] });
    h.rng.force('aiMove', 0);
    h.fight(1);
    h.forceHit().force('disableTurns', 3).fight(0);
    for (let i = 0; i < 3; i++) h.fight(1);
    expect(count(h, 'Wild RATTATA used TACKLE!')).toBe(1);
  });

  test("the player's disabled move is greyed out with a reason and rejected", () => {
    const h = duel(['tackle', 'splash'], fastFoe(['disable']));
    h.forceHit(2).fight(0);
    h.forceHit().fight(1);
    expect(slotMoves(h)[0]).toMatchObject({ disabled: true, reason: 'disabled' });
    expect(slotMoves(h)[1].disabled).toBe(false);
    expect(() => h.fight(0)).toThrow(/TACKLE is disabled/i);
  });
});

// ─── Encore ─────────────────────────────────────────────────────────────────

describe('Encore', () => {
  test('the target repeats its last move, even over the move it chose this turn', () => {
    const h = duel(['encore', 'splash'], { moves: ['splash', 'tackle'] });
    h.rng.force('aiMove', 0);
    h.fight(1); // enemy splashes
    h.rng.force('aiMove', 1); // enemy picks Tackle…
    h.forceHit().force('encoreTurns', 0).fight(0); // …but is encored into Splash (3 turns)
    expect(texts(h)).toContain('Wild RATTATA got an ENCORE!');
    expect(count(h, 'Wild RATTATA used SPLASH!')).toBe(2);
    expect(texts(h)).not.toContain('Wild RATTATA used TACKLE!');
    h.fight(1);
    expect(texts(h)).not.toContain("Wild RATTATA's ENCORE ended!");
    h.fight(1);
    expect(texts(h)).toContain("Wild RATTATA's ENCORE ended!");
    expect(count(h, 'Wild RATTATA used SPLASH!')).toBe(4);
  });

  test('only the encored move can be chosen', () => {
    const h = duel(['tackle', 'growl'], fastFoe(['encore']));
    h.forceHit(2).fight(1); // Jolteon moves first: Bulbasaur has no last move yet
    expect(texts(h)).toContain('But it failed!');
    h.forceHit(2).fight(1);
    expect(texts(h)).toContain('BULBASAUR got an ENCORE!');
    expect(slotMoves(h).map(m => m.reason)).toEqual(['encore', null]);
  });
});

// ─── Taunt ──────────────────────────────────────────────────────────────────

describe('Taunt', () => {
  test('cancels a status move chosen this turn and lasts until the end of the next turn', () => {
    const h = duel(['taunt', 'splash'], { moves: ['growl', 'tackle'] });
    h.rng.force('aiMove', 0);
    h.forceHit().fight(0);
    expect(texts(h)).toContain('Wild RATTATA fell for the TAUNT!');
    expect(texts(h)).toContain("Wild RATTATA can't use GROWL after the TAUNT!");
    h.fight(1);
    expect(h.enemy().hasTag('TAUNT')).toBe(false);
  });

  test('a battler whose moves are all taunted must Struggle', () => {
    const h = duel(['taunt', 'splash'], { moves: ['growl'] });
    h.forceHit().fight(0);
    h.fight(1);
    expect(texts(h)).toContain('Wild RATTATA has no moves left!');
    expect(texts(h)).toContain('Wild RATTATA used STRUGGLE!');
  });

  test("the player's status moves get reason 'taunt'", () => {
    const h = duel(['tackle', 'growl'], fastFoe(['taunt']));
    h.forceHit(2).fight(0);
    expect(slotMoves(h).map(m => m.reason)).toEqual([null, 'taunt']);
  });
});

// ─── Torment / Imprison ─────────────────────────────────────────────────────

describe('Torment', () => {
  test('the last move cannot be chosen next turn; the other one can', () => {
    const h = duel(['tackle', 'growl'], fastFoe(['torment']));
    h.forceHit(2).fight(0);
    expect(texts(h)).toContain('BULBASAUR was subjected to TORMENT!');
    expect(slotMoves(h).map(m => m.reason)).toEqual(['torment', null]);
    expect(() => h.fight(0)).toThrow(/twice in a row/);
    h.forceHit(2).fight(1);
    expect(slotMoves(h).map(m => m.reason)).toEqual([null, 'torment']);
  });
});

describe('Imprison', () => {
  test('seals the moves the user knows, cancelling one already chosen', () => {
    const h = duel(['tackle', 'growl'], fastFoe(['imprison', 'tackle']));
    h.rng.force('aiMove', 0);
    h.fight(0);
    expect(texts(h)).toContain("Wild JOLTEON sealed the opponent's move(s)!");
    expect(texts(h)).toContain("BULBASAUR can't use the sealed TACKLE!");
    expect(slotMoves(h).map(m => m.reason)).toEqual(['imprison', null]);
  });

  test('fails when no foe shares a move', () => {
    const h = duel(['growl'], fastFoe(['imprison', 'tackle']));
    h.rng.force('aiMove', 0);
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
  });
});

// ─── Spite / Grudge ─────────────────────────────────────────────────────────

describe('Spite', () => {
  test("takes 2–5 PP from the target's last move", () => {
    const h = duel(['spite', 'splash'], { moves: ['tackle'] });
    h.forceHit().fight(1);
    h.forceHit(2).force('spitePp', 2).fight(0);
    expect(texts(h)).toContain("Reduced Wild RATTATA's TACKLE by 4!");
    // 35 PP − 1 (turn 1) − 4 (Spite) − 1 (turn 2)
    expect(h.enemy().moves[0].pp).toBe(29);
    expect(h.events('move:pp-change').some(e => e.battlerIndex === 1 && e.pp === 30)).toBe(true);
  });
});

describe('Grudge', () => {
  test('the move that knocks out a Grudge user loses all its PP', () => {
    const h = duel(['grudge'], { moves: ['tackle'] }, {
      player: { hp: 1 }, bench: [mon('charmander', 50, ['scratch'])],
    });
    h.forceHit().fight(0);
    expect(texts(h)).toContain('BULBASAUR wants the opponent to bear a GRUDGE!');
    expect(texts(h)).toContain("Wild RATTATA's TACKLE lost all its PP due to the GRUDGE!");
    expect(h.enemy().moves[0].pp).toBe(0);
  });

  test('ends when its user tries to move again', () => {
    const h = duel(['grudge', 'splash'], { moves: ['splash'] });
    h.fight(0);
    expect(h.player().hasTag('GRUDGE')).toBe(true);
    h.fight(1);
    expect(h.player().hasTag('GRUDGE')).toBe(false);
  });
});
