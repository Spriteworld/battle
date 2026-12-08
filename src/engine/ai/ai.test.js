import BattleHarness, { mon } from '../testing/BattleHarness.js';
import BattleError from '../core/BattleError.js';
import { resolveAi, AI_PRESETS } from './presets.js';
import { scoreMoves, BAD } from './moveScoring.js';
import { chooseCommand, pickMove, pickTarget, aiFor } from './EnemyAI.js';

const battle = (user, foe, o = {}) => new BattleHarness({
  generation: o.generation ?? 3, type: o.type ?? 'trainer', seed: 1, format: o.format ?? 'single',
  player: o.players ?? [user],
  enemy: o.enemies ?? [foe],
  enemySide: { ai: o.ai ?? 'smart', aiFlags: o.aiFlags ?? [] },
}).start();

/** Scores of the enemy lead's moves by move id. */
const scores = (h, ai = aiFor(h.enemy())) => {
  const b = h.enemy();
  const list = scoreMoves(h.battle, b, ai, b.moves.map((_, i) => i));
  return Object.fromEntries(list.map(s => [b.spec.moves[s.moveIndex], s.score]));
};

describe('resolveAi', () => {
  test('a preset gives its pick rule, deviation and flags', () => {
    expect(resolveAi('random')).toMatchObject({ pick: 'random', deviation: 0 });
    expect(resolveAi('random').flags.size).toBe(0);
    const g1 = resolveAi('gen_1');
    expect(g1).toMatchObject({ pick: 'deviation', deviation: 0.5 });
    expect([...g1.flags]).toEqual(expect.arrayContaining(['checkBadMove', 'items', 'typeBug']));
    expect(resolveAi('champions').deviation).toBe(0);
    expect(resolveAi('gym_leader').flags.has('boss')).toBe(true);
  });

  test('aiFlags add flags, and a leading - removes one', () => {
    const ai = resolveAi('trainer', ['tryToFaint', '-switching']);
    expect(ai.flags.has('tryToFaint')).toBe(true);
    expect(ai.flags.has('switching')).toBe(false);
    expect(ai.flags.has('checkBadMove')).toBe(true);
  });

  test('every character use-ai class is a preset', () => {
    for (const k of ['wild', 'trainer', 'gym_leader', 'elite_four', 'champions', 'gen_1', 'gen_2', 'gen_3', 'gen_8']) {
      expect(AI_PRESETS[k]).toBeDefined();
    }
  });

  test('unknown presets and flags throw, from the config too', () => {
    expect(() => resolveAi('genius')).toThrow(BattleError);
    expect(() => resolveAi('smart', ['psychic'])).toThrow(/unknown flag "psychic"/);
    expect(() => battle(mon('pikachu', 20, ['tackle']), mon('rattata', 20, ['tackle']), { ai: 'genius' }))
      .toThrow(/enemy\.ai: unknown AI "genius"/);
    expect(() => new BattleHarness({
      format: 'double', type: 'trainer', player: [], enemy: [mon('rattata', 20, ['tackle']), mon('rattata', 20, ['tackle'])],
      playerSide: { trainers: [
        { id: 'a', party: [mon('pikachu', 20, ['tackle'])] },
        { id: 'b', party: [mon('pikachu', 20, ['tackle'])], controller: 'ai', aiFlags: ['nope'] },
      ] },
    })).toThrow(/player\.trainers\[1\]\.aiFlags: unknown flag "nope"/);
  });
});

describe('moveScoring', () => {
  test('a super-effective move beats a resisted one', () => {
    const h = battle(mon('charmander', 20, ['scratch']), mon('squirtle', 20, ['water_gun', 'ember', 'tackle']));
    const s = scores(h);
    expect(s.water_gun).toBeGreaterThan(s.tackle);
    expect(s.tackle).toBeGreaterThan(s.ember);
  });

  test('checkBadMove: type immunity and absorbing abilities are BAD; without the flag they are not', () => {
    const h = battle(mon('gengar', 30, ['lick']), mon('pikachu', 30, ['tackle', 'thunderbolt', 'quick_attack']));
    expect(scores(h).tackle).toBe(BAD);
    expect(scores(h, resolveAi('smart', ['-checkBadMove'])).tackle).toBeGreaterThan(BAD);
    const h2 = battle(mon('lanturn', 30, ['tackle'], { ability: 'VOLT_ABSORB' }), mon('pikachu', 30, ['thunderbolt', 'tackle']));
    expect(scores(h2).thunderbolt).toBe(BAD);
  });

  test('no status on a statused or immune target', () => {
    const h = battle(mon('rattata', 20, ['tackle'], { status: 'PARALYZED' }), mon('pikachu', 20, ['thunder_wave', 'toxic']));
    const s = scores(h);
    expect(s.thunder_wave).toBe(BAD);
    expect(s.toxic).toBe(BAD);
    const ground = scores(battle(mon('geodude', 20, ['tackle']), mon('pikachu', 20, ['thunder_wave', 'tackle'])));
    expect(ground.thunder_wave).toBe(BAD);
    const steel = scores(battle(mon('skarmory', 20, ['peck']), mon('ekans', 20, ['toxic', 'wrap'])));
    expect(steel.toxic).toBe(BAD);
    const fresh = scores(battle(mon('rattata', 20, ['tackle']), mon('pikachu', 20, ['thunder_wave', 'tackle'])));
    expect(fresh.thunder_wave).toBeGreaterThan(0);
  });

  test('a stat at +6, healing at full HP and Dream Eater on an awake target are BAD', () => {
    const h = battle(mon('rattata', 20, ['tackle']), mon('scyther', 30, ['swords_dance', 'recover', 'dream_eater', 'slash']));
    h.enemy().stages.attack = 6;
    const s = scores(h);
    expect(s.swords_dance).toBe(BAD);
    expect(s.recover).toBe(BAD);
    expect(s.dream_eater).toBe(BAD);
    h.enemy().stages.attack = 0;
    h.enemy().hp = Math.floor(h.enemy().maxHp / 4);
    const low = scores(h);
    expect(low.recover).toBeGreaterThan(low.swords_dance);
  });

  test('tryToFaint: among moves that KO, the sure and fast one', () => {
    const h = battle(mon('rattata', 20, ['tackle']), mon('raticate', 40, ['hyper_beam', 'quick_attack']), { ai: 'champions' });
    h.player().hp = 1;
    const s = scores(h);
    expect(s.quick_attack).toBeGreaterThan(s.hyper_beam);
  });

  test('typeBug: Gen 1 trainers read only the first matching chart row', () => {
    const h = battle(mon('rattata', 40, ['tackle']), mon('squirtle', 20, ['water_gun']), { generation: 1, ai: 'gen_1' });
    h.player().types = ['GRASS', 'GROUND'];
    const bugged = scores(h).water_gun;
    const plain = scores(h, resolveAi('gen_1', ['-typeBug'])).water_gun;
    expect(bugged).toBeCloseTo(plain / 2, 5);
  });

  test('scoring takes no rng', () => {
    const h = battle(mon('charmander', 20, ['scratch']), mon('squirtle', 20, ['water_gun', 'tail_whip', 'withdraw']));
    const before = h.rng.snapshot();
    scores(h);
    expect(h.rng.snapshot()).toEqual(before);
  });

  test('a damaging move is never aimed at an ally; a spread move counts the ally it hits against itself', () => {
    const h = battle(null, null, {
      format: 'double',
      players: [mon('rattata', 30, ['tackle']), mon('rattata', 30, ['tackle'])],
      enemies: [mon('golem', 40, ['earthquake', 'rock_throw']), mon('pikachu', 40, ['tackle'])],
    });
    const golem = h.enemy(0);
    const list = scoreMoves(h.battle, golem, aiFor(golem), [0, 1]);
    const rockThrow = list[1];
    expect(rockThrow.targets.map(t => h.battle.field.battler(t.index).side.index)).toEqual([0, 0]);
    // Earthquake also hits Pikachu (×2): worth less than with Pikachu gone.
    const eq = list[0];
    expect(eq.targets).toEqual([]);
    const partner = h.enemy(1);
    const hp = partner.hp;
    partner.hp = 0;
    const alone = scoreMoves(h.battle, golem, aiFor(golem), [0])[0].score;
    partner.hp = hp;
    expect(eq.score).toBeLessThan(alone);
    for (let i = 0; i < 20; i++) {
      const cmd = chooseCommand(h.battle, golem);
      if (cmd.target !== undefined) expect(h.battle.field.battler(cmd.target).side.index).toBe(0);
    }
  });
});

describe('pickMove / pickTarget', () => {
  const stub = (...s) => s.map((score, moveIndex) => ({ moveIndex, score, targets: [] }));
  const fakeBattle = () => new BattleHarness({ player: [mon('pidgey', 5, ['tackle'])], enemy: [mon('rattata', 5, ['tackle'])] }).battle;

  test('deviation 0 always takes the best, with no roll', () => {
    const b = fakeBattle();
    const before = b.rng.snapshot();
    expect(pickMove(b, resolveAi('champions'), stub(10, 50, 30)).moveIndex).toBe(1);
    expect(b.rng.snapshot()).toEqual(before);
  });

  test('deviation: with the aiDeviation roll under the chance, any usable move', () => {
    const b = fakeBattle();
    b.rng.force('aiDeviation', 0);
    b.rng.force('aiMove', 2);
    expect(pickMove(b, resolveAi('trainer'), stub(10, 50, 30)).moveIndex).toBe(2);
    b.rng.force('aiDeviation', 30); // 30 ≥ 30: stays on the best
    expect(pickMove(b, resolveAi('trainer'), stub(10, 50, 30)).moveIndex).toBe(1);
  });

  test('smartRandom: 5/8 to stop on each move, best first', () => {
    const b = fakeBattle();
    b.rng.force('aiMove', 7, 6, 4);
    expect(pickMove(b, resolveAi('smartRandom'), stub(10, 50, 30, 20)).moveIndex).toBe(3);
    b.rng.force('aiMove', 0);
    expect(pickMove(b, resolveAi('smartRandom'), stub(10, 50, 30, 20)).moveIndex).toBe(1);
  });

  test('smart: moves on only while the next score is close, never past a change of sign', () => {
    const b = fakeBattle();
    // 40 / 50 × 50 = 40: a roll of 39 moves on, 40 doesn't; −10 / 40 has the other sign (no roll).
    b.rng.force('aiMove', 39);
    expect(pickMove(b, resolveAi('smart'), stub(50, 40, -10)).moveIndex).toBe(1);
    b.rng.force('aiMove', 40);
    expect(pickMove(b, resolveAi('smart'), stub(50, 40, -10)).moveIndex).toBe(0);
    expect(b.rng.takeForced('aiMove')).toBeUndefined();
  });

  test('pickTarget drops targets under half the best and weighs the rest', () => {
    const b = fakeBattle();
    expect(pickTarget(b, [{ index: 1, score: 100 }, { index: 3, score: 40 }])).toBe(1);
    b.rng.force('aiTarget', 119);
    expect(pickTarget(b, [{ index: 1, score: 100 }, { index: 3, score: 60 }])).toBe(3);
    b.rng.force('aiTarget', 99);
    expect(pickTarget(b, [{ index: 1, score: 100 }, { index: 3, score: 60 }])).toBe(1);
  });
});

describe('chooseCommand', () => {
  test('random keeps the M2 rolls (aiMove, then aiTarget)', () => {
    const h = battle(mon('rattata', 20, ['tackle']), mon('pikachu', 20, ['tackle', 'growl']), { ai: 'random' });
    h.rng.force('aiMove', 1);
    expect(chooseCommand(h.battle, h.enemy())).toEqual({ type: 'fight', slot: 0, moveIndex: 1 });
  });

  test('a champion picks the super-effective move', () => {
    const h = battle(mon('charmander', 20, ['scratch']), mon('squirtle', 20, ['tackle', 'ember', 'water_gun']), { ai: 'champions' });
    expect(chooseCommand(h.battle, h.enemy()).moveIndex).toBe(2);
  });

  test('a player-side AI trainer uses its own preset', () => {
    const h = new BattleHarness({
      format: 'double', type: 'trainer', seed: 1, player: [],
      enemy: [mon('charmander', 20, ['scratch']), mon('charmander', 20, ['scratch'])],
      playerSide: { trainers: [
        { id: 'me', party: [mon('pikachu', 20, ['tackle'])] },
        { id: 'ally', party: [mon('squirtle', 20, ['tackle', 'water_gun'])], controller: 'ai', ai: 'champions' },
      ] },
    }).start();
    const ally = h.player(1);
    expect(aiFor(ally).preset).toBe('champions');
    expect(chooseCommand(h.battle, ally).moveIndex).toBe(1);
  });
});
