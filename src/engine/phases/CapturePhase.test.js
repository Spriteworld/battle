import BattleError from '../core/BattleError.js';
import { Mechanics } from '@spriteworld/pokemon-data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { ballContext, criticalCapture } from './CapturePhase.js';

/**
 * Catching (`{type:'ball'}` commands, CapturePhase). The formulas are data's Mechanics.rollCatch
 * (tested there); these tests check the engine's flow, events, bag and per-generation text.
 * The player's level-60 Mew is faster than the level-50 wild Kangaskhan (catch rate 45).
 */
const duel = (o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: o.type ?? 'wild',
  format: o.format ?? 'single',
  player: [mon('mew', 60, ['splash'])],
  enemy: o.enemy ?? [mon('kangaskhan', 50, o.foeMoves ?? ['splash'], o.foeSpec ?? {})],
  playerSide: { name: 'RED', bag: o.bag ?? { poke_ball: 5 } },
  enemySide: o.enemySide ?? {},
  field: o.field,
  options: o.options,
  features: o.features,
  seed: 1,
}).start();

const types = h => h.last.map(e => e.type).filter(t => t.startsWith('catch:'));

describe('CapturePhase: wild catch', () => {
  test('a caught Pokémon ends the battle with outcome caught before the foe moves', () => {
    const bag = { poke_ball: 2 };
    const h = duel({ bag, foeMoves: ['tackle'], foeSpec: { hp: 40, status: 'PARALYSIS' } });
    h.forceCatch(0, 0, 0, 0).throwBall();
    expect(types(h)).toEqual(['catch:throw', 'catch:shake', 'catch:shake', 'catch:shake', 'catch:success']);
    expect(h.messages()).toEqual(expect.arrayContaining(['RED used POKé BALL!', 'Gotcha! KANGASKHAN was caught!']));
    expect(h.events('move:use')).toHaveLength(0);
    expect(h.request.kind).toBe('end');
    const { result } = h.request;
    expect(result.outcome).toBe('caught');
    expect(result.caught).toMatchObject({ ball: 'poke_ball', metLevel: 50, spec: { species: 'kangaskhan', hp: 40, status: 'PARALYSIS', level: 50 } });
    expect(bag.poke_ball).toBe(1);
    expect(h.events('battle:end')[0].outcome).toBe('caught');
  });

  test('a failed throw shows the wobble text, uses the ball, and the turn goes on', () => {
    const bag = { great_ball: 1 };
    const h = duel({ bag, foeMoves: ['tackle'] });
    h.forceCatch(0, 0, 0xffff).throwBall('great_ball');
    expect(types(h)).toEqual(['catch:throw', 'catch:shake', 'catch:shake', 'catch:fail']);
    expect(h.events('catch:fail')[0]).toMatchObject({ ball: 'great_ball', shakes: 2 });
    expect(h.messages()).toContain('Aargh! Almost had it!');
    expect(h.events('move:use')).toHaveLength(1);
    expect(h.request.kind).toBe('commands');
    expect(bag.great_ball).toBe(0);
    expect(h.request.bag).toEqual([]);
  });

  test('Master Ball needs no roll', () => {
    const h = duel({ bag: { master_ball: 1 } }).throwBall('master_ball');
    expect(h.request.result.outcome).toBe('caught');
  });

  test('the bag accepts any spelling of a ball', () => {
    const bag = { 'Poké Ball': 1 };
    const h = duel({ bag });
    expect(h.request.bag).toEqual([{ item: 'poke_ball', count: 1, use: 'ball' }]);
    h.forceCatch(0, 0, 0, 0).throwBall('POKEBALL');
    expect(bag['Poké Ball']).toBe(0);
  });

  test('options.canCatch false: the Pokémon dodges and the ball is gone', () => {
    const bag = { poke_ball: 1 };
    const h = duel({ bag, options: { canCatch: false } }).throwBall();
    expect(h.events('catch:throw')[0]).toMatchObject({ blocked: 'dodged' });
    expect(h.events('catch:blocked')[0]).toMatchObject({ reason: 'dodged' });
    expect(h.messages()).toContain("It dodged the thrown BALL! This POKéMON can't be caught!");
    expect(bag.poke_ball).toBe(0);
    expect(h.request.kind).toBe('commands');
  });
});

describe('CapturePhase: trainer battles', () => {
  test.each([
    [3, 'The TRAINER blocked the BALL!'],
    [2, 'The trainer blocked the BALL!'],
    [1, 'The trainer blocked the BALL!'],
  ])('Gen %i: the trainer blocks the ball, which is used up', (generation, text) => {
    const bag = { poke_ball: 1 };
    const h = duel({ generation, type: 'trainer', bag, enemySide: { name: 'JOEY' } }).throwBall();
    expect(types(h)).toEqual(['catch:throw', 'catch:blocked']);
    expect(h.events('catch:throw')[0]).toMatchObject({ blocked: 'trainer', target: 1 });
    expect(h.messages()).toEqual(expect.arrayContaining([text, "Don't be a thief!"]));
    expect(bag.poke_ball).toBe(0);
    expect(h.request.kind).toBe('commands');
  });
});

describe('CapturePhase: per-generation text', () => {
  test('Gen 1: "You missed the POKéMON!" for no wobble, "All right!" when caught', () => {
    // Rand1 255 > 45: fails; Z = ⌊X·⌊45·100/255⌋/255⌋ < 10 → 0 wobbles
    const h = duel({ generation: 1 });
    h.forceCatch(255).throwBall();
    expect(h.messages()).toContain('You missed the POKéMON!');
    expect(h.events('catch:fail')[0].shakes).toBe(0);
    h.forceCatch(0, 0).throwBall();
    expect(h.messages()).toContain('All right! KANGASKHAN was caught!');
  });

  test('Gen 2: wobble text and "Gotcha!"', () => {
    const h = duel({ generation: 2 });
    h.forceCatch(255, 0, 0, 255).throwBall();
    expect(h.messages()).toContain('Aargh! Almost had it!');
    h.forceCatch(255, 255).throwBall();
    expect(h.messages()).toContain('Oh no! The POKéMON broke free!');
    h.forceCatch(0).throwBall();
    expect(h.messages()).toContain('Gotcha! KANGASKHAN was caught!');
  });

  test('Gen 2 bug: a transformed Pokémon is caught as a Ditto; Gen 3 keeps the species', () => {
    for (const [generation, species, miss] of [[2, 132, [255, 255]], [3, 'mew', [0xffff]]]) {
      const h = duel({ generation, enemy: [mon('mew', 50, ['transform'])] });
      h.forceCatch(...miss).throwBall();
      expect(h.enemy().summon.saved).not.toBeNull();
      h.forceCatch(0, 0, 0, 0).throwBall();
      expect(h.request.result.caught.spec.species).toBe(species);
    }
  });
});

describe('ball command validation', () => {
  test('no ball left, a ball from another generation, or not a ball', () => {
    const h = duel({ generation: 2, bag: { poke_ball: 0, net_ball: 1, level_ball: 1, potion: 1 } });
    expect(() => h.throwBall('poke_ball')).toThrow(BattleError);
    expect(() => h.throwBall('net_ball')).toThrow(/not a Poké Ball in generation 2/);
    expect(() => h.throwBall('potion')).toThrow(BattleError);
    expect(h.request.bag).toEqual(expect.arrayContaining([{ item: 'level_ball', count: 1, use: 'ball' }]));
    expect(h.request.bag.map(b => b.item)).not.toContain('net_ball');
  });

  test('a wild horde with more than one foe standing refuses the throw', () => {
    const h = new BattleHarness({
      format: 'horde', type: 'wild', player: [mon('mew', 60, ['splash'])],
      enemy: Array.from({ length: 5 }, () => mon('zigzagoon', 5, ['splash'])),
      playerSide: { bag: { poke_ball: 1 } },
    }).start();
    expect(() => h.throwBall()).toThrow(/more than one wild Pokémon/);
  });

  // Surf finishes the four 1-HP Zigzagoon; the Lapras is left.
  const lastOfHorde = ruleset => new BattleHarness({
    format: 'horde', type: 'wild', seed: 7, ruleset,
    player: [mon('mew', 100, ['surf', 'splash'])],
    enemy: [...Array.from({ length: 4 }, () => mon('zigzagoon', 5, ['splash'], { hp: 1 })), mon('lapras', 70, ['splash'])],
    playerSide: { bag: { master_ball: 1 } },
  }).start().fight(0);

  test('a horde can be caught from once one foe is left (ruleset horde.catchWhenOneLeft, default true)', () => {
    const h = lastOfHorde({ formats: ['horde'] });
    expect(h.enemies().filter(e => e && !e.isFainted())).toHaveLength(1);
    h.throwBall('master_ball');
    expect(h.events('catch:success')).toHaveLength(1);
  });

  const anyHorde = () => new BattleHarness({
    format: 'horde', type: 'wild', seed: 7, ruleset: { formats: ['horde'], horde: { catchWhenOneLeft: false } },
    player: [mon('mew', 100, ['splash', 'surf'])],
    enemy: [mon('zigzagoon', 5, ['splash']), mon('poochyena', 5, ['splash']), mon('wurmple', 5, ['splash']), mon('lotad', 5, ['splash']), mon('seedot', 5, ['splash'])],
    playerSide: { bag: { master_ball: 3 } },
  }).start();
  const throwAt = (h, target) => h.submit({ commands: [{ type: 'ball', slot: 0, item: 'master_ball', target }] });

  test('ruleset horde.catchWhenOneLeft false: a ball can be aimed at any of the horde', () => {
    const h = anyHorde();
    expect(h.request.ballTargets).toEqual([1, 3, 5, 7, 9]);
    expect(() => h.throwBall('master_ball')).toThrow('Choose which wild Pokémon to throw the ball at (target: 1, 3, 5, 7, 9)');
    expect(() => throwAt(h, 0)).toThrow(/Choose which wild Pokémon/);
    throwAt(h, 5);
    expect(h.events('catch:throw')[0]).toMatchObject({ target: 5 });
    expect(h.events('catch:success')[0]).toMatchObject({ target: 5, species: 'wurmple', remaining: 4 });
    // The caught Pokémon leaves the field; the battle goes on against the other four.
    expect(h.request.kind).toBe('commands');
    expect(h.enemies().map(e => e?.species.species ?? null)).toEqual(['zigzagoon', 'poochyena', null, 'lotad', 'seedot']);
    expect(h.request.ballTargets).toEqual([1, 3, 7, 9]);
  });

  test('a horde emptied by catches and faints is a win; result.catches lists every catch', () => {
    const h = anyHorde();
    throwAt(h, 1);
    throwAt(h, 3);
    throwAt(h, 5);
    expect(h.request.ballTargets).toEqual([7, 9]);
    h.submit({ commands: [{ type: 'fight', slot: 0, moveIndex: 1 }] }); // Surf finishes the last two
    expect(h.request.kind).toBe('end');
    const { result } = h.battle;
    expect(result.outcome).toBe('win');
    expect(result.caught).toBeNull();
    expect(result.catches.map(c => c.spec.species)).toEqual(['zigzagoon', 'poochyena', 'wurmple']);
  });

  test('catching the last one standing ends the battle as a catch', () => {
    const h = new BattleHarness({
      format: 'horde', type: 'wild', seed: 7, ruleset: { formats: ['horde'], horde: { catchWhenOneLeft: false } },
      player: [mon('mew', 100, ['splash'])],
      enemy: [mon('zigzagoon', 5, ['splash']), mon('poochyena', 5, ['splash'])],
      playerSide: { bag: { master_ball: 2 } },
    }).start();
    throwAt(h, 3);
    expect(h.request.ballTargets).toBeUndefined(); // one left: no choice to make
    h.throwBall('master_ball');
    expect(h.battle.result).toMatchObject({ outcome: 'caught', caught: { spec: { species: 'zigzagoon' } } });
    expect(h.battle.result.catches.map(c => c.spec.species)).toEqual(['poochyena', 'zigzagoon']);
  });
});

describe('ballContext', () => {
  test('reads the turn, Repeat / Dive / Lure context and both Pokémon', () => {
    const h = duel({ field: { terrain: 'UNDERWATER', fishing: true } });
    h.battle.config.player.caughtSpecies = ['Kangaskhan'];
    const ctx = ballContext(h.battle, h.player(), h.enemy());
    expect(ctx).toMatchObject({
      level: 50, turn: 0, caughtBefore: true, underwater: true, fishing: true, species: 115,
      types: ['NORMAL'], playerLevel: 60, playerSpecies: 151, playerGender: 'GENDERLESS',
    });
    expect(ctx.weight).toBeGreaterThan(70);
  });

  test('Timer Ball: turn counts completed turns', () => {
    const h = duel({ bag: { timer_ball: 1 } });
    h.fight(0).fight(0);
    expect(ballContext(h.battle, h.player(), h.enemy()).turn).toBe(2);
  });
});

describe('critical capture', () => {
  test('Gen 3: off unless the criticalCapture feature', () => {
    const h = duel({ bag: { poke_ball: 2 } });
    h.battle.config.player.caughtCount = 700;
    expect(criticalCapture(h.battle)).toBeUndefined();
    h.forceCatch(0, 0, 0, 0).throwBall();
    expect(h.events('catch:throw')[0].critical).toBe(false);
    expect(types(h)).toEqual(['catch:throw', 'catch:shake', 'catch:shake', 'catch:shake', 'catch:success']);
  });

  test('extras: a critical throw makes one shake check and shows one wobble', () => {
    const h = duel({ bag: { poke_ball: 2 }, features: { criticalCapture: true } });
    Object.assign(h.battle.config.player, { caughtCount: 601, catchingCharm: true });
    expect(criticalCapture(h.battle)).toEqual({ caughtCount: 601, catchingCharm: true });
    h.forceCriticalCatch(0);
    h.forceCatch(0).throwBall();
    expect(h.events('catch:throw')[0]).toMatchObject({ critical: true });
    expect(types(h)).toEqual(['catch:throw', 'catch:shake', 'catch:success']);
    expect(h.events('catch:success')[0].critical).toBe(true);
    expect(h.request.result.outcome).toBe('caught');
  });

  test('a failed critical throw breaks out after one wobble', () => {
    const h = duel({ bag: { poke_ball: 1 }, features: { criticalCapture: true } });
    h.battle.config.player.caughtCount = 601;
    h.forceCriticalCatch(0);
    h.forceCatch(0xffff).throwBall();
    expect(h.events('catch:fail')[0]).toMatchObject({ shakes: 1, critical: true });
    expect(h.messages()).toContain('Aww! It appeared to be caught!');
  });

  test('caughtCount defaults to caughtSpecies; 30 or fewer species: no chance, no roll', () => {
    const h = duel({ features: { criticalCapture: true } });
    h.battle.config.player.caughtSpecies = ['pidgey'];
    expect(criticalCapture(h.battle).caughtCount).toBe(1);
    h.forceCriticalCatch(0);
    h.forceCatch(0, 0, 0, 0).throwBall();
    expect(h.events('catch:throw')[0].critical).toBe(false);
  });
});

test('Gen 5+: critical captures are on by default; the feature turns them off (the engine has no Gen 5 species yet)', () => {
  const battle = (gen, f) => ({ rules: Mechanics.withFeatures(gen, f), config: { generation: gen, player: { caughtCount: 601 } } });
  expect(criticalCapture(battle(4))).toBeUndefined();
  expect(criticalCapture(battle(5))).toEqual({ caughtCount: 601, catchingCharm: false });
  expect(criticalCapture(battle(5, { criticalCapture: false }))).toBeUndefined();
});

describe('catch EXP (the catchExp battle feature)', () => {
  const expAt = (growth, level) => Mechanics.expForLevel(growth, level);
  const catchWith = (o = {}) => new BattleHarness({
    generation: 3, type: 'wild', format: 'single', seed: 1,
    player: [mon('bulbasaur', 15, ['tackle'], { exp: expAt('MEDIUM_SLOW', 16) - 1 })],
    enemy: [mon('rattata', 5, ['splash'])],
    playerSide: { bag: { master_ball: 1 } },
    features: o.features, options: o.options,
  }).start().throwBall('master_ball');

  test('off by default before Gen 6: no EXP for a catch', () => {
    const h = catchWith();
    expect(h.events('exp:gain')).toHaveLength(0);
    expect(h.battle.result.pendingEvolutions).toEqual([]);
  });

  test('on: the Pokémon that faced it gets its EXP after "Gotcha!", then the battle ends as a catch', () => {
    const h = catchWith({ features: { catchExp: true } });
    const types = h.last.map(e => e.type);
    expect(types.indexOf('catch:success')).toBeLessThan(types.indexOf('exp:gain'));
    expect(types.indexOf('exp:gain')).toBeLessThan(types.indexOf('battle:end'));
    expect(h.events('exp:gain')[0]).toMatchObject({ partyIndex: 0, amount: 40 }); // rattata 57 × 5 / 7
    expect(h.messages()).toEqual(expect.arrayContaining(['Gotcha! RATTATA was caught!', 'BULBASAUR gained 40 EXP. Points!', 'BULBASAUR grew to LV. 16!']));
    // A level-up from a catch still evolves.
    const { result } = h.battle;
    expect(result.outcome).toBe('caught');
    expect(result.expGained).toEqual([40]);
    expect(result.pendingEvolutions).toMatchObject([{ partyIndex: 0, into: 2 }]); // Ivysaur
    expect(h.events('evolution:pending')).toHaveLength(1);
  });

  test('options.exp false: none', () => {
    expect(catchWith({ features: { catchExp: true }, options: { exp: false } }).events('exp:gain')).toHaveLength(0);
  });

  test('a horde catch with others standing gives the EXP and the battle goes on', () => {
    const h = new BattleHarness({
      format: 'horde', type: 'wild', seed: 7, features: { catchExp: true },
      ruleset: { formats: ['horde'], horde: { catchWhenOneLeft: false } },
      player: [mon('mew', 50, ['splash'])],
      enemy: [mon('zigzagoon', 5, ['splash']), mon('poochyena', 5, ['splash'])],
      playerSide: { bag: { master_ball: 1 } },
    }).start();
    h.submit({ commands: [{ type: 'ball', slot: 0, item: 'master_ball', target: 3 }] });
    expect(h.events('exp:gain')).toHaveLength(1);
    expect(h.request.kind).toBe('commands');
  });
});

describe('CapturePhase: options.alwaysCatch (pokefirered Old Man tutorial)', () => {
  test('every ball catches with no roll, after three wobbles', () => {
    const h = duel({ options: { alwaysCatch: true } });
    h.forceCatch(0xffff, 0xffff, 0xffff, 0xffff); // would fail every check
    h.throwBall('poke_ball');
    expect(types(h)).toEqual(['catch:throw', 'catch:shake', 'catch:shake', 'catch:shake', 'catch:success']);
    expect(h.request.result.outcome).toBe('caught');
  });

  test("the catch's spec keeps the stored fields (personality, OT, nature), so a shiny stays shiny", () => {
    const stored = { personality: 0x00010001, tid: 1, sid: 1, nature: 'HARDY', pid: 42, pokerus: null };
    const h = duel({ options: { alwaysCatch: true }, foeSpec: stored });
    h.throwBall('poke_ball');
    expect(h.request.result.caught).toMatchObject({ ball: 'poke_ball', metLevel: 50, spec: stored });
  });

  test('a trainer still blocks the ball', () => {
    const h = duel({ type: 'trainer', options: { alwaysCatch: true } });
    h.throwBall('poke_ball');
    expect(types(h)).toEqual(['catch:throw', 'catch:blocked']);
  });
});
