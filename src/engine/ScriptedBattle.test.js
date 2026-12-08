import Battle from './Battle.js';
import BattleError from './core/BattleError.js';
import ScriptedBattle, { firstChoice } from './ScriptedBattle.js';
import { TEST_RULESET, mon } from './testing/BattleHarness.js';

/** pokefirered's Old Man tutorial: his Rattata against a wild Weedle, one Poké Ball that can't miss. */
const tutorial = (o = {}) => ({
  type: 'wild', seed: 1, ruleset: TEST_RULESET,
  player: { name: 'OLD MAN', party: [mon('rattata', 5, ['tackle', 'tail_whip'])], bag: { poke_ball: 1 } },
  enemy: { party: [mon('weedle', 5, ['poison_sting'])] },
  options: { alwaysCatch: true, exp: false, pokerus: false, ...o.options },
  ...o.config,
});

const texts = out => out.events.filter(e => e.type === 'message').map(e => e.text);

describe('ScriptedBattle', () => {
  test('plays the whole tutorial from start(): the ball catches, the result is scripted', () => {
    const driver = new ScriptedBattle(tutorial(), { script: [{ type: 'ball', item: 'poke_ball' }] });
    const out = driver.start();
    expect(out.request).toMatchObject({ kind: 'end', result: { outcome: 'caught', scripted: true } });
    expect(texts(out)[0]).toBe('Wild WEEDLE appeared!');
    expect(out.events.map(e => e.type)).toContain('catch:success');
    expect(driver.ended).toBe(true);
    expect(driver.result.scripted).toBe(true);
    expect(driver.getState().scripted).toBe(true);
  });

  test('a function entry sees the request and the state; a full response passes as is', () => {
    const seen = [];
    const driver = new ScriptedBattle(tutorial(), {
      script: [
        (request, state) => { seen.push([request.kind, state.turn]); return { commands: [{ type: 'fight', slot: 0, moveIndex: 1 }] }; },
        { type: 'ball', item: 'poke_ball' },
      ],
    });
    const out = driver.start();
    expect(seen).toEqual([['commands', expect.any(Number)]]);
    expect(out.events.filter(e => e.type === 'move:use' && e.battlerIndex === 0).map(e => e.moveName.toLowerCase())).toEqual(['tail whip']);
    expect(out.request.result.outcome).toBe('caught');
  });

  test("then: 'player' stops when the script runs out; submit carries on scripting", () => {
    const driver = new ScriptedBattle(tutorial(), { script: [{ type: 'fight', slot: 0, moveIndex: 1 }], then: 'player' });
    const out = driver.start();
    expect(out.request.kind).toBe('commands');
    const end = driver.submit({ commands: [{ type: 'ball', slot: 0, item: 'poke_ball' }] });
    expect(end.request.result).toMatchObject({ outcome: 'caught', scripted: true });
  });

  test("then: 'first' fights on with the first move until the battle ends", () => {
    const driver = new ScriptedBattle(tutorial({ options: { alwaysCatch: false } }));
    const out = driver.start();
    expect(out.request.kind).toBe('end');
    expect(['win', 'lose']).toContain(out.request.result.outcome);
  });

  test('rolls are forced on the battle rng', () => {
    const driver = new ScriptedBattle(tutorial(), { rolls: { accuracy: [0xffff] }, then: 'player', script: [{ type: 'fight', slot: 0, moveIndex: 0 }] });
    const out = driver.start();
    expect(texts(out)).toContain("RATTATA's attack missed!");
  });

  test('a refused entry throws; a bad then is refused', () => {
    expect(() => new ScriptedBattle(tutorial(), { script: [{ type: 'ball', item: 'great_ball' }] }).start()).toThrow(BattleError);
    expect(() => new ScriptedBattle(tutorial(), { then: 'later' })).toThrow("then must be 'player' or 'first'");
  });

  test('takes a Battle too; bags are the battle\'s', () => {
    const battle = new Battle(tutorial());
    const driver = new ScriptedBattle(battle);
    expect(driver.battle).toBe(battle);
    expect(driver.bags).toBe(battle.bags);
  });
});

describe('firstChoice', () => {
  test('answers each request kind plainly', () => {
    expect(firstChoice({ kind: 'commands', slots: [{ slot: 0, moves: [{ moveIndex: 0, disabled: true }, { moveIndex: 1 }] }] }))
      .toEqual({ commands: [{ type: 'fight', slot: 0, moveIndex: 1 }] });
    expect(firstChoice({ kind: 'commands', slots: [{ slot: 0, moves: [{ moveIndex: 0, disabled: true }] }] }))
      .toEqual({ commands: [{ type: 'fight', slot: 0, moveIndex: -1 }] });
    expect(firstChoice({ kind: 'switch', slots: [{ slot: 0, options: [2, 3] }] })).toEqual({ switches: [{ slot: 0, partyIndex: 2 }] });
    expect(firstChoice({ kind: 'learnMove' })).toEqual({ forget: null });
    expect(firstChoice({ kind: 'catch', trainers: [{ owner: 'a' }] })).toEqual({ catches: [{ owner: 'a', item: null }] });
    expect(firstChoice({ kind: 'end' })).toBeUndefined();
  });
});

describe('shininess from the stored personality and OT', () => {
  const shinyOf = (spec, generation = 3) => {
    const b = new Battle({ ...tutorial(), generation, enemy: { party: [{ ...mon('weedle', 5, ['poison_sting']), ...spec }] } });
    b.start();
    return b.getState().sides[1].party[0].shiny;
  };

  test('worked out with data isShiny; an explicit shiny flag wins', () => {
    expect(shinyOf({ personality: 0x00010001, tid: 0, sid: 0 })).toBe(true);
    expect(shinyOf({ personality: 0x12345678, tid: 0, sid: 0 })).toBe(false);
    expect(shinyOf({ personality: 0x12345678, tid: 0x1234, sid: 0x5678 })).toBe(true);
    expect(shinyOf({ personality: 0x00010001, tid: 0, sid: 0, shiny: false })).toBe(false);
    expect(shinyOf({})).toBe(false);
  });
});
