import { getMoveDef } from '@spriteworld/data';
import { modernMoveValue } from '../ai/modernMoves.js';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/** The Gen 9 and Legends: Arceus moves (ids 827+) in real Gen 9 battles. */

/** A started battle: the player's Mew (level 60) against a trainer's Snorlax (level 50), with a bench each. */
function battle(moves, o = {}) {
  const foe = o.foe ?? {};
  const double = o.format === 'double';
  return new BattleHarness({
    generation: 9, type: 'trainer', seed: 1, ...(double ? { format: 'double' } : {}),
    player: [mon(o.species ?? 'mew', o.level ?? 60, moves, o.spec ?? {}), ...(double ? [mon('pikachu', 50, o.allyMoves ?? ['splash'])] : []),
      mon('rattata', 50, ['splash', 'tackle'], o.bench ?? {})],
    enemy: [mon(foe.species ?? 'snorlax', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {}),
      ...(double ? [mon('machamp', 50, ['splash'])] : []), mon(foe.bench ?? 'pidgey', 40, ['splash'])],
  }).start();
}
const steady = h => h.forceHit(12).forceNoCrit(12).forceRoll(...Array(12).fill(0));
const texts = h => h.messages().join('\n');
const dealt = (h, index = 1, cause = 'move') => h.events('damage').filter(e => e.battlerIndex === index && e.cause === cause).map(e => e.amount);
const FAST = { species: 'jolteon', level: 60 };

describe('damage over turns', () => {
  test('Salt Cure hurts 1/8 each turn, 1/4 for Water and Steel types', () => {
    const h = steady(battle(['salt cure', 'splash'])).fight(0);
    expect(dealt(h, 1, 'saltCure')).toEqual([Math.floor(h.enemy().maxHp / 8)]);
    h.fight(1);
    expect(dealt(h, 1, 'saltCure')).toHaveLength(2);
    const wet = steady(battle(['salt cure'], { foe: { species: 'blastoise' } })).fight(0);
    expect(dealt(wet, 1, 'saltCure')).toEqual([Math.floor(wet.enemy().maxHp / 4)]);
  });

  test('Syrup Bomb lowers Speed for three turns', () => {
    const h = steady(battle(['syrup bomb', 'splash']));
    h.fight(0).fight(1).fight(1).fight(1);
    expect(h.enemy().stages.speed).toBe(-3);
  });

  test('Syrup Bomb ends when its user leaves', () => {
    const h = steady(battle(['syrup bomb', 'splash'])).fight(0);
    h.switchTo(1);
    expect(h.enemy().stages.speed).toBe(-1);
  });
});

describe('power', () => {
  test('Rage Fist grows with the hits taken', () => {
    const h = steady(battle(['rage fist', 'splash'], { foe: { species: 'machamp', moves: ['pound'] } }));
    h.fight(1).fight(1);
    expect(h.player().battleData.timesHit).toBe(2);
    h.fight(0);
    const fresh = steady(battle(['rage fist'], { foe: { species: 'machamp' } })).fight(0);
    expect(dealt(h)[0] / dealt(fresh)[0]).toBeCloseTo(3, 0);
  });

  test('Last Respects grows with the fainted on its side', () => {
    const h = steady(battle(['last respects', 'splash'], { foe: { species: 'machamp' } }));
    h.battle.ctx.memory['faints:player'] = 2;
    h.fight(0);
    const fresh = steady(battle(['last respects'], { foe: { species: 'machamp' } })).fight(0);
    expect(dealt(h)[0] / dealt(fresh)[0]).toBeCloseTo(3, 0);
  });

  test('a fainted Pokémon is counted for its side', () => {
    const h = steady(battle(['psychic'], { level: 100, foe: { species: 'machop', level: 5 } })).fight(0);
    expect(h.battle.ctx.memory['faints:enemy']).toBe(1);
    expect(h.battle.ctx.memory['faints:player']).toBeUndefined();
  });

  test('Collision Course is ×1.33 when super effective', () => {
    const at = move => dealt(steady(battle([move], { level: 50, foe: { species: 'steelix' } })).fight(0))[0];
    expect(at('collision course') / at('close combat')).toBeCloseTo((100 / 120) * (4 / 3), 1);
  });

  test('Hydro Steam is stronger in sun', () => {
    const plain = steady(battle(['hydro steam'])).fight(0);
    const sunny = steady(battle(['sunny day', 'hydro steam']));
    sunny.fight(0).fight(1);
    expect(dealt(sunny)[0] / dealt(plain)[0]).toBeCloseTo(1.5, 1);
  });

  test('Flower Trick always lands a critical hit', () => {
    const h = battle(['flower trick']).fight(0);
    expect(texts(h)).toMatch(/critical hit/i);
  });
});

describe('Tera Blast', () => {
  test('is Normal before Terastallizing and the Tera type after, from the higher attacking stat', () => {
    const foe = { species: 'gengar' };
    const before = steady(battle(['tera blast'], { foe })).fight(0);
    expect(dealt(before)).toEqual([]);
    const h = steady(battle(['tera blast'], { foe, spec: { teraType: 'GROUND', ability: 'SYNCHRONIZE' } }));
    h.fight({ moveIndex: 0, terastallize: true });
    expect(dealt(h)).toHaveLength(1);
    expect(texts(h)).toMatch(/super effective/i);
    expect(h.request.slots[0].moves[0].type).toBe('GROUND');
  });

  test('a Stellar one lowers the user\'s attacking stats', () => {
    const h = steady(battle(['tera blast'], { spec: { teraType: 'STELLAR' } }));
    h.fight({ moveIndex: 0, terastallize: true });
    expect(h.player().stages).toMatchObject({ attack: -1, spAttack: -1 });
  });
});

describe('what a move leaves on its user', () => {
  test('Glaive Rush: hits on its user can\'t miss and do double until it moves again', () => {
    const o = { ...FAST, foe: { moves: ['pound'] } };
    const plain = steady(battle(['splash'], o)).fight(0);
    const h = steady(battle(['glaive rush', 'splash'], o)).fight(0);
    expect(dealt(h, 0)[0] / dealt(plain, 0)[0]).toBeCloseTo(2, 0);
    h.fight(1);
    expect(dealt(h, 0)[1]).toBe(dealt(plain, 0)[0]);
  });

  test('Double Shock uses up the Electric type, and fails without it', () => {
    const h = steady(battle(['double shock'], FAST)).fight(0);
    expect(h.player().types.map(t => String(t).toUpperCase())).not.toContain('ELECTRIC');
    h.fight(0);
    expect(dealt(h)).toHaveLength(1);
  });

  test('Gigaton Hammer can\'t be chosen twice in a row', () => {
    const h = steady(battle(['gigaton hammer', 'splash'])).fight(0);
    expect(h.request.slots[0].moves[0].disabled).toBeTruthy();
    h.fight(1);
    expect(h.request.slots[0].moves[0].disabled).toBeFalsy();
  });

  test('Chloroblast costs half the user\'s HP', () => {
    const h = steady(battle(['chloroblast'])).fight(0);
    expect(dealt(h, 0, 'recoil')).toEqual([Math.ceil(h.player().maxHp / 2)]);
  });

  test('Electro Shot charges with a Sp. Atk boost, or fires at once in rain', () => {
    const h = steady(battle(['electro shot', 'rain dance'])).fight(0);
    // The second turn needs no command, so it has run too.
    expect(h.battle.turn).toBe(3);
    expect(h.player().stages.spAttack).toBe(1);
    const wet = steady(battle(['electro shot', 'rain dance']));
    wet.fight(1).fight(0);
    expect(wet.battle.turn).toBe(3);
    expect(dealt(wet)).toHaveLength(1);
  });
});

describe('the field', () => {
  test('Stone Axe and Ceaseless Edge lay hazards', () => {
    const h = steady(battle(['stone axe', 'ceaseless edge'])).fight(0).fight(1);
    expect(h.battle.field.enemy.conditions.STEALTH_ROCK).toBeTruthy();
    expect(h.battle.field.enemy.conditions.SPIKES.layers).toBe(1);
  });

  test('Ice Spinner ends the terrain', () => {
    const h = steady(battle(['grassy terrain', 'ice spinner'])).fight(0).fight(1);
    expect(h.battle.field.conditions.GRASSY_TERRAIN).toBeUndefined();
  });

  test('Tidy Up clears hazards and substitutes and raises Attack and Speed', () => {
    const h = battle(['tidy up', 'splash'], { foe: { moves: ['stealth rock'] } }).fight(1).fight(0);
    expect(h.player().stages).toMatchObject({ attack: 1, speed: 1 });
    expect(texts(h)).toContain('Tidying up complete!');
  });

  test('Mortal Spin clears hazards, poisons, and leaves Speed alone', () => {
    const h = steady(battle(['splash', 'mortal spin'], { foe: { species: 'machamp', moves: ['stealth rock', 'splash'] } }));
    h.fight(0).fight(1);
    expect(h.player().stages.speed).toBe(0);
    expect(h.enemy().status).toBe('POISONED');
  });
});

describe('the party', () => {
  test('Shed Tail passes its substitute and nothing else', () => {
    const h = battle(['swords dance', 'shed tail']).fight(0).fight(1);
    expect(h.request).toMatchObject({ kind: 'switch', slots: [{ slot: 0, options: [1] }] });
    const quarter = Math.floor(h.player().maxHp / 4);
    h.switchTo(1);
    expect(h.player().name).toBe('RATTATA');
    expect(h.player().getTag('SUBSTITUTE').hp).toBe(quarter);
    expect(h.player().stages.attack).toBe(0);
  });

  test('Shed Tail needs more than half HP', () => {
    const h = battle(['shed tail']);
    h.player().hp = Math.ceil(h.player().maxHp / 2);
    h.fight(0);
    expect(h.request.kind).not.toBe('switch');
  });

  test('Revival Blessing brings a chosen fainted party member back at half HP', () => {
    const h = battle(['revival blessing']);
    const rattata = h.battle.field.player.party[1];
    rattata.hp = 0;
    h.fight(0);
    expect(h.request).toMatchObject({ kind: 'switch', reason: 'revive', slots: [{ slot: 0, options: [1] }] });
    expect(() => h.submit({ switches: [{ slot: 0, partyIndex: 0 }] })).toThrow(/revive/);
    h.submit({ switches: [{ slot: 0, partyIndex: 1 }] });
    expect(rattata.hp).toBe(Math.floor(rattata.maxHp / 2));
    expect(h.player().name).toBe('MEW');
    expect(texts(h)).toContain('RATTATA was revived and is ready to fight again!');
  });

  test('Revival Blessing fails with nobody fainted', () => {
    const h = battle(['revival blessing']).fight(0);
    expect(h.events('move:fail').length + (texts(h).match(/failed/g) ?? []).length).toBeGreaterThan(0);
  });

  test('a trainer\'s Revival Blessing picks for itself', () => {
    const h = battle(['splash'], { foe: { moves: ['revival blessing'] } });
    const pidgey = h.battle.field.enemy.party[1];
    pidgey.hp = 0;
    h.fight(0);
    expect(pidgey.hp).toBe(Math.floor(pidgey.maxHp / 2));
  });

  test('Chilly Reception brings snow and switches out', () => {
    const h = battle(['chilly reception']).fight(0);
    expect(h.battle.field.weather).toBe('SNOW');
    expect(h.request.kind).toBe('switch');
  });
});

describe('protection', () => {
  test('Silk Trap slows and Burning Bulwark burns whoever touches it', () => {
    const silk = battle(['silk trap'], { foe: { moves: ['pound'] } }).fight(0);
    expect(dealt(silk, 0)).toEqual([]);
    expect(silk.enemy().stages.speed).toBe(-1);
    const bulwark = battle(['burning bulwark'], { foe: { moves: ['pound'] } }).fight(0);
    expect(bulwark.enemy().status).toBe('BURNED');
  });
});

describe('others', () => {
  test('Population Bomb hits up to ten times', () => {
    const h = steady(battle(['population bomb'], { foe: { species: 'steelix' } })).fight(0);
    expect(dealt(h)).toHaveLength(10);
  });

  test('Fillet Away pays half the HP for +2 Attack, Sp. Atk and Speed', () => {
    const h = battle(['fillet away']).fight(0);
    expect(h.player().stages).toMatchObject({ attack: 2, spAttack: 2, speed: 2 });
    expect(h.player().hp).toBe(h.player().maxHp - Math.floor(h.player().maxHp / 2));
  });

  test('Upper Hand hits only a priority move still to come', () => {
    const h = steady(battle(['upper hand'], { foe: { moves: ['quick attack'] } })).fight(0);
    expect(dealt(h)).toHaveLength(1);
    expect(dealt(h, 0)).toEqual([]);
    const other = steady(battle(['upper hand'], { foe: { moves: ['pound'] } })).fight(0);
    expect(dealt(other)).toEqual([]);
  });

  test('Dragon Cheer raises an ally\'s critical-hit chance', () => {
    const h = battle(['dragon cheer'], { format: 'double' });
    h.fight({ moveIndex: 0, target: 2 }, 0);
    const ally = h.battle.field.player.party[1];
    expect(ally.getTag('DRAGON_CHEER')).toMatchObject({ stages: 1 });
  });

  test('the AI doesn\'t pick a move that would fail', () => {
    const h = battle(['splash'], { foe: { moves: ['revival blessing', 'double shock'] } });
    const fails = name => modernMoveValue(h.battle, h.enemy(), h.enemy().moves.find(m => m.def.name.toLowerCase() === name).def, h.player()).fails;
    expect(fails('revival blessing')).toBe(true);
    expect(fails('double shock')).toBe(true);
  });

  test('every Gen 9 move runs', () => {
    for (let id = 827; id <= 919; id++) {
      const def = getMoveDef(id, 9);
      if (!def) continue;
      const h = battle([def.name.toLowerCase(), 'splash']);
      h.fight(0);
      expect([def.name, h.events('move:use').some(e => e.battlerIndex === 0)]).toEqual([def.name, true]);
    }
  });
});
