import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Engine glue for held items: each hook runs at its decomp point in the battle flow (data's
 * HeldItemAttrs decide the effect; data/src/items/held/heldItems.test.js tests those).
 * The player's level-60 Mew is faster than the level-50 wild Kangaskhan.
 */
const duel = (moves, item, foe = {}, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: 'wild',
  player: [mon('mew', 60, moves, { item, ...(o.spec ?? {}) })],
  enemy: [mon('kangaskhan', 50, foe.moves ?? ['splash'], { item: foe.item, ability: foe.ability, ...(foe.spec ?? {}) })],
  seed: 1,
}).start();

const hit = (h, i = 0) => h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(i);
const has = (h, fragment) => h.messages().some(m => m.includes(fragment));
const heals = (h, battlerIndex) => h.events('heal').filter(e => e.battlerIndex === battlerIndex).map(e => e.amount);

describe('end-of-turn items', () => {
  test('Leftovers heals 1/16 of max HP each turn and stays', () => {
    const h = duel(['splash'], 'leftovers', {}, { spec: { hp: 100 } });
    h.fight(0);
    const max = h.player().maxHp;
    expect(h.player().hp).toBe(100 + Math.floor(max / 16));
    expect(h.messages()).toContain("MEW's LEFTOVERS restored its HP a little!");
    expect(h.player().item).toBe('leftovers');
  });

  test('Leftovers does nothing at full HP', () => {
    const h = duel(['splash'], 'leftovers');
    h.fight(0);
    expect(has(h, 'LEFTOVERS')).toBe(false);
  });

  test('Sitrus Berry heals 30 at half HP and is used up', () => {
    const h = duel(['splash'], 'sitrus_berry', {}, { spec: { hp: 50 } });
    h.fight(0);
    expect(h.player().hp).toBe(80);
    expect(h.messages()).toContain("MEW's SITRUS BERRY restored health!");
    expect(h.player().item).toBeNull();
    expect(h.events('item:consume')).toEqual([expect.objectContaining({ battlerIndex: 0, item: 'sitrus_berry' })]);
  });

  test('Gen 3 HP berries wait for the end of the turn', () => {
    const h = duel(['splash'], null, { item: 'oran_berry', moves: ['splash'], spec: { hp: 20 } });
    hit(h);
    const texts = h.messages();
    expect(texts.indexOf("Wild KANGASKHAN's ORAN BERRY restored health!")).toBeGreaterThan(texts.indexOf('Wild KANGASKHAN used SPLASH!'));
    expect(h.enemy().hp).toBe(30);
  });

  test('Leppa Berry restores PP to a move that ran out', () => {
    const h = duel([{ id: 'splash', pp: 0 }, 'growl'], 'leppa_berry');
    h.fight(1);
    expect(h.player().moves[0].pp).toBe(10);
    expect(h.messages()).toContain("MEW's LEPPA BERRY restored SPLASH's PP!");
    expect(h.player().item).toBeNull();
  });
});

describe('status berries', () => {
  test('Lum Berry cures paralysis once a move has been used', () => {
    const h = duel(['splash'], 'lum_berry', {}, { spec: { status: 'PARALYZED' } });
    h.forceParalysis(false).fight(0);
    expect(h.player().status).toBeFalsy();
    expect(has(h, "MEW's LUM BERRY cured its paralysis problem!")).toBe(true);
  });

  test('Cheri Berry cures paralysis inflicted by a move', () => {
    const h = duel(['thunder wave'], null, { item: 'cheri_berry' });
    h.forceHit().fight(0);
    expect(h.enemy().status).toBeFalsy();
    expect(h.messages()).toContain("Wild KANGASKHAN's CHERI BERRY cured paralysis!");
    expect(h.enemy().item).toBeNull();
  });
});

describe('battle items', () => {
  test('Focus Band keeps a target at 1 HP when its roll succeeds', () => {
    const h = duel(['tackle'], null, { item: 'focus_band', spec: { hp: 1 } });
    h.force('focusBand', 0);
    hit(h);
    expect(h.enemy().hp).toBe(1);
    expect(h.messages()).toContain('Wild KANGASKHAN hung on using its FOCUS BAND!');
    expect(h.enemy().item).toBe('focus_band');
  });

  test('Focus Band fails its roll and the target faints', () => {
    const h = duel(['tackle'], null, { item: 'focus_band', spec: { hp: 1 } });
    h.force('focusBand', 99);
    hit(h);
    expect(h.request.kind).toBe('end');
    expect(has(h, 'hung on')).toBe(false);
  });

  test('King\'s Rock flinches the slower target', () => {
    const h = duel(['tackle'], 'kings_rock');
    h.force('kingsRock', 0);
    hit(h);
    expect(has(h, 'Wild KANGASKHAN used SPLASH!')).toBe(false);
    expect(has(h, 'flinched')).toBe(true);
  });

  test('Shell Bell heals 1/8 of the damage dealt', () => {
    const h = duel(['seismic toss'], 'shell_bell', {}, { spec: { hp: 100 } });
    hit(h);
    expect(heals(h, 0)).toEqual([Math.floor(60 / 8)]);
  });

  test('Choice Band locks the holder into the first move it used', () => {
    const h = duel(['tackle', 'growl'], 'choice_band');
    hit(h);
    const moves = h.request.slots[0].moves;
    expect(moves[0].disabled).toBeFalsy();
    expect(moves[1]).toEqual(expect.objectContaining({ disabled: true, reason: 'choice' }));
  });

  test('White Herb undoes Intimidate at battle start', () => {
    const h = duel(['splash'], 'white_herb', { ability: 'INTIMIDATE' });
    expect(h.player().stages.attack).toBe(0);
    expect(h.messages()).toContain("MEW's WHITE HERB restored its status!");
    expect(h.player().item).toBeNull();
  });

  test('Amulet Coin doubles the prize money', () => {
    const h = duel(['splash'], 'amulet_coin');
    expect(h.battle.prizeMultiplier).toBe(2);
    expect(h.events('item:double-prize')).toHaveLength(1);
  });

  test('a foe\'s Amulet Coin does nothing', () => {
    const h = duel(['splash'], null, { item: 'amulet_coin' });
    expect(h.battle.prizeMultiplier).toBe(1);
  });
});

describe('generations', () => {
  test('Gen 2 Berry heals 10 below half HP', () => {
    const h = duel(['splash'], 'berry', {}, { generation: 2, spec: { hp: 50 } });
    h.fight(0);
    expect(h.player().hp).toBe(60);
    expect(h.messages()).toContain('MEW recovered using a BERRY!');
  });

  test('Gen 2 Leftovers text', () => {
    const h = duel(['splash'], 'leftovers', {}, { generation: 2, spec: { hp: 100 } });
    h.fight(0);
    expect(h.messages()).toContain('MEW recovered with LEFTOVERS.');
  });

  test('Gen 2 Berserk Gene raises Attack and confuses before the first turn', () => {
    const h = duel(['splash'], 'berserk_gene', {}, { generation: 2 });
    h.forceConfusion(false).fight(0);
    expect(h.messages()).toContain("MEW's BERSERK GENE activated!");
    expect(h.player().stages.attack).toBe(2);
    expect(h.player().item).toBeNull();
  });

  test('Gen 1 has no held items', () => {
    const h = duel(['splash'], 'leftovers', {}, { generation: 1, spec: { hp: 100 } });
    h.fight(0);
    expect(h.player().hp).toBe(100);
  });
});
