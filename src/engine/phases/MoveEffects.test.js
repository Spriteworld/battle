import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * M4a move effects: side conditions, end-of-turn residuals (Ingrain, Curse, Nightmare, Yawn,
 * Perish Song), Destiny Bond, Lock-On, crash damage, Pay Day, infatuation and Spikes.
 * Gen 3 (pokeemerald) expectations unless a test says otherwise.
 */
const duel = (playerMoves, enemy = {}, extra = {}) => new BattleHarness({
  generation: extra.generation ?? 3,
  player: [mon(extra.playerSpecies ?? 'bulbasaur', extra.playerLevel ?? 50, playerMoves, extra.player ?? {}), ...(extra.bench ?? [])],
  enemy: [mon(enemy.species ?? 'rattata', enemy.level ?? 20, enemy.moves ?? ['splash'], enemy.spec ?? {}), ...(enemy.bench ?? [])],
  seed: 1,
}).start();

const texts = h => h.messages();

// ─── Side conditions ────────────────────────────────────────────────────────

describe('MovePhase: side conditions', () => {
  test('Reflect goes up for 5 turns and then wears off', () => {
    const h = duel(['reflect', 'splash']);
    h.fight(0);
    expect(texts(h)).toContain("Ally's REFLECT raised DEFENSE!");
    expect(h.events('side:add')[0]).toMatchObject({ side: 0, condition: 'REFLECT', turns: 5 });
    for (let i = 0; i < 4; i++) h.fight(1);
    expect(h.events('side:end')[0]).toMatchObject({ side: 0, condition: 'REFLECT' });
    expect(texts(h)).toContain("Ally's REFLECT wore off!");
  });

  test('a second Reflect fails while the first is up', () => {
    const h = duel(['reflect']);
    h.fight(0).fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('Safeguard blocks status from the foe', () => {
    const h = duel(['safeguard', 'splash'], { moves: ['thunder wave'], level: 5 }, { playerSpecies: 'jolteon' });
    h.fight(0).forceHit().fight(1);
    expect(h.player().status).toBeNull();
  });

  test('Spikes hurt a battler switching in (1/8 at one layer)', () => {
    const h = duel(['splash'], { moves: ['spikes'], level: 50, species: 'cloyster' }, {
      bench: [mon('charmander', 50, ['scratch'])],
    });
    h.fight(0);
    expect(h.events('side:add')[0]).toMatchObject({ side: 0, condition: 'SPIKES', layers: 1 });
    const before = h.battle.field.player.party[1].maxHp;
    h.switchTo(1);
    const charmander = h.player();
    expect(charmander.maxHp - charmander.hp).toBe(Math.floor(before / 8));
    expect(texts(h)).toContain('CHARMANDER is hurt by SPIKES!');
  });

  test('a replacement knocked out by Spikes is replaced at once, not a turn later', () => {
    const h = new BattleHarness({
      generation: 3, type: 'trainer', seed: 1,
      player: [mon('bulbasaur', 50, ['splash'], { hp: 1 }), mon('charmander', 50, ['scratch'], { hp: 1 }), mon('squirtle', 50, ['tackle'])],
      enemy: [mon('cloyster', 60, ['tackle'])],
    }).start();
    h.battle.field.player.conditions.SPIKES = { layers: 1 };
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(h.request).toMatchObject({ kind: 'switch', slots: [{ slot: 0, options: [1, 2] }] });
    const turn = h.battle.turn;
    h.submit({ partyIndex: 1 });
    expect(texts(h)).toContain('CHARMANDER is hurt by SPIKES!');
    expect(h.request).toMatchObject({ kind: 'switch', slots: [{ slot: 0, options: [2] }] });
    expect(h.battle.turn).toBe(turn);
    h.submit({ partyIndex: 2 });
    expect(h.request.kind).toBe('commands');
    expect(h.player().speciesName ?? h.player().name).toMatch(/SQUIRTLE/i);
  });

  test('Rapid Spin blows Spikes away', () => {
    const h = duel(['rapid spin'], { moves: ['spikes'], level: 50, species: 'cloyster' }, { playerSpecies: 'staryu' });
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    // Staryu spins first on turn 2, clearing the layer from turn 1; Cloyster then lays another.
    expect(h.events('side:end')[0]).toMatchObject({ side: 0, condition: 'SPIKES' });
    expect(texts(h)).toContain('STARYU blew away SPIKES!');
  });
});

// ─── End of turn ────────────────────────────────────────────────────────────

describe('EndTurnPhase: M4 residuals', () => {
  test('Ingrain heals 1/16 each turn and stops switching', () => {
    const h = duel(['ingrain', 'splash'], {}, { player: { hp: 50 }, bench: [mon('charmander', 50, ['scratch'])] });
    h.fight(0);
    const b = h.player();
    expect(b.hp).toBe(50 + Math.floor(b.maxHp / 16));
    expect(texts(h)).toContain('BULBASAUR absorbed nutrients with its roots!');
    expect(h.request.slots[0]).toMatchObject({ switchOptions: [], canRun: false });
  });

  test('Ghost-type Curse costs half the user\'s HP and drains 1/4 each turn', () => {
    const h = duel(['curse'], {}, { playerSpecies: 'gengar' });
    const user = h.player();
    const max = user.maxHp;
    h.fight(0);
    expect(user.hp).toBe(max - Math.floor(max / 2));
    const foe = h.enemy();
    expect(foe.maxHp - foe.hp).toBe(Math.floor(foe.maxHp / 4));
    expect(texts(h)).toContain('Wild RATTATA is afflicted by the CURSE!');
  });

  test('Yawn makes the target fall asleep at the end of the next turn', () => {
    const h = duel(['yawn', 'splash']);
    h.forceHit().fight(0);
    expect(texts(h)).toContain('BULBASAUR made Wild RATTATA drowsy!');
    expect(h.enemy().status).toBeNull();
    h.fight(1);
    expect(h.enemy().status).toBe('SLEEP');
  });

  test('Perish Song counts down from 3 and faints both battlers', () => {
    const h = duel(['perish song', 'splash'], { level: 50 }, { bench: [mon('charmander', 50, ['scratch'])] });
    h.fight(0);
    expect(texts(h)).toContain("BULBASAUR's PERISH count fell to 3!");
    // Gen 3: 3, 2, 1, then the count hits 0 on the fourth end of turn and both faint.
    h.fight(1).fight(1).fight(1);
    expect(texts(h)).toContain("Wild RATTATA's PERISH count fell to 0!");
    expect(h.events('faint').map(e => e.battlerIndex).sort()).toEqual([0, 1]);
  });
});

// ─── Move-time effects ──────────────────────────────────────────────────────

describe('MovePhase: M4 move effects', () => {
  test('Destiny Bond takes the attacker down with the user', () => {
    const h = duel(['destiny bond'], { moves: ['tackle'], level: 5, species: 'slowpoke' }, { player: { hp: 1 } });
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h)).toContain('BULBASAUR took Wild SLOWPOKE with it!');
    expect(h.events('faint').map(e => e.battlerIndex).sort()).toEqual([0, 1]);
  });

  test('Destiny Bond ends when the user moves again', () => {
    const h = duel(['destiny bond', 'splash']);
    h.fight(0);
    expect(h.player().hasTag('DESTINY_BOND')).toBe(true);
    h.fight(1);
    expect(h.player().hasTag('DESTINY_BOND')).toBe(false);
  });

  // Destiny Bond against Protect: Gengar (Destiny Bond, Protect) and a faster Tyranitar (Protect, Crunch) whose
  // Crunch KOs Gengar. `aiMove` picks Tyranitar's move: 0 Protect, 1 Crunch.
  const bondVsProtect = () => duel(['destiny bond', 'protect'],
    { species: 'tyranitar', level: 60, moves: ['protect', 'crunch'] }, { playerSpecies: 'gengar', playerLevel: 30 });

  test('Protect does not block Destiny Bond (it targets its user)', () => {
    const h = bondVsProtect();
    h.force('aiMove', 0).fight(0);
    expect(texts(h)).toEqual(expect.arrayContaining(['Wild TYRANITAR protected itself!',
      'GENGAR is trying to take its foe with it!']));
    expect(h.player().hasTag('DESTINY_BOND')).toBe(true);
  });

  test('a bond set while the foe protected takes down a faster foe that KOs the user next turn', () => {
    const h = bondVsProtect();
    expect(h.enemy().stats.speed).toBeGreaterThan(h.player().stats.speed);
    h.force('aiMove', 0).fight(0);
    // Turn 2: Crunch lands before Gengar moves again, so the turn-1 bond is still up.
    h.force('aiMove', 1).forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h).filter(t => t === 'GENGAR used DESTINY BOND!')).toHaveLength(1);
    expect(texts(h)).toContain('GENGAR took Wild TYRANITAR with it!');
    expect(h.events('damage').filter(e => e.cause === 'destinyBond').map(e => [e.battlerIndex, e.hp])).toEqual([[1, 0]]);
    expect(h.events('faint').map(e => e.battlerIndex).sort()).toEqual([0, 1]);
  });

  test('the user\'s own Protect ends its bond: the hit is blocked, and a later KO spares the attacker', () => {
    const h = bondVsProtect();
    h.force('aiMove', 0).fight(0);
    h.force('aiMove', 1).fight(1);
    expect(h.events('move:protected')).toHaveLength(1);
    expect(h.player().hasTag('DESTINY_BOND')).toBe(false);
    // Turn 3: the faster Tyranitar KOs Gengar before it can bond again, and nothing takes Tyranitar down.
    h.force('aiMove', 1).forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(h.events('faint').map(e => e.battlerIndex)).toEqual([0]);
    expect(texts(h)).not.toContain('GENGAR took Wild TYRANITAR with it!');
    expect(h.battle.field.enemy.party[0].hp).toBeGreaterThan(0);
  });

  test('Lock-On makes the next move hit without an accuracy roll', () => {
    const h = duel(['lock-on', 'zap cannon'], {}, { playerSpecies: 'magnemite' });
    h.forceHit().fight(0);
    h.forceMiss().forceNoCrit().forceRoll(0).fight(1);
    expect(h.events('move:hit').some(e => e.moveId === h.battle.field.player.active(0).moves[1].id)).toBe(true);
  });

  test('Lock-On ends when its target leaves the field', () => {
    const h = new BattleHarness({
      generation: 3, type: 'trainer', seed: 1,
      player: [mon('magnemite', 50, ['lock-on', 'zap cannon'])],
      enemy: [mon('rattata', 20, ['selfdestruct']), mon('pidgey', 20, ['splash'])],
    }).start();
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    // Rattata faints to its own Selfdestruct; Pidgey takes the slot and must not inherit the lock.
    expect(texts(h)).toContain('TRAINER sent out PIDGEY!');
    expect(h.player().hasTag('LOCK_ON')).toBe(false);
    h.forceMiss().fight(1);
    expect(texts(h)).toContain("MAGNEMITE's attack missed!");
  });

  test('Gen 1: Hi Jump Kick crashes for 1 HP against a Ghost type', () => {
    const h = duel(['high jump kick'], { species: 'gastly' }, { generation: 1, playerSpecies: 'hitmonlee' });
    const user = h.player();
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(texts(h)).toContain("It doesn't affect Wild GASTLY…");
    expect(user.maxHp - user.hp).toBe(1);
  });

  test('Gen 3: no crash against a type-immune target', () => {
    const h = duel(['high jump kick'], { species: 'gastly' }, { playerSpecies: 'hitmonlee' });
    const user = h.player();
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    expect(user.hp).toBe(user.maxHp);
  });

  test('Hi Jump Kick crashes for half the would-be damage on a miss', () => {
    const h = duel(['high jump kick'], { level: 50 }, { playerSpecies: 'hitmonlee' });
    const user = h.player();
    h.forceMiss().forceNoCrit().fight(0);
    expect(texts(h)).toContain('HITMONLEE kept going and crashed!');
    expect(user.hp).toBeLessThan(user.maxHp);
  });

  test('Pay Day scatters coins that are paid out on a win', () => {
    const h = duel(['pay day'], { level: 2 }, { playerSpecies: 'meowth' });
    h.forceHit().forceNoCrit().forceRoll(0).autoFight(10);
    expect(texts(h)).toContain('Coins scattered everywhere!');
    expect(h.request.result.money).toBeGreaterThanOrEqual(250);
  });

  test('an infatuated battler is immobilized by love half the time', () => {
    const h = duel(['attract', 'splash'], { moves: ['tackle'], spec: { gender: 'FEMALE' } }, { player: { gender: 'MALE' } });
    h.forceHit().fight(0);
    expect(h.enemy().hasTag('INFATUATED')).toBe(true);
    h.force('infatuation', 0).fight(1);
    expect(texts(h)).toContain('Wild RATTATA is immobilized by love!');
  });
});
