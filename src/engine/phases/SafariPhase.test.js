import { Battle, BattleError } from '../index.js';
import { normalizeConfig } from '../config.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

const safari = (opts = {}) => new BattleHarness({
  playerSide: { name: 'RED' }, player: opts.party ?? [], enemy: [mon(opts.species ?? 'nidoran-f', 22, ['tackle'])],
  safari: { balls: 30, ...opts.safari }, ...opts.config,
});
/** Never flees (100 is above every chance; the roll is 0–99). */
const calm = h => h.force('safariFlee', ...Array(20).fill(99));
const texts = h => h.last.filter(e => e.type === 'message').map(e => e.text);
const types = h => h.last.map(e => e.type);

describe('a Safari Zone battle', () => {
  test('sends out only the wild Pokémon and asks for a Safari command', () => {
    const h = safari().start();
    expect(h.events('switch:in')).toHaveLength(1);
    expect(h.events('switch:in')[0].side).toBe(1);
    expect(h.events('battle:start')[0].safari).toEqual({ balls: 30 });
    expect(h.request).toEqual({ kind: 'safari', turn: 1, balls: 30, pokemon: expect.any(String), commands: ['ball', 'bait', 'rock', 'run'] });
    expect(h.battle.getState().safari).toEqual({ balls: 30 });
  });

  test('a wild Intimidate has nobody to act on', () => {
    const h = new BattleHarness({ player: [], enemy: [mon('tauros', 25, ['tackle'], { ability: 'INTIMIDATE' })], safari: {} }).start();
    expect(h.events('stat:change')).toHaveLength(0);
    expect(h.request.balls).toBe(30);
  });

  test('a ball that catches ends the battle with the balls left', () => {
    const h = calm(safari()).start();
    h.forceCatch(0, 0, 0, 0).submit({ type: 'ball' });
    expect(types(h)).toEqual(expect.arrayContaining(['safari:balls', 'catch:throw', 'catch:shake', 'catch:success', 'battle:end']));
    expect(h.request.result).toMatchObject({ outcome: 'caught', safariBalls: 29, party: [], caught: { ball: 'safari_ball', metLevel: 22 } });
    expect(texts(h)[0]).toBe('RED used SAFARI BALL!');
  });

  test('a ball that misses costs one and the Pokémon watches', () => {
    const h = calm(safari()).start();
    h.forceCatch(65535).submit({ type: 'ball' });
    expect(texts(h)).toEqual(['RED used SAFARI BALL!', 'Oh, no! The POKéMON broke free!', expect.stringMatching(/is watching carefully!$/)]);
    expect(h.request).toMatchObject({ kind: 'safari', balls: 29, turn: 2 });
  });

  test('missing with the last ball ends it before the wild turn', () => {
    const h = calm(safari({ safari: { balls: 1 } })).start();
    h.forceCatch(65535).submit({ type: 'ball' });
    expect(texts(h).at(-1)).toBe("ANNOUNCER: You're out of SAFARI BALLS! Game over!");
    expect(h.request.result).toMatchObject({ outcome: 'noSafariBalls', safariBalls: 0, caught: null });
    expect(types(h)).not.toContain('safari:reaction');
  });

  test('bait makes it eat, a rock makes it angry', () => {
    const h = calm(safari()).start();
    h.force('safariTurns', 0).submit({ type: 'bait' }); // 2 turns, one spent now
    expect(texts(h)).toEqual([expect.stringMatching(/^RED threw some BAIT at the .+!$/), expect.stringMatching(/is eating!$/)]);
    expect(h.last.find(e => e.type === 'safari:throw')).toMatchObject({ thrown: 'bait', target: 1 });
    expect(h.last.find(e => e.type === 'safari:reaction')).toMatchObject({ battlerIndex: 1, reaction: 'eating' });
    const { catchFactor, baseCatchFactor } = h.battle.safari.encounter;
    expect(catchFactor).toBeLessThan(baseCatchFactor);
    h.force('safariTurns', 4).submit({ type: 'rock' });
    expect(texts(h)[1]).toMatch(/is angry!$/);
    expect(h.battle.safari.encounter).toMatchObject({ bait: 0, rock: 5 });
  });

  test('it decides to flee before the throw: bait counts from the next turn', () => {
    // Chansey: flee rate 125, factor 9, so 45%; eating, 10%.
    const h = safari({ species: 'chansey' }).force('safariFlee', 44).start();
    h.submit({ type: 'bait' });
    expect(texts(h).at(-1)).toBe('Wild CHANSEY fled!');
    expect(h.request.result.outcome).toBe('fled');

    const fed = safari({ species: 'chansey' }).force('safariFlee', 45, 44).start();
    fed.force('safariTurns', 4).submit({ type: 'bait' }).submit({ type: 'bait' });
    expect(fed.request.kind).toBe('safari');
  });

  test('running always works, with no text', () => {
    const h = safari().start().submit({ type: 'run' });
    expect(texts(h)).toEqual([]);
    expect(h.request.result).toMatchObject({ outcome: 'run', safariBalls: 30 });
  });

  test('with no room for a catch, BALL is refused and nothing changes', () => {
    const h = calm(safari({ safari: { noRoom: true } })).start();
    expect(() => h.submit({ type: 'ball' })).toThrow("The BOX is full! You can't catch any more!");
    expect(() => h.submit({ type: 'fight' })).toThrow(BattleError);
    expect(h.battle.request.balls).toBe(30);
    expect(h.submit({ type: 'rock' }).request.kind).toBe('safari');
  });

  test('a party that is given comes back untouched', () => {
    const h = safari({ party: [mon('bulbasaur', 10, ['tackle'], { hp: 7 })] }).start().submit({ type: 'run' });
    expect(h.events('switch:in')).toHaveLength(1);
    expect(h.request.result.party).toHaveLength(1);
    expect(h.request.result.party[0].hp).toBe(7);
    expect(h.request.result.expGained).toEqual([0]);
  });

  test('replays from its serialized form', () => {
    const h = safari({ species: 'paras', config: { seed: 77 } }).start();
    for (const type of ['bait', 'rock', 'ball', 'ball', 'ball']) if (h.request.kind === 'safari') h.submit({ type });
    const { config, commandLog } = h.battle.serialize();
    const again = Battle.replay(config, commandLog);
    expect(again.log.all).toEqual(h.battle.log.all);
  });
});

describe('config.safari', () => {
  const config = safariBlock => ({ player: {}, enemy: { party: [mon('paras', 22, ['scratch'])] }, safari: safariBlock });
  test('fills in and re-normalizes to the same', () => {
    const once = normalizeConfig(config({}));
    expect(once.safari).toEqual({ balls: 30, fleeRate: null, noRoom: false });
    expect(normalizeConfig(once).safari).toEqual(once.safari);
  });
  test('refuses bad ones, and an empty party without it', () => {
    expect(() => normalizeConfig(config({ balls: 0 }))).toThrow('safari.balls');
    expect(() => normalizeConfig(config({ fleeRate: 300 }))).toThrow('safari.fleeRate');
    expect(() => normalizeConfig({ ...config({}), type: 'trainer' })).toThrow('wild single');
    expect(() => normalizeConfig(config(undefined))).toThrow('player.party is required');
  });
  test('a game\'s own flee rate wins', () => {
    const h = new BattleHarness({ player: [], enemy: [mon('paras', 22, ['scratch'])], safari: { fleeRate: 255 } });
    expect(h.battle.safari.encounter.escapeFactor).toBe(20);
  });
});
