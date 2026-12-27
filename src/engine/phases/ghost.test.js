import { normalizeConfig } from '../config.js';
import Battle from '../Battle.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

const ghost = (opts = {}) => new BattleHarness({
  player: [opts.player ?? mon('pikachu', 25, ['thunderbolt'])],
  enemy: [opts.enemy ?? mon('gastly', 20, ['lick'], { gender: 'MALE' })],
  playerSide: { bag: { poke_ball: 5 } }, ghost: { unveiled: !!opts.unveiled }, ...opts.config,
});
const texts = events => events.filter(e => e.type === 'message').map(e => e.text);
const all = h => h.log.filter(e => e.type === 'message').map(e => e.text);

describe('an unidentified ghost', () => {
  test('appears as GHOST and gives nothing else away', () => {
    const h = ghost().start();
    expect(all(h).slice(0, 2)).toEqual(['The GHOST appeared!', "Darn! The GHOST can't be ID'd!"]);
    expect(h.events('battle:start')[0].ghost).toEqual({ unveiled: false });
    expect(h.events('switch:in')[0]).toMatchObject({ side: 1, name: 'GHOST', speciesName: 'GHOST', ghost: true, gender: null, shiny: false, types: [] });
    expect(h.events('switch:in')[1]).not.toHaveProperty('ghost');
    expect(h.battle.getState()).toMatchObject({ ghost: { unveiled: false }, sides: [{}, { party: [{ ghost: true }] }] });
    expect(h.events('ghost:unveil')).toHaveLength(0);
  });

  test('nobody gets a move off, and no PP is used', () => {
    const h = ghost().start();
    h.submit({ type: 'fight', moveIndex: 0 });
    expect(texts(h.last)).toEqual(expect.arrayContaining([
      expect.stringMatching(/PIKACHU is too scared to move!$/), 'GHOST: Get out…… Get out……']));
    expect(h.last.map(e => e.type)).not.toContain('move:use');
    expect(h.last.map(e => e.type)).not.toContain('damage');
    for (const s of h.battle.getState().sides) expect(s.party[0].moves[0].pp).toBe(s.party[0].moves[0].maxPp);
  });

  test('it dodges a ball', () => {
    const h = ghost().start();
    h.submit({ type: 'ball', item: 'poke_ball' });
    expect(texts(h.last)).toContain("It dodged the thrown BALL! This POKéMON can't be caught!");
    expect(h.battle.ended).toBe(false);
  });

  test('running always works', () => {
    const h = ghost({ player: mon('slowpoke', 2, ['tackle']), enemy: mon('gengar', 80, ['lick']) }).start();
    h.submit({ type: 'run' });
    expect(h.request.result.outcome).toBe('run');
  });

  test('Intimidate does nothing on either side', () => {
    const h = ghost({ player: mon('growlithe', 20, ['ember'], { ability: 'INTIMIDATE' }),
      enemy: mon('tauros', 20, ['tackle'], { ability: 'INTIMIDATE' }) }).start();
    expect(h.events('stat:change')).toHaveLength(0);
  });

  test('weather hurts the player\'s side only', () => {
    const h = ghost({ config: { field: { weather: 'SANDSTORM' } } }).start();
    h.submit({ type: 'fight', moveIndex: 0 });
    expect(h.last.filter(e => e.type === 'damage' && e.cause === 'weather').map(e => e.battlerIndex)).toEqual([0]);
  });

  test('replays the same', () => {
    const h = ghost().start();
    h.submit({ type: 'fight', moveIndex: 0 });
    const { config, commandLog } = h.battle.serialize();
    expect(Battle.replay(config, commandLog).log.all).toEqual(h.log);
  });
});

describe('a ghost under the SILPH SCOPE', () => {
  const marowak = mon('marowak', 30, ['bone-club'], { gender: 'FEMALE' });

  test('is unveiled before the player sends anything out', () => {
    const h = ghost({ unveiled: true, enemy: marowak }).start();
    expect(all(h).slice(0, 3)).toEqual(['The GHOST appeared!', "SILPH SCOPE unveiled the GHOST's identity!", 'The GHOST was MAROWAK!']);
    const order = h.log.filter(e => ['switch:in', 'ghost:unveil'].includes(e.type));
    expect(order.map(e => e.type)).toEqual(['switch:in', 'ghost:unveil', 'switch:in']);
    expect(order[0]).toMatchObject({ name: 'GHOST', ghost: true });
    expect(order[1]).toMatchObject({ battlerIndex: 1, name: 'MAROWAK', species: 105, gender: 'FEMALE', types: ['GROUND'] });
    expect(order[1]).not.toHaveProperty('ghost');
  });

  test('fights as usual but can\'t be caught', () => {
    const h = ghost({ unveiled: true, enemy: marowak }).start();
    h.submit({ type: 'ball', item: 'poke_ball' });
    expect(texts(h.last)).toContain("It dodged the thrown BALL! This POKéMON can't be caught!");
    expect(h.last.map(e => e.type)).toContain('move:use');
  });
});

describe('config.ghost', () => {
  const base = { player: { party: [mon('pikachu', 5, ['tackle'])] }, enemy: { party: [mon('gastly', 5, ['lick'])] } };

  test('fills in the default and forbids catching', () => {
    const c = normalizeConfig({ ...base, ghost: {}, options: { canCatch: true } });
    expect(c.ghost).toEqual({ unveiled: false });
    expect(c.options.canCatch).toBe(false);
    expect(normalizeConfig(base)).not.toHaveProperty('ghost');
  });

  test.each([[{ type: 'trainer' }], [{ format: 'double' }], [{ safari: {} }]])('is refused with %j', (extra) => {
    expect(() => normalizeConfig({ ...base, ...extra, ghost: {} })).toThrow('ghost is for wild single battles');
  });
});
