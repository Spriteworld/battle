import { Mechanics } from '@spriteworld/data';
import BattleError from '../core/BattleError.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { TEST_RULESET } from '../testing/testRuleset.js';

/**
 * EXP, EVs, level-ups and level-up moves (ExpPhase). data's splitExp / gainEvs / levelUpFriendship
 * are tested in data; these check the engine flow: text, events, requests, participants and the result.
 *
 * The foes have 1 HP, so the first hit knocks them out. Bulbasaur (Medium Slow) learns PoisonPowder and
 * Sleep Powder at 15 (Gen 3), and evolves at 16.
 */
const expAt = (growth, level) => Mechanics.expForLevel(growth, level);
const MS = 'MEDIUM_SLOW';

const battle = (o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: o.type ?? 'wild',
  format: o.format ?? 'single',
  player: o.player ?? [mon('bulbasaur', 14, ['tackle', 'growl', 'leech_seed', 'vine_whip'], { exp: expAt(MS, 15) - 1 })],
  enemy: o.enemy ?? [mon('rattata', 5, ['splash'], { hp: 1 })],
  enemySide: o.type === 'trainer' ? { name: 'JOEY' } : {},
  options: o.options,
  features: o.features,
  field: o.field,
  seed: 1,
}).start();

const ko = h => h.forceHit().forceNoCrit().fight(0);
const expEvents = h => h.events('exp:gain');

describe('ExpPhase: EXP', () => {
  test('a lone participant gets base EXP × level / 7, after the faint text', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 10, ['tackle'])] }));
    const msgs = h.messages();
    // Rattata: base EXP 57; 57 × 5 / 7 = 40.
    expect(msgs.indexOf('BULBASAUR gained 40 EXP. Points!')).toBeGreaterThan(msgs.indexOf('Wild RATTATA fainted!'));
    expect(expEvents(h)).toEqual([expect.objectContaining({ partyIndex: 0, battlerIndex: 0, amount: 40, boosted: false, level: 10 })]);
    expect(h.request.result.expGained).toEqual([40]);
    expect(h.request.result.party[0].exp).toBe(expAt(MS, 10) + 40);
  });

  test('trainer EXP is ×1.5 without "a boosted" (pokeemerald prints it for traded Pokémon only)', () => {
    const h = ko(battle({ type: 'trainer', player: [mon('bulbasaur', 10, ['tackle'])] }));
    expect(h.messages()).toContain('BULBASAUR gained 60 EXP. Points!');
    expect(expEvents(h)[0]).toMatchObject({ amount: 60, boosted: false });
  });

  test('a traded Pokémon gains "a boosted" ×1.5', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 10, ['tackle'], { traded: true })] }));
    expect(h.messages()).toContain('BULBASAUR gained a boosted 60 EXP. Points!');
    expect(expEvents(h)[0]).toMatchObject({ amount: 60, boosted: true });
  });

  test('Gen 3 EVs are the full yield (Rattata: 1 Speed)', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 10, ['tackle'])] }));
    expect(h.request.result.party[0].evs).toMatchObject({ speed: 1, hp: 0, attack: 0 });
  });

  test('an Exp. Share holder on the bench gets half; the participant the other half', () => {
    const h = ko(battle({
      player: [mon('bulbasaur', 10, ['tackle']), mon('charmander', 10, ['scratch'], { item: 'exp_share' })],
    }));
    expect(expEvents(h).map(e => [e.partyIndex, e.battlerIndex, e.amount])).toEqual([[0, 0, 20], [1, -1, 20]]);
  });

  test('a benched Pokémon without Exp. Share that never faced the foe gets nothing', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 10, ['tackle']), mon('charmander', 10, ['scratch'])] }));
    expect(expEvents(h).map(e => e.partyIndex)).toEqual([0]);
  });

  test('a Pokémon that faced the foe and switched out still shares the EXP', () => {
    const h = battle({
      player: [mon('bulbasaur', 10, ['tackle']), mon('charmander', 10, ['scratch'])],
      enemy: [mon('rattata', 5, ['splash'], { hp: 1 })],
    });
    h.switchTo(1);
    ko(h);
    expect(expEvents(h).map(e => [e.partyIndex, e.amount])).toEqual([[0, 20], [1, 20]]);
  });

  test('a level-100 Pokémon gets nothing in Gen 3', () => {
    const h = ko(battle({ player: [mon('mewtwo', 100, ['confusion'])] }));
    expect(expEvents(h)).toHaveLength(0);
    expect(h.request.result.expGained).toEqual([0]);
  });

  test('options.exp: false gives no EXP', () => {
    const h = ko(battle({ options: { exp: false } }));
    expect(expEvents(h)).toHaveLength(0);
    expect(h.messages().some(m => m.includes('EXP. Points'))).toBe(false);
    expect(h.request.result.outcome).toBe('win');
  });

  test('the battle ends after EXP when the last foe faints', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 10, ['tackle'])] }));
    const types = h.log.map(e => e.type);
    expect(types.indexOf('exp:gain')).toBeLessThan(types.indexOf('battle:end'));
    expect(h.request.kind).toBe('end');
  });
});

describe('ExpPhase: an Exp. Share for the whole party', () => {
  const party = extra => [mon('bulbasaur', 10, ['tackle']), mon('pidgey', 10, ['tackle']), mon('rattata', 10, ['tackle'], extra)];
  const said = h => h.messages().filter(m => m.includes('EXP. Points'));
  const features = { expShare: 'always-on' };

  test('the rest of the team is one line, and each still gains its own', () => {
    const h = ko(battle({ player: party(), features }));
    expect(said(h)).toEqual(['BULBASAUR gained 40 EXP. Points!', 'The rest of the team gained 20 EXP. Points!']);
    expect(expEvents(h).map(e => [e.partyIndex, e.amount])).toEqual([[0, 40], [1, 20], [2, 20]]);
  });

  test('different amounts: the most any got', () => {
    const h = ko(battle({ player: party({ traded: true }), features }));
    expect(said(h)[1]).toBe('The rest of the team gained up to 30 EXP. Points!');
  });

  test('one other is named, and holders of the held item are too', () => {
    expect(said(ko(battle({ player: party().slice(0, 2), features })))[1]).toBe('PIDGEY gained 20 EXP. Points!');
    const holders = [mon('bulbasaur', 10, ['tackle']), ...['pidgey', 'rattata'].map(s => mon(s, 10, ['tackle'], { item: 'exp_share' }))];
    expect(said(ko(battle({ player: holders })))).toHaveLength(3);
  });

  test('a level-up of one of the rest is still told, by name', () => {
    const h = ko(battle({ player: party({ exp: expAt('MEDIUM_FAST', 11) - 1 }), features }));
    const all = h.messages();
    expect(all.indexOf('RATTATA grew to LV. 11!')).toBeGreaterThan(all.indexOf('The rest of the team gained 20 EXP. Points!'));
  });
});

describe('ExpPhase: level-ups', () => {
  test('grew to LV. N with the stat gain; HP rises by the max-HP gain', () => {
    const h = battle({ player: [mon('bulbasaur', 14, ['tackle'], { exp: expAt(MS, 15) - 1, hp: 20 })] });
    ko(h);
    expect(h.messages()).toContain('BULBASAUR grew to LV. 15!');
    const [up] = h.events('level:up');
    expect(up).toMatchObject({ partyIndex: 0, oldLevel: 14, level: 15 });
    expect(up.stats.hp).toBeGreaterThan(up.oldStats.hp);
    expect(up.hp).toBe(20 + up.stats.hp - up.oldStats.hp);
    expect(h.request.result.party[0]).toMatchObject({ level: 15, hp: up.hp });
  });

  test('a free slot learns the move straight away', () => {
    const h = battle({ player: [mon('bulbasaur', 14, ['tackle', 'growl'], { exp: expAt(MS, 15) - 1 })] });
    ko(h);
    expect(h.messages()).toEqual(expect.arrayContaining(['BULBASAUR learned POISON POWDER!', 'BULBASAUR learned SLEEP POWDER!']));
    expect(h.events('move:learned').map(e => [e.moveSlot, e.forgotMoveId])).toEqual([[2, null], [3, null]]);
    expect(h.request.result.party[0].moves).toHaveLength(4);
  });

  test('Gen 3 grows one level at a time, each with its own text', () => {
    const h = battle({ player: [mon('bulbasaur', 10, ['tackle'], { exp: expAt(MS, 10) })], enemy: [mon('snorlax', 30, ['splash'], { hp: 1 })] });
    ko(h);
    const grew = h.messages().filter(m => m.includes('grew to'));
    expect(grew.length).toBeGreaterThan(1);
    expect(grew[0]).toBe('BULBASAUR grew to LV. 11!');
    expect(h.events('level:up').map(e => e.level)).toEqual(grew.map((_, i) => 11 + i));
  });

  test('Gen 2 prints one "grew to" for a multi-level jump', () => {
    const h = battle({
      generation: 2,
      player: [mon('bulbasaur', 10, ['tackle'], { exp: expAt(MS, 10) })],
      enemy: [mon('snorlax', 30, ['splash'], { hp: 1 })],
    });
    ko(h);
    const grew = h.messages().filter(m => m.includes('grew to'));
    expect(grew).toHaveLength(1);
    expect(h.events('level:up')).toEqual([expect.objectContaining({ oldLevel: 10 })]);
    expect(h.events('level:up')[0].level).toBeGreaterThan(11);
  });

  test('level-up raises friendship', () => {
    const h = battle({ player: [mon('bulbasaur', 14, ['tackle'], { exp: expAt(MS, 15) - 1, friendship: 70 })] });
    ko(h);
    expect(h.request.result.party[0].friendship).toBe(75);
  });

  test('a level-up where it was met raises friendship by one more', () => {
    const grown = place => {
      const h = battle({
        field: { place },
        player: [mon('bulbasaur', 14, ['tackle'], { exp: expAt(MS, 15) - 1, friendship: 70, metLocation: 'ROUTE 1' })],
      });
      return ko(h).request.result.party[0].friendship;
    };
    expect(grown('ROUTE 1')).toBe(76);
    expect(grown('ROUTE 2')).toBe(75);
    expect(grown(null)).toBe(75);
  });
});

describe('ExpPhase: learnMove requests', () => {
  test('a trainer handing its Pokémon to the AI mid-question gives the moves up', () => {
    const bulba = mon('bulbasaur', 14, ['tackle', 'growl', 'leech_seed', 'vine_whip'], { exp: expAt(MS, 15) - 1 });
    const h = new BattleHarness({
      format: 'double', type: 'wild', ruleset: TEST_RULESET, seed: 1,
      playerSide: { trainers: [
        { id: 'p1', name: 'P1', party: [bulba], controller: 'human' },
        { id: 'p2', name: 'P2', party: [mon('pikachu', 50, ['splash'])], controller: 'human' },
      ] },
      enemy: [mon('rattata', 5, ['splash'], { hp: 1 }), mon('rattata', 5, ['splash'])],
    }).start();
    h.forceHit().forceNoCrit().fight({ moveIndex: 0, target: 1 }, { moveIndex: 0 });
    expect(h.request).toMatchObject({ kind: 'learnMove', moveName: 'POISON POWDER' });
    const out = h.battle.setController('p1', 'ai');
    expect(out.request.kind).toBe('commands'); // Sleep Powder was given up too
    expect(h.player().moves.map(m => m.name.toUpperCase())).toEqual(['TACKLE', 'GROWL', 'LEECH SEED', 'VINE WHIP']);
    expect(h.messages()).toEqual(expect.arrayContaining(['BULBASAUR did not learn POISON POWDER.',
      'BULBASAUR did not learn SLEEP POWDER.']));
  });

  test('four moves known: the text, then a learnMove request (the screens ask whether to delete one)', () => {
    const h = ko(battle());
    expect(h.request).toMatchObject({ kind: 'learnMove', partyIndex: 0, battlerIndex: 0, moveName: 'POISON POWDER' });
    expect(h.request.moves.map(m => m.name)).toEqual(['TACKLE', 'GROWL', 'LEECH SEED', 'VINE WHIP']);
    expect(h.messages().slice(-2)).toEqual([
      'BULBASAUR is trying to learn POISON POWDER.',
      "But, BULBASAUR can't learn more than four moves.",
    ]);
  });

  test('forgetting a move replaces it in that slot', () => {
    const h = ko(battle());
    h.learnMove(0);
    expect(h.messages()).toEqual(expect.arrayContaining([
      '1, 2, and… … … Poof!', 'BULBASAUR forgot TACKLE.', 'And…', 'BULBASAUR learned POISON POWDER!',
    ]));
    expect(h.events('move:learned')[0]).toMatchObject({ moveSlot: 0, forgotMoveId: 33 });
    // Sleep Powder is offered next, from the same level.
    expect(h.request).toMatchObject({ kind: 'learnMove', moveName: 'SLEEP POWDER' });
    expect(h.request.moves[0].name).toBe('POISON POWDER');
  });

  test('{ forget: null } gives the move up', () => {
    const h = ko(battle());
    h.learnMove(null);
    expect(h.messages()).toContain('BULBASAUR did not learn POISON POWDER.');
    expect(h.events('move:not-learned')).toEqual([expect.objectContaining({ moveName: 'POISON POWDER' })]);
    h.learnMove(null);
    expect(h.request.kind).toBe('end');
    expect(h.request.result.party[0].moves.map(m => m.id ?? m)).toHaveLength(4);
  });

  test('the field battler uses the new move set', () => {
    const h = battle({ enemy: [mon('rattata', 5, ['splash'], { hp: 1 }), mon('rattata', 5, ['splash'])], type: 'trainer' });
    ko(h);
    h.learnMove(0).learnMove(null);
    expect(h.request.kind).toBe('commands');
    expect(h.request.slots[0].moves[0]).toMatchObject({ name: 'poison powder' });
  });

  test('an invalid answer throws and changes nothing', () => {
    const h = ko(battle());
    const before = h.request;
    expect(() => h.learnMove(7)).toThrow(BattleError);
    expect(() => h.submit({})).toThrow(BattleError);
    expect(() => h.submit({ commands: [] })).toThrow(BattleError);
    expect(h.battle.request).toBe(before);
    h.learnMove(1);
    expect(h.events('move:learned')[0]).toMatchObject({ moveSlot: 1 });
  });

  test("an HM can't be forgotten", () => {
    const h = ko(battle({ player: [mon('bulbasaur', 14, ['cut', 'growl', 'leech_seed', 'vine_whip'], { exp: expAt(MS, 15) - 1 })] }));
    expect(h.request.moves[0]).toMatchObject({ name: 'CUT', forgettable: false });
    expect(() => h.learnMove(0)).toThrow("HM moves can't be forgotten now");
    expect(h.request.kind).toBe('learnMove');
  });

  test('replays reproduce the learnMove answers', () => {
    const h = ko(battle());
    h.learnMove(2).learnMove(null);
    const { config, commandLog } = h.battle.serialize();
    const { constructor: Battle } = h.battle;
    expect(Battle.replay(config, commandLog).result).toEqual(h.request.result);
  });
});

describe('ExpPhase: per-generation level-up moves', () => {
  // Gen 1 Bulbasaur: Leech Seed 7, Vine Whip 13; Gen 2: Leech Seed 7, Vine Whip 10.
  // Snorlax L60 (base EXP 154): 1320 EXP takes a level-6 Bulbasaur to 13.
  test('Gen 2 offers the moves of every level passed', () => {
    const h = battle({
      generation: 2,
      player: [mon('bulbasaur', 6, ['tackle'], { exp: expAt(MS, 6) })],
      enemy: [mon('snorlax', 60, ['splash'], { hp: 1 })],
    });
    ko(h);
    expect(h.events('level:up').map(e => e.level)).toEqual([13]);
    expect(h.events('move:learned').map(e => e.moveName)).toEqual(['LEECH SEED', 'VINE WHIP']);
  });

  test('Gen 1 learns only the final level\'s moves', () => {
    const h = battle({
      generation: 1,
      player: [mon('bulbasaur', 6, ['tackle'], { exp: expAt(MS, 6) })],
      enemy: [mon('snorlax', 60, ['splash'], { hp: 1 })],
    });
    ko(h);
    expect(h.events('level:up').map(e => e.level)).toEqual([13]);
    // Leech Seed (7) is skipped; Vine Whip (13) is learned.
    expect(h.events('move:learned').map(e => e.moveName)).toEqual(['VINE WHIP']);
  });
});

describe('ExpPhase: pending evolutions', () => {
  const toSixteen = () => [mon('bulbasaur', 15, ['tackle'], { exp: expAt(MS, 16) - 1 })];

  test('a Pokémon that reached its evolution level is listed after a win', () => {
    const h = ko(battle({ player: toSixteen() }));
    expect(h.request.result.pendingEvolutions).toEqual([{ partyIndex: 0, species: 1, into: 2, method: 'LEVEL' }]);
    const types = h.log.map(e => e.type);
    expect(types.indexOf('evolution:pending')).toBe(types.indexOf('battle:end') - 1);
  });

  test('an Everstone stops it', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 15, ['tackle'], { exp: expAt(MS, 16) - 1, item: 'everstone' })] }));
    expect(h.request.result.pendingEvolutions).toEqual([]);
  });

  test('a Pokémon that did not level up in the battle is not listed', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 20, ['tackle'])] }));
    expect(h.request.result.pendingEvolutions).toEqual([]);
  });
});

describe('ExpPhase: a world dex (config.dex)', () => {
  const dexBattle = (dex, player = [mon('bulbasaur', 15, ['tackle'], { exp: expAt(MS, 16) - 1 })]) => new BattleHarness({
    generation: 3, type: 'wild', format: 'single', dex, player,
    enemy: [mon('rattata', 5, ['splash'], { hp: 1 })], seed: 1,
  }).start();

  test('evolutions follow the dex', () => {
    const h = ko(dexBattle({ game: 'POKEMON FIRE', pokemon: { BULBASAUR: { evolutions: [{ method: 'LEVEL', value: 16, target: 'charmeleon' }] } } }));
    expect(h.request.result.pendingEvolutions).toEqual([{ partyIndex: 0, species: 1, into: 5, method: 'LEVEL' }]);
  });

  test('a species that no longer evolves is not listed', () => {
    const h = ko(dexBattle({ game: 'POKEMON FIRE', pokemon: { BULBASAUR: { evolutions: [] } } }));
    expect(h.request.result.pendingEvolutions).toEqual([]);
  });

  test('level-up moves follow the dex', () => {
    const h = ko(dexBattle({ game: 'POKEMON FIRE', pokemon: { BULBASAUR: { learnset: [[16, 'Ember']] } } }));
    expect(h.events('move:learned').map(e => e.moveName)).toEqual(['EMBER']);
  });

  test('species data follows the dex, and the config still serializes', () => {
    const dex = { game: 'POKEMON FIRE', pokemon: { BULBASAUR: { types: ['FIRE'] } } };
    const h = dexBattle(dex);
    expect(h.battle.field.player.party[0].baseSpecies.types).toEqual(['FIRE']);
    expect(h.battle.serialize().config.dex).toEqual(dex);
  });
});

describe('ExpPhase: the levelCap battle feature', () => {
  const capped = (level, exp, cap, generation = 3) => ko(battle({
    generation, features: { levelCap: cap }, enemy: [mon('chansey', 50, ['splash'], { hp: 1 })],
    player: [mon('bulbasaur', level, ['tackle'], exp == null ? {} : { exp })],
  }));

  test.each([1, 2, 3])('Gen %i: EXP and levels stop at the cap', (generation) => {
    const h = capped(10, undefined, 14, generation);
    const [after] = h.request.result.party;
    expect(after).toMatchObject({ level: 14, exp: expAt(MS, 14) });
    const [gain] = expEvents(h);
    expect(gain.exp).toBe(expAt(MS, 14));
    const last = h.events('level:up').pop();
    expect(last.expNext).toBe(last.expLevel);
  });

  test('at the cap or above: no EXP and no text, but its EVs, and it keeps its level', () => {
    for (const level of [14, 20]) {
      const h = capped(level, undefined, 14);
      expect(expEvents(h)).toHaveLength(0);
      expect(h.messages().some(m => m.includes('EXP. Points'))).toBe(false);
      const [after] = h.request.result.party;
      expect(after).toMatchObject({ level, exp: expAt(MS, level) });
      expect(Object.values(after.evs).some(v => v > 0)).toBe(true);
    }
  });
});

describe('battleLevel: fighting at another level', () => {
  const { stats: at50 } = battle({ player: [mon('bulbasaur', 50, ['tackle'])] }).battle.field.player.party[0];

  test('stats and max HP go by it, HP keeps its share, and comes back as it was when nothing touched it', () => {
    const { hp: own } = battle({ player: [mon('bulbasaur', 14, ['tackle'])] }).battle.field.player.party[0].stats;
    const hurt = Math.floor(own / 3);
    const h = ko(battle({ player: [mon('bulbasaur', 14, ['tackle'], { battleLevel: 50, hp: hurt })] }));
    const b = h.battle.field.player.party[0];
    expect(b.level).toBe(50);
    expect(b.stats).toEqual(at50);
    expect(b.hp).toBe(Math.round(hurt * at50.hp / own));
    const [after] = h.request.result.party;
    expect(after).toMatchObject({ level: 14, hp: hurt });
    expect(after).not.toHaveProperty('battleLevel');
  });

  test('EXP, moves and evolutions go by its own level: at 15 it learns its moves, still fighting at 50', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 14, ['tackle'], { battleLevel: 50, exp: expAt(MS, 15) - 1 })] }));
    expect(h.messages()).toContain('BULBASAUR grew to LV. 15!');
    expect(h.events('level:up')).toEqual([expect.objectContaining({ oldLevel: 14, level: 15, battleLevel: 50, maxHp: at50.hp })]);
    expect(h.events('move:learned')).toHaveLength(2);
    const { party, pendingEvolutions } = h.request.result;
    expect(party[0].level).toBe(15);
    expect(party[0].exp).toBeGreaterThanOrEqual(expAt(MS, 15));
    expect(pendingEvolutions).toEqual([]); // 16, whatever it fought at
  });

  test('one brought down to a level still earns EXP at its own, and a fainted one stays down', () => {
    const h = ko(battle({ player: [mon('bulbasaur', 60, ['tackle'], { battleLevel: 5 }), mon('rattata', 9, ['tackle'], { battleLevel: 5, hp: 0 })] }));
    const [lead, down] = h.request.result.party;
    expect(lead).toMatchObject({ level: 60, exp: expAt(MS, 60) + 40 });
    expect(down).toMatchObject({ level: 9, hp: 0 });
  });
});
