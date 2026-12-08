import { getMoveDef, VOLATILE, metronomeMoves } from '@spriteworld/pokemon-data';
import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * One battle test per Gen 1–3 move (ids 1–354), in Gen 3 (pokeemerald) rules. Behaviour that
 * changes between generations is tested per generation in GenDifferences.test.js.
 *
 * The coverage test at the bottom fails when a move has neither a test in MOVE_TESTS nor an
 * entry in PENDING (the milestone that implements it). Implementing a pending move means
 * moving it from PENDING to MOVE_TESTS.
 *
 * Default battle: the player's Mew (level 60) against a wild Kangaskhan (level 50, Early Bird,
 * using Splash). Mew is faster. Ghost moves use a Mew foe, since Kangaskhan is Normal.
 */

// ─── Battle helpers ─────────────────────────────────────────────────────────

/**
 * A started harness that records every rng call ({ n, label }) in `h.rolls(label)`.
 * @param {string[]} moves - the player's moves
 * @param {object} [o]
 * @param {object} [o.foe] - { species, level, moves, spec, bench }
 */
function battle(moves, o = {}) {
  const foe = o.foe ?? {};
  const h = new BattleHarness({
    generation: 3,
    type: o.type ?? 'wild',
    field: o.field ?? {},
    player: [mon(o.species ?? 'mew', o.level ?? 60, moves, o.spec ?? {}), ...(o.bench ?? [])],
    enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], foe.spec ?? {}), ...(foe.bench ?? [])],
    seed: 1,
  });
  const calls = [];
  const rng = h.battle.rng;
  const int = rng.int.bind(rng);
  rng.int = (n, label, stream) => {
    calls.push({ n, label });
    return int(n, label, stream);
  };
  h.rolls = label => calls.filter(c => c.label === label);
  return h.start();
}

/**
 * Use `name` (player move 0) for one turn: accuracy hits, no crits, max damage rolls.
 * `o.effect` forces secondary effects; `o.force` = { label: [values] }; `o.more` = other moves.
 */
function use(name, o = {}) {
  const h = battle([name, ...(o.more ?? ['splash'])], o);
  h.forceHit(o.hits ?? 2).forceNoCrit(6).forceRoll(...Array(6).fill(0));
  if (o.effect) h.forceEffect(true, 4);
  for (const [label, values] of Object.entries(o.force ?? {})) h.force(label, ...values);
  o.before?.(h);
  h.fight(o.moveIndex ?? 0);
  return h;
}

const texts = h => h.messages();
const dealt = (h, battlerIndex = 1, cause = 'move') => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === cause).map(e => e.amount);
const healed = (h, battlerIndex = 0) => h.events('heal').filter(e => e.battlerIndex === battlerIndex).map(e => e.amount);
const uses = (h, battlerIndex = 0) => h.events('move:use').filter(e => e.battlerIndex === battlerIndex);
/** The battlers by party slot 0, fainted or not. */
const userMon = h => h.battle.field.player.party[0];
const foeMon = h => h.battle.field.enemy.party[0];
/** Whether a volatile was added to battler `battlerIndex` (it may have ended since). */
const added = (h, battlerIndex, tag) => h.events('volatile:add')
  .some(e => e.battlerIndex === battlerIndex && e.tag === (VOLATILE[tag] ?? tag));
const stagesOf = b => Object.fromEntries(Object.entries(b.stages).filter(([, v]) => v !== 0));
const before = (h, a, b) => {
  const t = texts(h);
  return t.includes(a) && t.includes(b) && t.indexOf(a) < t.indexOf(b);
};
const MEW_FOE = { species: 'mew', level: 50 };
/** A faster foe that acts first with `moves[0]`. */
const fastFoe = (moves, extra = {}) => ({ species: 'jolteon', level: 60, moves, ...extra });
/** A slower foe that attacks back. */
const slowFoe = moves => ({ moves });

// ─── Checks (each returns a test body taking the move name) ─────────────────

/** Damages the foe and does nothing else. */
const hits = (o = {}) => name => {
  const h = use(name, o);
  expect(dealt(h)).toHaveLength(1);
  expect(h.enemy().status).toBeNull();
  expect(stagesOf(h.enemy())).toEqual({});
  expect(stagesOf(h.player())).toEqual({});
  expect(h.enemy().hasTag('CONFUSED')).toBe(false);
};

/** High crit ratio: the Gen 3 crit roll is out of 8, not 16. */
const highCrit = (o = {}) => name => {
  const h = use(name, o);
  expect(h.rolls('crit')[0].n).toBe(8);
};

/** Never misses: no accuracy roll, hits a +6 evasion foe. */
const alwaysHits = (o = {}) => name => {
  const h = battle([name], o);
  h.enemy().stages.evasion = 6;
  h.forceMiss().forceNoCrit().fight(0);
  expect(dealt(h)).toHaveLength(1);
  expect(h.rolls('accuracy')).toHaveLength(0);
};

/** Positive priority: beats a faster foe's Tackle. */
const movesFirst = (o = {}) => name => {
  const h = use(name, { ...o, foe: fastFoe(['tackle']) });
  expect(before(h, `MEW used ${name.toUpperCase()}!`, 'Wild JOLTEON used TACKLE!')).toBe(true);
};

/** Negative priority: moves after a slower foe's Tackle. */
const movesLast = (o = {}) => name => {
  const h = use(name, { foe: slowFoe(['tackle']), ...o });
  expect(before(h, `Wild ${foeMon(h).name} used TACKLE!`, `${userMon(h).name} used ${name.toUpperCase()}!`)).toBe(true);
};

const foeStages = (stages, o = {}) => name => {
  const h = use(name, o);
  expect(dealt(h)).toHaveLength(0);
  expect(stagesOf(h.enemy())).toEqual(stages);
};
const userStages = (stages, o = {}) => name => {
  const h = use(name, o);
  expect(stagesOf(h.player())).toEqual(stages);
};
const hitFoeStages = (stages, o = {}) => name => {
  const h = use(name, { effect: true, ...o });
  expect(dealt(h)).toHaveLength(1);
  expect(stagesOf(h.enemy())).toEqual(stages);
};
const hitUserStages = (stages, o = {}) => name => {
  const h = use(name, { effect: true, ...o });
  expect(dealt(h)).toHaveLength(1);
  expect(stagesOf(h.player())).toEqual(stages);
};

const foeStatus = (status, o = {}) => name => {
  const h = use(name, o);
  expect(dealt(h)).toHaveLength(0);
  expect(h.enemy().status).toBe(status);
};
const hitStatus = (status, o = {}) => name => {
  const h = use(name, { effect: true, ...o });
  expect(dealt(h)).toHaveLength(1);
  expect(h.enemy().status).toBe(status);
};

const confuses = (o = {}) => name => {
  const h = use(name, o);
  expect(h.enemy().hasTag('CONFUSED')).toBe(true);
};
const hitConfuses = (o = {}) => name => {
  const h = use(name, { effect: true, ...o });
  expect(dealt(h)).toHaveLength(1);
  expect(h.enemy().hasTag('CONFUSED')).toBe(true);
};

/** The slower foe flinches and loses its Tackle. */
const flinches = (o = {}) => name => {
  const h = use(name, { effect: true, ...o, foe: { ...(o.foe ?? {}), moves: ['tackle'] } });
  expect(texts(h)).toContain(`Wild ${h.enemy().name} flinched!`);
  expect(uses(h, 1)).toHaveLength(0);
};

/** Hits `count` times (multiHit rolls forced). */
const multiHit = (count, rolls = []) => name => {
  const h = use(name, { force: { multiHit: rolls } });
  expect(dealt(h)).toHaveLength(count);
  expect(texts(h)).toContain(`Hit ${count} time(s)!`);
};

/** The user heals half of the damage dealt. */
const drains = (o = {}) => name => {
  const h = use(name, { spec: { hp: 1 }, ...o });
  const [hit] = dealt(h);
  expect(healed(h)).toEqual([Math.max(1, Math.floor(hit / 2))]);
};

const recoils = fraction => name => {
  const h = use(name);
  const [hit] = dealt(h);
  expect(dealt(h, 0, 'recoil')).toEqual([Math.max(1, Math.floor(hit * fraction))]);
};

const fixedDamage = (amount, o = {}) => name => expect(dealt(use(name, o))).toEqual([amount]);

/** One-hit KO against a lower level foe. */
const ohko = () => name => {
  const h = use(name);
  expect(texts(h)).toContain("It's a one-hit KO!");
  expect(foeMon(h).hp).toBe(0);
};

/** Heals half max HP from 1 HP. */
const healsHalf = (o = {}) => name => {
  const h = use(name, { spec: { hp: 1 }, ...o });
  expect(h.player().hp).toBe(1 + Math.floor(h.player().maxHp / 2));
};

/** A charge turn, then the hit on the next turn for one PP. */
const charges = (o = {}) => name => {
  const h = use(name, o);
  expect(dealt(h)).toHaveLength(1);
  expect(h.battle.turn).toBe(3);
  expect(h.player().moves[0].pp).toBe(h.player().moves[0].maxPp - 1);
};

/** Off the field on the charge turn: the slower foe's Tackle misses, then the move hits. */
const semiInvulnerable = (o = {}) => name => {
  const h = use(name, { ...o, foe: slowFoe(['tackle']) });
  expect(dealt(h, 0)).toHaveLength(1);
  expect(dealt(h)).toHaveLength(1);
  expect(h.events('move:miss').filter(e => e.battlerIndex === 1)).toHaveLength(1);
};

/** Hits a foe that is in the air / underground (the foe is faster and charges first). */
const hitsSemiInvulnerable = (foeMove, o = {}) => name => {
  const foe = foeMove === 'dig' ? 'dugtrio' : 'pidgeot';
  const h = use(name, { ...o, foe: fastFoe([foeMove], { species: foe, level: 75 }) });
  expect(before(h, `Wild ${foe.toUpperCase()} used ${foeMove.toUpperCase()}!`, `MEW used ${name.toUpperCase()}!`)).toBe(true);
  expect(dealt(h)).toHaveLength(1);
};

/** Forces a recharge turn (played without a new command). */
const recharges = () => name => {
  const h = use(name);
  expect(texts(h)).toContain('MEW must recharge!');
  expect(uses(h)).toHaveLength(1);
  expect(h.battle.turn).toBe(3);
};

const weather = w => name => expect(use(name).battle.field.weather).toBe(w);
const sideCondition = (condition, side = 'player') => name => {
  expect(use(name).battle.field[side].conditions[condition]).toBeTruthy();
};
const foeTag = (tag, o = {}) => name => expect(added(use(name, o), 1, tag)).toBe(true);
const userTag = (tag, o = {}) => name => expect(added(use(name, o), 0, tag)).toBe(true);

/** Damage of `name` against the default foe under two setups; returns [a, b]. */
const compare = (name, a, b) => [dealt(use(name, a))[0], dealt(use(name, b))[0]];

/** A then B: every check runs. */
const all = (...checks) => name => checks.forEach(c => c(name));

// ─── Tests: move name → test body ───────────────────────────────────────────

const MOVE_TESTS = {
  // ─── Plain damage ─────────────────────────────────────────────────────────
  pound: hits(),
  'mega punch': hits(),
  scratch: hits(),
  'vice grip': hits(),
  cut: hits(),
  'wing attack': hits(),
  slam: hits(),
  'vine whip': hits(),
  'mega kick': hits(),
  'horn attack': hits(),
  tackle: hits(),
  'water gun': hits(),
  'hydro pump': hits(),
  surf: hits(),
  peck: hits(),
  'drill peck': hits(),
  strength: hits(),
  'rock throw': hits(),
  'egg bomb': hits(),
  waterfall: hits(),
  megahorn: hits(),
  'hyper voice': hits(),
  'dragon claw': hits(),
  earthquake: all(hits(), hitsSemiInvulnerable('dig')),
  magnitude: name => {
    const h = use(name, { force: { magnitude: [99] } });
    expect(texts(h)).toContain('MAGNITUDE 10!');
    expect(dealt(h)).toHaveLength(1);
  },
  gust: all(hits(), hitsSemiInvulnerable('fly')),
  'sky uppercut': all(hits(), hitsSemiInvulnerable('fly')),
  'hidden power': hits(),
  'low kick': name => {
    // Power from the target's weight: Kangaskhan (80 kg) takes 80, Snorlax (460 kg) 120.
    const [light, heavy] = [use(name), use(name, { foe: { species: 'snorlax', level: 50 } })];
    expect(dealt(light)).toHaveLength(1);
    expect(dealt(heavy)).toHaveLength(1);
  },

  // ─── Critical hits and priority ───────────────────────────────────────────
  'karate chop': highCrit(),
  'razor leaf': highCrit(),
  crabhammer: highCrit(),
  slash: highCrit(),
  aeroblast: highCrit(),
  'cross chop': highCrit(),
  'air cutter': highCrit(),
  'leaf blade': highCrit(),
  'quick attack': movesFirst(),
  'mach punch': movesFirst(),
  'extreme speed': movesFirst(),
  swift: alwaysHits(),
  'feint attack': alwaysHits(),
  'shadow punch': alwaysHits({ foe: MEW_FOE }),
  'aerial ace': alwaysHits(),
  'magical leaf': alwaysHits(),
  'shock wave': alwaysHits(),
  'vital throw': all(alwaysHits(), movesLast()),

  // ─── Damage + status ──────────────────────────────────────────────────────
  'fire punch': hitStatus('BURNED'),
  ember: hitStatus('BURNED'),
  flamethrower: hitStatus('BURNED'),
  'fire blast': hitStatus('BURNED'),
  'heat wave': hitStatus('BURNED'),
  'blaze kick': all(hitStatus('BURNED'), highCrit()),
  'ice punch': hitStatus('FROZEN'),
  'ice beam': hitStatus('FROZEN'),
  blizzard: hitStatus('FROZEN'),
  'powder snow': hitStatus('FROZEN'),
  'thunder punch': hitStatus('PARALYZED'),
  'body slam': hitStatus('PARALYZED'),
  'thunder shock': hitStatus('PARALYZED'),
  thunderbolt: hitStatus('PARALYZED'),
  lick: hitStatus('PARALYZED', { foe: MEW_FOE }),
  'zap cannon': hitStatus('PARALYZED'),
  spark: hitStatus('PARALYZED'),
  'dragon breath': hitStatus('PARALYZED'),
  thunder: all(hitStatus('PARALYZED'), hitsSemiInvulnerable('fly')),
  'poison sting': hitStatus('POISONED'),
  smog: hitStatus('POISONED'),
  sludge: hitStatus('POISONED'),
  'sludge bomb': hitStatus('POISONED'),
  'poison tail': all(hitStatus('POISONED'), highCrit()),
  'poison fang': hitStatus('TOXIC'),
  'secret power': hitStatus('PARALYZED'),
  'flame wheel': all(hitStatus('BURNED'), name => {
    // Thaws a frozen user, which then attacks.
    const h = use(name, { spec: { status: 'FROZEN' }, force: { thaw: [255] } });
    expect(h.player().status).toBeNull();
    expect(dealt(h)).toHaveLength(1);
  }),
  'sacred fire': all(hitStatus('BURNED'), name => {
    const h = use(name, { spec: { status: 'FROZEN' }, force: { thaw: [255] } });
    expect(h.player().status).toBeNull();
    expect(dealt(h)).toHaveLength(1);
  }),
  'tri attack': name => {
    const got = [0, 1, 2].map(r => use(name, { effect: true, force: { triAttack: [r] } }).enemy().status);
    expect(got.sort()).toEqual(['BURNED', 'FROZEN', 'PARALYZED']);
  },
  twineedle: name => {
    const h = use(name, { effect: true });
    expect(dealt(h)).toHaveLength(2);
    expect(h.enemy().status).toBe('POISONED');
  },

  // ─── Status moves ─────────────────────────────────────────────────────────
  'stun spore': foeStatus('PARALYZED'),
  'thunder wave': foeStatus('PARALYZED'),
  glare: foeStatus('PARALYZED'),
  sing: foeStatus('SLEEP'),
  'sleep powder': foeStatus('SLEEP'),
  hypnosis: foeStatus('SLEEP'),
  'lovely kiss': foeStatus('SLEEP'),
  spore: foeStatus('SLEEP'),
  'grass whistle': foeStatus('SLEEP'),
  'poison powder': foeStatus('POISONED'),
  'poison gas': foeStatus('POISONED'),
  toxic: foeStatus('TOXIC'),
  'will-o-wisp': foeStatus('BURNED'),
  supersonic: confuses(),
  'confuse ray': confuses(),
  'sweet kiss': confuses(),
  'teeter dance': confuses(),
  flatter: all(confuses(), foeStages({ spAttack: 1 })),
  swagger: all(confuses(), foeStages({ attack: 2 })),
  psybeam: hitConfuses(),
  confusion: hitConfuses(),
  'dizzy punch': hitConfuses(),
  'dynamic punch': hitConfuses(),
  'signal beam': hitConfuses(),
  'water pulse': hitConfuses(),

  // ─── Stat stages ──────────────────────────────────────────────────────────
  meditate: userStages({ attack: 1 }),
  sharpen: userStages({ attack: 1 }),
  howl: userStages({ attack: 1 }),
  'swords dance': userStages({ attack: 2 }),
  harden: userStages({ defense: 1 }),
  withdraw: userStages({ defense: 1 }),
  barrier: userStages({ defense: 2 }),
  'acid armor': userStages({ defense: 2 }),
  'iron defense': userStages({ defense: 2 }),
  growth: userStages({ spAttack: 1 }),
  'tail glow': userStages({ spAttack: 2 }),
  amnesia: userStages({ spDefense: 2 }),
  agility: userStages({ speed: 2 }),
  'double team': userStages({ evasion: 1 }),
  'bulk up': userStages({ attack: 1, defense: 1 }),
  'calm mind': userStages({ spAttack: 1, spDefense: 1 }),
  'cosmic power': userStages({ defense: 1, spDefense: 1 }),
  'dragon dance': userStages({ attack: 1, speed: 1 }),
  'defense curl': all(userStages({ defense: 1 }), userTag('DEFENSE_CURL')),
  minimize: all(userStages({ evasion: 1 }), userTag('MINIMIZED')),
  growl: foeStages({ attack: -1 }),
  'tail whip': foeStages({ defense: -1 }),
  leer: foeStages({ defense: -1 }),
  'string shot': foeStages({ speed: -1 }),
  'sand attack': foeStages({ accuracy: -1 }),
  smokescreen: foeStages({ accuracy: -1 }),
  kinesis: foeStages({ accuracy: -1 }),
  flash: foeStages({ accuracy: -1 }),
  'sweet scent': foeStages({ evasion: -1 }),
  screech: foeStages({ defense: -2 }),
  charm: foeStages({ attack: -2 }),
  'feather dance': foeStages({ attack: -2 }),
  'cotton spore': foeStages({ speed: -2 }),
  'scary face': foeStages({ speed: -2 }),
  'fake tears': foeStages({ spDefense: -2 }),
  'metal sound': foeStages({ spDefense: -2 }),
  tickle: foeStages({ attack: -1, defense: -1 }),
  'aurora beam': hitFoeStages({ attack: -1 }),
  acid: hitFoeStages({ defense: -1 }),
  'iron tail': hitFoeStages({ defense: -1 }),
  'rock smash': hitFoeStages({ defense: -1 }),
  'crush claw': hitFoeStages({ defense: -1 }),
  'mud-slap': hitFoeStages({ accuracy: -1 }),
  octazooka: hitFoeStages({ accuracy: -1 }),
  'muddy water': hitFoeStages({ accuracy: -1 }),
  psychic: hitFoeStages({ spDefense: -1 }),
  crunch: hitFoeStages({ spDefense: -1 }),
  'shadow ball': hitFoeStages({ spDefense: -1 }, { foe: MEW_FOE }),
  'luster purge': hitFoeStages({ spDefense: -1 }),
  'mist ball': hitFoeStages({ spAttack: -1 }),
  'bubble beam': hitFoeStages({ speed: -1 }),
  constrict: hitFoeStages({ speed: -1 }),
  bubble: hitFoeStages({ speed: -1 }),
  'icy wind': hitFoeStages({ speed: -1 }),
  'rock tomb': hitFoeStages({ speed: -1 }),
  'mud shot': hitFoeStages({ speed: -1 }),
  'metal claw': hitUserStages({ attack: 1 }),
  'meteor mash': hitUserStages({ attack: 1 }),
  'steel wing': hitUserStages({ defense: 1 }),
  'ancient power': hitUserStages({ attack: 1, defense: 1, spAttack: 1, spDefense: 1, speed: 1 }),
  'silver wind': hitUserStages({ attack: 1, defense: 1, spAttack: 1, spDefense: 1, speed: 1 }),
  overheat: hitUserStages({ spAttack: -2 }),
  'psycho boost': hitUserStages({ spAttack: -2 }),
  superpower: hitUserStages({ attack: -1, defense: -1 }),
  haze: name => {
    const h = battle([name]);
    h.player().stages.attack = 2;
    h.enemy().stages.evasion = -3;
    h.fight(0);
    expect(stagesOf(h.player())).toEqual({});
    expect(stagesOf(h.enemy())).toEqual({});
    expect(texts(h)).toContain('All stat changes were eliminated!');
  },
  'psych up': name => {
    const h = battle([name]);
    h.enemy().stages.attack = 2;
    h.enemy().stages.speed = -1;
    h.fight(0);
    expect(stagesOf(h.player())).toEqual({ attack: 2, speed: -1 });
  },
  'belly drum': name => {
    const h = use(name);
    expect(h.player().stages.attack).toBe(6);
    expect(h.player().hp).toBe(h.player().maxHp - Math.floor(h.player().maxHp / 2));
  },
  memento: name => {
    const h = use(name);
    expect(userMon(h).hp).toBe(0);
    expect(stagesOf(h.enemy())).toEqual({ attack: -2, spAttack: -2 });
  },
  curse: name => {
    const h = use(name);
    expect(stagesOf(h.player())).toEqual({ attack: 1, defense: 1, speed: -1 });
    const ghost = use(name, { species: 'gengar' });
    expect(ghost.enemy().hasTag('CURSED')).toBe(true);
    expect(ghost.player().hp).toBe(ghost.player().maxHp - Math.floor(ghost.player().maxHp / 2));
  },
  'focus energy': name => {
    const h = battle([name, 'tackle']);
    h.forceHit().fight(0).forceNoCrit().forceHit().fight(1);
    expect(h.player().hasTag('FOCUS_ENERGY')).toBe(true);
    expect(h.rolls('crit')[0].n).toBe(4);
  },

  // ─── Multi-hit ────────────────────────────────────────────────────────────
  'double slap': multiHit(5, [3, 3]),
  'comet punch': multiHit(5, [3, 3]),
  'fury attack': multiHit(5, [3, 3]),
  'pin missile': multiHit(5, [3, 3]),
  'spike cannon': multiHit(5, [3, 3]),
  barrage: multiHit(5, [3, 3]),
  'fury swipes': multiHit(5, [3, 3]),
  'bone rush': multiHit(5, [3, 3]),
  'arm thrust': multiHit(2, [0]),
  'bullet seed': multiHit(3, [1]),
  'icicle spear': multiHit(4, [2, 2]),
  'rock blast': multiHit(5, [3, 3]),
  'double kick': multiHit(2),
  bonemerang: multiHit(2),
  'triple kick': name => {
    const h = use(name, { hits: 3 });
    const [a, b, c] = dealt(h);
    expect(dealt(h)).toHaveLength(3);
    expect(a < b && b < c).toBe(true);
  },

  // ─── Fixed damage ─────────────────────────────────────────────────────────
  'dragon rage': fixedDamage(40),
  'sonic boom': fixedDamage(20),
  'seismic toss': fixedDamage(60),
  'night shade': fixedDamage(60, { foe: MEW_FOE }),
  psywave: fixedDamage(90, { force: { psywave: [10] } }),
  'super fang': name => {
    const h = battle([name]);
    const hp = h.enemy().hp;
    h.forceHit().fight(0);
    expect(dealt(h)).toEqual([Math.floor(hp / 2)]);
  },
  endeavor: name => expect(use(name, { spec: { hp: 30 } }).enemy().hp).toBe(30),
  'false swipe': name => {
    const h = use(name, { foe: { spec: { hp: 1 } } });
    expect(h.enemy().hp).toBe(1);
  },
  guillotine: ohko(),
  'horn drill': ohko(),
  fissure: ohko(),
  'sheer cold': ohko(),

  // ─── Drain, recoil, self-KO ───────────────────────────────────────────────
  absorb: drains(),
  'mega drain': drains(),
  'leech life': drains(),
  'giga drain': drains(),
  'dream eater': name => {
    drains({ foe: { spec: { status: 'SLEEP', statusTurns: 4 } } })(name);
    expect(texts(use(name))).toContain("Wild KANGASKHAN wasn't affected!");
  },
  'take down': recoils(1 / 4),
  submission: recoils(1 / 4),
  struggle: recoils(1 / 4),
  'double-edge': recoils(1 / 3),
  'volt tackle': recoils(1 / 3),
  'jump kick': name => {
    const h = battle([name]);
    h.forceMiss().forceNoCrit().forceRoll(0).fight(0);
    expect(dealt(h, 0, 'crash')).toHaveLength(1);
    expect(texts(h)).toContain('MEW kept going and crashed!');
  },
  'high jump kick': name => {
    const h = battle([name]);
    h.forceMiss().forceNoCrit().forceRoll(0).fight(0);
    expect(dealt(h, 0, 'crash')).toHaveLength(1);
  },
  'self-destruct': name => {
    const h = use(name);
    expect(dealt(h)).toHaveLength(1);
    expect(userMon(h).hp).toBe(0);
  },
  explosion: name => {
    const h = use(name);
    expect(dealt(h)).toHaveLength(1);
    expect(userMon(h).hp).toBe(0);
  },

  // ─── Flinch ───────────────────────────────────────────────────────────────
  'rolling kick': flinches(),
  headbutt: flinches(),
  bite: flinches(),
  'bone club': flinches(),
  'rock slide': flinches(),
  'hyper fang': flinches(),
  stomp: flinches(),
  'needle arm': flinches(),
  astonish: flinches({ foe: MEW_FOE }),
  extrasensory: flinches(),
  twister: all(flinches(), hitsSemiInvulnerable('fly')),
  'fake out': name => {
    flinches()(name);
    const h = use(name);
    h.forceHit().fight(0);
    expect(texts(h)).toContain('But it failed!');
  },
  snore: name => {
    flinches({ spec: { status: 'SLEEP', statusTurns: 4 } })(name);
    expect(texts(use(name))).toContain('But it failed!');
  },

  // ─── Multi-turn ───────────────────────────────────────────────────────────
  'hyper beam': recharges(),
  'blast burn': recharges(),
  'hydro cannon': recharges(),
  'frenzy plant': recharges(),
  'razor wind': charges(),
  'solar beam': all(charges(), name => {
    const h = use(name, { field: { weather: 'SUN' } });
    expect(dealt(h)).toHaveLength(1);
    expect(h.battle.turn).toBe(2);
  }),
  'skull bash': all(charges(), userStages({ defense: 1 })),
  'sky attack': all(charges(), highCrit({ hits: 1 })),
  fly: semiInvulnerable(),
  dig: semiInvulnerable(),
  dive: semiInvulnerable(),
  bounce: all(semiInvulnerable(), name => {
    const h = use(name, { effect: true });
    expect(h.enemy().status).toBe('PARALYZED');
  }),
  thrash: name => {
    const h = use(name, { force: { rampageTurns: [0] } });
    expect(uses(h)).toHaveLength(2);
    expect(h.player().hasTag('CONFUSED')).toBe(true);
  },
  'petal dance': name => {
    const h = use(name, { force: { rampageTurns: [0] } });
    expect(uses(h)).toHaveLength(2);
    expect(h.player().hasTag('CONFUSED')).toBe(true);
  },
  outrage: name => {
    const h = use(name, { force: { rampageTurns: [0] } });
    expect(uses(h)).toHaveLength(2);
    expect(h.player().hasTag('CONFUSED')).toBe(true);
  },
  rollout: name => {
    const h = use(name, { hits: 5, foe: { species: 'snorlax', level: 60 } });
    const [a, b] = dealt(h);
    expect(uses(h).length).toBeGreaterThan(1);
    expect(b).toBeGreaterThan(a * 1.7);
  },
  'ice ball': name => {
    const h = use(name, { hits: 5, foe: { species: 'snorlax', level: 60 } });
    const [a, b] = dealt(h);
    expect(b).toBeGreaterThan(a * 1.7);
  },
  'fury cutter': name => {
    const h = use(name);
    h.forceHit().forceNoCrit().forceRoll(0).fight(0);
    const [a, b] = dealt(h);
    expect(b).toBeGreaterThan(a * 1.7);
  },
  uproar: name => {
    // Locked in for 2–5 turns, played without new commands.
    const h = use(name, { hits: 5, force: { uproarTurns: [0] } });
    expect(added(h, 0, 'UPROAR')).toBe(true);
    expect(uses(h).length).toBeGreaterThan(1);
  },

  // ─── Power formulas ───────────────────────────────────────────────────────
  facade: name => {
    const [healthy, poisoned] = compare(name, {}, { spec: { status: 'POISONED' } });
    expect(poisoned).toBeGreaterThan(healthy * 1.8);
  },
  'smelling salts': name => {
    const [healthy, paralyzed] = compare(name, {}, { foe: { spec: { status: 'PARALYZED' } } });
    expect(paralyzed).toBeGreaterThan(healthy * 1.8);
    expect(use(name, { foe: { spec: { status: 'PARALYZED' } } }).enemy().status).toBeNull();
  },
  revenge: all(movesLast(), name => {
    const [calm, hit] = compare(name, {}, { foe: slowFoe(['tackle']) });
    expect(hit).toBeGreaterThan(calm * 1.6);
  }),
  'focus punch': all(name => {
    expect(dealt(use(name))).toHaveLength(1);
    const h = use(name, { foe: slowFoe(['tackle']) });
    expect(dealt(h)).toHaveLength(0);
  }),
  eruption: name => {
    const [full, half] = compare(name, {}, { spec: { hp: 80 } });
    expect(full).toBeGreaterThan(half * 1.5);
  },
  'water spout': name => {
    const [full, half] = compare(name, {}, { spec: { hp: 80 } });
    expect(full).toBeGreaterThan(half * 1.5);
  },
  flail: name => {
    const [full, low] = compare(name, {}, { spec: { hp: 1 } });
    expect(low).toBeGreaterThan(full * 4);
  },
  reversal: name => {
    const [full, low] = compare(name, {}, { spec: { hp: 1 } });
    expect(low).toBeGreaterThan(full * 4);
  },
  return: name => {
    const [low, high] = compare(name, { spec: { friendship: 0 } }, { spec: { friendship: 255 } });
    expect(high).toBeGreaterThan(low * 5);
  },
  frustration: name => {
    const [low, high] = compare(name, { spec: { friendship: 255 } }, { spec: { friendship: 0 } });
    expect(high).toBeGreaterThan(low * 5);
  },
  'weather ball': name => {
    const h = use(name, { field: { weather: 'RAIN' } });
    expect(h.events('move:hit')[0].moveType).toBe('WATER');
    const [plain, rain] = compare(name, {}, { field: { weather: 'RAIN' } });
    expect(rain).toBeGreaterThan(plain * 2);
  },
  present: name => {
    expect(dealt(use(name, { force: { present: [0] } }))).toHaveLength(1);
    const h = use(name, { force: { present: [210] }, foe: { spec: { hp: 10 } } });
    expect(dealt(h)).toHaveLength(0);
    expect(healed(h, 1)).toHaveLength(1);
  },
  'pay day': name => expect(use(name).events('coins').map(e => e.amount)).toEqual([300]),
  'spit up': name => {
    const h = battle(['stockpile', name]);
    h.fight(0).forceHit().forceNoCrit().fight(1);
    expect(dealt(h)).toHaveLength(1);
    expect(h.player().hasTag('STOCKPILE')).toBe(false);
  },
  swallow: name => {
    const h = battle(['stockpile', name], { spec: { hp: 1 } });
    h.fight(0).fight(1);
    expect(healed(h)).toHaveLength(1);
    expect(h.player().hasTag('STOCKPILE')).toBe(false);
  },
  stockpile: name => {
    const h = use(name);
    expect(texts(h)).toContain('MEW STOCKPILED 1!');
  },

  // ─── Healing ──────────────────────────────────────────────────────────────
  recover: healsHalf(),
  'slack off': healsHalf(),
  'soft-boiled': healsHalf(),
  'milk drink': healsHalf(),
  'morning sun': healsHalf(),
  synthesis: healsHalf(),
  moonlight: healsHalf(),
  rest: name => {
    const h = use(name, { spec: { hp: 1, status: 'POISONED' } });
    expect(h.player().hp).toBe(h.player().maxHp);
    expect(h.player().status).toBe('SLEEP');
  },
  'pain split': name => {
    const h = battle([name], { spec: { hp: 1 } });
    const total = 1 + h.enemy().hp;
    h.forceHit().fight(0);
    expect(h.player().hp).toBe(Math.min(h.player().maxHp, Math.floor(total / 2)));
    expect(h.enemy().hp).toBe(Math.floor(total / 2));
  },
  'heal bell': name => expect(use(name, { spec: { status: 'POISONED' } }).player().status).toBeNull(),
  aromatherapy: name => expect(use(name, { spec: { status: 'POISONED' } }).player().status).toBeNull(),
  refresh: name => expect(use(name, { spec: { status: 'PARALYZED' } }).player().status).toBeNull(),
  ingrain: userTag('INGRAIN'),
  'leech seed': foeTag('SEEDED'),

  // ─── Protection and reactions ─────────────────────────────────────────────
  protect: name => {
    const h = use(name, { foe: slowFoe(['tackle']) });
    expect(texts(h)).toContain('MEW protected itself!');
    expect(dealt(h, 0)).toHaveLength(0);
  },
  detect: name => {
    const h = use(name, { foe: slowFoe(['tackle']) });
    expect(texts(h)).toContain('MEW protected itself!');
    expect(dealt(h, 0)).toHaveLength(0);
  },
  endure: name => {
    const h = use(name, { spec: { hp: 1 }, foe: fastFoe(['tackle']) });
    expect(texts(h)).toContain('MEW endured the hit!');
    expect(h.player().hp).toBe(1);
  },
  counter: name => {
    const h = use(name, { foe: slowFoe(['tackle']) });
    expect(dealt(h)).toEqual([dealt(h, 0)[0] * 2]);
  },
  'mirror coat': name => {
    const h = use(name, { foe: slowFoe(['ember']) });
    expect(dealt(h)).toEqual([dealt(h, 0)[0] * 2]);
  },
  bide: name => {
    const h = use(name, { hits: 4, foe: slowFoe(['tackle']) });
    const taken = dealt(h, 0);
    expect(dealt(h)).toEqual([2 * (taken[0] + taken[1])]);
  },
  rage: name => {
    const h = use(name, { more: ['tackle'], foe: slowFoe(['tackle']) });
    expect(h.player().stages.attack).toBe(1);
  },
  'destiny bond': userTag('DESTINY_BOND'),
  grudge: userTag('GRUDGE'),

  // ─── Restrictions and volatiles ───────────────────────────────────────────
  disable: name => expect(use(name, { foe: fastFoe(['tackle']) }).enemy().getTag('DISABLED')).toMatchObject({ moveId: 33 }),
  encore: foeTag('ENCORE', { foe: fastFoe(['tackle']) }),
  taunt: foeTag('TAUNT'),
  torment: foeTag('TORMENT'),
  imprison: userTag('IMPRISON'),
  spite: name => {
    const h = use(name, { foe: fastFoe(['tackle']) });
    const slot = h.enemy().moves[0];
    expect(slot.maxPp - slot.pp).toBeGreaterThanOrEqual(3);
  },
  'mean look': foeTag('TRAPPED'),
  'spider web': foeTag('TRAPPED'),
  block: foeTag('TRAPPED'),
  wrap: foeTag('BOUND'),
  bind: foeTag('BOUND'),
  'fire spin': foeTag('BOUND'),
  clamp: foeTag('BOUND'),
  whirlpool: foeTag('BOUND'),
  'sand tomb': foeTag('BOUND'),
  attract: foeTag('INFATUATED', { species: 'nidoking' }),
  nightmare: foeTag('NIGHTMARE', { foe: { spec: { status: 'SLEEP', statusTurns: 4 } } }),
  yawn: name => {
    // Drowsy now, asleep at the end of the next turn.
    const h = use(name);
    expect(added(h, 1, 'YAWN')).toBe(true);
    h.fight(1);
    expect(h.enemy().status).toBe('SLEEP');
  },
  foresight: foeTag('FORESIGHT'),
  'odor sleuth': foeTag('FORESIGHT'),
  'lock-on': userTag('LOCK_ON'),
  'mind reader': userTag('LOCK_ON'),
  'perish song': name => {
    const h = use(name);
    expect(h.player().hasTag('PERISH_SONG')).toBe(true);
    expect(h.enemy().hasTag('PERISH_SONG')).toBe(true);
  },
  charge: userTag('CHARGED'),
  'mud sport': userTag('MUD_SPORT'),
  'water sport': userTag('WATER_SPORT'),
  'helping hand': name => expect(texts(use(name))).toContain('But it failed!'),

  // ─── Field ────────────────────────────────────────────────────────────────
  'rain dance': weather('RAIN'),
  'sunny day': weather('SUN'),
  sandstorm: weather('SANDSTORM'),
  hail: weather('HAIL'),
  reflect: sideCondition('REFLECT'),
  'light screen': sideCondition('LIGHT_SCREEN'),
  mist: sideCondition('MIST'),
  safeguard: sideCondition('SAFEGUARD'),
  spikes: sideCondition('SPIKES', 'enemy'),
  'brick break': name => {
    const h = use(name, { foe: fastFoe(['reflect']) });
    expect(texts(h)).toContain('The wall shattered!');
    expect(h.battle.field.enemy.conditions.REFLECT).toBeUndefined();
  },
  'rapid spin': name => {
    const h = use(name, { foe: fastFoe(['leech seed']) });
    expect(texts(h)).toContain('MEW shed LEECH SEED!');
    expect(h.player().hasTag('SEEDED')).toBe(false);
  },

  // ─── Types ────────────────────────────────────────────────────────────────
  conversion: name => {
    const h = use(name, { species: 'porygon', more: ['ember'] });
    expect(h.player().types).toEqual(['FIRE']);
  },
  'conversion 2': name => {
    const h = use(name, { foe: fastFoe(['tackle']) });
    expect(['ROCK', 'STEEL', 'GHOST']).toContain(h.player().types[0]);
  },
  camouflage: name => expect(use(name).player().types).toEqual(['NORMAL']),
  splash: name => expect(texts(use(name))).toContain('But nothing happened!'),

  // ─── Substitute (more in Substitute.test.js) ──────────────────────────────
  substitute: name => {
    const h = use(name, { foe: slowFoe(['tackle']) });
    expect(texts(h)).toContain('MEW made a SUBSTITUTE!');
    expect(texts(h)).toContain('The SUBSTITUTE took damage for MEW!');
    expect(dealt(h, 0, 'substitute')).toEqual([Math.floor(h.player().maxHp / 4)]);
    expect(dealt(h, 0)).toEqual([]);
  },
  'future sight': name => {
    const h = use(name);
    expect(texts(h)).toContain('MEW foresaw an attack!');
    expect(dealt(h)).toEqual([]);
    h.fight(1).forceHit().forceRoll(0).fight(1);
    expect(texts(h)).toContain('Wild KANGASKHAN took the FUTURE SIGHT attack!');
    expect(dealt(h, 1, 'futureSight')).toHaveLength(1);
  },
  'doom desire': name => {
    const h = use(name);
    expect(texts(h)).toContain('MEW chose DOOM DESIRE as its destiny!');
    h.fight(1).forceHit().forceRoll(0).fight(1);
    expect(texts(h)).toContain('Wild KANGASKHAN took the DOOM DESIRE attack!');
    expect(dealt(h, 1, 'futureSight')).toHaveLength(1);
  },
  wish: name => {
    const h = use(name, { spec: { hp: 10 } });
    expect(healed(h)).toEqual([]);
    h.fight(1);
    expect(texts(h)).toContain("MEW's WISH came true!");
    expect(healed(h)).toEqual([Math.floor(h.player().maxHp / 2)]);
  },
  // Singles: Follow Me has nothing to redirect (doubles: InterceptMoves.test.js).
  'follow me': name => {
    const h = use(name);
    expect(texts(h)).toContain('MEW became the center of attention!');
  },
  'magic coat': name => {
    const h = use(name, { foe: slowFoe(['thunder wave']) });
    expect(texts(h)).toContain("Wild KANGASKHAN's THUNDER WAVE was bounced back by MAGIC COAT!");
    expect(foeMon(h).status).toBe('PARALYZED');
  },
  snatch: name => {
    const h = use(name, { foe: slowFoe(['swords dance']) });
    expect(texts(h)).toContain("MEW SNATCHED Wild KANGASKHAN's move!");
    expect(stagesOf(h.player())).toEqual({ attack: 2 });
  },
  // Moves that use another move (more in CalledMoves.test.js).
  metronome: name => {
    const h = use(name, { force: { metronome: [metronomeMoves(3).indexOf(33)] } });
    expect(texts(h)).toContain('MEW used TACKLE!');
    expect(dealt(h)).toHaveLength(1);
  },
  'mirror move': name => {
    const h = use(name, { foe: { species: 'jolteon', level: 60, moves: ['growl'] } });
    expect(texts(h)).toContain('MEW used GROWL!');
    expect(stagesOf(foeMon(h))).toEqual({ attack: -1 });
  },
  'sleep talk': name => {
    const h = use(name, { more: ['tackle'], spec: { status: 'SLEEP', statusTurns: 4 } });
    expect(texts(h)).toContain('MEW used TACKLE!');
    expect(dealt(h)).toHaveLength(1);
  },
  assist: name => {
    const h = use(name, { type: 'trainer', bench: [mon('pikachu', 30, ['growl'])] });
    expect(texts(h)).toContain('MEW used GROWL!');
  },
  'nature power': name => {
    const h = use(name);
    expect(texts(h)).toContain('NATURE POWER turned into SWIFT!');
    expect(dealt(h)).toHaveLength(1);
  },
  // Moves that copy from the target (more in CopyMoves.test.js). A fast foe moves first.
  mimic: name => {
    const h = use(name, { foe: fastFoe(['growl']) });
    expect(texts(h)).toContain('MEW learned GROWL!');
    expect(h.player().moves[0].id).toBe(45);
  },
  sketch: name => {
    const h = use(name, { species: 'smeargle', foe: fastFoe(['growl']) });
    expect(texts(h)).toContain('SMEARGLE SKETCHED GROWL!');
    expect(userMon(h).toSpec().moves[0].id).toBe(45);
  },
  transform: name => {
    const h = use(name);
    expect(texts(h)).toContain('MEW transformed into KANGASKHAN!');
    expect(h.player().species.id).toBe(h.enemy().species.id);
  },
  'role play': name => {
    const h = use(name);
    expect(texts(h)).toContain("MEW copied Wild KANGASKHAN's EARLY BIRD!");
  },
  'skill swap': name => {
    const h = use(name);
    expect(texts(h)).toContain('MEW swapped abilities with its opponent!');
    expect(h.enemy().ability).toBe('SYNCHRONIZE');
  },
  thief: name => {
    const h = use(name, { foe: { spec: { item: 'leftovers' } } });
    expect(texts(h)).toContain("MEW stole Wild KANGASKHAN's LEFTOVERS!");
    expect(h.player().item).toBe('leftovers');
    expect(h.enemy().item).toBe(null);
  },
  covet: name => {
    const h = use(name, { foe: { spec: { item: 'leftovers' } } });
    expect(texts(h)).toContain("MEW stole Wild KANGASKHAN's LEFTOVERS!");
    expect(h.player().item).toBe('leftovers');
  },
  'knock off': name => {
    const h = use(name, { foe: { spec: { item: 'leftovers' } } });
    expect(texts(h)).toContain("MEW knocked off Wild KANGASKHAN's LEFTOVERS!");
    expect(h.enemy().item).toBe(null);
  },
  trick: name => {
    const h = use(name, { spec: { item: 'charcoal' }, foe: { spec: { item: 'leftovers' } } });
    expect(texts(h)).toEqual(expect.arrayContaining([
      'MEW switched items with its opponent!', 'MEW obtained LEFTOVERS.', 'Wild KANGASKHAN obtained CHARCOAL.',
    ]));
    expect(h.player().item).toBe('leftovers');
    expect(h.enemy().item).toBe('charcoal');
  },
  recycle: name => {
    const h = use(name, { before: hh => { hh.player().battleData.usedItem = 'sitrus_berry'; } });
    expect(texts(h)).toContain('MEW found one SITRUS BERRY!');
    expect(h.player().item).toBe('sitrus_berry');
  },

  // ─── Switching and fleeing (SwitchMoves.test.js has the details) ───
  whirlwind: name => {
    const h = use(name, { type: 'trainer', foe: { bench: [mon('pikachu', 30, ['splash'])] } });
    expect(texts(h)).toContain('Foe PIKACHU was dragged out!');
    expect(h.enemy().name).toBe('PIKACHU');
  },
  roar: name => {
    const h = use(name);
    expect(h.battle.outcome).toBe('fled');
  },
  teleport: name => {
    const h = use(name);
    expect(texts(h)).toContain('MEW fled from battle!');
    expect(h.battle.outcome).toBe('run');
  },
  'baton pass': name => {
    const h = battle(['swords dance', name], { bench: [mon('pikachu', 30, ['splash'])] });
    h.fight(0).fight(1);
    expect(h.request).toMatchObject({ kind: 'switch', reason: 'batonPass' });
    h.switchTo(1);
    expect(h.player().name).toBe('PIKACHU');
    expect(h.player().stages.attack).toBe(2);
  },
  pursuit: name => {
    const h = battle(['splash'], { bench: [mon('pikachu', 30, ['splash'])], foe: { moves: [name] } });
    h.forceNoCrit().forceRoll(0).switchTo(1);
    expect(before(h, 'MEW, come back!', 'Wild KANGASKHAN used PURSUIT!')).toBe(true);
    expect(before(h, 'Wild KANGASKHAN used PURSUIT!', 'Go! PIKACHU!')).toBe(true);
    expect(uses(h, 1)).toHaveLength(1);
  },
  'beat up': name => {
    const h = use(name, { bench: [mon('pikachu', 30, ['splash']), mon('rattata', 20, ['splash'], { status: 'POISONED' })] });
    expect(texts(h)).toEqual(expect.arrayContaining(["MEW's attack!", "PIKACHU's attack!"]));
    expect(texts(h)).not.toContain("RATTATA's attack!");
    expect(dealt(h)).toHaveLength(2);
  },
};

/** Moves not implemented yet, with the milestone that adds them (docs/ImplementationPlan.md). */
const PENDING = {};

// ─── Tests ──────────────────────────────────────────────────────────────────

const LAST_GEN3_MOVE = 354;
const GEN3_MOVES = Array.from({ length: LAST_GEN3_MOVE }, (_, i) => getMoveDef(i + 1, 3));
const pending = Object.entries(PENDING).flatMap(([milestone, names]) => names.map(n => [n, milestone]));

describe('every Gen 1–3 move (Gen 3 rules)', () => {
  for (const def of GEN3_MOVES) {
    const run = MOVE_TESTS[def.name];
    if (run) test(`${def.id} ${def.name}`, () => run(def.name));
  }
  for (const [name, milestone] of pending) test.todo(`${name} (${milestone})`);
});

describe('EveryMove coverage', () => {
  test('every Gen 1–3 move has a test or a pending milestone', () => {
    const missing = GEN3_MOVES.map(d => d.name).filter(n => !MOVE_TESTS[n] && !pending.some(([p]) => p === n));
    expect(missing).toEqual([]);
  });

  test('every test and pending entry names a Gen 1–3 move, once', () => {
    const names = new Set(GEN3_MOVES.map(d => d.name));
    expect(Object.keys(MOVE_TESTS).filter(n => !names.has(n))).toEqual([]);
    expect(pending.map(([n]) => n).filter(n => !names.has(n) || MOVE_TESTS[n])).toEqual([]);
  });
});
