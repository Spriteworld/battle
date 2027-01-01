import { GEN_DIFFERENCES } from '@spriteworld/data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';
import { viewOf } from '../field/BattlerView.js';

/**
 * One battle per move behaviour that changes between generations, for each generation listed
 * in data's GEN_DIFFERENCES registry (data/src/moves/genDifferences.js). The last describe
 * checks every registry entry and generation has a scenario here, so a move added to the
 * registry fails until it is tested. Entries marked `pending` are skipped until implemented.
 *
 * The player's Bulbasaur (level 50) outspeeds the enemy's Rattata (level 20) unless noted.
 */
const duel = (gen, playerMoves, enemy = {}, extra = {}) => new BattleHarness({
  generation: gen,
  type: extra.type ?? 'wild',
  field: extra.field ?? {},
  player: [mon(extra.species ?? 'bulbasaur', extra.level ?? 50, playerMoves, extra.spec ?? {}), ...(extra.bench ?? [])],
  enemy: [
    mon(enemy.species ?? 'rattata', enemy.level ?? 20, enemy.moves ?? ['splash'], enemy.spec ?? {}),
    ...(enemy.bench ?? []),
  ],
  seed: 1,
}).start();

/** The highest damage roll: Gen 1/2 217–255, Gen 3 85–100% (0–15). */
const maxRoll = gen => (gen <= 2 ? 255 : 15);
const texts = h => h.messages();
const count = (h, text) => texts(h).filter(t => t === text).length;
const dealt = (h, battlerIndex, cause = 'move') => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === cause).map(e => e.amount);
const uses = (h, battlerIndex) => h.events('move:use').filter(e => e.battlerIndex === battlerIndex);
/** Whether `a` was printed before `b`. */
const before = (h, a, b) => {
  const t = texts(h);
  return t.includes(a) && t.includes(b) && t.indexOf(a) < t.indexOf(b);
};
/** Give the enemy a Substitute with `hp` HP. */
const enemySub = (h, hp) => h.battle.ctx.addTag(viewOf(h.enemy()), 'SUBSTITUTE', { hp }, { silent: true });
const snorlax = (moves = ['splash'], level = 60) => ({ species: 'snorlax', level, moves });

// ─── Scenarios: move (first name in the entry) → generation → test ──────────

const SCENARIOS = {
  Counter: {
    1: gen => {
      // Rock Throw is physical but not Normal/Fighting: Gen 1 Counter fails.
      const h = duel(gen, ['counter'], { species: 'geodude', level: 30, moves: ['rock throw'] });
      h.forceHit(2).forceNoCrit().fight(0);
      expect(texts(h)).toContain('But it failed!');
      const n = duel(gen, ['counter'], snorlax(['tackle'], 30));
      n.forceHit(2).forceNoCrit().fight(0);
      expect(dealt(n, 1)).toEqual([dealt(n, 0)[0] * 2]);
    },
    2: gen => {
      const h = duel(gen, ['counter'], { species: 'geodude', level: 30, moves: ['rock throw'] });
      h.forceHit(2).forceNoCrit().fight(0);
      expect(dealt(h, 1)).toEqual([dealt(h, 0)[0] * 2]);
      expect(uses(duel(gen, ['counter']), 0)).toHaveLength(0);
    },
    3: gen => {
      // Priority −5 moves after Vital Throw (−1) even though the user is faster.
      const h = duel(gen, ['counter'], { species: 'machop', level: 30, moves: ['vital throw'] });
      h.forceHit(2).forceNoCrit().fight(0);
      expect(before(h, 'Wild MACHOP used VITAL THROW!', 'BULBASAUR used COUNTER!')).toBe(true);
      expect(dealt(h, 1)).toEqual([dealt(h, 0)[0] * 2]);
    },
  },

  'Mirror Coat': {
    2: gen => {
      const h = duel(gen, ['mirror coat'], snorlax(['ember'], 30));
      h.forceHit(2).forceNoCrit().fight(0);
      expect(dealt(h, 1)).toEqual([dealt(h, 0)[0] * 2]);
    },
    3: gen => {
      const h = duel(gen, ['mirror coat'], snorlax(['tackle'], 30));
      h.forceHit(2).forceNoCrit().fight(0);
      expect(texts(h)).toContain('But it failed!');
      const s = duel(gen, ['mirror coat'], snorlax(['ember'], 30));
      s.forceHit(2).forceNoCrit().fight(0);
      expect(dealt(s, 1)).toEqual([dealt(s, 0)[0] * 2]);
    },
  },

  Bide: {
    1: gen => {
      // 3 turns of storing (label bideTurns 1), and the release hits a Ghost type.
      const h = duel(gen, ['bide'], { species: 'gastly', level: 10, moves: ['night shade'] });
      h.forceHit(8).forceNoCrit(4).force('bideTurns', 1).fight(0);
      expect(count(h, 'BULBASAUR is storing energy!')).toBe(2);
      expect(texts(h)).toContain('BULBASAUR unleashed energy!');
      expect(dealt(h, 1)).toHaveLength(1);
    },
    2: gen => {
      const h = duel(gen, ['bide'], snorlax(['tackle'], 30));
      h.forceHit(8).forceNoCrit(4).force('bideTurns', 1).fight(0);
      expect(count(h, 'BULBASAUR is storing energy!')).toBe(2);
      const taken = dealt(h, 0);
      expect(dealt(h, 1)).toEqual([2 * (taken[0] + taken[1] + taken[2])]);
    },
    3: gen => {
      // Always 2 turns; the release checks type immunity.
      const h = duel(gen, ['bide'], { species: 'gastly', level: 10, moves: ['night shade'] });
      h.forceHit(8).forceNoCrit(4).fight(0);
      expect(count(h, 'BULBASAUR is storing energy!')).toBe(1);
      expect(texts(h)).toContain("It doesn't affect Wild GASTLY…");
      expect(dealt(h, 1)).toEqual([]);
    },
  },

  Rage: {
    1: gen => {
      // The user keeps raging: choosing Rage once plays turns until the battle ends.
      const h = duel(gen, ['rage', 'splash'], { level: 10 });
      h.forceHit(20).forceNoCrit(20).fight(0);
      expect(h.request.kind).toBe('end');
      expect(uses(h, 0).every(e => e.moveId === 99)).toBe(true);
    },
    2: gen => {
      const h = duel(gen, ['rage', 'splash'], snorlax(['tackle'], 30));
      h.forceHit(2).forceNoCrit(2).forceRoll(maxRoll(gen), maxRoll(gen)).fight(0);
      expect(h.request.kind).toBe('commands');
      // Being hit builds a counter, not Attack; the next Rage does ×(counter + 1).
      expect(h.player().stages.attack).toBe(0);
      expect(h.player().getTag('RAGE').counter).toBe(1);
      expect(texts(h)).toContain("BULBASAUR's RAGE is building!");
      const first = h.events('damage').find(e => e.battlerIndex === 1).amount;
      h.forceHit(2).forceNoCrit(2).forceRoll(maxRoll(gen), maxRoll(gen)).fight(0);
      const second = h.events('damage').filter(e => e.battlerIndex === 1)[1].amount;
      expect(second).toBe(first * 2);
      h.forceHit().forceNoCrit().fight(1);
      expect(h.player().hasTag('RAGE')).toBe(false);
    },
    3: gen => {
      const h = duel(gen, ['rage', 'splash'], snorlax(['tackle'], 30));
      h.forceHit(2).forceNoCrit(2).fight(0);
      expect(h.player().stages.attack).toBe(1);
      h.forceHit().forceNoCrit().fight(1);
      expect(h.player().hasTag('RAGE')).toBe(false);
    },
  },

  Disable: {
    1: gen => {
      // Works before the target has moved: picks a move with PP, 1–8 turns.
      const h = duel(gen, ['disable'], { level: 20, moves: ['tackle'] });
      h.forceHit(2).force('disableTurns', 7).forceNoCrit().fight(0);
      expect(h.enemy().getTag('DISABLED')).toMatchObject({ moveId: 33 });
      expect(h.enemy().getTag('DISABLED').turns).toBeLessThanOrEqual(8);
      // Counts down on the target's own turns, before it acts: 2 turns = the turn it lands
      // (the foe moves after) and the next, when it is "disabled no more!" before moving.
      const c = duel(gen, ['disable', 'splash'], { level: 20, moves: ['tackle', 'splash'] });
      c.forceHit(2).force('disableSlot', 0).force('disableTurns', 1).forceNoCrit().fight(0);
      expect(c.enemy().getTag('DISABLED').turns).toBe(1);
      c.fight(1);
      expect(c.enemy().hasTag('DISABLED')).toBe(false);
      const t = texts(c);
      const freed = t.indexOf('Wild RATTATA is disabled no more!');
      expect(freed).toBeGreaterThan(-1);
      expect(t[freed + 1]).toMatch(/^Wild RATTATA used/);
    },
    2: gen => {
      const h = duel(gen, ['disable'], { level: 20, moves: ['tackle'] });
      h.forceHit().fight(0);
      expect(texts(h)).toContain('But it failed!');
      h.forceHit(2).forceNoCrit().force('disableTurns', 6).fight(0);
      expect(h.enemy().getTag('DISABLED').turns).toBeGreaterThanOrEqual(7);
    },
    3: gen => {
      const h = duel(gen, ['disable'], { level: 20, moves: ['tackle'] });
      h.forceHit().fight(0);
      expect(texts(h)).toContain('But it failed!');
      h.forceHit(2).forceNoCrit().force('disableTurns', 3).fight(0);
      expect(h.enemy().getTag('DISABLED').turns).toBeLessThanOrEqual(5);
    },
  },

  Spite: {
    2: gen => {
      const h = duel(gen, ['spite', 'splash'], { level: 20, moves: ['tackle', 'splash'] });
      h.force('aiMove', 0).forceHit().forceNoCrit().fight(1);
      h.enemy().moves[0].pp = 1;
      h.force('aiMove', 1).forceHit().fight(0);
      expect(texts(h)).not.toContain('But it failed!');
      expect(h.enemy().moves[0].pp).toBe(0);
    },
    3: gen => {
      const h = duel(gen, ['spite', 'splash'], { level: 20, moves: ['tackle', 'splash'] });
      h.force('aiMove', 0).forceHit().forceNoCrit().fight(1);
      h.enemy().moves[0].pp = 1;
      h.force('aiMove', 1).forceHit().fight(0);
      expect(texts(h)).toContain('But it failed!');
      expect(h.enemy().moves[0].pp).toBe(1);
    },
  },

  'Hyper Beam': (() => {
    const ko = gen => {
      const h = duel(gen, ['hyper beam'], { level: 5, bench: [mon('rattata', 5, ['splash'])] }, { type: 'trainer' });
      h.forceHit(3).forceNoCrit(3).forceRoll(maxRoll(gen)).fight(0);
      return h;
    };
    return {
      1: gen => expect(texts(ko(gen))).not.toContain('BULBASAUR must recharge!'),
      2: gen => expect(texts(ko(gen))).toContain('BULBASAUR must recharge!'),
      3: gen => expect(texts(ko(gen))).toContain('BULBASAUR must recharge!'),
    };
  })(),

  Thrash: (() => {
    const thrash = gen => {
      const h = duel(gen, ['thrash'], snorlax(), { level: 20 });
      h.forceHit(4).forceNoCrit(4).force('rampageTurns', 0).fight(0);
      return uses(h, 0).length;
    };
    return {
      1: gen => expect(thrash(gen)).toBe(3),
      2: gen => expect(thrash(gen)).toBe(2),
      3: gen => expect(thrash(gen)).toBe(2),
    };
  })(),

  'Sky Attack': (() => {
    const flinched = gen => {
      const h = duel(gen, ['sky attack'], snorlax(['tackle'], 45), { species: 'pidgeot', level: 60 });
      h.forceHit(4).forceNoCrit(4).forceRoll(maxRoll(gen)).forceEffect(true).fight(0);
      expect(uses(h, 0)).toHaveLength(1);
      return texts(h).includes('Wild SNORLAX flinched!');
    };
    return {
      1: gen => expect(flinched(gen)).toBe(false),
      2: gen => expect(flinched(gen)).toBe(false),
      3: gen => expect(flinched(gen)).toBe(true),
    };
  })(),

  'Skull Bash': {
    1: gen => {
      const h = duel(gen, ['skull bash'], snorlax());
      h.forceHit().forceNoCrit().fight(0);
      expect(h.player().stages.defense).toBe(0);
    },
    2: gen => {
      const h = duel(gen, ['skull bash'], snorlax());
      h.forceHit().forceNoCrit().fight(0);
      expect(h.player().stages.defense).toBe(1);
    },
  },

  // Thunder vs a Splash Snorlax with the accuracy roll forced to miss: rain skips the roll.
  Thunder: {
    2: gen => {
      const rain = duel(gen, ['thunder'], snorlax(), { field: { weather: 'RAIN' } });
      rain.forceMiss().forceNoCrit().fight(0);
      expect(dealt(rain, 1)).toHaveLength(1);
      const sun = duel(gen, ['thunder'], snorlax(), { field: { weather: 'SUN' } });
      sun.forceMiss().forceNoCrit().fight(0);
      expect(dealt(sun, 1)).toHaveLength(0);
    },
    3: gen => {
      const rain = duel(gen, ['thunder'], snorlax(), { field: { weather: 'RAIN' } });
      rain.forceMiss().forceNoCrit().fight(0);
      expect(dealt(rain, 1)).toHaveLength(1);
      // Sun: 50%, so a roll of 55 (a hit at 70%) misses.
      const sun = duel(gen, ['thunder'], snorlax(), { field: { weather: 'SUN' } });
      sun.rng.force('accuracy', 55);
      sun.forceNoCrit().fight(0);
      expect(dealt(sun, 1)).toHaveLength(0);
    },
  },

  'Solar Beam': {
    1: gen => {
      const h = duel(gen, ['solar beam'], snorlax(), { field: { weather: 'SUN' } });
      h.forceHit().forceNoCrit().fight(0);
      expect(texts(h)).toContain('BULBASAUR absorbed light!');
      expect(h.battle.turn).toBe(3);
    },
    2: gen => {
      const h = duel(gen, ['solar beam'], snorlax(), { field: { weather: 'SUN' } });
      h.forceHit().forceNoCrit().fight(0);
      expect(uses(h, 0)).toHaveLength(1);
      expect(dealt(h, 1)).toHaveLength(1);
      expect(h.battle.turn).toBe(2);
    },
  },

  'Double-Edge': (() => {
    const recoil = (gen, fraction) => {
      const h = duel(gen, ['double-edge'], snorlax());
      h.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).fight(0);
      const [hit] = dealt(h, 1);
      expect(dealt(h, 0, 'recoil')).toEqual([Math.max(1, Math.floor(hit * fraction))]);
    };
    return { 2: gen => recoil(gen, 1 / 4), 3: gen => recoil(gen, 1 / 3) };
  })(),

  Struggle: (() => {
    const recoil = (gen, fraction) => {
      const h = duel(gen, ['struggle'], snorlax());
      h.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).fight(0);
      const [hit] = dealt(h, 1);
      expect(dealt(h, 0, 'recoil')).toEqual([Math.max(1, Math.floor(hit * fraction))]);
    };
    return { 1: gen => recoil(gen, 1 / 2), 2: gen => recoil(gen, 1 / 4) };
  })(),

  'Jump Kick': (() => {
    /** Crash damage after a miss, and the damage a hit would have done (max roll, no crit). */
    const crash = gen => {
      const hit = duel(gen, ['jump kick'], snorlax(), { species: 'hitmonlee' });
      hit.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).fight(0);
      const miss = duel(gen, ['jump kick'], snorlax(), { species: 'hitmonlee' });
      miss.forceMiss().forceNoCrit().forceRoll(maxRoll(gen)).fight(0);
      return { would: dealt(hit, 1)[0], crashed: dealt(miss, 0, 'crash')[0] };
    };
    return {
      1: gen => expect(crash(gen).crashed).toBe(1),
      2: gen => {
        const { would, crashed } = crash(gen);
        expect(crashed).toBe(Math.max(1, Math.floor(would / 8)));
      },
      3: gen => {
        const { would, crashed } = crash(gen);
        expect(crashed).toBe(Math.max(1, Math.floor(would / 2)));
      },
    };
  })(),

  'Dizzy Punch': (() => {
    const confused = gen => {
      const h = duel(gen, ['dizzy punch'], snorlax());
      h.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).forceEffect(true).force('confusionTurns', 3).fight(0);
      return h.enemy().hasTag('CONFUSED');
    };
    return { 1: gen => expect(confused(gen)).toBe(false), 2: gen => expect(confused(gen)).toBe(true) };
  })(),

  'Rock Slide': (() => {
    const flinched = gen => {
      const h = duel(gen, ['rock slide'], snorlax(['tackle']));
      h.forceHit(2).forceNoCrit(2).forceRoll(maxRoll(gen)).forceEffect(true).fight(0);
      return texts(h).includes('Wild SNORLAX flinched!');
    };
    return { 1: gen => expect(flinched(gen)).toBe(false), 2: gen => expect(flinched(gen)).toBe(true) };
  })(),

  'Tri Attack': (() => {
    const status = gen => {
      const h = duel(gen, ['tri attack'], snorlax());
      h.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).forceEffect(true).force('triAttack', 2).fight(0);
      return h.enemy().status;
    };
    return { 1: gen => expect(status(gen)).toBeNull(), 2: gen => expect(status(gen)).toBe('PARALYZED') };
  })(),

  'Low Kick': {
    2: gen => {
      const h = duel(gen, ['low kick'], snorlax(['tackle']));
      h.forceHit(2).forceNoCrit(2).forceRoll(maxRoll(gen)).forceEffect(true).fight(0);
      expect(texts(h)).toContain('Wild SNORLAX flinched!');
    },
    3: gen => {
      // Snorlax weighs 460 kg: 120 power, so far more than a 50-power kick; no flinch.
      const kick = duel(gen, ['low kick'], snorlax(['tackle']));
      kick.forceHit(2).forceNoCrit(2).forceRoll(maxRoll(gen), maxRoll(gen)).forceEffect(true).fight(0);
      expect(texts(kick)).not.toContain('Wild SNORLAX flinched!');
      const tackle = duel(gen, ['tackle'], snorlax());
      tackle.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).fight(0);
      expect(dealt(kick, 1)[0]).toBeGreaterThan(dealt(tackle, 1)[0] * 3);
    },
  },

  'Body Slam': (() => {
    const status = gen => {
      const h = duel(gen, ['body slam'], { level: 60 });
      h.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).forceEffect(true).fight(0);
      return h.enemy().status;
    };
    return { 1: gen => expect(status(gen)).toBeNull(), 2: gen => expect(status(gen)).toBe('PARALYZED') };
  })(),

  Reflect: {
    1: gen => {
      const h = duel(gen, ['reflect']);
      h.fight(0);
      expect(h.player().hasTag('REFLECT_GEN1')).toBe(true);
      expect(h.battle.field.player.conditions.REFLECT).toBeUndefined();
    },
    2: gen => {
      const h = duel(gen, ['reflect']);
      h.fight(0);
      expect(h.player().hasTag('REFLECT_GEN1')).toBe(false);
      expect(h.battle.field.player.conditions.REFLECT).toBeTruthy();
    },
  },

  Spikes: (() => {
    const layers = gen => {
      const h = duel(gen, ['spikes'], {}, { species: 'cloyster' });
      h.fight(0).fight(0);
      return h;
    };
    return {
      2: gen => expect(texts(layers(gen))).toContain('But it failed!'),
      3: gen => {
        const h = layers(gen);
        expect(texts(h)).not.toContain('But it failed!');
        expect(h.battle.field.enemy.conditions.SPIKES.layers).toBe(2);
      },
    };
  })(),

  Protect: (() => {
    /** Second Protect in a row with the 'protect' roll at `roll` of `range`. */
    const second = (gen, roll) => {
      const h = duel(gen, ['protect']);
      h.fight(0);
      h.force('protect', roll).fight(0);
      return count(h, 'BULBASAUR protected itself!') === 2;
    };
    return {
      // Gen 2: succeeds when a 0–255 roll is under 255 / 2 = 127.
      2: gen => {
        expect(second(gen, 126)).toBe(true);
        expect(second(gen, 127)).toBe(false);
      },
      // Gen 3: a 16-bit roll up to 65535 / 2 = 32767.
      3: gen => {
        expect(second(gen, 32767)).toBe(true);
        expect(second(gen, 32768)).toBe(false);
      },
    };
  })(),

  'Vital Throw': (() => {
    const order = gen => {
      // Machop is faster than a level 40 Snorlax.
      const h = duel(gen, ['vital throw'], snorlax(['tackle'], 40), { species: 'machop' });
      h.forceMiss().forceHit().forceNoCrit(2).forceRoll(maxRoll(gen), maxRoll(gen)).fight(0);
      expect(dealt(h, 1)).toHaveLength(1);
      return before(h, 'MACHOP used VITAL THROW!', 'Wild SNORLAX used TACKLE!');
    };
    return { 2: gen => expect(order(gen)).toBe(true), 3: gen => expect(order(gen)).toBe(false) };
  })(),

  Rest: (() => {
    const turns = gen => {
      const h = duel(gen, ['rest'], {}, { spec: { hp: 10 } });
      h.fight(0);
      expect(h.player().status).toBe('SLEEP');
      return h.player().statusTurns;
    };
    return { 1: gen => expect(turns(gen)).toBe(2), 2: gen => expect(turns(gen)).toBe(3) };
  })(),

  Conversion: {
    1: gen => {
      const h = duel(gen, ['conversion'], { species: 'geodude' }, { species: 'porygon' });
      h.forceHit().fight(0);
      expect(h.player().types).toEqual(['ROCK', 'GROUND']);
    },
    2: gen => {
      const h = duel(gen, ['conversion', 'ember'], { species: 'geodude' }, { species: 'porygon' });
      h.forceHit().fight(0);
      expect(h.player().types).toEqual(['FIRE']);
    },
  },

  'Pay Day': (() => {
    const coins = gen => {
      const h = duel(gen, ['pay day'], snorlax(), { species: 'meowth', level: 20 });
      h.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).fight(0);
      return h.events('coins').map(e => e.amount);
    };
    return { 1: gen => expect(coins(gen)).toEqual([40]), 3: gen => expect(coins(gen)).toEqual([100]) };
  })(),

  Psywave: (() => {
    const psywave = (gen, roll) => {
      const h = duel(gen, ['psywave'], snorlax(), { species: 'abra' });
      h.forceHit().force('psywave', roll).fight(0);
      return dealt(h, 1)[0];
    };
    return {
      // Gen 1/2: a roll from 1 to 1.5 × level − 1 (re-rolled while 0).
      1: gen => expect(psywave(gen, 30)).toBe(30),
      // Gen 3: level × (roll × 10 + 50) / 100.
      3: gen => expect(psywave(gen, 10)).toBe(75),
    };
  })(),

  Fissure: (() => {
    /** Level 50 Bulbasaur against a faster, lower level Jolteon. */
    const vsFaster = gen => {
      const h = duel(gen, ['guillotine'], { species: 'jolteon', level: 40 });
      h.forceHit().fight(0);
      return h;
    };
    return {
      1: gen => expect(texts(vsFaster(gen))).toContain('But it failed!'),
      2: gen => {
        expect(texts(vsFaster(gen))).toContain("It's a one-hit KO!");
        const h = duel(gen, ['guillotine'], { level: 60 }, { level: 20 });
        h.forceHit().fight(0);
        expect(texts(h)).toContain('But it failed!');
      },
      3: gen => {
        expect(texts(vsFaster(gen))).toContain("It's a one-hit KO!");
        const h = duel(gen, ['guillotine'], { species: 'geodude', level: 20, spec: { ability: 'Sturdy' } });
        h.forceHit().fight(0);
        expect(texts(h)).not.toContain("It's a one-hit KO!");
        expect(h.enemy().hp).toBe(h.enemy().maxHp);
      },
    };
  })(),

  'Morning Sun': (() => {
    const healed = gen => {
      const h = duel(gen, ['synthesis'], {}, { field: { weather: 'SUN' }, spec: { hp: 1 } });
      h.fight(0);
      return { hp: h.player().hp, max: h.player().maxHp };
    };
    return {
      2: gen => {
        const { hp, max } = healed(gen);
        expect(hp).toBe(max);
      },
      3: gen => {
        const { hp, max } = healed(gen);
        expect(hp).toBe(1 + Math.floor(max * 20 / 30));
      },
    };
  })(),

  'Hidden Power': (() => {
    /** All IVs 14: Gen 2 reads DVs (Attack/Defense low bits 2 → Grass); Gen 3 IV low bits 0 → Fighting. */
    const ivs = { hp: 14, attack: 14, defense: 14, spAttack: 14, spDefense: 14, speed: 14 };
    const vsGhost = gen => {
      const h = duel(gen, ['hidden power'], { species: 'gastly', level: 60 }, { spec: { ivs } });
      h.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).fight(0);
      return h;
    };
    return {
      2: gen => expect(dealt(vsGhost(gen), 1)).toHaveLength(1),
      3: gen => expect(texts(vsGhost(gen))).toContain("It doesn't affect Wild GASTLY…"),
    };
  })(),

  'Dream Eater': (() => {
    const asleep = { spec: { status: 'SLEEP', statusTurns: 4 } };
    const vsSub = (gen, move, foe = {}) => {
      const h = duel(gen, [move], { level: 40, ...foe }, { spec: { hp: 10 } });
      enemySub(h, 30);
      h.forceHit().forceNoCrit().forceRoll(maxRoll(gen)).fight(0);
      return h;
    };
    return {
      1: gen => {
        for (const move of ['dream eater', 'mega drain']) {
          const h = vsSub(gen, move, asleep);
          expect(texts(h)).not.toContain("BULBASAUR's attack missed!");
          expect(h.events('substitute:damage')).toHaveLength(1);
        }
      },
      2: gen => {
        for (const move of ['dream eater', 'giga drain']) {
          const h = vsSub(gen, move, asleep);
          expect(texts(h)).toContain("BULBASAUR's attack missed!");
          expect(h.enemy().getTag('SUBSTITUTE').hp).toBe(30);
          expect(h.events('heal')).toEqual([]);
        }
      },
      3: gen => {
        const d = vsSub(gen, 'dream eater', asleep);
        expect(texts(d)).toContain("Wild RATTATA wasn't affected!");
        expect(d.enemy().getTag('SUBSTITUTE').hp).toBe(30);
        const g = vsSub(gen, 'giga drain');
        const lost = g.events('substitute:damage')[0].amount;
        expect(g.events('heal').map(e => e.amount)).toEqual([Math.max(1, Math.floor(lost / 2))]);
      },
    };
  })(),

  'Future Sight': (() => {
    /** Future Sight in a sandstorm; it lands at the end of the third turn. */
    const land = gen => {
      const h = duel(gen, ['future sight', 'splash'], snorlax(), { field: { weather: 'SANDSTORM' } });
      h.fight(0).fight(1).forceHit().forceRoll(maxRoll(gen)).fight(1);
      expect(dealt(h, 1, 'futureSight')).toHaveLength(1);
      return h;
    };
    return {
      2: gen => {
        const h = land(gen);
        expect(texts(h)).toContain('BULBASAUR foresaw an attack!');
        const hit = 'Wild SNORLAX was hit by FUTURE SIGHT!';
        expect(texts(h)).toContain(hit);
        expect(texts(h).lastIndexOf(hit)).toBeLessThan(texts(h).lastIndexOf('Wild SNORLAX is buffeted by the sandstorm!'));
      },
      3: gen => {
        const h = land(gen);
        const hit = 'Wild SNORLAX took the FUTURE SIGHT attack!';
        expect(texts(h)).toContain(hit);
        expect(texts(h).lastIndexOf('Wild SNORLAX is buffeted by the sandstorm!')).toBeLessThan(texts(h).lastIndexOf(hit));
      },
    };
  })(),

  // ─── Switching and fleeing ───
  Whirlwind: {
    1: gen => {
      const h = duel(gen, ['whirlwind']);
      h.fight(0);
      expect(texts(h)).toContain('Wild RATTATA was blown away!');
      expect(h.battle.outcome).toBe('fled');
      const t = duel(gen, ['whirlwind'], { bench: [mon('pidgey', 20, ['splash'])] }, { type: 'trainer' });
      t.fight(0);
      expect(texts(t).some(x => /RATTATA is unaffected!$/.test(x))).toBe(true);
    },
    2: gen => {
      // Bulbasaur is faster, but Whirlwind's −1 priority makes it move last: it works.
      const h = duel(gen, ['whirlwind'], { bench: [mon('pidgey', 20, ['splash'])] }, { type: 'trainer' });
      h.fight(0);
      expect(before(h, 'Foe RATTATA used SPLASH!', 'BULBASAUR used WHIRLWIND!')).toBe(true);
      expect(h.enemy().name).toBe('PIDGEY');
      // Both chose Whirlwind: the faster Bulbasaur moves first and fails.
      const f = duel(gen, ['whirlwind'], { moves: ['whirlwind'], bench: [mon('pidgey', 20, ['splash'])] }, { type: 'trainer' });
      f.fight(0);
      expect(f.enemy().name).toBe('RATTATA');
    },
    3: gen => {
      const h = duel(gen, ['whirlwind'], { bench: [mon('pidgey', 20, ['splash'])] }, { type: 'trainer', level: 5 });
      h.forceHit().force('forceOut', 0).fight(0);
      expect(texts(h)).toContain('But it failed!');
      const s = duel(gen, ['whirlwind'], { species: 'octillery', spec: { ability: 'SUCTION_CUPS' }, bench: [mon('pidgey', 20, ['splash'])] }, { type: 'trainer' });
      s.forceHit().fight(0);
      expect(texts(s).some(x => /anchors itself with SUCTION CUPS!$/.test(x))).toBe(true);
      expect(s.enemy().name).toBe('OCTILLERY');
    },
  },
  Substitute: {
    1: gen => {
      const h = duel(gen, ['substitute']);
      h.player().hp = h.player().maxHp >> 2;
      h.fight(0);
      expect(h.events('faint').map(e => e.battlerIndex)).toEqual([0]);
      const s = duel(gen, ['substitute'], { moves: ['thunder wave'] });
      s.forceHit().fight(0);
      expect(s.player().status).toBe('PARALYZED');
      const t = duel(gen, ['substitute'], { moves: ['poison powder'] }, { species: 'pidgeot' });
      t.forceHit().fight(0);
      expect(texts(t)).toContain("It didn't affect PIDGEOT!");
      expect(t.player().status).toBeNull();
    },
    2: gen => {
      const h = duel(gen, ['substitute']);
      h.player().hp = h.player().maxHp >> 2;
      h.fight(0);
      expect(texts(h)).toContain('It was too weak to make a SUBSTITUTE!');
      const s = duel(gen, ['substitute'], { moves: ['thunder wave'] });
      s.forceHit().fight(0);
      expect(s.player().status).toBeNull();
    },
  },
  Wrap: {
    1: gen => {
      // bindTurns 0: one repeat (two attacks). The foe can't move until the lock ends.
      const h = duel(gen, ['wrap', 'splash']);
      h.forceHit().force('bindTurns', 0).fight(0);
      // FIGHT continues the attack whatever move is picked.
      expect(h.request.slots[0].continuing).toEqual({ moveIndex: 0 });
      h.fight(1);
      expect(count(h, "Wild RATTATA can't move!")).toBe(2);
      expect(count(h, "BULBASAUR's attack continues!")).toBe(1);
      const hits = dealt(h, 1);
      expect(hits).toHaveLength(2);
      expect(hits[1]).toBe(hits[0]);
      expect(h.player().moves[0].pp).toBe(h.player().moves[0].maxPp - 1);
      expect(h.request.kind).toBe('commands');
      h.fight(1);
      expect(texts(h)).toContain('Wild RATTATA used SPLASH!');
    },
    2: gen => {
      const h = duel(gen, ['wrap']);
      h.forceHit().fight(0);
      expect(texts(h)).toContain('Wild RATTATA used SPLASH!');
      expect(dealt(h, 1, 'bind')).toHaveLength(1);
      expect(h.enemy().hasTag('BOUND')).toBe(true);
    },
  },
  Teleport: {
    1: gen => {
      const h = duel(gen, ['teleport'], {}, { level: 5 });
      h.force('forceOut', 0).fight(0);
      expect(texts(h)).toContain('But it failed!');
      const ok = duel(gen, ['teleport']);
      ok.fight(0);
      expect(texts(ok)).toContain('BULBASAUR ran from battle!');
    },
    2: gen => {
      // Rattata (faster here) uses Mean Look first.
      const h = duel(gen, ['teleport'], { moves: ['mean look'] }, { level: 5 });
      h.forceHit().force('forceOut', 30).fight(0);
      expect(texts(h)).toContain('But it failed!');
      const wild = duel(gen, ['splash'], { level: 5, moves: ['teleport'] });
      wild.fight(0);
      expect(texts(wild)).toContain('Wild RATTATA fled from battle!');
      expect(wild.battle.outcome).toBe('fled');
    },
    3: gen => {
      const h = duel(gen, ['teleport'], {}, { level: 5 });
      h.fight(0);
      expect(h.battle.outcome).toBe('run');
      const tag = duel(gen, ['teleport'], { species: 'wobbuffet', spec: { ability: 'SHADOW_TAG' } });
      tag.fight(0);
      expect(texts(tag)).toContain("Wild WOBBUFFET's SHADOW TAG made it ineffective!");
    },
    8: gen => {
      const h = duel(gen, ['teleport'], {}, { type: 'trainer', bench: [mon('pidgey', 20, ['splash'])] });
      h.fight(0);
      expect(h.request).toMatchObject({ kind: 'switch', reason: 'pivot' });
      const wild = duel(gen, ['splash'], { moves: ['teleport'] });
      wild.fight(0);
      expect(wild.battle.outcome).toBe('fled');
    },
  },
  Pursuit: (() => {
    const paralysedPursuer = gen => {
      const h = duel(gen, ['splash'], { moves: ['pursuit'], spec: { status: 'PARALYZED' } }, { bench: [mon('pidgey', 20, ['splash'])] });
      h.forceParalysis(true).forceNoCrit().forceRoll(maxRoll(gen)).switchTo(1);
      return h;
    };
    return {
      2: gen => {
        const h = paralysedPursuer(gen);
        expect(texts(h)).toContain("Wild RATTATA is paralyzed! It can't move!");
        expect(dealt(h, 0)).toEqual([]);
      },
      3: gen => {
        const h = paralysedPursuer(gen);
        expect(dealt(h, 0)).toHaveLength(1);
        expect(before(h, 'Wild RATTATA used PURSUIT!', 'Go! PIDGEY!')).toBe(true);
      },
    };
  })(),
  'Beat Up': (() => {
    const beatUp = (gen, force) => {
      const h = duel(gen, ['beat up'], { spec: { item: 'bright_powder' } }, { type: 'trainer', bench: [mon('pidgey', 20, ['splash'])] });
      force(h);
      h.forceNoCrit(2).fight(0);
      return h;
    };
    return {
      2: gen => {
        const h = beatUp(gen, x => x.forceMiss().forceHit());
        expect(texts(h)).toEqual(expect.arrayContaining(["BULBASAUR's attack!", "PIDGEY's attack!"]));
        expect(texts(h).some(x => /attack missed/i.test(x))).toBe(true);
        expect(dealt(h, 1)).toHaveLength(1);
      },
      3: gen => {
        const miss = beatUp(gen, x => x.forceMiss());
        expect(dealt(miss, 1)).toEqual([]);
        expect(texts(miss)).not.toContain("PIDGEY's attack!");
        const hit = beatUp(gen, x => x.forceHit());
        expect(dealt(hit, 1)).toHaveLength(2);
      },
    };
  })(),
};

// ─── Tests ──────────────────────────────────────────────────────────────────

const ACTIVE = GEN_DIFFERENCES.filter(d => !d.pending);

describe('generation differences', () => {
  for (const entry of ACTIVE) {
    const key = entry.moves[0];
    describe(`${entry.moves.join(', ')}`, () => {
      for (const gen of entry.gens) {
        const run = SCENARIOS[key]?.[gen];
        (run ? test : test.skip)(`Gen ${gen}: ${entry.rules[gen]}`, () => run(gen));
      }
    });
  }
});

describe('GEN_DIFFERENCES coverage', () => {
  test('every implemented entry has a scenario for each of its generations', () => {
    const missing = ACTIVE.flatMap(d => d.gens.filter(g => !SCENARIOS[d.moves[0]]?.[g]).map(g => `${d.moves[0]} Gen ${g}`));
    expect(missing).toEqual([]);
  });

  test('every scenario belongs to a registry entry and generation', () => {
    const extra = Object.entries(SCENARIOS).flatMap(([key, gens]) => Object.keys(gens)
      .filter(g => !ACTIVE.some(d => d.moves[0] === key && d.gens.includes(Number(g))))
      .map(g => `${key} Gen ${g}`));
    expect(extra).toEqual([]);
  });
});
