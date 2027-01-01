import { Mechanics } from '@spriteworld/data';
import Battle from './Battle.js';
import BattleError from './core/BattleError.js';
import BattleHarness, { mon } from './testing/BattleHarness.js';
import { moveDetails } from '../scenes/battle/labels.js';

/** Battle features (docs/BattleFeatures.md): single rules a world changes without changing the generation. */

const single = (features, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: 'trainer',
  enemySide: { name: 'TWINS' },
  player: o.player ?? [mon('machamp', 50, ['shadow_ball', 'dragon_claw'])],
  enemy: o.enemy ?? [mon('wailord', 100, ['splash'])], // Defense = Sp. Def
  features,
  seed: 1,
}).start();

/** Damage the player's first battler deals with `moveIndex`, max roll, no crit unless `crit`. */
const hit = (h, moveIndex = 0, crit = false) => {
  h.forceHit(1);
  if (crit) h.forceCrit(1); else h.forceNoCrit(1);
  h.forceRoll(0);
  h.fight(moveIndex);
  return h.events('damage').find(e => e.battlerIndex === 1)?.amount ?? 0;
};

describe('config.features', () => {
  test('no features: the plain generation', () => {
    const b = single().battle;
    expect(b.features).toEqual(Mechanics.defaultFeatures(3));
    expect(b.rules.gen).toBe(3);
    expect(b.generation).toBe(3);
  });

  test('unknown features and bad values throw a BattleError; any value works in any generation', () => {
    const cfg = features => ({
      generation: 2, features,
      player: { party: [mon('pikachu', 5, ['tackle'])] }, enemy: { party: [mon('pidgey', 5, ['tackle'])] },
    });
    expect(() => new Battle(cfg({ fairy: true }))).toThrow(BattleError);
    expect(() => new Battle(cfg({ fairy: true }))).toThrow('Unknown battle feature "fairy"');
    expect(() => new Battle(cfg({ abilities: true, typeChart: 'modern' }))).not.toThrow();
    expect(() => new Battle(cfg({ useModernCritMultiplier: 1.5 }))).toThrow("can't be 1.5");
  });
});

describe('physicalSpecialSplit', () => {
  test('Gen 3 with the split: Shadow Ball is special, so Machamp\'s Attack no longer powers it', () => {
    const plain = single();
    const split = single({ physicalSpecialSplit: true });
    expect(plain.player().moves[0].def.category).toBe('PHYSICAL');
    expect(split.player().moves[0].def.category).toBe('SPECIAL');
    expect(hit(split)).toBeLessThan(hit(plain));
  });

  test('the fight menu shows the battle\'s category: the commands request carries it, not the generation\'s', () => {
    const shown = h => moveDetails(h.battle.request.slots[0].moves[0], h.battle.generation).category;
    expect(shown(single())).toBe('physical');
    expect(shown(single({ physicalSpecialSplit: true }))).toBe('special');
    const vine = f => single(f, { player: [mon('bulbasaur', 10, ['vine whip'])] });
    expect(shown(vine())).toBe('special');
    expect(shown(vine({ physicalSpecialSplit: true }))).toBe('physical');
  });

  test('the learn-move request carries it too, for the known moves and the new one', () => {
    const ask = (features) => {
      const h = new BattleHarness({
        generation: 3, type: 'wild', seed: 1, features,
        player: [mon('bulbasaur', 19, ['tackle', 'growl', 'leech seed', 'vine whip'])], // Razor Leaf at 20
        enemy: [mon('chansey', 60, ['splash'], { hp: 1 })],
      }).start();
      h.forceHit().forceNoCrit().fight(0);
      const { request } = h;
      expect(request).toMatchObject({ kind: 'learnMove', moveName: 'RAZOR LEAF' });
      return [request.moves[3].category, request.moveCategory];
    };
    expect(ask()).toEqual(['SPECIAL', 'SPECIAL']);
    expect(ask({ physicalSpecialSplit: true })).toEqual(['PHYSICAL', 'PHYSICAL']);
  });

  test('Gen 2 with the split: Mirror Coat answers Shadow Ball (special by category, though Ghost is a physical type)', () => {
    const duel = features => new BattleHarness({
      generation: 2, type: 'wild', seed: 1, features,
      player: [mon('wobbuffet', 50, ['mirror coat'])],
      enemy: [mon('gengar', 30, ['shadow ball'])],
    }).start();
    const dealt = (h, i) => h.events('damage').filter(e => e.battlerIndex === i && e.cause === 'move').map(e => e.amount);
    const split = duel({ physicalSpecialSplit: true });
    const foeHp = split.enemy().hp;
    split.forceHit(2).forceNoCrit().fight(0);
    expect(split.messages()).not.toContain('But it failed!');
    expect(dealt(split, 1)).toEqual([Math.min(foeHp, dealt(split, 0)[0] * 2)]);
    const plain = duel();
    plain.forceHit(2).forceNoCrit().fight(0);
    expect(plain.messages()).toContain('But it failed!');
  });
});

describe('useModernCritMultiplier', () => {
  test('on: a critical hit does ×1.5, less than the Gen 3 double', () => {
    const double = hit(single(), 0, true);
    const oneHalf = hit(single({ useModernCritMultiplier: true }), 0, true);
    expect(oneHalf).toBeLessThan(double);
    expect(oneHalf).toBeGreaterThan(hit(single(), 0, false));
  });
});

describe('typeChart', () => {
  test('fairy: Clefairy is Fairy type in Gen 3 and Dragon Claw does nothing to it', () => {
    const h = single({ typeChart: 'modern' }, { enemy: [mon('clefairy', 100, ['splash'])] });
    expect(h.enemy().types).toEqual(['FAIRY']);
    expect(hit(h, 1)).toBe(0);
    expect(h.events('damage').filter(e => e.battlerIndex === 1)).toHaveLength(0);
  });
});

describe('abilities / heldItems', () => {
  test('off: no ability and no battle item, but the party keeps its item', () => {
    const h = single({ abilities: false, heldItems: false }, {
      player: [mon('machamp', 50, ['shadow_ball'], { ability: 'GUTS', item: 'leftovers' })],
    });
    expect(h.player().ability).toBeNull();
    expect(h.player().item).toBeNull();
    expect(h.player().partyItem).toBe('leftovers');
  });

  test('on (the default): both are there', () => {
    const h = single(undefined, { player: [mon('machamp', 50, ['shadow_ball'], { item: 'leftovers' })] });
    expect(h.player().ability).not.toBeNull();
    expect(h.player().item).toBe('leftovers');
  });
});

describe('doubles features', () => {
  const doubles = features => new BattleHarness({
    format: 'double', type: 'trainer', enemySide: { name: 'TWINS' },
    player: [mon('jolteon', 100, ['thunderbolt', 'surf']), mon('pikachu', 100, ['thunderbolt'])],
    enemy: [mon('pidgey', 5, ['splash']), mon('pidgey', 5, ['splash']), mon('pidgey', 5, ['splash'])],
    features,
    seed: 1,
  }).start();

  /** Jolteon KOs the Pidgey at 3; Pikachu, slower, aimed at it too. */
  const koThenFollow = h => {
    h.rng.force('accuracy', 0, 0, 0, 0);
    h.forceNoCrit(4);
    h.fight({ moveIndex: 0, target: 3 }, { moveIndex: 0, target: 3 });
    return h.events('move:use').filter(e => e.battlerIndex === 2)[0];
  };

  test('retargetFaintedTargets true (default): the move goes to the other foe', () => {
    const h = doubles();
    expect(koThenFollow(h).targets).toEqual([1]);
  });

  test('retargetFaintedTargets false: "But there was no target…"', () => {
    const h = doubles({ retargetFaintedTargets: false });
    expect(koThenFollow(h).targets).toEqual([]);
    expect(h.events('move:fail').find(e => e.battlerIndex === 2)).toMatchObject({ reason: 'noTarget' });
  });

  test('useModernSpreadMultiplier: Surf does ×0.75, to each of two foes than Gen 3\'s half', () => {
    const surf = features => {
      const h = new BattleHarness({
        format: 'double', type: 'trainer', enemySide: { name: 'TWINS' },
        player: [mon('jolteon', 30, ['surf']), mon('pikachu', 30, ['splash'])],
        enemy: [mon('snorlax', 100, ['splash']), mon('snorlax', 100, ['splash'])],
        features,
        seed: 1,
      }).start();
      h.rng.force('accuracy', 0, 0);
      h.forceNoCrit(2).forceRoll(0, 0);
      h.fight({ moveIndex: 0 }, { moveIndex: 0 });
      return h.events('damage').find(e => e.battlerIndex === 1).amount;
    };
    expect(surf({ useModernSpreadMultiplier: true })).toBeGreaterThan(surf());
  });
});

describe('features in Gen 1–2', () => {
  test('abilities and the Fairy chart in Gen 2: Machamp has Guts, Clefairy is Fairy', () => {
    const h = single({ abilities: true, typeChart: 'modern' }, {
      generation: 2,
      player: [mon('machamp', 50, ['dragonbreath'])],
      enemy: [mon('clefairy', 100, ['splash'])],
    });
    expect(h.player().ability).toBe('GUTS');
    expect(h.enemy().types).toEqual(['FAIRY']);
    h.forceHit(2).forceNoCrit(1); // Clefairy's Splash rolls accuracy first in Gen 2
    h.fight(0);
    expect(h.events('move:no-effect').find(e => e.target === 1)).toMatchObject({ reason: 'TYPE' });
  });

  test('held items in Gen 1: Leftovers heals at the end of the turn', () => {
    const h = single({ heldItems: true }, {
      generation: 1,
      player: [mon('snorlax', 50, ['splash'], { item: 'leftovers', hp: 100 })],
      enemy: [mon('pidgey', 5, ['splash'])],
    });
    expect(h.player().item).toBe('leftovers');
    h.fight(0);
    expect(h.player().hp).toBeGreaterThan(100);
  });

  test('the split in Gen 2: Shadow Ball is special', () => {
    const o = { generation: 2, player: [mon('machamp', 50, ['shadow_ball'])], enemy: [mon('mew', 100, ['splash'])] }; // Defense = Sp. Def
    const h = single({ physicalSpecialSplit: true }, o);
    expect(h.player().moves[0].def.category).toBe('SPECIAL');
    // Mew's Splash rolls accuracy first in Gen 2, so force two hits.
    const gen2Hit = x => {
      x.forceHit(2).forceNoCrit(1).forceRoll(255);
      x.fight(0);
      return x.events('damage').find(e => e.battlerIndex === 1)?.amount ?? 0;
    };
    const special = gen2Hit(h);
    expect(special).toBeGreaterThan(0);
    expect(special).toBeLessThan(gen2Hit(single(undefined, o)));
  });
});

describe('useModern* features in the engine', () => {
  test('useModernParalysisSpeed: a paralyzed battler keeps half its Speed', () => {
    const o = { player: [mon('jolteon', 50, ['splash'], { status: 'PARALYSIS' })] };
    const quarter = single(undefined, o).player();
    const half = single({ useModernParalysisSpeed: true }, o).player();
    expect(Math.floor(half.effectiveSpeed() / 2)).toBe(quarter.effectiveSpeed());
  });

  test('useModernSpikes off in Gen 3: one layer only', () => {
    const spikes = features => {
      const h = single(features, { player: [mon('skarmory', 50, ['spikes'])] });
      h.fight(0); h.fight(0);
      return h.battle.field.enemy.conditions.SPIKES.layers;
    };
    expect(spikes()).toBe(2);
    expect(spikes({ useModernSpikes: false })).toBe(1);
  });

  test('useModernSpreadTargets: Earthquake is cut in Gen 3 doubles', () => {
    const quake = features => {
      const h = new BattleHarness({
        format: 'double', type: 'trainer', enemySide: { name: 'TWINS' },
        player: [mon('golem', 50, ['earthquake']), mon('pidgeot', 50, ['splash'])],
        enemy: [mon('snorlax', 100, ['splash']), mon('snorlax', 100, ['splash'])],
        features,
        seed: 1,
      }).start();
      h.rng.force('accuracy', 0, 0, 0);
      h.forceNoCrit(3).forceRoll(0, 0, 0);
      h.fight({ moveIndex: 0 }, { moveIndex: 0 });
      return h.events('damage').find(e => e.battlerIndex === 1).amount;
    };
    expect(quake({ useModernSpreadTargets: true })).toBeLessThan(quake());
  });
});

describe('faithfulBugs features in the engine', () => {
  test('faithfulBugsGen1 off: a 100% move never rolls accuracy in Gen 1', () => {
    const h = single({ faithfulBugsGen1: false }, {
      generation: 1, player: [mon('snorlax', 50, ['pound'])], enemy: [mon('pidgey', 50, ['splash'])],
    });
    h.forceMiss(1);
    h.fight(0);
    expect(h.events('damage').some(e => e.battlerIndex === 1)).toBe(true);
  });
});

describe('expShare', () => {
  /** Pikachu KOs a 1 HP Rattata (57 × 5 / 7 = 40 EXP); Bulbasaur sits on the bench. */
  const win = (features, playerSide = {}) => {
    const h = new BattleHarness({
      generation: 3, type: 'wild', features, playerSide, seed: 1,
      player: [mon('pikachu', 10, ['tackle']), mon('bulbasaur', 10, ['tackle'])],
      enemy: [mon('rattata', 5, ['splash'], { hp: 1 })],
    }).start();
    h.forceHit().forceNoCrit().fight(0);
    return h.events('exp:gain').map(e => [e.partyIndex, e.amount]);
  };

  test('always-on: the bench gets half, the participant keeps it all', () => {
    expect(win({ expShare: 'always-on' })).toEqual([[0, 40], [1, 20]]);
    expect(win({ expShare: 'always-on' }, { expShare: false })).toEqual([[0, 40], [1, 20]]);
  });

  test('key-item: only with the Exp. Share in the bag, and not switched off', () => {
    expect(win({ expShare: 'key-item' })).toEqual([[0, 40]]);
    expect(win({ expShare: 'key-item' }, { bag: { exp_share: 1 } })).toEqual([[0, 40], [1, 20]]);
    expect(win({ expShare: 'key-item' }, { bag: { exp_share: 1 }, expShare: false })).toEqual([[0, 40]]);
  });

  test('toggle: on unless player.expShare is false', () => {
    expect(win({ expShare: 'toggle' })).toEqual([[0, 40], [1, 20]]);
    expect(win({ expShare: 'toggle' }, { expShare: false })).toEqual([[0, 40]]);
  });

  test('hold-item (Gen 3 default): a bench Pokémon without the item gets nothing', () => {
    expect(win()).toEqual([[0, 40]]);
  });
});
