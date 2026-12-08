import { STATUS, VOLATILE, SIDE_CONDITION, getBattleItemEffect } from '@spriteworld/pokemon-data';
import Battle from '../Battle.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { chooseCommand } from './EnemyAI.js';
import { aiItemType, normalizeTrainerItems } from './trainerItems.js';

const geodude = (lv = 20) => mon('geodude', lv, ['tackle']);

const battle = (enemy, items, o = {}) => new BattleHarness({
  generation: o.generation ?? 3, type: 'trainer', seed: 1, format: o.format ?? 'single',
  player: o.player ?? [mon('charmander', 20, ['scratch'])],
  enemy,
  enemySide: { name: 'BROCK', ai: o.ai ?? 'trainer', aiFlags: o.aiFlags ?? [], items },
}).start();

/** Leave the enemy's lead with `hp` HP. */
const hurt = (h, hp, b = h.enemy()) => { b.hp = hp; return b; };

describe('aiItemType', () => {
  test('sorts items into pokeemerald\'s AI item types; balls, PP, revive and escape items are none', () => {
    const type = id => aiItemType(getBattleItemEffect(id, 3));
    expect(type('full_restore')).toBe('fullRestore');
    expect(type('hyper_potion')).toBe('healHp');
    expect(type('full_heal')).toBe('cureCondition');
    expect(type('x_attack')).toBe('xStat');
    expect(type('dire_hit')).toBe('xStat');
    expect(type('guard_spec')).toBe('guardSpec');
    for (const id of ['poke_ball', 'ether', 'revive', 'poke_doll', 'red_flute', 'nugget']) {
      expect(() => normalizeTrainerItems([id], 3)).toThrow(/can't use/);
    }
  });
});

describe('enemy.items config', () => {
  const make = (items, type = 'trainer') => () => new Battle({
    generation: 3, type, player: { party: [mon('charmander', 20, ['scratch'])] },
    enemy: { party: [geodude()], items },
  });
  test('at most 4, each one a trainer can use, trainer battles only', () => {
    expect(make(['potion', 'potion', 'potion', 'potion'])).not.toThrow();
    expect(make(['potion', 'potion', 'potion', 'potion', 'potion'])).toThrow(/at most 4/);
    expect(make(['master_ball'])).toThrow(/can't use/);
    expect(make(['no_such_item'])).toThrow(/can't use/);
    expect(make('potion')).toThrow(/list/);
    expect(make(['potion'], 'wild')).toThrow(/trainer battles/);
  });
});

describe('trainer items: HP', () => {
  test('a Potion when more HP is missing than it heals; the item is used once and the player\'s bag is untouched', () => {
    const h = battle([geodude()], ['potion']);
    const b = hurt(h, h.enemy().maxHp - 21);
    expect(chooseCommand(h.battle, b)).toEqual({ type: 'item', slot: 0, item: 'potion', target: 0, trainerItem: true });
    expect(h.battle.field.enemy.aiItems).toEqual([null]);
    expect(chooseCommand(h.battle, b).type).toBe('fight');
  });

  test('not while it would waste some, above 1/4 HP', () => {
    const h = battle([geodude()], ['potion']);
    hurt(h, h.enemy().maxHp - 20);
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
  });

  test('below 1/4 HP even when some is wasted; Max Potion counts as 255', () => {
    const h = battle([geodude()], ['max_potion']);
    hurt(h, h.enemy().maxHp - 30);
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
    hurt(h, Math.floor(h.enemy().maxHp / 4) - 1);
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('item');
  });

  test('the item is used first in the turn, with pokeemerald\'s text', () => {
    const h = battle([geodude()], ['hyper_potion']);
    const b = hurt(h, 5);
    h.fight(0);
    expect(h.events('item:use')).toEqual([expect.objectContaining({ item: 'hyper_potion', side: 1, partyIndex: 0 })]);
    expect(h.messages()).toEqual(expect.arrayContaining([
      'BROCK used HYPER POTION!', "Foe GEODUDE's HYPER POTION restored health!",
    ]));
    expect(h.events('heal')[0]).toMatchObject({ side: 1, amount: b.maxHp - 5, cause: 'item' });
    expect(h.messages().indexOf('BROCK used HYPER POTION!')).toBeLessThan(h.messages().findIndex(m => /used SCRATCH/.test(m)));
  });

  test('Full Restore only below 1/4 HP, and it cures the status too', () => {
    const h = battle([geodude()], ['full_restore']);
    const b = hurt(h, Math.floor(h.enemy().maxHp / 4));
    b.status = STATUS.BURN;
    expect(chooseCommand(h.battle, b).type).toBe('fight');
    hurt(h, 3);
    h.fight(0);
    expect(h.events('status:cure')).toEqual([expect.objectContaining({ side: 1, status: STATUS.BURN })]);
    expect(h.messages()).toContain("Foe GEODUDE's FULL RESTORE restored health!");
  });
});

describe('trainer items: status cures', () => {
  test('a cure for a status it has, with its own line', () => {
    const h = battle([geodude()], ['parlyz_heal']);
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
    h.enemy().status = STATUS.PARALYZE;
    h.fight(0);
    expect(h.messages()).toContain("Foe GEODUDE's PARLYZ HEAL cured paralysis!");
    expect(h.enemy().status).toBeNull();
  });

  test('confusion; with a status as well, pokeemerald prints the sleep line', () => {
    const h = battle([geodude()], ['full_heal']);
    h.enemy().summon.tags[VOLATILE.CONFUSED] = { turns: 3 };
    h.enemy().status = STATUS.POISON;
    h.fight(0);
    expect(h.messages()).toContain("Foe GEODUDE's FULL HEAL woke it from its sleep!");
    expect(h.enemy().hasTag(VOLATILE.CONFUSED)).toBe(false);
  });

  test('a cure for a different status is kept', () => {
    const h = battle([geodude()], ['antidote']);
    h.enemy().status = STATUS.BURN;
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
  });
});

describe('trainer items: battle items', () => {
  test('an X item on its first turn out only', () => {
    const h = battle([geodude()], ['x_attack', 'x_defend']);
    h.fight(0);
    expect(h.messages()).toContain('Using X ATTACK, the ATTACK of Foe GEODUDE rose!');
    expect(h.enemy().stages.attack).toBe(1);
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
  });

  test('Dire Hit gets it pumped', () => {
    const h = battle([geodude()], ['dire_hit']);
    h.fight(0);
    expect(h.messages()).toContain('Foe GEODUDE used DIRE HIT to get pumped!');
    expect(h.enemy().hasTag(VOLATILE.FOCUS_ENERGY)).toBe(true);
  });

  test('Guard Spec on its first turn out, unless Mist is already up', () => {
    const h = battle([geodude()], ['guard_spec']);
    h.battle.field.enemy.conditions[SIDE_CONDITION.MIST] = { turns: 2 };
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
    delete h.battle.field.enemy.conditions[SIDE_CONDITION.MIST];
    h.fight(0);
    expect(h.events('side:add')).toEqual([expect.objectContaining({ side: 1, condition: SIDE_CONDITION.MIST })]);
  });
});

describe('trainer items: which item', () => {
  test('later items wait until the trainer is down to its last Pokémon (itemsNo − i + 1)', () => {
    // 3 Pokémon, 2 items: the second is only looked at with 2 or fewer left.
    const h = battle([geodude(), geodude(), geodude()], ['antidote', 'potion']);
    hurt(h, 3);
    expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
    h.battle.field.enemy.party[2].hp = 0;
    expect(chooseCommand(h.battle, h.enemy())).toMatchObject({ item: 'potion' });
    expect(h.battle.field.enemy.aiItems).toEqual(['antidote', null]);
  });

  test('doubles: two Pokémon never use the same item', () => {
    const h = battle([geodude(), geodude()], ['potion'], { format: 'double', player: [mon('charmander', 20, ['scratch']), mon('charmander', 20, ['scratch'])] });
    const [a, b] = h.enemies();
    hurt(h, 3, a);
    hurt(h, 3, b);
    expect(chooseCommand(h.battle, a).type).toBe('item');
    expect(chooseCommand(h.battle, b).type).toBe('fight');
  });

  test('without the items flag (removed, random) it never uses one; a boss\'s extra actions don\'t either', () => {
    for (const o of [{ aiFlags: ['-items'] }, { ai: 'random' }]) {
      const h = battle([geodude()], ['potion'], o);
      hurt(h, 3);
      expect(chooseCommand(h.battle, h.enemy()).type).toBe('fight');
    }
    const h = battle([geodude()], ['potion']);
    hurt(h, 3);
    expect(chooseCommand(h.battle, h.enemy(), { fightOnly: true }).type).toBe('fight');
  });
});

describe('trainer items: Gen 1/2 text', () => {
  test.each([1, 2])('Gen %i: "{trainer} used {item} on {pokemon}!" and nothing more for a heal', gen => {
    const h = battle([geodude(50)], ['super_potion'], { generation: gen, ai: `gen_${gen}` });
    hurt(h, 3);
    h.fight(0);
    expect(h.messages()).toContain('BROCK used SUPER POTION on GEODUDE!');
    expect(h.messages().some(m => /restored health|recovered/.test(m))).toBe(false);
    expect(h.events('heal')[0]).toMatchObject({ side: 1, amount: 50 });
  });
});
