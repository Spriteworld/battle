import { Mechanics } from '@spriteworld/pokemon-data';
import BattleError from '../core/BattleError.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { viewOf } from './BattlerView.js';
import { specSegments, specActionsPerTurn, bossSegmentsOn } from './bossSegments.js';

/**
 * Boss segments. The level-100 Mew's Seismic Toss does exactly 100 damage, so the hits are
 * predictable; the level-50 Snorlax boss only uses Splash.
 */
const SNORLAX_HP = new BattleHarness({ player: [mon('mew', 100, ['splash'])], enemy: [mon('snorlax', 50, ['splash'])] })
  .start().enemy().maxHp;
const boundary = (segments, i) => Mechanics.bossSegmentBoundary(SNORLAX_HP, segments, i);

const bossBattle = (o = {}) => new BattleHarness({
  generation: 3,
  format: o.format ?? 'single',
  type: o.type ?? 'wild',
  player: o.player ?? [mon('mew', 100, ['seismic_toss'])],
  enemy: [mon('snorlax', 50, ['splash'], { boss: o.boss ?? 4, ...o.spec }), ...(o.bench ?? [])],
  enemySide: o.type === 'trainer' ? { name: 'BOSS' } : {},
  playerSide: { bag: o.bag ?? { poke_ball: 5, master_ball: 1 } },
  options: o.options ?? { extras: { bossSegments: true } },
  seed: 3,
}).start();

const events = h => h.events().filter(e => e.battlerIndex === 1 && ['damage', 'boss:segment-break', 'stat:change'].includes(e.type));

describe('boss segments: setup', () => {
  test('on in the boss and raid formats, or with extras.bossSegments', () => {
    const cfg = (format, extras = {}) => ({ format, options: { extras } });
    expect(bossSegmentsOn(cfg('boss'))).toBe(true);
    expect(bossSegmentsOn(cfg('raid'))).toBe(true);
    expect(bossSegmentsOn(cfg('single'))).toBe(false);
    expect(bossSegmentsOn(cfg('double', { bossSegments: true }))).toBe(true);
  });

  test('spec.boss: a number or {segments}; below 2 is not a boss; anything else throws', () => {
    expect(specSegments({ boss: 3 })).toBe(3);
    expect(specSegments({ boss: { segments: 5 } })).toBe(5);
    expect(specSegments({ boss: 1 })).toBe(0);
    expect(specSegments({})).toBe(0);
    expect(() => specSegments({ boss: 'big' })).toThrow(BattleError);
  });

  test('the battler view carries the segments; a part-damaged boss starts with the shields its HP is under', () => {
    expect(bossBattle().enemy().view().boss).toEqual({ segments: 4, segmentIndex: 3, actionsPerTurn: 1 });
    expect(bossBattle({ spec: { hp: boundary(4, 2) } }).enemy().boss).toMatchObject({ segments: 4, segmentIndex: 1 });
  });

  test('off: spec.boss is ignored and the hit is not clamped', () => {
    const h = bossBattle({ options: {} });
    expect(h.enemy().boss).toBeNull();
    expect(h.enemy().view()).not.toHaveProperty('boss');
    h.forceHit().fight(0);
    expect(h.events('damage')[0].amount).toBe(100);
    expect(h.events('boss:segment-break')).toEqual([]);
  });
});

describe('boss segments: damage', () => {
  test('a hit stops at the next shield and breaks it; a wild boss gets +1 after the move', () => {
    const h = bossBattle();
    h.forceHit().force('bossBoost', 0).fight(0);
    expect(events(h)).toMatchObject([
      { type: 'damage', amount: SNORLAX_HP - boundary(4, 3), hp: boundary(4, 3) },
      { type: 'boss:segment-break', shieldsLeft: 2 },
      { type: 'stat:change', stat: 'attack', delta: 1 },
    ]);
    expect(h.events('boss:segment-break')[0]).toMatchObject({ battlerIndex: 1, segments: 4 });
    expect(h.messages()).toContain("Wild SNORLAX's ATTACK rose!");
    // The boost comes after Mew's move and before Snorlax's.
    const seq = t => h.events().find(e => e.type === t && (t !== 'move:use' || e.battlerIndex === 1)).seq;
    expect(seq('stat:change')).toBeLessThan(seq('move:use'));
    expect(h.enemy().boss.segmentIndex).toBe(2);
  });

  test('breaking the last shield of a 3+ segment boss gives +2', () => {
    const h = bossBattle({ boss: 3, spec: { hp: boundary(3, 1) + 10 } });
    expect(h.enemy().boss.segmentIndex).toBe(1);
    h.forceHit().force('bossBoost', 0).fight(0);
    expect(h.events('stat:change')[0]).toMatchObject({ battlerIndex: 1, stat: 'attack', delta: 2 });
    expect(h.messages()).toContain("Wild SNORLAX's ATTACK sharply rose!");
    expect(h.enemy().hp).toBe(boundary(3, 1));
  });

  test('the boost stat is picked by weight from stats below +6', () => {
    const h = bossBattle();
    Object.assign(h.enemy().stages, { attack: 6, defense: 6, spAttack: 6, spDefense: 6 });
    h.forceHit().fight(0);
    expect(h.events('stat:change')[0]).toMatchObject({ stat: 'speed', delta: 1 });
  });

  test("a trainer's boss loses its shields but gets no boosts", () => {
    const h = bossBattle({ type: 'trainer' });
    h.forceHit().fight(0);
    expect(h.events('boss:segment-break')).toHaveLength(1);
    expect(h.events('stat:change')).toEqual([]);
  });

  test('damage that ignores segments (weather, recoil …) is not clamped, and breaks every shield it passes', () => {
    const h = bossBattle();
    const lost = h.battle.ctx.damage(viewOf(h.enemy()), boundary(4, 4) - boundary(4, 1), { cause: 'weather' });
    expect(lost).toBe(SNORLAX_HP - boundary(4, 1));
    expect(h.events('boss:segment-break').map(e => e.shieldsLeft)).toEqual([2, 1, 0]);
  });

  test('an overflow past every shield knocks the boss out; no boost for a fainted boss', () => {
    const h = bossBattle({ boss: 2 });
    h.battle.ctx.damage(viewOf(h.enemy()), SNORLAX_HP * 3, { cause: 'move' });
    expect(h.enemy().hp).toBe(0);
    expect(h.events('boss:segment-break')).toHaveLength(1);
    expect(h.battle.queue.find(p => p.constructor.key === 'BossBoost')).toBeNull();
  });

  test('healing never brings a shield back', () => {
    const h = bossBattle();
    h.forceHit().fight(0);
    h.battle.ctx.heal(viewOf(h.enemy()), SNORLAX_HP, { silent: true });
    expect(h.enemy().hp).toBe(SNORLAX_HP);
    expect(h.enemy().boss.segmentIndex).toBe(2);
  });
});

describe('boss segments: formats and catching', () => {
  test('boss format: two Seismic Tosses in one turn break two shields, each followed by a boost', () => {
    const h = bossBattle({
      format: 'boss', options: {}, player: [mon('mew', 100, ['seismic_toss']), mon('mew', 100, ['seismic_toss'])],
    });
    h.forceHit(2).force('bossBoost', 0, 0).fight({ moveIndex: 0, target: 1 }, { moveIndex: 0, target: 1 });
    expect(h.events('boss:segment-break').map(e => e.shieldsLeft)).toEqual([2, 1]);
    expect(h.events('stat:change').filter(e => e.battlerIndex === 1)).toHaveLength(2);
    expect(h.enemy().hp).toBe(boundary(4, 2));
  });

  test('only a Master Ball catches a boss with a shield left', () => {
    const h = bossBattle();
    expect(() => h.throwBall('poke_ball')).toThrow(/too strong to be caught/);
    h.throwBall('master_ball');
    expect(h.request.result.outcome).toBe('caught');
  });

  test('on its last segment any ball can catch it', () => {
    const h = bossBattle({ spec: { hp: 1 } });
    expect(h.enemy().boss.segmentIndex).toBe(0);
    h.forceCatch(0, 0, 0, 0).throwBall('poke_ball');
    expect(h.request.result.outcome).toBe('caught');
  });
});

describe('boss battles: no escape', () => {
  test('no running from a boss: boss format, raid, or a boss Pokémon in any format; options.canRun does not override', () => {
    const boss = bossBattle({ format: 'boss', options: {}, player: [mon('mew', 100, ['splash']), mon('mew', 100, ['splash'])] });
    expect(boss.battle.config.options.canRun).toBe(false);
    expect(boss.request.slots.every(s => !s.canRun)).toBe(true);
    expect(() => boss.run()).toThrow("Can't run from a boss battle");
    const single = bossBattle({ options: { canRun: true, extras: { bossSegments: true } } });
    expect(single.battle.isBossBattle()).toBe(true);
    expect(single.request.slots[0].canRun).toBe(false);
    // Segments off: the boss spec is ignored, so it's an ordinary wild battle.
    expect(bossBattle({ options: {} }).request.slots[0].canRun).toBe(true);
  });

  test('escape items are not offered and are refused', () => {
    const h = bossBattle({ bag: { poke_doll: 1, poke_ball: 1 } });
    expect(h.request.bag.map(b => b.item)).toEqual(['poke_ball']);
    expect(() => h.submit({ commands: [{ type: 'item', slot: 0, item: 'poke_doll' }] })).toThrow(/can't be used in a boss battle/);
  });

  test('Teleport fails, for the player and for the boss', () => {
    const p = bossBattle({ player: [mon('mew', 100, ['teleport'])] });
    p.fight(0);
    expect(p.request.kind).toBe('commands');
    expect(p.messages()).toContain('But it failed!');
    const e = bossBattle({ player: [mon('mew', 100, ['splash'])], spec: { moves: ['teleport'] } });
    e.fight(0);
    expect(e.request.kind).toBe('commands');
    expect(e.messages().filter(m => m === 'But it failed!')).toHaveLength(1);
  });

  test("Roar can't blow the boss away; the boss's Roar drags out the player's next Pokémon", () => {
    const p = bossBattle({ player: [mon('mew', 100, ['roar'])] });
    p.forceHit().fight(0);
    expect(p.request.kind).toBe('commands');
    expect(p.messages()).toContain('But it failed!');
    const e = bossBattle({ player: [mon('mew', 100, ['splash']), mon('pidgey', 5, ['tackle'])], spec: { moves: ['roar'] } });
    e.forceHit().force('forceSwitch', 0).fight(0);
    expect(e.request.kind).toBe('commands');
    expect(e.messages()).toContain('PIDGEY was dragged out!');
  });
});

describe('boss segments: actionsPerTurn', () => {
  const moveUses = h => h.events('move:use').map(e => `${e.battlerIndex}:${e.moveName}`);

  test('spec: default 1; anything but a whole number of 1 or more throws', () => {
    expect(specActionsPerTurn({ boss: 3 })).toBe(1);
    expect(specActionsPerTurn({ boss: { segments: 3, actionsPerTurn: 2 } })).toBe(2);
    expect(() => specActionsPerTurn({ boss: { segments: 3, actionsPerTurn: 0 } })).toThrow(BattleError);
    expect(() => specActionsPerTurn({ boss: { segments: 3, actionsPerTurn: 1.5 } })).toThrow(BattleError);
    expect(specActionsPerTurn({ boss: 3 }, 2)).toBe(2);
    expect(specActionsPerTurn({ boss: { segments: 3, actionsPerTurn: 1 } }, 2)).toBe(1);
  });

  test('the ruleset\'s boss.actionsPerTurn is the default for a boss that doesn\'t set its own', () => {
    const boss = (b, ruleset) => new BattleHarness({
      format: 'boss', type: 'wild', ruleset: { formats: ['boss'], ...ruleset },
      player: [mon('mew', 100, ['splash']), mon('mew', 100, ['splash'])],
      enemy: [mon('snorlax', 50, ['tackle'], { boss: b })],
    }).start().enemy().boss.actionsPerTurn;
    expect(boss(3, {})).toBe(1);
    expect(boss(3, { boss: { actionsPerTurn: 2 } })).toBe(2);
    expect(boss({ segments: 3, actionsPerTurn: 3 }, { boss: { actionsPerTurn: 2 } })).toBe(3);
  });

  test('each action is ordered on its own: Quick Attack before the faster foe, Tackle after', () => {
    const h = new BattleHarness({
      generation: 3, seed: 3, options: { extras: { bossSegments: true } },
      player: [mon('mew', 100, ['splash'])],
      enemy: [mon('snorlax', 50, ['tackle', 'quick_attack'], { boss: { segments: 3, actionsPerTurn: 2 } })],
    }).start();
    h.force('aiMove', 0, 1).forceHit(2).fight(0);
    expect(moveUses(h)).toEqual(['1:quick attack', '0:splash', '1:tackle']);
    expect(h.enemy().summon.lastCommand).not.toHaveProperty('extra');
  });

  test('a sleeping boss loses every action, and its sleep counts down once', () => {
    const h = bossBattle({ boss: { segments: 3, actionsPerTurn: 3 }, spec: { status: 'SLEEP', statusTurns: 3 }, player: [mon('mew', 100, ['splash'])] });
    h.fight(0);
    expect(h.messages().filter(m => /fast asleep/.test(m))).toHaveLength(1);
    expect(h.enemy().statusTurns).toBe(2);
    expect(moveUses(h).filter(m => m.startsWith('1:'))).toEqual([]);
  });

  test('an action that locks the boss (Hyper Beam) ends its turn', () => {
    const h = new BattleHarness({
      generation: 3, seed: 3, options: { extras: { bossSegments: true } },
      player: [mon('mew', 100, ['splash'])],
      enemy: [mon('snorlax', 50, ['hyper_beam'], { boss: { segments: 3, actionsPerTurn: 2 } })],
    }).start();
    h.forceHit(2).fight(0);
    expect(moveUses(h).filter(m => m.startsWith('1:'))).toHaveLength(1);
  });

  test('a boss with 2 actions uses two moves a turn; a trainer battle boss too', () => {
    for (const type of ['wild', 'trainer']) {
      const h = bossBattle({ type, boss: { segments: 3, actionsPerTurn: 2 }, player: [mon('mew', 100, ['splash'])] });
      h.fight(0);
      expect(moveUses(h).filter(m => m.startsWith('1:'))).toHaveLength(2);
    }
  });

  test('off without boss segments', () => {
    const h = bossBattle({ options: {}, boss: { segments: 3, actionsPerTurn: 2 }, player: [mon('mew', 100, ['splash'])] });
    h.fight(0);
    expect(moveUses(h).filter(m => m.startsWith('1:'))).toHaveLength(1);
  });
});
