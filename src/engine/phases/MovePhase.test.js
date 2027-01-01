import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Move behaviour, translated from PokeRogue's test/tests/moves suites with Gen 3
 * (pokeemerald) expectations unless a test says otherwise. The player is set up to move
 * first; the enemy uses Splash unless a test needs it to act.
 */
const duel = (playerMoves, enemy = {}, extra = {}) => new BattleHarness({
  generation: extra.generation ?? 3,
  player: [mon(extra.playerSpecies ?? 'bulbasaur', extra.playerLevel ?? 50, playerMoves, extra.player ?? {}), ...(extra.bench ?? [])],
  enemy: [mon(enemy.species ?? 'rattata', enemy.level ?? 20, enemy.moves ?? ['splash'], enemy.spec ?? {})],
  seed: 1,
}).start();

const texts = h => h.messages();

describe('MovePhase: two-turn moves', () => {
  test('the charging turn names its move (the scene plays its charging animation)', () => {
    const h = duel(['solar beam']);
    h.fight(0);
    expect(h.events('volatile:add').find(e => e.tag === 'CHARGING')).toMatchObject({ battlerIndex: 0, moveId: 76 });
  });
});

// ─── Status ─────────────────────────────────────────────────────────────────

describe('MovePhase: non-volatile status', () => {
  test('Thunder Wave paralyzes the target', () => {
    const h = duel(['thunder wave']);
    h.forceHit().fight(0);
    expect(h.enemy().status).toBe('PARALYZED');
    expect(texts(h)).toContain('Wild RATTATA is paralyzed! It may be unable to move!');
    expect(h.events('status:set')[0]).toMatchObject({ battlerIndex: 1, status: 'PARALYZED', source: 0 });
  });

  test('Thunder Wave does not affect Ground types', () => {
    const h = duel(['thunder wave'], { species: 'geodude' });
    h.forceHit().fight(0);
    expect(h.enemy().status).toBeNull();
    expect(texts(h)).toContain("It doesn't affect Wild GEODUDE…");
  });

  test('a second Thunder Wave says the target is already paralyzed', () => {
    const h = duel(['thunder wave'], { spec: { status: 'PARALYZED' } });
    h.forceParalysis(false).forceHit().fight(0);
    expect(texts(h)).toContain('Wild RATTATA is already paralyzed!');
  });

  test('full paralysis stops the move', () => {
    const h = duel(['splash'], { spec: { status: 'PARALYZED' }, moves: ['tackle'] });
    h.forceParalysis(true).fight(0);
    expect(texts(h)).toContain("Wild RATTATA is paralyzed! It can't move!");
    expect(h.events('move:use').map(e => e.battlerIndex)).toEqual([0]);
  });

  test('a sleeping battler stays asleep, then wakes and acts the same turn (Gen 3)', () => {
    const h = duel(['splash'], { moves: ['tackle'], spec: { status: 'SLEEP', statusTurns: 2 } });
    h.fight(0);
    expect(texts(h)).toContain('Wild RATTATA is fast asleep.');
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h)).toContain('Wild RATTATA woke up!');
    expect(h.events('move:use').filter(e => e.battlerIndex === 1)).toHaveLength(1);
    expect(h.enemy().status).toBeNull();
  });

  test('Gen 1: waking up uses the turn', () => {
    const h = duel(['splash'], { moves: ['tackle'], spec: { status: 'SLEEP', statusTurns: 1 } }, { generation: 1 });
    h.fight(0);
    expect(texts(h)).toContain('Wild RATTATA woke up!');
    expect(h.events('move:use').filter(e => e.battlerIndex === 1)).toHaveLength(0);
  });

  test('Sleep Powder rolls a 2–5 sleep counter in Gen 3', () => {
    const h = duel(['sleep powder']);
    h.forceHit().force('sleepTurns', 3).fight(0);
    expect(h.enemy().status).toBe('SLEEP');
    // counter 5, then one decrement when the target tries to move this turn
    expect(h.enemy().statusTurns).toBe(4);
    expect(texts(h)).toContain('Wild RATTATA fell asleep!');
  });

  test('a frozen battler cannot move unless it thaws (Gen 3: 1 in 5 before moving)', () => {
    const h = duel(['splash'], { moves: ['tackle'], spec: { status: 'FROZEN' } });
    h.forceThaw(false).fight(0);
    expect(texts(h)).toContain('Wild RATTATA is frozen solid!');
    h.forceThaw(true).forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h)).toContain('Wild RATTATA was defrosted!');
    expect(h.enemy().status).toBeNull();
  });

  test('a Fire hit thaws a frozen target', () => {
    const h = duel(['ember'], { spec: { status: 'FROZEN' }, species: 'snorlax', level: 60 }, { playerSpecies: 'charmander', playerLevel: 10 });
    h.forceHit().forceNoCrit().forceRoll(15).forceEffect(false).forceThaw(false).fight(0);
    expect(h.enemy().status).toBeNull();
    expect(texts(h)).toContain('Wild SNORLAX was defrosted!');
  });

  test('Body Slam paralyzes on a successful effect roll', () => {
    const h = duel(['body slam'], { level: 60 });
    h.forceHit().forceNoCrit().forceRoll(15).forceEffect(true).fight(0);
    expect(h.enemy().status).toBe('PARALYZED');
  });

  test('Gen 1: Body Slam cannot paralyze a Normal type', () => {
    const h = duel(['body slam'], { level: 60 }, { generation: 1 });
    h.forceHit().forceNoCrit().forceRoll(217).forceEffect(true).fight(0);
    expect(h.enemy().status).toBeNull();
  });
});

// ─── Residuals ──────────────────────────────────────────────────────────────

describe('EndTurnPhase: residual damage', () => {
  test('poison deals 1/8 max HP in Gen 3 and 1/16 in Gen 1', () => {
    for (const [generation, div] of [[3, 8], [1, 16]]) {
      const h = duel(['splash'], { spec: { status: 'POISONED' } }, { generation });
      const max = h.enemy().maxHp;
      h.fight(0);
      expect(max - h.enemy().hp).toBe(Math.max(1, Math.floor(max / div)));
      expect(texts(h)).toContain('Wild RATTATA is hurt by poison!');
    }
  });

  test('Toxic damage climbs by 1/16 each turn', () => {
    const h = duel(['toxic'], { level: 60 });
    const max = h.enemy().maxHp;
    h.forceHit().fight(0);
    expect(texts(h)).toContain('Wild RATTATA is badly poisoned!');
    expect(max - h.enemy().hp).toBe(Math.floor(max / 16));
    h.fight(0);
    expect(max - h.enemy().hp).toBe(Math.floor(max / 16) * 3);
  });

  test('burn deals 1/8 max HP in Gen 3', () => {
    const h = duel(['splash'], { spec: { status: 'BURNED' } });
    const max = h.enemy().maxHp;
    h.fight(0);
    expect(max - h.enemy().hp).toBe(Math.floor(max / 8));
    expect(texts(h)).toContain('Wild RATTATA is hurt by its burn!');
  });

  test('a residual faint ends the battle', () => {
    const h = duel(['splash'], { spec: { status: 'POISONED', hp: 1 } });
    h.fight(0);
    expect(h.request.kind).toBe('end');
    expect(h.request.result.outcome).toBe('win');
  });
});

// ─── Volatile ───────────────────────────────────────────────────────────────

describe('MovePhase: volatile effects', () => {
  test('Confuse Ray confuses; a confused battler can hurt itself', () => {
    const h = duel(['confuse ray'], { moves: ['tackle'] });
    h.forceHit().force('confusionTurns', 3).forceConfusion(true).fight(0);
    expect(texts(h)).toContain('Wild RATTATA became confused!');
    expect(texts(h)).toContain('Wild RATTATA is confused!');
    expect(texts(h)).toContain('It hurt itself in its confusion!');
    expect(h.events('damage').find(e => e.cause === 'confusion')).toMatchObject({ battlerIndex: 1 });
  });

  test('confusing an already confused target fails with text', () => {
    const h = duel(['confuse ray']);
    h.forceHit().fight(0);
    h.forceHit().fight(0);
    expect(texts(h)).toContain('Wild RATTATA is already confused!');
  });

  test('confusion wears off', () => {
    const h = duel(['confuse ray'], { moves: ['tackle'] });
    h.forceHit().force('confusionTurns', 0).fight(0);
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h)).toContain('Wild RATTATA snapped out of confusion!');
  });

  test('Bite can make a slower target flinch', () => {
    const h = duel(['bite'], { moves: ['tackle'], species: 'snorlax', level: 40 }, { playerLevel: 30 });
    h.forceHit().forceNoCrit().forceRoll(15).forceEffect(true).fight(0);
    expect(texts(h)).toContain('Wild SNORLAX flinched!');
    expect(h.events('move:use').filter(e => e.battlerIndex === 1)).toHaveLength(0);
  });

  test('Leech Seed drains 1/8 each turn and heals the seeder', () => {
    const h = duel(['leech seed'], { level: 60 }, { player: { hp: 10 } });
    const max = h.enemy().maxHp;
    h.forceHit().fight(0);
    expect(texts(h)).toContain('Wild RATTATA was seeded!');
    expect(texts(h)).toContain("Wild RATTATA's health is sapped by LEECH SEED!");
    expect(max - h.enemy().hp).toBe(Math.floor(max / 8));
    expect(h.player().hp).toBe(10 + Math.floor(max / 8));
  });

  test('Leech Seed fails on Grass types', () => {
    const h = duel(['leech seed'], { species: 'oddish' });
    h.forceHit().fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('Focus Energy pumps the user', () => {
    const h = duel(['focus energy']);
    h.fight(0);
    expect(texts(h)).toContain('BULBASAUR is getting pumped!');
    expect(h.player().hasTag('FOCUS_ENERGY')).toBe(true);
  });
});

// ─── Stat stages ────────────────────────────────────────────────────────────

describe('MovePhase: stat stages', () => {
  test('Swords Dance sharply raises Attack and stops at +6', () => {
    const h = duel(['swords dance']);
    for (let i = 0; i < 4; i++) h.fight(0);
    expect(h.player().stages.attack).toBe(6);
    expect(texts(h)).toContain("BULBASAUR's ATTACK sharply rose!");
    expect(texts(h)).toContain("BULBASAUR's ATTACK won't go higher!");
  });

  test('Gen 1: Amnesia raises the single SPECIAL stat', () => {
    const h = duel(['amnesia'], {}, { generation: 1, playerSpecies: 'snorlax' });
    h.fight(0);
    expect(h.player().stages.spAttack).toBe(2);
    expect(texts(h)).toContain("SNORLAX's SPECIAL sharply rose!");
  });

  test('Haze resets every stage', () => {
    const h = duel(['swords dance', 'haze']);
    h.fight(0);
    h.fight(1);
    expect(h.player().stages.attack).toBe(0);
    expect(texts(h)).toContain('All stat changes were eliminated!');
  });
});

// ─── Damage variants ────────────────────────────────────────────────────────

describe('MovePhase: damage variants', () => {
  test('Double Kick hits twice', () => {
    const h = duel(['double kick'], { level: 60 });
    h.forceHit().forceNoCrit(2).forceRoll(15, 15).fight(0);
    expect(h.events('move:hit')).toHaveLength(2);
    expect(texts(h)).toContain('Hit 2 time(s)!');
  });

  test('Fury Attack hits 2–5 times (Gen 3 3/8, 3/8, 1/8, 1/8)', () => {
    const h = duel(['fury attack'], { level: 60 });
    h.forceHit().force('multiHit', 3, 3).forceNoCrit(5).forceRoll(15, 15, 15, 15, 15).fight(0);
    expect(h.events('move:hit')).toHaveLength(5);
    expect(texts(h)).toContain('Hit 5 time(s)!');
  });

  test('Sonic Boom deals 20 and does not affect Ghosts', () => {
    const h = duel(['sonic boom'], { level: 60 });
    const hp = h.enemy().hp;
    h.forceHit().fight(0);
    expect(hp - h.enemy().hp).toBe(20);
    const g = duel(['sonic boom'], { species: 'gastly' });
    g.forceHit().fight(0);
    expect(texts(g)).toContain("It doesn't affect Wild GASTLY…");
  });

  test('Seismic Toss deals the user level', () => {
    const h = duel(['seismic toss'], { level: 70 }, { playerLevel: 30 });
    const hp = h.enemy().hp;
    h.forceHit().fight(0);
    expect(hp - h.enemy().hp).toBe(30);
  });

  test('Super Fang halves current HP', () => {
    const h = duel(['super fang'], { level: 60 });
    const hp = h.enemy().hp;
    h.forceHit().fight(0);
    expect(h.enemy().hp).toBe(hp - Math.floor(hp / 2));
  });

  test('Guillotine is a one-hit KO and fails against a higher level', () => {
    const h = duel(['guillotine']);
    h.forceHit().fight(0);
    expect(texts(h)).toContain("It's a one-hit KO!");
    expect(h.request.result.outcome).toBe('win');
    const f = duel(['guillotine'], { level: 60 }, { playerLevel: 20 });
    f.fight(0);
    expect(texts(f)).toContain('But it failed!');
  });

  test('Mega Drain heals half the damage dealt', () => {
    const h = duel(['mega drain'], { level: 60 }, { player: { hp: 10 } });
    h.forceHit().forceNoCrit().forceRoll(15).fight(0);
    const dealt = h.events('damage').find(e => e.battlerIndex === 1).amount;
    expect(h.player().hp).toBe(10 + Math.max(1, Math.floor(dealt / 2)));
    expect(texts(h)).toContain('Wild RATTATA had its energy drained!');
  });

  test('Struggle-style recoil: Double-Edge hurts the user', () => {
    const h = duel(['double-edge'], { level: 60 });
    h.forceHit().forceNoCrit().forceRoll(15).fight(0);
    expect(h.events('damage').some(e => e.cause === 'recoil' && e.battlerIndex === 0)).toBe(true);
    expect(texts(h)).toContain("BULBASAUR's hit with recoil!");
  });

  test('Explosion faints the user', () => {
    const h = duel(['explosion'], { level: 80 }, { playerSpecies: 'geodude', bench: [mon('pidgey', 10, ['tackle'])] });
    h.forceHit().forceNoCrit().forceRoll(15).fight(0);
    expect(h.events('faint').map(e => e.battlerIndex)).toContain(0);
  });

  test('Stomp doubles against a Minimized target', () => {
    const stomp = enemyMove => {
      const h = duel(['stomp'], { species: 'snorlax', level: 60, moves: [enemyMove] }, { playerLevel: 20 });
      h.forceHit().forceNoCrit().forceRoll(15).forceEffect(false).fight(0);
      return h.events('damage').find(e => e.battlerIndex === 1).amount;
    };
    const plain = stomp('splash');
    const minimized = stomp('minimize');
    expect(minimized).toBeGreaterThanOrEqual(plain * 2 - 1);
  });
});

// ─── Healing ────────────────────────────────────────────────────────────────

describe('MovePhase: healing', () => {
  test('Recover heals half and fails text at full HP', () => {
    const h = duel(['recover'], {}, { player: { hp: 10 } });
    const max = h.player().maxHp;
    h.fight(0);
    expect(h.player().hp).toBe(10 + Math.floor(max / 2));
    expect(texts(h)).toContain('BULBASAUR regained health!');
    const f = duel(['recover']);
    f.fight(0);
    expect(texts(f)).toContain("BULBASAUR's HP is full!");
  });

  test('Rest cures status, sleeps and heals fully', () => {
    const h = duel(['rest'], {}, { player: { hp: 10, status: 'POISONED' } });
    h.fight(0);
    expect(h.player().hp).toBe(h.player().maxHp);
    expect(h.player().status).toBe('SLEEP');
    expect(texts(h)).toContain('BULBASAUR slept and became healthy!');
  });
});

// ─── Multi-turn ─────────────────────────────────────────────────────────────

describe('MovePhase: multi-turn moves', () => {
  test('Fly: charge turn, untouchable, then strikes on its own for one PP', () => {
    const h = duel(['fly'], { moves: ['tackle'], species: 'snorlax', level: 60 }, { playerSpecies: 'pidgey', playerLevel: 70 });
    h.forceHit(2).forceNoCrit(2).forceRoll(15, 15).fight(0);
    expect(texts(h)).toContain('PIDGEY flew up high!');
    expect(h.events('move:miss').some(e => e.battlerIndex === 1)).toBe(true);
    // Turn 2 needed no command: the battle played it and now asks for turn 3.
    expect(h.events('move:hit').some(e => e.battlerIndex === 0 && e.moveId === 19)).toBe(true);
    expect(h.battle.turn).toBe(3);
    expect(h.player().moves[0].pp).toBe(h.player().moves[0].maxPp - 1);
  });

  test('Gust hits a flying target, for double damage', () => {
    const gust = enemyMove => {
      const h = duel(['gust'], { species: 'pidgey', moves: [enemyMove], level: 60 }, { playerLevel: 20 });
      h.forceHit().forceNoCrit().forceRoll(15).fight(0);
      return h.events('damage').find(e => e.battlerIndex === 1 && e.cause === 'move').amount;
    };
    const plain = gust('splash');
    const airborne = gust('fly');
    expect(airborne).toBeGreaterThanOrEqual(plain * 2 - 1);
  });

  test('Hyper Beam forces a recharge turn', () => {
    const h = duel(['hyper beam'], { species: 'snorlax', level: 60 }, { playerLevel: 20 });
    h.forceHit().forceNoCrit().forceRoll(15).fight(0);
    expect(texts(h)).toContain('BULBASAUR must recharge!');
    expect(h.battle.turn).toBe(3);
  });

  test('Gen 1: no recharge after a KO', () => {
    const h = duel(['hyper beam'], { level: 5 }, { generation: 1, bench: [] });
    h.forceHit().forceNoCrit().forceRoll(255).fight(0);
    expect(h.player().hasTag('RECHARGING')).toBe(false);
  });

  test('Thrash locks in, then confuses from fatigue', () => {
    const h = duel(['thrash'], { species: 'snorlax', level: 60 }, { playerLevel: 20 });
    h.forceHit(2).forceNoCrit(2).force('rampageTurns', 0).fight(0);
    expect(h.events('move:use').filter(e => e.battlerIndex === 0)).toHaveLength(2);
    expect(h.player().hasTag('RAMPAGE')).toBe(false);
    expect(texts(h)).toContain('BULBASAUR became confused due to fatigue!');
  });

  test('a bound battler cannot switch or run until freed', () => {
    const h = duel(['splash'], { species: 'snorlax', level: 30, moves: ['wrap', 'splash'] }, { playerLevel: 40, bench: [mon('pidgey', 10, ['tackle'])] });
    h.battle.rng.force('aiMove', 0);
    h.forceHit().forceNoCrit().forceRoll(15).force('bindTurns', 0).fight(0);
    expect(texts(h)).toContain('BULBASAUR was wrapped by Wild SNORLAX!');
    expect(texts(h)).toContain('BULBASAUR is hurt by WRAP!');
    expect(h.request.slots[0]).toMatchObject({ switchOptions: [], canRun: false });
    h.battle.rng.force('aiMove', 1, 1);
    h.fight(0);
    expect(h.request.slots[0].canRun).toBe(false);
    h.fight(0);
    expect(texts(h)).toContain('BULBASAUR was freed from WRAP!');
    expect(h.request.slots[0].canRun).toBe(true);
  });
});

// ─── Protect, weather ───────────────────────────────────────────────────────

describe('MovePhase: Protect and weather', () => {
  test('Protect blocks a move, and repeated use can fail', () => {
    const h = duel(['protect'], { moves: ['tackle'], level: 5 });
    h.fight(0);
    expect(texts(h)).toContain('BULBASAUR protected itself!');
    expect(h.events('move:protected')).toHaveLength(1);
    h.forceProtect(false).forceHit().forceNoCrit().forceRoll(15).fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('Rain Dance lasts 5 turns', () => {
    const h = duel(['rain dance', 'splash']);
    h.fight(0);
    expect(texts(h)).toContain('It started to rain!');
    for (let i = 0; i < 4; i++) h.fight(1);
    expect(texts(h)).toContain('The rain stopped.');
    expect(h.battle.field.weather).toBeNull();
  });

  test('Sandstorm damages non-Rock/Ground/Steel battlers by 1/16', () => {
    const h = duel(['sandstorm'], {}, { playerSpecies: 'geodude' });
    const max = h.enemy().maxHp;
    h.fight(0);
    expect(max - h.enemy().hp).toBe(Math.floor(max / 16));
    expect(h.player().hp).toBe(h.player().maxHp);
    expect(texts(h)).toContain('Wild RATTATA is buffeted by the sandstorm!');
  });
});

// ─── Frostbite and drowsy ───────────────────────────────────────────────────

describe('MovePhase: the legendsStatus feature', () => {
  const legends = (playerMoves, enemy, { generation = 3, on = true } = {}) => new BattleHarness({
    generation, features: { legendsStatus: on },
    player: [mon('charmander', 50, playerMoves)],
    enemy: [mon('snorlax', 60, enemy.moves ?? ['splash'], enemy.spec ?? {})],
    seed: 1,
  }).start();
  const enemyActed = h => h.events('move:use').some(e => e.battlerIndex === 1);

  test.each([1, 2, 3, 4])('gen %s: a Pokémon with frostbite acts, loses 1/16 of its HP and stays frostbitten', (generation) => {
    const h = legends(['splash'], { spec: { status: 'FROZEN' } }, { generation });
    const { hp, maxHp } = h.enemy();
    h.fight(0);
    expect(enemyActed(h)).toBe(true);
    expect(texts(h)).toContain('Wild SNORLAX is hurt by its frostbite!');
    expect(hp - h.enemy().hp).toBe(Math.floor(maxHp / 16));
    expect(h.enemy().status).toBe('FROZEN');
  });

  test('a Fire hit heals frostbite; Powder Snow gives it', () => {
    const h = legends(['ember', 'powder snow'], { spec: { status: 'FROZEN' } });
    h.forceHit().forceEffect(false).fight(0);
    expect(texts(h)).toContain("Wild SNORLAX's frostbite was healed!");
    h.forceHit().forceEffect(true).fight(1);
    expect(h.enemy().status).toBe('FROZEN');
    expect(texts(h)).toContain('Wild SNORLAX got frostbite!');
  });

  test('a drowsy Pokémon acts two times in three, and loses no turn as it wears off', () => {
    const h = legends(['splash'], { spec: { status: 'SLEEP', statusTurns: 3 } });
    h.force('drowsy', 0).fight(0);
    expect(enemyActed(h)).toBe(false);
    expect(texts(h)).toContain('Wild SNORLAX is too drowsy to move!');
    h.force('drowsy', 1).fight(0);
    expect(enemyActed(h)).toBe(true);
    expect(h.enemy().status).toBe('SLEEP');
    h.fight(0);
    expect(h.enemy().status).toBeNull();
    expect(texts(h)).toContain('Wild SNORLAX is no longer drowsy!');
    expect(h.events('move:use').filter(e => e.battlerIndex === 1)).toHaveLength(2);
  });

  test('Rest makes the user drowsy', () => {
    const h = legends(['tackle'], { moves: ['rest'] });
    h.forceHit().fight(0);
    expect(h.enemy().status).toBe('SLEEP');
    expect(texts(h).join(' ')).toMatch(/SNORLAX rested, but became drowsy!/);
  });

  test('without the feature nothing changes', () => {
    const h = legends(['splash'], { spec: { status: 'FROZEN' } }, { on: false });
    h.forceThaw(false).fight(0);
    expect(texts(h)).toContain('Wild SNORLAX is frozen solid!');
    expect(h.battle.getState().legendsStatus).toBeUndefined();
  });
});
