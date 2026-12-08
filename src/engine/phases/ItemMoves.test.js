import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Moves that move held items: Thief / Covet, Knock Off, Trick, Recycle (pokeemerald
 * MOVE_EFFECT_STEAL_ITEM, MOVE_EFFECT_KNOCK_OFF, Cmd_tryswapitems, Cmd_tryrecycleitem;
 * pokecrystal BattleCommand_Thief). Gen 3 unless noted; the player's Mew (level 60) is faster
 * than the wild Kangaskhan (level 50).
 */
const duel = (moves, foe = {}, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: 'wild',
  player: [mon(o.species ?? 'mew', 60, moves, o.spec ?? {}), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {})],
  seed: 1,
}).start();

const texts = h => h.messages();
/** Fight with move `i`: hits, no crit, max roll. */
const hit = (h, i = 0) => h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(i);
const LEFTOVERS = { spec: { item: 'leftovers' } };

describe('Thief / Covet', () => {
  test('takes the foe\'s item; the party Pokémon keeps it after the battle', () => {
    const h = duel(['thief'], LEFTOVERS);
    hit(h);
    expect(texts(h)).toContain("MEW stole Wild KANGASKHAN's LEFTOVERS!");
    expect(h.events('item:change')).toEqual([
      expect.objectContaining({ battlerIndex: 1, item: null, permanent: true }),
      expect.objectContaining({ battlerIndex: 0, item: 'leftovers', permanent: true }),
    ]);
    expect(h.battle.field.player.party[0].toSpec().item).toBe('leftovers');
  });

  test('does nothing when the user already holds an item', () => {
    const h = duel(['thief'], LEFTOVERS, { spec: { item: 'charcoal' } });
    hit(h);
    expect(h.events('item:change')).toEqual([]);
    expect(h.player().item).toBe('charcoal');
  });

  test("a Substitute keeps the foe's item", () => {
    const h = duel(['thief', 'splash'], { moves: ['substitute'], level: 70, spec: { item: 'leftovers' } });
    h.fight(1);
    hit(h);
    expect(h.enemy().item).toBe('leftovers');
  });

  test('Sticky Hold keeps the item, with its message', () => {
    const h = duel(['thief'], { spec: { item: 'leftovers', ability: 'STICKY_HOLD' } });
    hit(h);
    expect(texts(h)).toContain("Wild KANGASKHAN's STICKY HOLD made THIEF ineffective!");
    expect(h.enemy().item).toBe('leftovers');
  });

  test('Gen 3: a wild Pokémon never steals', () => {
    const h = duel(['splash'], { moves: ['thief'] }, { spec: { item: 'leftovers' } });
    hit(h);
    expect(h.player().item).toBe('leftovers');
  });

  test('Gen 2: the foe steals, with the Gen 2 text', () => {
    const h = duel(['splash'], { moves: ['thief'] }, { generation: 2, spec: { item: 'leftovers' } });
    h.forceHit(2).forceNoCrit(2).forceRoll(255).fight(0);
    expect(texts(h)).toContain('Wild KANGASKHAN stole LEFTOVERS from its foe!');
    expect(h.player().item).toBe(null);
    expect(h.battle.field.player.party[0].toSpec().item).toBe(null);
  });
});

describe('Knock Off', () => {
  test('the item is gone for the battle, back afterwards', () => {
    const h = duel(['splash'], { moves: ['knock off'] }, { spec: { item: 'leftovers' } });
    hit(h);
    expect(texts(h)).toContain("Wild KANGASKHAN knocked off MEW's LEFTOVERS!");
    expect(h.player().item).toBe(null);
    expect(h.events('item:change')).toEqual([expect.objectContaining({ battlerIndex: 0, item: null, reason: 'knockOff', permanent: false })]);
    expect(h.battle.field.player.party[0].toSpec().item).toBe('leftovers');
  });

  test('stays gone after switching out and back in', () => {
    const h = duel(['splash'], { moves: ['knock off'] }, { spec: { item: 'leftovers' }, bench: [mon('pikachu', 50, ['splash'])] });
    hit(h);
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).switchTo(1);
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).switchTo(0);
    expect(h.player().item).toBe(null);
  });

  test('a knocked-off Pokémon cannot steal or Trick', () => {
    const h = duel(['thief', 'trick'], { moves: ['knock off'], level: 70, spec: { item: 'charcoal' } }, { spec: { item: 'leftovers' } });
    hit(h);
    expect(h.player().item).toBe(null);
    h.forceHit(4).forceNoCrit(2).forceRoll(0, 0);
    h.fight(1);
    expect(texts(h)).toContain('But it failed!');
    hit(h);
    expect(h.enemy().item).toBe('charcoal');
  });
});

describe('Trick', () => {
  test('swaps the items for good', () => {
    const h = duel(['trick'], LEFTOVERS, { spec: { item: 'charcoal' } });
    h.forceHit().fight(0);
    expect(texts(h)).toEqual(expect.arrayContaining([
      'MEW switched items with its opponent!', 'MEW obtained LEFTOVERS.', 'Wild KANGASKHAN obtained CHARCOAL.',
    ]));
    expect(h.battle.field.player.party[0].toSpec().item).toBe('leftovers');
  });

  test('fails when neither holds an item', () => {
    const h = duel(['trick']);
    h.forceHit().fight(0);
    expect(texts(h)).toContain('But it failed!');
  });

  test('fails against a Substitute', () => {
    const h = duel(['trick', 'splash'], { moves: ['substitute'], level: 70, spec: { item: 'leftovers' } }, { spec: { item: 'charcoal' } });
    h.fight(1).fight(0);
    expect(h.player().item).toBe('charcoal');
    expect(h.events('move:fail').filter(e => e.battlerIndex === 0).at(-1)).toEqual(expect.objectContaining({ reason: 'substitute' }));
  });

  test('Sticky Hold: its message, no "But it failed!"', () => {
    const h = duel(['trick'], { spec: { item: 'leftovers', ability: 'STICKY_HOLD' } }, { spec: { item: 'charcoal' } });
    h.forceHit().fight(0);
    expect(texts(h)).toContain("Wild KANGASKHAN's STICKY HOLD made TRICK ineffective!");
    expect(texts(h)).not.toContain('But it failed!');
    expect(h.player().item).toBe('charcoal');
  });
});

describe('Recycle', () => {
  test('gives back the item it used up', () => {
    const h = duel(['recycle']);
    h.player().battleData.usedItem = 'sitrus_berry';
    h.fight(0);
    expect(texts(h)).toContain('MEW found one SITRUS BERRY!');
    expect(h.player().item).toBe('sitrus_berry');
    expect(h.player().battleData.usedItem).toBe(null);
    expect(h.events('item:change')).toEqual([expect.objectContaining({ battlerIndex: 0, item: 'sitrus_berry', reason: 'recycle' })]);
  });

  test('fails with nothing to recycle', () => {
    const h = duel(['recycle']);
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
  });
});
