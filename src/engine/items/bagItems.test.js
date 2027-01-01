import Battle from '../Battle.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Bag items (`{type:'item'}` commands). Effects come from data's items/battle/battleEffects.js;
 * these tests check the engine applies them, consumes the bag and prints each generation's text.
 * The player's level-60 Mew is faster than the level-50 wild Kangaskhan.
 */
const duel = (bag, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: o.type ?? 'wild',
  player: o.player ?? [mon('mew', 60, o.moves ?? ['splash', 'growl'], o.spec ?? {})],
  enemy: [mon('kangaskhan', 50, o.foeMoves ?? ['splash'])],
  playerSide: { name: 'RED', bag },
  seed: 1,
}).start();

const has = (h, text) => h.messages().includes(text);

describe('medicine', () => {
  test('Potion heals 20 HP before the foe moves and is taken from the bag', () => {
    const h = duel({ potion: 2 }, { spec: { hp: 50 } });
    h.useItem('potion');
    expect(h.player().hp).toBe(70);
    const texts = h.messages();
    expect(texts.indexOf("MEW's HP was restored by 20 point(s).")).toBeLessThan(texts.indexOf('Wild KANGASKHAN used SPLASH!'));
    expect(h.events('item:use')).toEqual([expect.objectContaining({ item: 'potion', partyIndex: 0 })]);
    expect(h.battle.bagCount('potion')).toBe(1);
    expect(h.request.bag).toEqual([{ item: 'potion', count: 1, use: 'medicine' }]);
  });

  test('serialize keeps the bag as it was at the start, so a replay can use the item again', () => {
    const h = duel({ potion: 1 }, { spec: { hp: 50 } });
    h.useItem('potion');
    const { config, commandLog } = h.battle.serialize();
    expect(config.player.bag).toEqual({ potion: 1 });
    expect(Battle.replay(config, commandLog).log.all).toEqual(h.battle.log.all);
  });

  test('a Potion at full HP is refused and nothing is used', () => {
    const h = duel({ potion: 1 });
    expect(() => h.useItem('potion')).toThrow("It won't have any effect.");
    expect(h.battle.bagCount('potion')).toBe(1);
    expect(h.request.kind).toBe('commands');
  });

  test('items the player does not have are refused', () => {
    const h = duel({}, { spec: { hp: 50 } });
    expect(() => h.useItem('potion')).toThrow('No potion left');
  });

  test('Antidote cures a benched Pokémon\'s poison', () => {
    const h = duel({ antidote: 1 }, {
      player: [mon('mew', 60, ['splash']), mon('pikachu', 20, ['splash'], { status: 'TOXIC' })],
    });
    h.useItem('antidote', { target: 1 });
    expect(h.battle.field.player.party[1].status).toBeNull();
    expect(has(h, 'PIKACHU was cured of its poisoning.')).toBe(true);
    expect(h.events('status:cure')).toEqual([expect.objectContaining({ partyIndex: 1, side: 0, status: 'TOXIC' })]);
  });

  test('Revive brings back a fainted party member at half HP', () => {
    const h = duel({ revive: 1 }, {
      player: [mon('mew', 60, ['splash']), mon('pikachu', 20, ['splash'], { hp: 0 })],
    });
    const pika = h.battle.field.player.party[1];
    h.useItem('revive', { target: 1 });
    expect(pika.hp).toBe(Math.floor(pika.maxHp / 2));
    expect(h.events('heal')).toEqual([expect.objectContaining({ partyIndex: 1, cause: 'revive' })]);
    expect(() => duel({ revive: 1 }).useItem('revive')).toThrow("It won't have any effect.");
  });

  test('Full Heal ends confusion as well as a status', () => {
    const h = duel({ full_heal: 1 }, { spec: { status: 'PARALYZED' } });
    h.battle.ctx.addTag(h.battle.ctx.view(h.player()), 'CONFUSED', { turns: 3 }, { silent: true });
    h.forceParalysis(false).useItem('full_heal');
    expect(h.player().status).toBeNull();
    expect(h.player().hasTag('CONFUSED')).toBe(false);
    expect(has(h, 'MEW became healthy.')).toBe(true);
  });

  test('Full Restore at full HP still cures a status', () => {
    const h = duel({ full_restore: 1 }, { spec: { status: 'BURNED' } });
    h.useItem('full_restore');
    expect(h.player().status).toBeNull();
  });

  test("the item is taken out of the player's own bag when used, with no delta in the result", () => {
    const bag = { potion: 3 };
    const h = duel(bag, { spec: { hp: 50 } });
    h.useItem('potion');
    expect(bag).toEqual({ potion: 2 });
    h.run();
    expect(h.request.kind).toBe('end');
    expect(h.request.result).not.toHaveProperty('bagDelta');
  });

  test('player.bag can be an adapter over the game bag', () => {
    const store = new Map([['potion', 1], ['x_attack', 0]]);
    const bag = { list: () => store.entries(), remove: id => store.set(id, store.get(id) - 1) };
    const h = duel(bag, { spec: { hp: 50 } });
    expect(h.request.bag).toEqual([{ item: 'potion', count: 1, use: 'medicine' }]);
    h.useItem('potion');
    expect(store.get('potion')).toBe(0);
    expect(h.request.bag).toEqual([]);
  });
});

describe('PP items', () => {
  test('Ether restores 10 PP to the chosen move', () => {
    const h = duel({ ether: 1 }, { moves: ['splash', { id: 'growl', pp: 0 }] });
    h.useItem('ether', { moveIndex: 1 });
    expect(h.player().moves[1].pp).toBe(10);
    expect(has(h, 'PP was restored.')).toBe(true);
  });

  test('Ether needs a move that is missing PP', () => {
    const h = duel({ ether: 1 }, { moves: ['splash', { id: 'growl', pp: 0 }] });
    expect(() => h.useItem('ether', { moveIndex: 0 })).toThrow("It won't have any effect.");
    expect(() => h.useItem('ether')).toThrow('needs a moveIndex');
  });

  test('Max Elixir fills every move', () => {
    const h = duel({ max_elixir: 1 }, { moves: [{ id: 'splash', pp: 1 }, { id: 'growl', pp: 0 }] });
    h.useItem('max_elixir');
    expect(h.player().moves.map(m => m.pp)).toEqual([40, 40]);
  });
});

describe('battle items', () => {
  test('X Attack raises Attack by one stage', () => {
    const h = duel({ x_attack: 1 });
    h.useItem('x_attack');
    expect(h.player().stages.attack).toBe(1);
    expect(has(h, "MEW's ATTACK rose!")).toBe(true);
  });

  test('Gen 3 X Attack at +6 is refused', () => {
    const h = duel({ x_attack: 1 });
    h.player().stages.attack = 6;
    expect(() => h.useItem('x_attack')).toThrow("It won't have any effect.");
  });

  test('Dire Hit gets the Pokémon pumped; a second one is refused', () => {
    const h = duel({ dire_hit: 2 });
    h.useItem('dire_hit');
    expect(h.player().hasTag('FOCUS_ENERGY')).toBe(true);
    expect(has(h, 'MEW is getting pumped!')).toBe(true);
    expect(() => h.useItem('dire_hit')).toThrow("It won't have any effect.");
  });

  test('Guard Spec puts Mist on the player\'s side', () => {
    const h = duel({ guard_spec: 1 });
    h.useItem('guard_spec');
    expect(h.battle.field.player.conditions.MIST).toBeTruthy();
    expect(has(h, 'Ally became shrouded in MIST!')).toBe(true);
  });

  test('Poké Doll ends a wild battle', () => {
    const h = duel({ poke_doll: 1 });
    h.useItem('poke_doll');
    expect(h.events('item:use')).toEqual([expect.objectContaining({ item: 'poke_doll', escape: true })]);
    expect(h.request.kind).toBe('end');
    expect(h.request.result.outcome).toBe('run');
    expect(has(h, 'RED used the POKé DOLL.')).toBe(true);
  });

  test('Poké Doll cannot be used against a Trainer', () => {
    const h = duel({ poke_doll: 1 }, { type: 'trainer' });
    expect(h.request.bag).toEqual([]);
    expect(() => h.useItem('poke_doll')).toThrow("can't be used against a Trainer");
  });
});

describe('generations', () => {
  test('Gen 2: "used the" text, then the stat text', () => {
    const h = duel({ x_speed: 1 }, { generation: 2 });
    h.useItem('x_speed');
    const texts = h.messages();
    const i = texts.indexOf('RED used the X SPEED.');
    expect(texts.slice(i, i + 2)).toEqual(['RED used the X SPEED.', "MEW's SPEED rose!"]);
  });

  test('Gen 2 Potion text', () => {
    const h = duel({ potion: 1 }, { generation: 2, spec: { hp: 50 } });
    h.useItem('potion');
    expect(has(h, 'MEW recovered 20HP!')).toBe(true);
  });

  test('Gen 1 X Attack at +6 is used up and nothing happens', () => {
    const h = duel({ x_attack: 1 }, { generation: 1 });
    h.player().stages.attack = 6;
    h.useItem('x_attack');
    expect(has(h, 'RED used X ATTACK!')).toBe(true);
    expect(has(h, 'Nothing happened!')).toBe(true);
    expect(h.battle.bagCount('x_attack')).toBe(0);
  });

  test('Gen 1 X Accuracy: moves skip the accuracy roll', () => {
    const h = duel({ x_accuracy: 1 }, { generation: 1, moves: ['sing'] });
    h.useItem('x_accuracy');
    expect(h.player().hasTag('X_ACCURACY')).toBe(true);
    h.forceMiss().fight(0);
    expect(h.enemy().status).toBe('SLEEP');
  });

  test('Gen 1 Revive text', () => {
    const h = duel({ revive: 1 }, {
      generation: 1, player: [mon('mew', 60, ['splash']), mon('pikachu', 20, ['splash'], { hp: 0 })],
    });
    h.useItem('revive', { target: 1 });
    expect(has(h, 'PIKACHU is revitalized!')).toBe(true);
  });
});
