import { getMoveDef } from '@spriteworld/data';
import { modernMoveValue } from '../ai/modernMoves.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/** The Gen 4–8 moves (ids 355+) in real battles, under the generation each one came in. */

/** A started battle: the player's Mew (level 60) against a trainer's Snorlax (level 50), with a bench each. */
function battle(gen, moves, o = {}) {
  const foe = o.foe ?? {};
  const double = o.format === 'double';
  return new BattleHarness({
    generation: gen, type: 'trainer', seed: 1, ...(double ? { format: 'double' } : {}),
    player: [mon(o.species ?? 'mew', o.level ?? 60, moves, o.spec ?? {}), ...(double ? [mon('pikachu', 50, o.allyMoves ?? ['splash'])] : []),
      mon('rattata', 50, ['splash', 'tackle'])],
    enemy: [mon(foe.species ?? 'snorlax', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {}),
      ...(double ? [mon('machamp', 50, ['splash'])] : []), mon(foe.bench ?? 'pidgey', 40, ['splash'])],
  }).start();
}
const steady = h => h.forceHit(12).forceNoCrit(12).forceRoll(...Array(12).fill(0));
const texts = h => h.messages().join('\n');
const dealt = (h, index = 1, cause = 'move') => h.events('damage').filter(e => e.battlerIndex === index && e.cause === cause).map(e => e.amount);
const users = h => h.events('move:use').map(e => e.battlerIndex);
const FAST = { species: 'jolteon', level: 60 };

describe('field conditions', () => {
  test('Trick Room makes the slower Pokémon move first, and a second one ends it', () => {
    const h = battle(4, ['trick room', 'splash']);
    h.fight(0);
    expect(h.battle.field.conditions.TRICK_ROOM.turns).toBe(4);
    h.fight(1);
    expect(users(h).slice(-2)).toEqual([1, 0]);
    h.fight(0);
    expect(h.battle.field.conditions.TRICK_ROOM).toBeUndefined();
  });

  test('Trick Room wears off after five turns', () => {
    const h = battle(4, ['trick room', 'splash']);
    h.fight(0).fight(1).fight(1).fight(1).fight(1);
    expect(h.events('field:end')).toEqual([expect.objectContaining({ condition: 'TRICK_ROOM' })]);
  });

  test('Electric Terrain boosts Electric moves and stops sleep', () => {
    const plain = steady(battle(7, ['thunderbolt'])).fight(0);
    const h = steady(battle(7, ['electric terrain', 'thunderbolt', 'spore']));
    h.fight(0).fight(1);
    expect(dealt(h)[0] / dealt(plain)[0]).toBeCloseTo(1.5, 1);
    h.fight(2);
    expect(h.enemy().status).toBeNull();
  });

  test('Misty Terrain stops statuses on the ground', () => {
    const h = steady(battle(6, ['misty terrain', 'thunder wave']));
    h.fight(0).fight(1);
    expect(h.enemy().status).toBeNull();
  });

  test('Grassy Terrain heals at the end of the turn', () => {
    const h = battle(6, ['grassy terrain']);
    h.enemy().hp = 50;
    h.fight(0);
    expect(h.enemy().hp).toBe(50 + Math.floor(h.enemy().maxHp / 16));
  });

  test('Psychic Terrain stops priority moves', () => {
    const h = steady(battle(7, ['psychic terrain', 'quick attack']));
    h.fight(0).fight(1);
    expect(dealt(h)).toEqual([]);
  });

  test('Gravity lets Ground moves hit a Flying type', () => {
    const h = steady(battle(4, ['gravity', 'earthquake'], { foe: { species: 'pidgeot' } }));
    h.fight(1);
    expect(dealt(h)).toEqual([]);
    h.fight(0).fight(1);
    expect(dealt(h)).toHaveLength(1);
  });

  test('Ion Deluge turns Normal moves Electric for the turn', () => {
    const h = steady(battle(6, ['ion deluge'], { foe: { moves: ['tackle'] }, species: 'sandshrew' }));
    h.fight(0);
    expect(dealt(h, 0)).toEqual([]);
  });
});

describe('side conditions and hazards', () => {
  test('Stealth Rock hurts what comes in by its type', () => {
    const h = battle(4, ['stealth rock', 'roar']);
    h.fight(0).forceHit(2).fight(1);
    expect(h.enemy().name).toBe('PIDGEY');
    expect(h.enemy().hp).toBe(h.enemy().maxHp - Math.floor(h.enemy().maxHp / 4));
  });

  test('two layers of Toxic Spikes badly poison a grounded Pokémon', () => {
    const h = battle(4, ['toxic spikes', 'roar'], { foe: { bench: 'rattata' } });
    h.fight(0).fight(0).forceHit(2).fight(1);
    expect(h.enemy().status).toBe('TOXIC');
  });

  test('Sticky Web lowers Speed', () => {
    const h = battle(6, ['sticky web', 'roar'], { foe: { bench: 'rattata' } });
    h.fight(0).forceHit(2).fight(1);
    expect(h.enemy().stages.speed).toBe(-1);
  });

  test('Defog clears hazards', () => {
    const h = battle(6, ['stealth rock', 'defog']);
    h.fight(0).fight(1);
    expect(h.battle.field.enemy.conditions.STEALTH_ROCK).toBeUndefined();
  });

  test('Tailwind doubles Speed', () => {
    const h = battle(4, ['tailwind', 'splash'], { species: 'snorlax', level: 50, foe: { species: 'charizard', level: 30 } });
    h.fight(0).fight(1);
    expect(users(h).slice(0, 2)).toEqual([1, 0]);
    expect(users(h).slice(-2)).toEqual([0, 1]);
  });

  test('Aurora Veil needs hail and halves damage', () => {
    const foe = { moves: ['tackle'] };
    const plain = steady(battle(7, ['splash'], { foe })).fight(0);
    const h = steady(battle(7, ['aurora veil', 'hail'], { foe }));
    h.fight(0);
    expect(texts(h)).toContain('But it failed!');
    h.fight(1).fight(0);
    expect(dealt(h, 0).at(-1)).toBeLessThanOrEqual(Math.ceil(dealt(plain, 0)[0] / 2));
  });
});

describe('protection', () => {
  const foe = { ...FAST, moves: ['splash'] };
  test("King's Shield stops the hit and lowers the attacker's Attack", () => {
    const h = steady(battle(6, ["king's shield"], { foe: { moves: ['tackle'] } })).fight(0);
    expect(dealt(h, 0)).toEqual([]);
    expect(h.enemy().stages.attack).toBe(-2);
  });
  test('Spiky Shield hurts, Baneful Bunker poisons', () => {
    const spiky = steady(battle(6, ['spiky shield'], { foe: { moves: ['tackle'] } })).fight(0);
    expect(spiky.enemy().hp).toBe(spiky.enemy().maxHp - Math.floor(spiky.enemy().maxHp / 8));
    const bunker = steady(battle(7, ['baneful bunker'], { foe: { species: 'rattata', moves: ['tackle'] } })).fight(0);
    expect(bunker.enemy().status).toBe('POISONED');
  });
  test('Feint goes through Protect', () => {
    const h = steady(battle(5, ['protect'], { foe: { ...foe, moves: ['feint'] } })).fight(0);
    expect(dealt(h, 0)).toHaveLength(1);
  });
  test('Wide Guard stops spread moves for the whole side', () => {
    const h = steady(battle(6, ['wide guard'], { format: 'double', foe: { moves: ['rock slide'] } }));
    h.fight(0, 0);
    expect(dealt(h, 0)).toEqual([]);
    expect(dealt(h, 2)).toEqual([]);
  });
  test('Mat Block works only on the first turn out', () => {
    const h = steady(battle(6, ['mat block'], { foe: { moves: ['tackle'] } }));
    h.fight(0);
    expect(dealt(h, 0)).toEqual([]);
    h.fight(0);
    expect(dealt(h, 0)).toHaveLength(1);
  });
});

describe('turn order and calling moves', () => {
  test('Sucker Punch hits only a target about to attack', () => {
    expect(dealt(steady(battle(4, ['sucker punch'], { foe: { moves: ['tackle'] } })).fight(0))).toHaveLength(1);
    expect(dealt(steady(battle(4, ['sucker punch'])).fight(0))).toEqual([]);
  });
  test('Copycat repeats the last move', () => {
    const h = steady(battle(4, ['copycat'], { foe: { ...FAST, moves: ['tackle'] } })).fight(0);
    expect(dealt(h)).toHaveLength(1);
  });
  test("Me First uses the target's move, harder", () => {
    const foe = { moves: ['tackle'] };
    const plain = steady(battle(4, ['tackle'], { foe })).fight(0);
    const h = steady(battle(4, ['me first'], { foe })).fight(0);
    expect(dealt(h)[0] / dealt(plain)[0]).toBeCloseTo(1.5, 0);
    expect(dealt(h)[0]).toBeGreaterThan(dealt(plain)[0]);
  });
  test('Instruct makes the ally repeat its move', () => {
    const h = steady(battle(7, ['instruct'], { format: 'double', level: 5, allyMoves: ['tackle'] }));
    h.fight({ moveIndex: 0, target: 2 }, { moveIndex: 0, target: 1 });
    expect(users(h).filter(i => i === 2)).toHaveLength(2);
  });
  test('Quash makes the target move last', () => {
    const h = battle(5, ['quash'], { format: 'double', foe: { species: 'jolteon', level: 40 } });
    h.fight({ moveIndex: 0, target: 1 }, 0);
    expect(users(h).at(-1)).toBe(1);
  });
  test('Ally Switch trades places', () => {
    const h = battle(5, ['ally switch'], { format: 'double' });
    h.fight(0, 0);
    expect(h.battle.field.battler(2).name).toBe('MEW');
  });
  test('Metal Burst returns 1.5× the last hit', () => {
    const h = steady(battle(4, ['metal burst'], { foe: { ...FAST, moves: ['tackle'] } })).fight(0);
    expect(dealt(h)).toEqual([Math.floor(dealt(h, 0)[0] * 1.5)]);
  });
  test('Shell Trap goes off once a physical move lands', () => {
    expect(dealt(steady(battle(7, ['shell trap'], { foe: { moves: ['tackle'] } })).fight(0))).toHaveLength(1);
    expect(dealt(steady(battle(7, ['shell trap'])).fight(0))).toEqual([]);
  });
  test('Beak Blast burns whoever touches the user', () => {
    const h = steady(battle(7, ['beak blast'], { foe: { moves: ['tackle'] } })).fight(0);
    expect(h.enemy().status).toBe('BURNED');
    expect(dealt(h)).toHaveLength(1);
  });
  test('Powder blows up a Fire move', () => {
    const h = steady(battle(6, ['powder'], { foe: { moves: ['ember'] } })).fight(0);
    expect(dealt(h, 0)).toEqual([]);
    expect(h.enemy().hp).toBe(h.enemy().maxHp - Math.floor(h.enemy().maxHp / 4));
  });
});

describe('switching', () => {
  test('U-turn hits, then lets the user switch', () => {
    const h = steady(battle(4, ['u-turn'])).fight(0);
    expect(dealt(h)).toHaveLength(1);
    expect(h.request).toMatchObject({ kind: 'switch', reason: 'pivot' });
    h.switchTo(1);
    expect(h.player().name).toBe('RATTATA');
  });
  test('Dragon Tail drags out another Pokémon', () => {
    const h = steady(battle(5, ['dragon tail'])).fight(0);
    expect(h.enemy().name).toBe('PIDGEY');
  });
  test('Healing Wish heals the next one in', () => {
    const h = battle(4, ['healing wish']);
    h.battle.field.player.party[1].hp = 5;
    h.fight(0).switchTo(1);
    expect(h.player().hp).toBe(h.player().maxHp);
  });
  test('No Retreat raises every stat and traps the user', () => {
    const h = battle(8, ['no retreat']).fight(0);
    expect(h.player().stages).toMatchObject({ attack: 1, defense: 1, spAttack: 1, spDefense: 1, speed: 1 });
    expect(() => h.switchTo(1)).toThrow();
  });
});

describe('two-turn moves', () => {
  // The second turn needs no command, so one `fight` plays both.
  const added = (h, tag) => h.events('volatile:add').filter(e => e.tag === tag).map(e => e.battlerIndex);

  test('Shadow Force vanishes, then goes through Protect', () => {
    const h = steady(battle(4, ['shadow force'], { foe: { species: 'mew', level: 80, moves: ['protect'] } })).fight(0);
    expect(added(h, 'SEMI_INVULNERABLE')).toEqual([0]);
    expect(dealt(h)).toHaveLength(1);
  });
  test('Sky Drop holds the target, which loses its turn, then drops it', () => {
    const h = steady(battle(5, ['sky drop'], { foe: { species: 'rattata', level: 100, moves: ['tackle'] }, level: 100 })).fight(0);
    expect(added(h, 'SKY_DROPPED')).toEqual([1]);
    expect(h.events('move:use').filter(e => e.battlerIndex === 1 && e.turn === 1)).toEqual([]);
    expect(dealt(h)).toHaveLength(1);
    expect(h.enemy()?.hasTag('SKY_DROPPED') ?? false).toBe(false);
  });
  test('Sky Drop fails on a target heavier than 200 kg from Gen 6', () => {
    const h = steady(battle(6, ['sky drop'])).fight(0);
    expect(added(h, 'SKY_DROPPED')).toEqual([]);
    expect(dealt(h)).toEqual([]);
  });
});

describe('moves for everyone on the field', () => {
  const failures = h => h.messages().filter(m => m === 'But it failed!').length;
  test('Flower Shield fails once when nobody is a Grass type, and not at all when one is', () => {
    expect(failures(battle(6, ['flower shield']).fight(0))).toBe(1);
    const h = battle(6, ['flower shield'], { species: 'bulbasaur' }).fight(0);
    expect(h.player().stages.defense).toBe(1);
    expect(failures(h)).toBe(0);
  });

  test('held attack items and Gen 4 Explosion count in the damage dealt', () => {
    const damage = (gen, move, item) => dealt(steady(battle(gen, [move], { level: 30, spec: { item } })).fight(0))[0];
    expect(damage(5, 'tackle', 'CHOICE_BAND') / damage(5, 'tackle')).toBeCloseTo(1.5, 0);
    expect(damage(5, 'tackle', 'CHOICE_BAND')).toBeGreaterThan(damage(5, 'tackle', 'SILK_SCARF'));
    expect(damage(5, 'tackle', 'SILK_SCARF')).toBeGreaterThan(damage(5, 'tackle'));
    expect(damage(4, 'self-destruct') / damage(5, 'self-destruct')).toBeCloseTo(2, 1);
  });

  test('Teatime: everyone eats their own Berry, once, through Protect', () => {
    const h = battle(8, ['teatime'], { spec: { item: 'SITRUS_BERRY' }, foe: { moves: ['protect'], spec: { item: 'SITRUS_BERRY' } } });
    h.player().hp = 50;
    h.enemy().hp = 50;
    h.fight(0);
    expect(h.player().item).toBeNull();
    expect(h.enemy().item).toBeNull();
    for (const b of [h.player(), h.enemy()]) expect(b.hp).toBe(50 + Math.floor(b.maxHp / 4));
    expect(failures(h)).toBe(0);
  });

  test('Gear Up raises each Plus or Minus teammate by one stage in a double battle', () => {
    const h = battle(7, ['gear up'], { format: 'double', spec: { ability: 'PLUS' } });
    h.fight(0, 0);
    expect(h.player().stages.attack).toBe(1);
    expect(failures(h)).toBe(0);
  });
});

describe('blocks', () => {
  test('Heal Block stops healing moves', () => {
    const h = steady(battle(4, ['heal block'], { foe: { moves: ['recover'] } }));
    h.enemy().hp = 50;
    h.fight(0);
    expect(h.enemy().hp).toBe(50);
  });
  test('Throat Chop stops sound moves', () => {
    const h = steady(battle(7, ['throat chop'], { foe: { moves: ['growl'] } })).fight(0);
    expect(h.player().stages.attack).toBe(0);
  });
  test('Gastro Acid turns the ability off', () => {
    const h = steady(battle(4, ['gastro acid', 'earthquake'], { foe: { species: 'gengar', spec: { ability: 'LEVITATE' } } }));
    h.fight(1);
    expect(dealt(h)).toEqual([]);
    h.fight(0).fight(1);
    expect(dealt(h)).toHaveLength(1);
  });
  test('Magnet Rise keeps Ground moves off', () => {
    const h = steady(battle(4, ['magnet rise'], { foe: { moves: ['earthquake'] } })).fight(0);
    expect(dealt(h, 0)).toEqual([]);
  });
  test('Belch needs an eaten Berry', () => {
    expect(() => battle(6, ['belch', 'splash']).fight(0)).toThrow(/BERRY/);
  });
});

describe('damage', () => {
  test('Stored Power grows with raised stats', () => {
    const h = steady(battle(5, ['stored power', 'cosmic power'], { foe: { level: 80 } }));
    h.fight(0).fight(1).fight(0);
    expect(dealt(h)[1] / dealt(h)[0]).toBeGreaterThan(2.5);
  });
  test('Frost Breath always crits', () => {
    const h = battle(5, ['frost breath']).forceHit(1).fight(0);
    expect(texts(h)).toContain('A critical hit!');
  });
  test('Freeze-Dry is super effective on Water types', () => {
    const h = steady(battle(6, ['freeze-dry'], { foe: { species: 'squirtle' } })).fight(0);
    expect(texts(h)).toContain("It's super effective!");
  });
  test('Stomping Tantrum doubles after a failed move', () => {
    const first = steady(battle(7, ['stomping tantrum'])).fight(0);
    const h = steady(battle(7, ['stomping tantrum', 'sucker punch']));
    h.fight(1).fight(0);
    expect(dealt(h)[0] / dealt(first)[0]).toBeCloseTo(2, 0);
  });
});

test('Z-Moves and Max Moves, which no moveset has, say they do nothing', () => {
  expect(getMoveDef(757, 8).attrs).toBeNull();
});

describe('AI', () => {
  test("doesn't set Stealth Rock twice, or Trick Room when it is faster", () => {
    const h = battle(4, ['splash'], { foe: { moves: ['stealth rock', 'trick room'], species: 'jolteon', level: 80 } });
    const worth = name => modernMoveValue(h.battle, h.enemy(), getMoveDef(name === 'rocks' ? 446 : 433, 4), h.enemy());
    expect(worth('rocks').value).toBeGreaterThan(0);
    expect(worth('room').fails).toBe(true);
    h.battle.field.player.conditions.STEALTH_ROCK = {};
    expect(worth('rocks').fails).toBe(true);
  });
});
