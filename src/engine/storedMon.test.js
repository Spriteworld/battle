import { buildStoredMon, GAMES, isShiny } from '@spriteworld/pokemon-data';
import Battle from './Battle.js';

/**
 * Integration: the engine against data's stored Pokémon (`StoredMon`, data/docs/StoredMon.md), the shape a game
 * keeps in its save and passes as `player.party` / `enemy.party` unchanged (docs/Integration.md "MonSpec").
 *
 * The other engine suites build hand-written specs (`mon()` in BattleHarness); these build every Pokémon with
 * data's `buildStoredMon`, as character does, and check the contract a game relies on: the spec is copied, not
 * changed; `result.party` hands back the same record (own fields included) with the battle's changes; a result
 * party is a valid spec for the next battle; and the stored fields (PP Ups, EVs, personality and OT IDs,
 * Pokérus, held item) do what they do in the games. The bag contract (`{ list, remove }` adapter or a plain
 * object) is checked the same way.
 */

const GEN_GAMES = { 1: GAMES.POKEMON_RED, 2: GAMES.POKEMON_CRYSTAL, 3: GAMES.POKEMON_FIRE_RED };

let nextPid = 1;
const stored = (gen, species, level, o = {}) => buildStoredMon(species, level, {
  game: GEN_GAMES[gen], generation: gen, rng: () => 0.5, pid: nextPid++, ...o,
});

/** A plain stored move: `{ id, pp, ppUps }`. */
const move = (id, pp, ppUps = 0) => ({ id, pp, ppUps });

/** Answer every request until the end: the first usable move, the next Pokémon in, no new moves. */
function playOut(battle, commands) {
  let out = battle.start();
  const events = [...out.events];
  for (let n = 0; out.request.kind !== 'end'; n++) {
    if (n > 300) throw new Error('battle did not end');
    const req = out.request;
    let response;
    if (req.kind === 'switch') response = { switches: req.slots.map((s, k) => ({ slot: s.slot, partyIndex: s.options[k] })) };
    else if (req.kind === 'learnMove') response = { forget: null };
    else {
      response = commands?.(req, n, battle) ?? {
        commands: req.slots.map(s => ({ type: 'fight', slot: s.slot, moveIndex: Math.max(0, s.moves.findIndex(m => !m.disabled)) })),
      };
    }
    out = battle.submit(response);
    events.push(...out.events);
  }
  return { result: out.request.result, events };
}

const playerBattler = battle => battle.field.player.active(0);

describe.each([1, 2, 3])('Gen %i stored Pokémon', (gen) => {
  const config = (party, enemy, o = {}) => ({
    generation: gen, seed: 7, type: 'trainer',
    player: { party }, enemy: { name: 'RIVAL', party: enemy }, ...o,
  });

  test('a stored party is taken as it is and left unchanged', () => {
    const party = [stored(gen, 9, 40, { nickname: 'SHELLY' }), stored(gen, 3, 30)];
    const before = JSON.parse(JSON.stringify(party));
    const { result } = playOut(new Battle(config(party, [stored(gen, 19, 10), stored(gen, 16, 10)])));
    expect(result.outcome).toBe('win');
    expect(party).toEqual(before); // the engine works on its own copy
  });

  test('result.party is the same record back, own fields kept, battle changes applied', () => {
    const party = [stored(gen, 9, 40, { nickname: 'SHELLY' })];
    const { result } = playOut(new Battle(config(party, [stored(gen, 19, 10)])));
    const back = result.party[0];
    for (const k of ['pid', 'nickname', 'game', 'gender', 'nature', 'ivs', 'species']) expect(back[k]).toEqual(party[0][k]);
    if (gen === 3) for (const k of ['personality', 'tid', 'sid']) expect(back[k]).toEqual(party[0][k]);
    expect(back.exp).toBeGreaterThan(party[0].exp ?? 0);
    expect(back.moves.map(m => m.id)).toEqual(party[0].moves.map(m => m.id));
    expect(back.moves.every(m => 'ppUps' in m)).toBe(true);
  });

  test('a result party is a valid spec for the next battle: HP, PP, EXP and level carry over', () => {
    const lead = stored(gen, 9, 40);
    const first = playOut(new Battle(config([lead], [stored(gen, 20, 20)]))).result;
    const after = first.party[0];

    const next = new Battle(config(first.party, [stored(gen, 20, 20)], { seed: 8 }));
    next.start();
    const b = playerBattler(next);
    expect(b.level).toBe(after.level);
    expect(b.exp).toBe(after.exp);
    expect(b.hp).toBe(after.hp ?? b.maxHp);
    expect(b.moves.map(m => m.pp)).toEqual(after.moves.map(m => m.pp));
  });

  test('the same stored parties and responses replay to the same battle', () => {
    const battle = new Battle(config([stored(gen, 9, 30), stored(gen, 6, 30)], [stored(gen, 19, 25), stored(gen, 24, 25)]));
    const { events } = playOut(battle);
    const { config: cfg, commandLog } = battle.serialize();
    const replay = Battle.replay(cfg, commandLog);
    const strip = list => list.map(({ seq, ...e }) => e);
    expect(strip(replay.log.all)).toEqual(strip(events));
  });
});

describe('stored fields in battle', () => {
  test('PP Ups raise a move\'s max PP (3 → ×1.6)', () => {
    const lead = stored(3, 25, 20, { moves: [move(33, 56, 3), move(84, 30, 0)] }); // Tackle, Thunder Shock
    const battle = new Battle({ generation: 3, player: { party: [lead] }, enemy: { party: [stored(3, 19, 3)] } });
    const { request } = battle.start();
    expect(request.slots[0].moves.map(m => [m.pp, m.maxPp])).toEqual([[56, 56], [30, 30]]);
  });

  test('stored EVs (vitamins) count in the stats', () => {
    const plain = stored(3, 25, 50, { evs: { attack: 0 } });
    const fed = stored(3, 25, 50, { ...plain, evs: { ...plain.evs, attack: 252 } });
    const statOf = (mon) => {
      const b = new Battle({ generation: 3, player: { party: [mon] }, enemy: { party: [stored(3, 19, 3)] } });
      b.start();
      return playerBattler(b).stats.attack;
    };
    expect(statOf(fed)).toBe(statOf(plain) + 31); // 252 / 4 at level 50 = +31
  });

  test('the view carries the OT\'s trainer ID and the ball, for the summary\'s ID No. and BALL', () => {
    const lead = stored(3, 25, 10, { tid: 42, sid: 7, ball: 'GREAT_BALL' });
    const bare = stored(3, 19, 5);
    delete bare.tid; delete bare.ball;
    const battle = new Battle({ generation: 3, player: { party: [lead, bare] }, enemy: { party: [stored(3, 19, 3)] } });
    battle.start();
    const party = battle.getState().sides[0].party;
    expect(party[0]).toMatchObject({ otId: 42, ball: 'GREAT_BALL' });
    expect(party[1]).toMatchObject({ otId: null, ball: null });
  });

  test('shininess comes from personality and the OT IDs in Gen 3, the DVs in Gen 2, never in Gen 1', () => {
    const shiny3 = stored(3, 25, 10, { personality: 0, tid: 0, sid: 0 });
    const plain3 = stored(3, 25, 10, { personality: 0xffff0000, tid: 0, sid: 0 });
    delete shiny3.shiny; delete plain3.shiny;
    const shinyIn = (mon, gen) => {
      const b = new Battle({ generation: gen, player: { party: [mon] }, enemy: { party: [stored(gen, 19, 3)] } });
      b.start();
      return playerBattler(b).shiny;
    };
    expect(shinyIn(shiny3, 3)).toBe(true);
    expect(shinyIn(plain3, 3)).toBe(false);

    const shiny2 = stored(2, 25, 10, { shiny: true });
    delete shiny2.shiny;
    expect(isShiny(shiny2, 2)).toBe(true);
    expect(shinyIn(shiny2, 2)).toBe(true);
    expect(shinyIn(stored(1, 25, 10), 1)).toBe(false);
  });

  test('Pokérus doubles the EVs a win gives', () => {
    const gained = (pokerus) => {
      const lead = stored(3, 6, 50, { evs: {}, pokerus });
      const { result } = playOut(new Battle({
        generation: 3, seed: 3, type: 'trainer', options: { pokerus: false },
        player: { party: [lead] }, enemy: { name: 'X', party: [stored(3, 16, 5)] },
      }));
      return Object.values(result.party[0].evs).reduce((n, v) => n + v, 0);
    };
    const plain = gained(null);
    expect(plain).toBeGreaterThan(0);
    expect(gained({ strain: 1, days: 2 })).toBe(plain * 2);
  });

  test('a stored held item works and, used up, comes back gone', () => {
    const lead = stored(3, 25, 30, { item: 'oran_berry' });
    lead.hp = 20;
    const { result, events } = playOut(new Battle({
      generation: 3, seed: 1, type: 'trainer',
      player: { party: [lead, stored(3, 6, 60)] }, enemy: { name: 'X', party: [stored(3, 20, 25)] },
    }));
    expect(events.some(e => e.type === 'heal' && e.side === 0 && e.amount === 10)).toBe(true);
    expect(result.party[0].item ?? null).toBeNull();
    expect(result.party[1].item ?? null).toBeNull(); // nothing to begin with
  });
});

describe('the game\'s bag', () => {
  /** A game-side bag: entries kept by the game, `remove` takes one. */
  function gameBag(items) {
    const store = new Map(Object.entries(items));
    const removed = [];
    return {
      store, removed,
      adapter: {
        list: () => [...store.entries()],
        remove: (id) => { removed.push(id); store.set(id, store.get(id) - 1); if (store.get(id) <= 0) store.delete(id); },
      },
    };
  }

  test('an adapter bag: each item used is taken once through remove, at once', () => {
    const bag = gameBag({ potion: 2, poke_ball: 1 });
    const lead = stored(3, 25, 20);
    lead.hp = 10;
    const battle = new Battle({ generation: 3, seed: 2, player: { party: [lead], bag: bag.adapter }, enemy: { party: [stored(3, 19, 2)] } });
    let { request } = battle.start();
    expect(request.bag.map(e => [e.item, e.count])).toEqual(expect.arrayContaining([['potion', 2], ['poke_ball', 1]]));

    ({ request } = battle.submit({ commands: [{ type: 'item', slot: 0, item: 'potion' }] }));
    expect(bag.removed).toEqual(['potion']);
    expect(bag.store.get('potion')).toBe(1);
    expect(request.bag.find(e => e.item === 'potion').count).toBe(1);

    battle.rng.force('catch', 0, 0, 0, 0);
    ({ request } = battle.submit({ commands: [{ type: 'ball', slot: 0, item: 'poke_ball' }] }));
    expect(request.kind).toBe('end');
    expect(bag.removed).toEqual(['potion', 'poke_ball']);
    expect(bag.store.has('poke_ball')).toBe(false);
    expect(request.result.catches).toHaveLength(1);
    expect(request.result.catches[0].spec).toMatchObject({ species: 19, level: 2, game: GAMES.POKEMON_FIRE_RED });
  });

  test('an item the bag runs out of can\'t be picked again', () => {
    const bag = gameBag({ potion: 1 });
    const lead = stored(3, 25, 20);
    lead.hp = 5;
    const battle = new Battle({ generation: 3, seed: 2, player: { party: [lead], bag: bag.adapter }, enemy: { party: [stored(3, 19, 2)] } });
    battle.start();
    const { request } = battle.submit({ commands: [{ type: 'item', slot: 0, item: 'potion' }] });
    expect(request.bag.find(e => e.item === 'potion')).toBeUndefined();
    expect(() => battle.submit({ commands: [{ type: 'item', slot: 0, item: 'potion' }] })).toThrow(/No potion left/);
  });

  test('a plain bag object is changed in place', () => {
    const bag = { potion: 1 };
    const lead = stored(3, 25, 20);
    lead.hp = 5;
    const battle = new Battle({ generation: 3, seed: 2, player: { party: [lead], bag }, enemy: { party: [stored(3, 19, 2)] } });
    battle.start();
    battle.submit({ commands: [{ type: 'item', slot: 0, item: 'potion' }] });
    expect(bag.potion ?? 0).toBe(0);
  });
});
