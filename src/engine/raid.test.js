import Battle from './Battle.js';
import BattleHarness, { mon } from './testing/BattleHarness.js';
import { TEST_RULESET } from './testing/testRuleset.js';

// Several trainers on the player's side (player.trainers), controllers, setController, and the raid
// rules (ruleset `raid`). Layouts are in formats.test.js.

const pika = (level = 50) => mon('pikachu', level, ['thundershock', 'surf']);
const trainer = (id, controller = 'human', party = [pika()], extra = {}) => ({ id, name: id.toUpperCase(), party, controller, ...extra });
const raid = ({ controllers = ['human', 'ai', 'ai', 'ai'], parties, boss = mon('magikarp', 5, ['splash']), raidRules, bags = {}, ...rest } = {}) =>
  new BattleHarness({
    format: 'raid', type: 'wild',
    ruleset: { ...TEST_RULESET, ...(raidRules ? { raid: raidRules } : {}) },
    playerSide: {
      trainers: controllers.map((c, i) => trainer(`p${i + 1}`, c, parties?.[i] ?? [pika()], bags[i] ? { bag: bags[i] } : {})),
    },
    enemy: [boss],
    ...rest,
  }).start();
const fightAll = h => h.submit({ commands: h.request.slots.map(s => ({ type: 'fight', slot: s.slot, moveIndex: 0 })) });
const users = h => h.events('move:use').map(e => e.battlerIndex);

describe('player.trainers config', () => {
  const cfg = player => ({ format: 'raid', ruleset: TEST_RULESET, player, enemy: { party: [mon('magikarp', 5, ['splash'])] } });

  test('refuses party and trainers together, a wrong count, a repeated id and an unknown controller', () => {
    const four = ['a', 'b', 'c', 'd'].map(id => trainer(id));
    expect(() => new Battle(cfg({ party: [pika()], trainers: four }))).toThrow('not both');
    expect(() => new Battle(cfg({ trainers: four.slice(0, 3) }))).toThrow('1 or 4 trainers');
    expect(() => new Battle(cfg({ trainers: [...four.slice(0, 3), trainer('a')] }))).toThrow('used twice');
    expect(() => new Battle(cfg({ trainers: [...four.slice(0, 3), trainer('e', 'robot')] }))).toThrow('controller must be human or ai');
    expect(() => new Battle(cfg({ trainers: [...four.slice(0, 3), { id: 'e', party: [] }] }))).toThrow('party is empty');
  });

  test('one trainer owns every slot; a serialized battle replays', () => {
    const h = new BattleHarness({
      format: 'double', type: 'wild', playerSide: { trainers: [trainer('me', 'human', [pika(), pika(), pika()])] },
      enemy: [mon('magikarp', 5, ['splash']), mon('magikarp', 5, ['splash'])],
    }).start();
    expect(h.request.slots.map(s => [s.slot, s.owner])).toEqual([[0, 'me'], [1, 'me']]);
    expect(h.request.slots[0].switchOptions).toEqual([2]);
    fightAll(h);
    const { config, commandLog } = h.battle.serialize();
    expect(Battle.replay(config, commandLog).log.all).toEqual(h.battle.log.all);
  });

  test('plain player.party has no owner fields and no trainers in the result', () => {
    const h = new BattleHarness({ format: 'raid', type: 'wild', player: [pika(), pika(), pika(), pika()], enemy: [mon('magikarp', 5, ['splash'])] }).start();
    expect(h.request.slots.map(s => s.owner)).toEqual([undefined, undefined, undefined, undefined]);
    expect(h.request.bag).toEqual([]);
    h.autoFight();
    expect(h.request.result.trainers).toBeUndefined();
  });
});

describe('controllers', () => {
  test('one human and three AI: only the human slot is asked; every slot acts', () => {
    const h = raid({ boss: mon('snorlax', 70, ['tackle']) });
    expect(h.events('battle:start')[0].sides[0].trainers.map(t => t.controller)).toEqual(['human', 'ai', 'ai', 'ai']);
    expect(h.events('battle:start')[0].layout).toEqual({ player: 4, enemy: 1 });
    expect(h.request.slots.map(s => [s.slot, s.battlerIndex, s.owner])).toEqual([[0, 0, 'p1']]);
    expect(h.request.bag).toBeUndefined();
    expect(h.request.slots[0].bag).toEqual([]);
    fightAll(h);
    expect(users(h).filter(i => i !== 1).sort()).toEqual([0, 2, 4, 6]);
    expect(h.request.kind).toBe('commands');
  });

  test('two humans and two AI: the human slots are asked, each with its owner', () => {
    const h = raid({ controllers: ['human', 'human', 'ai', 'ai'], boss: mon('snorlax', 70, ['tackle']) });
    expect(h.request.slots.map(s => [s.slot, s.owner])).toEqual([[0, 'p1'], [1, 'p2']]);
    fightAll(h);
    expect(users(h).filter(i => i !== 1).sort()).toEqual([0, 2, 4, 6]);
  });

  test('a slot is refilled from its own trainer; a trainer uses its own bag on its own Pokémon only', () => {
    const h = raid({
      controllers: ['human', 'human', 'ai', 'ai'],
      parties: [[pika(), pika()], [pika(), pika()]],
      bags: [{ potion: 1 }, { super_potion: 2 }],
      boss: mon('snorlax', 70, ['tackle']),
    });
    const [s0, s1] = h.request.slots;
    expect(s0.switchOptions).toEqual([1]);
    expect(s1.switchOptions).toEqual([3]);
    expect(s0.bag).toEqual([{ item: 'potion', count: 1, use: 'medicine' }]);
    expect(s1.bag).toEqual([{ item: 'super_potion', count: 2, use: 'medicine' }]);
    expect(() => h.submit({ commands: [{ type: 'item', slot: 0, item: 'super_potion' }, { type: 'fight', slot: 1, moveIndex: 0 }] }))
      .toThrow('No super_potion left');
    expect(() => h.submit({ commands: [{ type: 'switch', slot: 0, partyIndex: 3 }, { type: 'fight', slot: 1, moveIndex: 0 }] }))
      .toThrow("can't switch to party index 3");
    h.battle.field.player.party[2].hp -= 10;
    expect(() => h.submit({ commands: [{ type: 'item', slot: 0, item: 'potion', target: 2 }, { type: 'fight', slot: 1, moveIndex: 0 }] }))
      .toThrow("isn't your Pokémon");
  });

  test('a human dropping out hands the slot to the AI and the battle carries on; replay plays it back', () => {
    const h = raid({ controllers: ['human', 'human', 'ai', 'ai'], boss: mon('snorlax', 70, ['tackle']) });
    let out = h.battle.setController('p2', 'ai');
    expect(out.events.map(e => e.type)).toContain('trainer:controller');
    expect(out.request.slots.map(s => s.owner)).toEqual(['p1']);
    out = h.battle.setController('p1', 'ai');
    // Nobody left to ask: the whole turn runs and the next ones too, until the battle ends.
    expect(out.request.kind).toBe('end');
    expect(out.request.result.trainers.map(t => t.controller)).toEqual(['ai', 'ai', 'ai', 'ai']);
    const { config, commandLog } = h.battle.serialize();
    expect(commandLog).toEqual([{ setController: { trainer: 'p2', controller: 'ai' } }, { setController: { trainer: 'p1', controller: 'ai' } }]);
    expect(Battle.replay(config, commandLog).log.all).toEqual(h.battle.log.all);
  });

  test('setController refuses an unknown trainer or controller and does nothing when unchanged', () => {
    const h = raid();
    expect(() => h.battle.setController('zz', 'ai')).toThrow('No trainer "zz"');
    expect(() => h.battle.setController('p1', 'bot')).toThrow('controller must be human or ai');
    expect(h.battle.setController('p2', 'ai').request).toBe(h.battle.request);
    expect(h.battle.commandLog).toEqual([]);
  });

  test('an AI trainer joining back as a human is asked from the next request', () => {
    const h = raid({ boss: mon('snorlax', 70, ['tackle']) });
    const out = h.battle.setController('p3', 'human');
    expect(out.request.slots.map(s => s.owner)).toEqual(['p1', 'p3']);
  });
});

describe('raid rules', () => {
  test('turnLimit: the raid is lost at the end of that turn', () => {
    const h = raid({ boss: mon('snorlax', 90, ['splash']), raidRules: { turnLimit: 2 } });
    fightAll(h);
    expect(h.request.kind).toBe('commands');
    fightAll(h);
    expect(h.events('raid:turn-limit')).toEqual([expect.objectContaining({ turn: 2, limit: 2 })]);
    expect(h.request.result.outcome).toBe('lose');
  });

  test('faintLimit: the raid is lost once that many have fainted', () => {
    const weak = mon('magikarp', 2, ['splash']);
    const h = raid({
      controllers: ['ai', 'ai', 'ai', 'ai'], parties: [[weak], [weak], [weak], [weak]],
      boss: mon('mewtwo', 100, ['psychic']), raidRules: { faintLimit: 2 },
    });
    expect(h.request.kind).toBe('end');
    expect(h.events('faint').filter(e => e.side === 0)).toHaveLength(2);
    expect(h.events('raid:faint-limit')).toEqual([expect.objectContaining({ faints: 2, limit: 2 })]);
    expect(h.request.result.outcome).toBe('lose');
  });

  test('reviveAfter: a fainted Pokémon comes back to its slot at full HP', () => {
    const weak = mon('magikarp', 2, ['splash']);
    const h = raid({
      parties: [[weak], [weak], [weak], [weak]], boss: mon('mewtwo', 100, ['psychic']),
      raidRules: { reviveAfter: 0, turnLimit: 3 },
    });
    fightAll(h);
    const revive = h.events('raid:revive')[0];
    expect(revive).toEqual(expect.objectContaining({ side: 0, owner: expect.any(String) }));
    const b = h.battle.field.player.party[revive.partyIndex];
    expect(b.hp).toBe(b.maxHp);
    expect(b.isActive()).toBe(true);
    expect(h.request.kind).toBe('commands');
  });

  test('canRun: off by default, and leaving always works when the ruleset allows it', () => {
    expect(() => raid().run()).toThrow("Can't run from a boss battle");
    const h = raid({ raidRules: { canRun: true } });
    expect(h.request.slots[0].canRun).toBe(true);
    h.forceEscape(false).run();
    expect(h.request.result.outcome).toBe('run');
  });

  test('catchOnWin: each trainer with a ball gets a throw at the beaten boss', () => {
    const h = raid({ controllers: ['human', 'human', 'ai', 'ai'], bags: [{ poke_ball: 2 }, {}, { great_ball: 1 }, {}] });
    fightAll(h);
    expect(h.request).toEqual({
      kind: 'catch', pokemon: { species: 129, name: 'MAGIKARP', level: 5 },
      trainers: [{ owner: 'p1', name: 'P1', balls: [{ item: 'poke_ball', count: 2 }] }],
    });
    expect(() => h.submit({ catches: [{ owner: 'p1', item: 'master_ball' }] })).toThrow('p1 has no master_ball');
    h.forceCatch(0, 0, 0, 0, 0, 0, 0, 0).submit({ item: 'poke_ball' });
    const { result } = h.request;
    expect(result.outcome).toBe('win');
    expect(h.events('catch:success').map(e => e.owner)).toEqual(['p1', 'p3']);
    expect(result.catches.map(c => [c.owner, c.ball, c.spec.status])).toEqual([['p1', 'poke_ball', null], ['p3', 'great_ball', null]]);
    const boss = h.battle.field.enemy.party[0];
    expect(result.catches[0].spec.hp).toBe(boss.maxHp);
    expect(result.trainers.map(t => t.caught.length)).toEqual([1, 0, 1, 0]);
    expect(result.party).toEqual(result.trainers[0].party);
    expect(h.battle.bagCount('poke_ball', 'p1')).toBe(1);
  });

  test('alwaysCatch: a thrown ball always catches the boss', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const h = raid({
        controllers: ['human', 'human', 'human', 'human'], parties: Array.from({ length: 4 }, () => [mon('mewtwo', 100, ['psychic'])]),
        boss: mon('mewtwo', 5, ['splash'], { hp: 1 }), bags: [{ poke_ball: 1 }], options: { alwaysCatch: true }, seed,
      });
      fightAll(h);
      h.submit({ catches: [{ owner: 'p1', item: 'poke_ball' }] });
      expect(h.request.result.catches.map(c => c.ball)).toEqual(['poke_ball']);
    }
  });

  test('catchOnWin off: a won raid just ends', () => {
    const h = raid({ bags: [{ poke_ball: 2 }], raidRules: { catchOnWin: false } });
    fightAll(h);
    expect(h.request.kind).toBe('end');
    expect(h.request.result.catches).toEqual([]);
  });
});
