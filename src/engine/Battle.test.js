import Battle from './Battle.js';
import BattleError from './core/BattleError.js';
import BattleHarness, { mon } from './testing/BattleHarness.js';

const wild = (extra = {}) => new BattleHarness({
  player: [mon('bulbasaur', 10, ['tackle', 'growl'])],
  enemy: [mon('pidgey', 5, ['tackle'])],
  ...extra,
});

describe('Battle.start', () => {
  test('opens a wild single and asks for commands', () => {
    const h = wild().start();
    expect(h.messages()).toEqual(['Wild PIDGEY appeared!', 'Go! BULBASAUR!']);
    expect(h.request.kind).toBe('commands');
    expect(h.request.slots).toHaveLength(1);
    expect(h.request.slots[0].moves.map(m => m.name)).toEqual(['tackle', 'growl']);
    expect(h.request.slots[0].canRun).toBe(true);
    expect(h.events('switch:in').map(e => e.battlerIndex)).toEqual([1, 0]);
  });

  test('a battle that starts in weather says so after the send-outs, before the switch-in abilities', () => {
    const lines = { RAIN: 'It is raining.', SUN: 'The sunlight is strong.', SANDSTORM: 'A sandstorm is raging.', HAIL: 'It is hailing.' };
    for (const [weather, line] of Object.entries(lines)) {
      expect(wild({ field: { weather } }).start().messages()).toEqual(['Wild PIDGEY appeared!', 'Go! BULBASAUR!', line]);
    }
    // Drought replaces the rain after the rain's line; Drizzle in rain changes nothing.
    const drought = wild({ field: { weather: 'RAIN' }, enemy: [mon('torkoal', 5, ['tackle'], { ability: 'DROUGHT' })] }).start();
    expect(drought.messages().slice(-2)).toEqual(['It is raining.', "Wild TORKOAL's DROUGHT intensified the sun's rays!"]);
    expect(drought.battle.field.weather).toBe('SUN');
    const drizzle = wild({ field: { weather: 'RAIN' }, enemy: [mon('kyogre', 5, ['tackle'], { ability: 'DRIZZLE' })] }).start();
    expect(drizzle.messages()).toEqual(['Wild KYOGRE appeared!', 'Go! BULBASAUR!', 'It is raining.']);
  });

  test('cannot start twice', () => {
    const h = wild().start();
    expect(() => h.battle.start()).toThrow(BattleError);
  });

  test('the default ruleset refuses double battles before generation 3; a ruleset may allow them', () => {
    const config = { generation: 2, format: 'double', player: { party: [mon('pikachu', 5, ['tackle'])] }, enemy: { party: [mon('pidgey', 5, ['tackle'])] } };
    expect(() => new Battle(config)).toThrow("The battle ruleset doesn't allow double battles (allowed: single)");
    const b = new Battle({ ...config, ruleset: { formats: ['single', 'double'] } });
    expect(b.ruleset.formats).toEqual(['single', 'double']);
    expect(b.ruleset.horde.catchWhenOneLeft).toBe(true);
  });

  test('rejects unknown species and moves', () => {
    expect(() => wild({ player: [mon('notamon', 5, ['tackle'])] })).toThrow(/Unknown species/);
    expect(() => wild({ player: [mon('pikachu', 5, ['notamove'])] })).toThrow(/Unknown move/);
  });
});

describe('Battle.submit', () => {
  test('a turn of tackles: PP drops, both sides take damage, faster acts first', () => {
    const h = wild().start();
    h.forceHit(2).forceNoCrit(2).forceRoll(0, 0);
    h.fight(0);
    const uses = h.events('move:use');
    expect(uses.map(e => e.battlerIndex)).toEqual([0, 1]); // L10 Bulbasaur outspeeds L5 Pidgey
    expect(h.events('damage')).toHaveLength(2);
    expect(h.player().moves[0].pp).toBe(34);
    const dmg = h.events('damage')[0];
    expect(dmg.hp).toBe(h.enemy().hp);
    expect(dmg.hp).toBe(dmg.maxHp - dmg.amount);
  });

  test('invalid commands throw and leave the battle unchanged', () => {
    const h = wild().start();
    const before = JSON.stringify(h.battle.getState());
    expect(() => h.fight(7)).toThrow(BattleError);
    expect(() => h.submit({ type: 'switch', partyIndex: 3 })).toThrow(BattleError);
    expect(() => h.submit({ type: 'item' })).toThrow(/can't be used in battle/);
    expect(JSON.stringify(h.battle.getState())).toBe(before);
    expect(h.request.kind).toBe('commands');
  });

  test('a miss emits move:miss and no damage', () => {
    const h = wild().start();
    h.forceMiss(1).forceHit(1);
    h.fight(0);
    expect(h.events('move:miss')).toHaveLength(1);
    expect(h.messages()).toContain("BULBASAUR's attack missed!");
  });

  test('a forced crit is reported after the damage', () => {
    const h = wild().start();
    h.forceHit(2).forceCrit(1).forceNoCrit(1);
    h.fight(0);
    const msgs = h.messages();
    expect(msgs[msgs.indexOf('BULBASAUR used TACKLE!') + 1]).toBe('A critical hit!');
    expect(h.events('move:hit')[0].crit).toBe(true);
  });

  test('type immunity: Normal moves do not affect Ghosts', () => {
    const h = new BattleHarness({ player: [mon('rattata', 20, ['tackle'])], enemy: [mon('gastly', 20, ['lick'])] }).start();
    h.forceHit(2);
    h.fight(0);
    expect(h.events('move:no-effect').find(e => e.battlerIndex === 0)).toMatchObject({ target: 1, reason: 'TYPE' });
    expect(h.messages()).toContain("It doesn't affect Wild GASTLY…");
  });

  test('status moves without attrs report that they are not implemented yet', () => {
    // Every Gen 1–3 move is mapped now, so stub one: an unmapped def has `attrs: null`.
    const h = new BattleHarness({ player: [mon('abra', 10, ['growl'])], enemy: [mon('pidgey', 5, ['tackle'])] }).start();
    const slot = h.player().moves[0];
    slot.def = { ...slot.def, attrs: null };
    h.fight(0);
    expect(h.events('move:fail')[0]).toMatchObject({ battlerIndex: 0, reason: 'notImplemented' });
  });

  test('status moves run their attrs (Growl lowers Attack)', () => {
    const h = wild().start();
    h.fight(1);
    expect(h.events('stat:change')[0]).toMatchObject({ battlerIndex: 1, stat: 'attack', delta: -1, stage: -1 });
    expect(h.messages()).toContain("Wild PIDGEY's ATTACK fell!");
  });

  test('Struggle is used when no move has PP', () => {
    const h = new BattleHarness({ player: [mon('bulbasaur', 10, [{ id: 'tackle', pp: 0 }])], enemy: [mon('pidgey', 5, ['tackle'])] }).start();
    expect(h.request.slots[0].struggle).toBe(true);
    h.fight(0);
    expect(h.messages()).toContain('BULBASAUR has no moves left!');
    expect(h.events('move:use')[0].moveName).toBe('struggle');
  });

  test.each([1, 2, 3])('gen %s: with struggleNeverMisses Struggle hits through lowered accuracy; without it can miss', (generation) => {
    const play = (struggleNeverMisses) => {
      const h = new BattleHarness({
        generation, features: { struggleNeverMisses },
        player: [mon('bulbasaur', 10, [{ id: 'tackle', pp: 0 }])], enemy: [mon('snorlax', 60, ['splash'])],
      }).start();
      h.player().stages.accuracy = -6;
      h.forceMiss().fight(0);
      return h.events('move:miss').filter(e => e.battlerIndex === 0).length;
    };
    expect([play(true), play(false)]).toEqual([0, 1]);
  });

  test('Mud-Slap has 10 PP and each use takes one', () => {
    const h = new BattleHarness({ player: [mon('sandshrew', 10, ['mud-slap'])], enemy: [mon('snorlax', 60, ['splash'])] }).start();
    const [slot] = h.player().moves;
    expect([slot.pp, slot.maxPp]).toEqual([10, 10]);
    h.fight(0);
    expect(h.player().moves[0].pp).toBe(9);
  });

  test('submitting after the end throws', () => {
    const h = wild({ player: [mon('mewtwo', 70, ['psychic'])] }).start();
    h.forceHit().fight(0);
    expect(h.request.kind).toBe('end');
    expect(() => h.fight(0)).toThrow(/over/);
  });
});

describe('Battle running', () => {
  test('escape succeeds when the player is faster', () => {
    const h = wild().start().run();
    expect(h.request.kind).toBe('end');
    expect(h.request.result.outcome).toBe('run');
    expect(h.messages()).toContain('Got away safely!');
  });

  test('a failed escape counts the attempt and the enemy still moves', () => {
    const h = new BattleHarness({ player: [mon('slowpoke', 5, ['tackle'])], enemy: [mon('jolteon', 50, ['tackle'])] }).start();
    h.forceEscape(false).forceHit();
    h.run();
    expect(h.events('run:fail')[0].attempts).toBe(1);
    expect(h.events('move:use').map(e => e.battlerIndex)).toEqual([1]);
  });

  test('trainer battles do not allow running', () => {
    const h = wild({ type: 'trainer', enemySide: { name: 'YOUNGSTER JOEY' } }).start();
    expect(h.messages()[0]).toBe('YOUNGSTER JOEY would like to battle!');
    expect(h.request.slots[0].canRun).toBe(false);
    expect(() => h.run()).toThrow(/run/);
  });
});

describe('Battle fainting and replacement', () => {
  test('the enemy trainer sends its next Pokémon at the end of the turn', () => {
    const h = new BattleHarness({
      type: 'trainer', enemySide: { name: 'BUG CATCHER' },
      player: [mon('charizard', 60, ['flamethrower'])],
      enemy: [mon('caterpie', 3, ['tackle']), mon('weedle', 3, ['poison sting'])],
    }).start();
    h.forceHit().fight(0);
    expect(h.events('faint')).toHaveLength(1);
    expect(h.messages()).toContain('BUG CATCHER sent out WEEDLE!');
    expect(h.enemy().species.species).toBe('weedle');
    expect(h.request.kind).toBe('commands');
  });

  test('the player chooses a replacement after a faint and loses when out of Pokémon', () => {
    const h = new BattleHarness({
      player: [mon('magikarp', 2, ['tackle']), mon('caterpie', 2, ['tackle'])],
      enemy: [mon('mewtwo', 70, ['psychic'])],
    }).start();
    h.forceHit().fight(0);
    expect(h.request.kind).toBe('switch');
    expect(h.request.slots[0].options).toEqual([1]);
    expect(() => h.switchTo(0)).toThrow(BattleError);
    h.switchTo(1);
    expect(h.player().species.species).toBe('caterpie');
    h.forceHit().fight(0);
    expect(h.request.kind).toBe('end');
    expect(h.request.result.outcome).toBe('lose');
    expect(h.messages()).toContain('PLAYER is out of usable POKéMON! PLAYER whited out!');
    expect(h.request.result.party.map(p => p.hp)).toEqual([0, 0]);
  });

  test('voluntary switch withdraws, sends in, and resets stages', () => {
    const h = new BattleHarness({
      player: [mon('bulbasaur', 10, ['tackle']), mon('squirtle', 10, ['tackle'])],
      enemy: [mon('pidgey', 5, ['tackle'])],
    }).start();
    h.player().stages.attack = 2;
    h.forceHit().switchTo(1);
    expect(h.messages()).toEqual(expect.arrayContaining(['BULBASAUR, come back!', 'Go! SQUIRTLE!']));
    expect(h.events('move:use')[0].targets).toEqual([0]);
    expect(h.battle.field.player.party[0].stages.attack).toBe(0);
  });
});

describe('Battle doubles', () => {
  const doubles = () => new BattleHarness({
    format: 'double', type: 'trainer', enemySide: { name: 'TWINS' },
    player: [mon('pikachu', 60, ['thunderbolt', 'surf']), mon('geodude', 60, ['tackle', 'earthquake'])],
    enemy: [mon('snorlax', 55, ['tackle']), mon('snorlax', 55, ['tackle'])],
  }).start();

  test('Hidden Power\'s request carries the type and power it has in battle, and only its own does', () => {
    const start = (extra = {}) => new BattleHarness({
      player: [mon('pikachu', 60, ['hidden power', 'tackle'], { ivs: { hp: 31, attack: 30, defense: 31, speed: 30, spAttack: 30, spDefense: 31 }, ...extra })],
      enemy: [mon('snorlax', 55, ['tackle'])],
    }).start();
    const ask = extra => start(extra).request.slots[0].moves;
    expect(ask()[0]).toMatchObject({ type: 'NORMAL', hiddenPower: { type: 'FIRE', power: 70, category: 'SPECIAL' } });
    expect(ask()[1].hiddenPower).toBeUndefined();
    expect(ask({ ability: 'NORMALIZE' })[0].hiddenPower).toMatchObject({ type: 'NORMAL', category: 'PHYSICAL' });
    const { moves } = start().battle.field.player.active(0).view();
    expect(moves[0].hiddenPower).toEqual({ type: 'FIRE', power: 70, category: 'SPECIAL' });
    expect(moves[1].hiddenPower).toBeUndefined();
  });

  test('asks for one command per slot with target choices', () => {
    const h = doubles();
    expect(h.request.slots.map(s => s.battlerIndex)).toEqual([0, 2]);
    expect(h.request.slots[0].moves[0].targets).toEqual([1, 3, 2]);
    expect(h.request.slots[0].moves[0].targetPositions).toEqual([{ side: 1, slot: 0 }, { side: 1, slot: 1 }, { side: 0, slot: 1 }]);
    expect(h.request.slots.map(s => [s.side, s.slot])).toEqual([[0, 0], [0, 1]]);
    expect(h.request.slots[0].moves[1].targets).toEqual([]); // Surf hits both foes
  });

  test('a chosen target is hit; spread moves hit every foe; Earthquake hits the ally too', () => {
    const h = doubles();
    h.rng.force('accuracy', 0, 0, 0, 0, 0, 0, 0, 0);
    h.fight({ moveIndex: 0, target: 3 }, { moveIndex: 1 });
    const uses = h.events('move:use');
    expect(uses.find(e => e.battlerIndex === 0).targets).toEqual([3]);
    // Hit in field order, as pokeemerald's selectfirstvalidtarget / getnexttarget walk battler ids 0 → 3.
    expect(uses.find(e => e.battlerIndex === 2).targets).toEqual([0, 1, 3]);
  });
});
