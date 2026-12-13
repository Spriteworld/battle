import BattleError from '../core/BattleError.js';
import Battle from '../Battle.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * M6e: prize money, Pay Day, badge boosts and Pickup. data's badge and Pickup tables are tested in data
 * (mechanics/badges.test.js, pickup.test.js); these check the engine flow.
 */
const battle = (o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: o.type ?? 'trainer',
  player: o.player ?? [mon('machamp', 50, ['karate_chop', 'splash'], o.lead)],
  enemy: o.enemy ?? [mon('rattata', 5, ['splash'], { hp: 1 })],
  playerSide: o.playerSide ?? {},
  enemySide: o.type === 'wild' ? {} : { name: 'JOEY', prizeMoney: 120, ...o.enemySide },
  features: o.features,
  seed: 1,
}).start();

const ko = h => h.forceHit().forceNoCrit().fight(0);
const texts = h => h.messages();

describe('BattleEndPhase: prize money', () => {
  test('a won trainer battle pays enemy.prizeMoney after the defeat text', () => {
    const h = ko(battle());
    const msgs = texts(h);
    expect(msgs.indexOf('PLAYER got ¥120 for winning!')).toBeGreaterThan(msgs.indexOf('Player defeated JOEY!'));
    expect(h.events('money:gain')).toEqual([expect.objectContaining({ source: 'prize', amount: 120 })]);
    expect(h.request.result).toMatchObject({ outcome: 'win', money: 120, prizeMoney: 120, payDayMoney: 0, prizeMultiplier: 1 });
  });

  test('an Amulet Coin doubles it', () => {
    const h = ko(battle({ lead: { item: 'amulet_coin' } }));
    expect(texts(h)).toContain('PLAYER got ¥240 for winning!');
    expect(h.request.result).toMatchObject({ money: 240, prizeMoney: 240, prizeMultiplier: 2 });
  });

  test('no prize money set: no text', () => {
    const h = ko(battle({ enemySide: { prizeMoney: undefined } }));
    expect(texts(h).some(t => t.includes('for winning'))).toBe(false);
    expect(h.request.result.money).toBe(0);
  });

  test('losing pays nothing (the game charges the blackout money)', () => {
    const h = battle({ player: [mon('rattata', 2, ['splash'], { hp: 1 })], enemy: [mon('machamp', 50, ['karate_chop'])] });
    h.forceHit().forceNoCrit().fight(0);
    expect(h.request.result).toMatchObject({ outcome: 'lose', money: 0, prizeMoney: 0 });
    expect(h.events('money:gain')).toEqual([]);
  });

  test('prizeMoney is checked', () => {
    const cfg = (enemy, type = 'trainer') => ({ type, player: { party: [mon('machamp', 50, ['splash'])] }, enemy: { party: [mon('rattata', 5, ['splash'])], ...enemy } });
    expect(() => new Battle(cfg({ prizeMoney: -1 }))).toThrow(BattleError);
    expect(() => new Battle(cfg({ prizeMoney: 1.5 }))).toThrow(BattleError);
    expect(() => new Battle(cfg({ prizeMoney: 100 }, 'wild'))).toThrow('enemy.prizeMoney is for trainer battles');
  });
});

describe('BattleEndPhase: Pay Day', () => {
  const payDay = o => battle({
    type: 'wild', ...o,
    player: [mon('meowth', 30, ['pay_day'], { ability: 'LIMBER', ...o?.lead })],
    enemy: [mon('rattata', 2, ['splash'], { hp: 1 })],
  });

  test('the coins are picked up after a win: "picked up ¥N!"', () => {
    const h = ko(payDay());
    // Gen 3 Pay Day scatters level × 5 = 150 (pokeemerald).
    expect(texts(h)).toContain('PLAYER picked up ¥150!');
    expect(h.events('money:gain')).toEqual([expect.objectContaining({ source: 'payDay', amount: 150 })]);
    expect(h.request.result).toMatchObject({ money: 150, payDayMoney: 150, prizeMoney: 0 });
  });

  test('an Amulet Coin doubles the Pay Day money too (pokeemerald Cmd_givepaydaymoney)', () => {
    const h = ko(payDay({ lead: { item: 'amulet_coin' } }));
    expect(texts(h)).toContain('PLAYER picked up ¥300!');
    expect(h.request.result.money).toBe(300);
  });

  test('prize first, then Pay Day', () => {
    const h = ko(battle({ player: [mon('meowth', 30, ['pay_day'], { ability: 'LIMBER' })] }));
    const msgs = texts(h);
    expect(msgs.indexOf('PLAYER picked up ¥150!')).toBeGreaterThan(msgs.indexOf('PLAYER got ¥120 for winning!'));
    expect(h.request.result).toMatchObject({ money: 270, prizeMoney: 120, payDayMoney: 150 });
  });
});

describe('badge boosts', () => {
  const hit = (badges, o = {}) => {
    const h = battle({ type: 'wild', playerSide: { badges }, enemy: [mon('snorlax', 50, ['splash'])], ...o });
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    const foe = h.enemy();
    return foe.maxHp - foe.hp;
  };

  test('Gen 3: badge 1 boosts the player\'s Attack ×1.1', () => {
    expect(hit([1])).toBeGreaterThan(hit([]));
    expect(hit([2, 4, 6, 8])).toBe(hit([]));
  });

  test('the badgeBoosts feature switches them off', () => {
    expect(hit([1], { features: { badgeBoosts: 'none' } })).toBe(hit([]));
  });

  test('only the player\'s side', () => {
    const h = battle({ type: 'wild', playerSide: { badges: [1, 3, 5, 7] } });
    expect(h.player().badgeBoost).toEqual({ attack: 1, defense: 1, speed: 1, spAttack: 1, spDefense: 1 });
    expect(h.enemy().badgeBoost).toBeNull();
  });

  test('Speed: Gen 3 badge 3', () => {
    const h = battle({ type: 'wild', playerSide: { badges: [3] } });
    const plain = battle({ type: 'wild' });
    expect(h.player().effectiveSpeed()).toBe(Math.floor(plain.player().effectiveSpeed() * 110 / 100));
  });

  test('player.badges is checked', () => {
    const cfg = badges => ({ player: { party: [mon('machamp', 50, ['splash'])], badges }, enemy: { party: [mon('rattata', 5, ['splash'])] } });
    expect(() => new Battle(cfg([0]))).toThrow('player.badges must be a list of badge numbers 1–8');
    expect(() => new Battle(cfg([9]))).toThrow(BattleError);
    expect(() => new Battle(cfg('1'))).toThrow(BattleError);
    expect(new Battle(cfg([1, 1, 3])).config.player.badges).toEqual([1, 3]);
  });
});

describe('Gen 1 badge stacking bug (faithfulBugsGen1)', () => {
  const ALL = [1, 3, 5, 7];
  const gen1 = (playerMoves, enemyMoves, features) => new BattleHarness({
    generation: 1, playerSide: { badges: ALL }, features, seed: 1,
    player: [mon('pikachu', 30, playerMoves)],
    enemy: [mon('rattata', 30, enemyMoves)],
  }).start();

  test('the player\'s own stat-up move boosts every other badge stat again', () => {
    const h = gen1(['swords_dance'], ['splash']).forceHit().fight(0);
    expect(h.player().badgeBoost).toEqual({ attack: 1, defense: 2, speed: 2, spAttack: 2, spDefense: 2 });
  });

  test('a foe\'s stat-down move does too', () => {
    const h = gen1(['splash'], ['growl']).forceHit().fight(0);
    expect(h.player().badgeBoost).toEqual({ attack: 1, defense: 2, speed: 2, spAttack: 2, spDefense: 2 });
  });

  test('the player lowering the foe\'s stat doesn\'t', () => {
    const h = gen1(['growl'], ['splash']).forceHit().fight(0);
    expect(h.player().badgeBoost).toEqual({ attack: 1, defense: 1, speed: 1, spAttack: 1, spDefense: 1 });
  });

  test('a stacked boost makes the stat bigger', () => {
    const h = gen1(['swords_dance'], ['splash']);
    const before = h.player().effectiveSpeed();
    h.forceHit().fight(0);
    expect(h.player().effectiveSpeed()).toBe(before + (before >> 3));
  });

  test('off without faithfulBugsGen1; a level-up resets it', () => {
    const off = gen1(['swords_dance'], ['splash'], { faithfulBugsGen1: false }).forceHit().fight(0);
    expect(off.player().badgeBoost).toEqual({ attack: 1, defense: 1, speed: 1, spAttack: 1, spDefense: 1 });
    const h = gen1(['swords_dance'], ['splash']).forceHit().fight(0);
    const b = h.player();
    b.setLevel(b.level + 1);
    expect(b.badgeBoost).toEqual({ attack: 1, defense: 1, speed: 1, spAttack: 1, spDefense: 1 });
  });
});

describe('Pickup', () => {
  const party = item => [mon('machamp', 50, ['karate_chop']), mon('zigzagoon', 5, ['tackle'], item ? { item } : {})];

  test('a party Pokémon with Pickup and no item may find one after a win', () => {
    const h = battle({ type: 'wild', player: party() }).force('pickup', 0, 30);
    ko(h);
    expect(h.events('item:pickup')).toEqual([expect.objectContaining({ side: 0, partyIndex: 1, item: 'antidote' })]);
    expect(h.request.result.party[1].item).toBe('antidote');
    expect(h.request.result.party[0].item).toBeUndefined();
  });

  test('9 times in 10 it finds nothing', () => {
    const h = battle({ type: 'wild', player: party() }).force('pickup', 3);
    ko(h);
    expect(h.events('item:pickup')).toEqual([]);
  });

  test('not when it holds an item, and not on a loss', () => {
    const held = battle({ type: 'wild', player: party('oran_berry') }).force('pickup', 0, 30);
    ko(held);
    expect(held.request.result.party[1].item).toBe('oran_berry');
    const lost = battle({ player: [mon('zigzagoon', 2, ['splash'], { hp: 1 })], enemy: [mon('machamp', 50, ['karate_chop'])] }).force('pickup', 0, 30);
    lost.forceHit().forceNoCrit().fight(0);
    expect(lost.events('item:pickup')).toEqual([]);
  });

  test('the pickupTable feature picks FRLG\'s table', () => {
    const h = battle({ type: 'wild', player: party(), features: { pickupTable: 'frlg' } }).force('pickup', 0, 0);
    ko(h);
    expect(h.request.result.party[1].item).toBe('oran_berry');
  });
});

describe('BattleEndPhase: the trainer comes back and speaks', () => {
  test('a win: trainer:return, "Player defeated X!", then the defeat line (pages)', () => {
    const h = ko(battle({ enemySide: { text: { defeat: ['Aww!', 'You win.'] } } }));
    const msgs = texts(h);
    const at = msgs.indexOf('Player defeated JOEY!');
    expect(msgs.slice(at, at + 3)).toEqual(['Player defeated JOEY!', 'Aww!', 'You win.']);
    const returned = h.last.findIndex(e => e.type === 'trainer:return');
    const defeated = h.last.findIndex(e => e.type === 'message' && e.text === 'Player defeated JOEY!');
    expect(returned).toBeGreaterThan(-1);
    expect(returned).toBeLessThan(defeated);
    expect(h.events('trainer:return')).toEqual([expect.objectContaining({ side: 1 })]);
  });

  test('a loss: the victory line before the white-out', () => {
    const h = battle({
      player: [mon('rattata', 2, ['splash'], { hp: 1 })], enemy: [mon('machamp', 50, ['karate_chop'])],
      enemySide: { text: { victory: 'Too easy!' } },
    });
    h.forceHit().forceNoCrit().fight(0);
    const msgs = texts(h);
    expect(msgs.indexOf('Too easy!')).toBe(msgs.findIndex(t => t.includes('whited out')) - 1);
  });

  test('options.whiteOut false: the victory line, no white-out (the early rival battle)', () => {
    const h = new BattleHarness({
      generation: 3, type: 'trainer', seed: 1, options: { whiteOut: false },
      player: [mon('rattata', 2, ['splash'], { hp: 1 })], enemy: [mon('machamp', 50, ['karate_chop'])],
      enemySide: { name: 'GARY', text: { victory: 'Am I great or what?' } },
    }).start();
    h.forceHit().forceNoCrit().fight(0);
    const msgs = texts(h);
    expect(msgs).toContain('Am I great or what?');
    expect(msgs.some(t => t.includes('whited out'))).toBe(false);
    expect(h.request.result).toMatchObject({ outcome: 'lose' });
  });

  test('a wild battle has no trainer to come back', () => {
    const h = ko(battle({ type: 'wild' }));
    expect(h.events('trainer:return')).toEqual([]);
  });

  test('enemy.text is checked', () => {
    expect(() => battle({ enemySide: { text: 'hi' } })).toThrow('enemy.text must be an object');
    expect(() => battle({ enemySide: { text: { intro: 'hi' } } })).toThrow('enemy.text.intro: unknown');
    expect(() => battle({ enemySide: { text: { defeat: 3 } } })).toThrow('enemy.text.defeat must be a string or strings');
  });
});

describe('BattleEndPhase: Pokérus after the battle (pokeemerald RandomlyGivePartyPokerus, PartySpreadPokerus)', () => {
  const party = () => [mon('machamp', 50, ['karate_chop', 'splash']), mon('pidgey', 5, ['tackle']), mon('rattata', 5, ['tackle'])];
  // Infect roll 0x4000, slot 0, strain byte 0x01 (strain 1, 2 days), then the spread roll 0 (1 in 3 hits).
  const infect = h => h.force('pokerus', 0x4000, 0, 0x01, 0);

  test('a lucky roll infects a party member, who passes it on; result.party carries it', () => {
    const h = battle({ player: party() });
    infect(h);
    ko(h);
    expect(h.events('pokemon:pokerus')).toEqual([
      expect.objectContaining({ side: 0, partyIndex: 0, pokerus: { strain: 1, days: 2 } }),
      expect.objectContaining({ side: 0, partyIndex: 1, pokerus: { strain: 1, days: 2 } }),
    ]);
    expect(h.request.result.party.map(p => p.pokerus ?? null)).toEqual([{ strain: 1, days: 2 }, { strain: 1, days: 2 }, null]);
  });

  test('the usual roll infects nobody', () => {
    const h = battle({ player: party() });
    h.force('pokerus', 0x1234, 1);
    ko(h);
    expect(h.events('pokemon:pokerus')).toEqual([]);
  });

  test('also after a loss; not in Gen 1, nor with options.pokerus false', () => {
    const lose = o => {
      const h = battle({ player: [mon('rattata', 2, ['splash'], { hp: 1 }), mon('pidgey', 5, ['tackle'], { hp: 0 })], enemy: [mon('machamp', 50, ['karate_chop'])], ...o });
      infect(h);
      return h.forceHit().forceNoCrit().fight(0);
    };
    expect(lose().events('pokemon:pokerus').length).toBeGreaterThan(0);
    expect(lose({ generation: 1 }).events('pokemon:pokerus')).toEqual([]);
    const off = new BattleHarness({
      type: 'trainer', seed: 1, options: { pokerus: false },
      player: [mon('machamp', 50, ['karate_chop'])], enemy: [mon('rattata', 5, ['splash'], { hp: 1 })],
      enemySide: { name: 'JOEY' },
    }).start();
    infect(off);
    ko(off);
    expect(off.events('pokemon:pokerus')).toEqual([]);
  });

  test('one that had it already is not infected again; a stored { strain, days } doubles EVs', () => {
    const h = battle({ player: [mon('machamp', 50, ['karate_chop'], { pokerus: { strain: 3, days: 0 } })] });
    infect(h);
    ko(h);
    expect(h.events('pokemon:pokerus')).toEqual([]);
    expect(h.request.result.party[0].evs.speed).toBe(2); // Rattata yields 1 Speed EV, doubled
  });
});
