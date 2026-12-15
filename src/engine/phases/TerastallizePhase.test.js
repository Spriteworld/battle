import BattleHarness, { mon } from '../testing/BattleHarness.js';
import BattleError from '../core/BattleError.js';

/**
 * Terastallization (the terastallization battle feature, on from Gen 9): the request's `canTerastallize`, a
 * fight command's `terastallize`, TerastallizePhase's place in the turn, Tera STAB and the 60-power floor, Stellar
 * and the AI's choice.
 */
const duel = (opts = {}) => new BattleHarness({
  generation: 9,
  player: opts.player ?? [mon('charmander', 50, ['ember', 'water gun', 'quick attack']), mon('squirtle', 50, ['tackle'])],
  enemy: opts.enemy ?? [mon('snorlax', 50, ['splash'])],
  ...opts.config,
}).start();

const slot = h => h.request.slots[0];
const teraFight = (h, moveIndex = 0) => h.fight({ moveIndex, terastallize: true });

describe('Terastallization: the request and the command', () => {
  test('a Gen 9 slot offers its Tera type: the spec\'s, else its species\' first type', () => {
    expect(slot(duel()).canTerastallize).toBe('FIRE');
    expect(slot(duel({ player: [mon('charmander', 50, ['ember'], { teraType: 'Water' })] })).canTerastallize).toBe('WATER');
  });

  test('not before Gen 9 unless the battle feature is on', () => {
    expect(slot(duel({ config: { generation: 8 } })).canTerastallize).toBeUndefined();
    expect(slot(duel({ config: { generation: 3, features: { terastallization: true } } })).canTerastallize).toBe('FIRE');
  });

  test('it Terastallizes before any move, then the request no longer offers it, even after switching', () => {
    const h = duel({ player: [mon('charmander', 50, ['ember'], { teraType: 'GRASS' }), mon('squirtle', 50, ['tackle'])] });
    teraFight(h);
    const kinds = h.last.map(e => e.type);
    expect(kinds.indexOf('tera:activate')).toBeLessThan(kinds.indexOf('move:use'));
    expect(h.events('tera:activate')[0]).toMatchObject({ battlerIndex: 0, teraType: 'GRASS', types: ['GRASS'] });
    expect(h.messages()).toContain('CHARMANDER has Terastallized into the GRASS type!');
    expect(slot(h).canTerastallize).toBeUndefined();
    h.switchTo(1);
    expect(slot(h).canTerastallize).toBeUndefined();
    h.switchTo(0);
    expect(h.battle.field.battler(0).types).toEqual(['GRASS']);
  });

  test('a slot that can\'t Terastallize, or a switch that asks to, is refused', () => {
    const h = duel({ config: { generation: 8 } });
    expect(() => teraFight(h)).toThrow(BattleError);
    const g9 = duel();
    expect(() => g9.submit({ commands: [{ type: 'switch', slot: 0, partyIndex: 1, terastallize: true }] })).toThrow(/only a move/);
  });

  test('doubles: one Pokémon per trainer', () => {
    const h = duel({
      config: { format: 'double' },
      player: [mon('charmander', 50, ['ember']), mon('squirtle', 50, ['tackle'])],
      enemy: [mon('snorlax', 50, ['splash']), mon('snorlax', 50, ['splash'])],
    });
    expect(h.request.slots.map(s => s.canTerastallize)).toEqual(['FIRE', 'WATER']);
    expect(() => h.fight({ moveIndex: 0, terastallize: true }, { moveIndex: 0, terastallize: true })).toThrow(/Only one/);
  });

  test('a Terastallized Pokémon\'s type can\'t be changed (Conversion fails)', () => {
    const h = duel({ player: [mon('porygon', 50, ['conversion', 'ember'])] });
    teraFight(h);
    expect(h.battle.field.battler(0).types).toEqual(['NORMAL']);
    expect(h.events('types:change')).toHaveLength(0);
    expect(h.messages()).toContain('But it failed!');
  });
});

describe('Terastallization: damage', () => {
  /** Damage of the player's first hit, no crit, a fixed roll. */
  const hit = (spec, { tera = false, moveIndex = 0 } = {}) => {
    const h = duel({ player: [spec] });
    h.forceNoCrit().forceHit().forceRoll(0);
    h.fight({ moveIndex, ...(tera ? { terastallize: true } : {}) });
    return h.events('damage').find(e => e.battlerIndex === 1).amount;
  };

  test('a Tera type it already had: ×2 STAB, and Ember (40) hits with 60', () => {
    const plain = hit(mon('charmander', 50, ['ember']));
    const tera = hit(mon('charmander', 50, ['ember']), { tera: true });
    // ×1.5 → ×2 and 40 → 60 power: about ×2.
    expect(tera / plain).toBeGreaterThan(1.8);
    expect(tera / plain).toBeLessThan(2.2);
  });

  test('a new Tera type gets ×1.5; the old type keeps ×1.5', () => {
    const spec = mon('charmander', 50, ['water gun', 'ember'], { teraType: 'WATER' });
    expect(hit(spec, { tera: true })).toBeGreaterThan(hit(spec) * 1.4);
    expect(hit(spec, { tera: true, moveIndex: 1 })).toBe(hit(spec, { moveIndex: 1 }));
  });

  test('Stellar: the first move of a type is boosted once, the type stays the species\'', () => {
    const h = duel({ player: [mon('charmander', 50, ['ember'], { teraType: 'Stellar' })] });
    h.forceNoCrit(2).forceHit(2).forceRoll(0, 0);
    teraFight(h);
    expect(h.battle.field.battler(0).types).toEqual(['FIRE']);
    const first = h.events('damage').find(e => e.battlerIndex === 1).amount;
    h.fight(0);
    const second = h.last.find(e => e.type === 'damage' && e.battlerIndex === 1).amount;
    expect(first).toBeGreaterThan(second);
    expect([...h.battle.field.battler(0).stellarBoosted]).toEqual(['FIRE']);
  });
});

describe('Terastallization: the AI', () => {
  test('a trainer Terastallizes its ace (the last of its party), not the others', () => {
    const h = duel({
      config: { type: 'trainer' },
      enemy: [mon('pidgey', 5, ['splash']), mon('snorlax', 50, ['splash'], { teraType: 'GHOST' })],
    });
    h.fight(0);
    expect(h.events('tera:activate')).toHaveLength(0);
    // The pidgey faints to Ember; the ace comes in and Terastallizes as it attacks.
    for (let i = 0; i < 5 && !h.battle.field.enemy.party[1].teraType; i++) h.fight(0);
    expect(h.battle.field.enemy.party[1]).toMatchObject({ teraType: 'GHOST', types: ['GHOST'] });
  });

  test('wild Pokémon never Terastallize', () => {
    const h = duel();
    h.fight(0);
    expect(h.events('tera:activate')).toHaveLength(0);
    expect(h.battle.field.enemy.party[0].teraType).toBeNull();
  });
});
