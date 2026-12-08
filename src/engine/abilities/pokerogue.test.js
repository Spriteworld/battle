import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * PokeRogue's ability tests (test/tests/abilities/*.test.ts) for abilities that exist in Gen 3,
 * translated to this engine's harness with Gen 3 (pokeemerald) expectations. Where pokeemerald
 * differs from PokeRogue, the test checks pokeemerald's behaviour and says so; the list of
 * differences is in docs/PortingReference.md ("Abilities").
 * The player's level-60 Pokémon is faster than the level-50 wild foe unless noted.
 */
const duel = (moves, ability, foe = {}, o = {}) => new BattleHarness({
  generation: 3,
  type: o.type ?? 'wild',
  player: [mon(o.species ?? 'mew', o.level ?? 60, moves, { ability, ...(o.spec ?? {}) }), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], { ability: foe.ability ?? null, ...(foe.spec ?? {}) })],
  seed: 1,
}).start();

/** Fight with move `i`: hits, no crit, max roll. */
const hit = (h, i = 0) => h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(i);
const has = (h, fragment) => h.messages().some(m => m.includes(fragment));
const damageTo = (h, battlerIndex, cause = 'move') => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === cause).map(e => e.amount);
const ENEMY = 1;
const PLAYER = 0;

// ─── color-change.test.ts ───────────────────────────────────────────────────

describe('Color Change', () => {
  test('takes the type of a damaging move that hits it', () => {
    const h = duel(['ember'], null, { species: 'kecleon', ability: 'COLOR_CHANGE' });
    hit(h);
    expect(h.enemy().types).toEqual(['FIRE']);
    expect(h.messages()).toContain("Wild KECLEON's COLOR CHANGE made it the FIRE type!");
    expect(has(h, 'transformed into')).toBe(false);
  });

  test('does not change for a status move', () => {
    const h = duel(['growl'], null, { species: 'kecleon', ability: 'COLOR_CHANGE' });
    hit(h);
    expect(h.enemy().types).toEqual(['NORMAL']);
  });

  test('does not change for a move of a type it already has', () => {
    const h = duel(['tackle'], null, { species: 'kecleon', ability: 'COLOR_CHANGE' });
    hit(h);
    expect(h.events('types:change')).toEqual([]);
  });

  test('does not change when the hit lands on a Substitute', () => {
    const h = duel(['splash', 'ember'], null, { species: 'kecleon', ability: 'COLOR_CHANGE', moves: ['substitute'], level: 70 });
    hit(h, 0); // the faster Kecleon makes a Substitute
    hit(h, 1);
    expect(h.enemy().types).toEqual(['NORMAL']);
  });
});

// ─── early-bird.test.ts ─────────────────────────────────────────────────────

describe('Early Bird', () => {
  /** Turns spent asleep after Rest ("fast asleep" messages). */
  const restTurns = ability => {
    const h = duel(['rest', 'splash'], ability, {}, { spec: { hp: 50 } });
    h.fight(0);
    let turns = 0;
    for (let i = 0; i < 4; i++) {
      const before = h.messages().length;
      h.fight(1);
      if (h.messages().slice(before).some(m => m.includes('fast asleep'))) turns += 1;
    }
    return turns;
  };

  test('Rest sleep ends a turn sooner', () => {
    const plain = restTurns(null);
    expect(restTurns('EARLY_BIRD')).toBeLessThan(plain);
  });
});

// ─── flash-fire.test.ts ─────────────────────────────────────────────────────

describe('Flash Fire', () => {
  test('is immune to Fire-type moves', () => {
    const h = duel(['ember'], null, { ability: 'FLASH_FIRE' });
    hit(h);
    expect(damageTo(h, ENEMY)).toEqual([]);
  });

  test('does not activate when Protect blocks the move', () => {
    const h = duel(['splash'], null, { ability: 'FLASH_FIRE', moves: ['protect'], level: 70 }, { level: 40 });
    h.fight(0);
    const h2 = duel(['ember'], null, { ability: 'FLASH_FIRE', moves: ['protect'], level: 70 }, { level: 40 });
    hit(h2);
    expect(h2.enemy().hasTag('FLASH_FIRE')).toBe(false);
    expect(has(h2, 'protected itself')).toBe(true);
    expect(h.enemy().hasTag('FLASH_FIRE')).toBe(false);
  });

  test('is activated by Will-O-Wisp', () => {
    const h = duel(['will-o-wisp'], null, { ability: 'FLASH_FIRE' });
    hit(h);
    expect(h.enemy().status).toBeNull();
    expect(h.enemy().hasTag('FLASH_FIRE')).toBe(true);
  });

  test('pokeemerald: a frozen holder is hit (and thawed) instead', () => {
    // PokeRogue activates Flash Fire on a frozen holder; pokeemerald ABSORBING skips it.
    const h = duel(['ember'], null, { ability: 'FLASH_FIRE', spec: { status: 'FROZEN' } });
    hit(h);
    expect(damageTo(h, ENEMY)).toHaveLength(1);
    expect(h.enemy().status).toBeNull();
  });

  test('the boost is not passed by Baton Pass', () => {
    const h = duel(['ember', 'splash'], null, {
      ability: 'FLASH_FIRE', moves: ['baton-pass'], level: 70,
    }, { level: 40 });
    h.battle.field.enemy.party.push(h.battle.field.enemy.party[0]);
    hit(h, 1);
    expect(h.enemy().hasTag('FLASH_FIRE')).toBe(false);
  });

  test('boosts the holder\'s Fire moves by half', () => {
    const plain = duel(['splash'], null, { moves: ['ember'], level: 70, species: 'ninetales' }, { level: 40 });
    plain.forceHit().forceNoCrit().forceRoll(0).fight(0);
    const boosted = duel(['ember', 'splash'], null, { moves: ['ember'], level: 70, species: 'ninetales', ability: 'FLASH_FIRE' }, { level: 40 });
    // Turn 1: the faster Ninetales embers first, then takes Mew's Ember (Flash Fire on).
    boosted.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(0);
    boosted.forceHit().forceNoCrit().forceRoll(0).fight(1);
    const base = damageTo(plain, PLAYER)[0];
    const second = damageTo(boosted, PLAYER)[1];
    expect(second).toBeGreaterThan(base);
    // pokeemerald applies ×1.5 to the base damage before the +2 and STAB, so the final ratio is a little under 1.5.
    expect(second).toBeGreaterThan(base * 1.4);
  });

  test('pokeemerald: a missed Fire move does not activate it', () => {
    // PokeRogue activates it regardless of the accuracy check; pokeemerald checks absorbing
    // abilities in JumpIfMoveFailed, after accuracycheck.
    const h = duel(['ember'], null, { ability: 'FLASH_FIRE' });
    h.forceMiss().fight(0);
    expect(h.enemy().hasTag('FLASH_FIRE')).toBe(false);
    expect(has(h, 'missed')).toBe(true);
  });
});

// ─── forecast.test.ts ───────────────────────────────────────────────────────

describe('Forecast', () => {
  test('stays in Normal Form while Air Lock is on the field', () => {
    const h = duel(['splash'], 'FORECAST', { ability: 'AIR_LOCK', species: 'rayquaza' }, { species: 'castform', field: undefined });
    expect(h.player().types).toEqual(['NORMAL']);
  });

  test('has no effect on Pokémon other than Castform', () => {
    const h = duel(['splash'], 'FORECAST', { ability: 'DRIZZLE' });
    expect(h.player().types).toEqual(['PSYCHIC']);
  });

  test('goes back to Normal Form after switching out', () => {
    const h = duel(['splash'], 'FORECAST', { ability: 'DRIZZLE' }, { species: 'castform', bench: [mon('pidgey', 30, ['splash'])] });
    expect(h.player().types).toEqual(['WATER']);
    const castform = h.player();
    h.switchTo(1);
    expect(castform.types).toEqual(['NORMAL']);
    expect(castform.summon.form ?? null).toBeNull();
  });

  test('changes with the weather a move sets', () => {
    const h = duel(['sunny-day'], 'FORECAST', {}, { species: 'castform' });
    h.fight(0);
    expect(h.player().types).toEqual(['FIRE']);
    expect(h.messages()).toContain('CASTFORM transformed!');
  });
});

// ─── hustle.test.ts ─────────────────────────────────────────────────────────

describe('Hustle', () => {
  const firstHit = (ability, move) => {
    const h = duel([move], ability);
    hit(h);
    return damageTo(h, ENEMY)[0];
  };

  test('raises the damage of physical moves', () => {
    expect(firstHit('HUSTLE', 'tackle')).toBeGreaterThan(firstHit(null, 'tackle'));
  });

  test('does not affect special moves', () => {
    // Gen 3 splits physical / special by type: Swift (Normal) is physical, Water Gun is special.
    expect(firstHit('HUSTLE', 'water-gun')).toBe(firstHit(null, 'water-gun'));
  });

  test('lowers the accuracy of physical moves (100 → 80)', () => {
    const h = duel(['tackle'], 'HUSTLE');
    h.force('accuracy', 85).forceNoCrit().forceRoll(0).fight(0);
    expect(has(h, 'missed')).toBe(true);
  });
});

// ─── hyper-cutter.test.ts ───────────────────────────────────────────────────

describe('Hyper Cutter', () => {
  test('prevents Attack drops only', () => {
    const h = duel(['growl', 'tail-whip'], null, { ability: 'HYPER_CUTTER' });
    hit(h, 0);
    expect(h.enemy().stages.attack).toBe(0);
    expect(has(h, 'prevents ATTACK loss')).toBe(true);
    hit(h, 1);
    expect(h.enemy().stages.defense).toBe(-1);
  });
});

// ─── intimidate.test.ts ─────────────────────────────────────────────────────

describe('Intimidate', () => {
  test('lowers the Attack of every foe in a double battle', () => {
    const h = new BattleHarness({
      generation: 3, format: 'double', type: 'trainer', seed: 1,
      player: [mon('gyarados', 50, ['splash'], { ability: 'INTIMIDATE' }), mon('pidgey', 50, ['splash'])],
      enemy: [mon('kangaskhan', 50, ['splash'], { ability: null }), mon('rattata', 50, ['splash'], { ability: null })],
    }).start();
    expect(h.enemy(0).stages.attack).toBe(-1);
    expect(h.enemy(1).stages.attack).toBe(-1);
  });

  test('a foe behind a Substitute is not affected', () => {
    const h = duel(['splash'], null, { moves: ['substitute'], level: 70 }, { bench: [mon('gyarados', 50, ['splash'], { ability: 'INTIMIDATE' })] });
    h.fight(0);
    h.switchTo(1);
    expect(h.enemy().stages.attack).toBe(0);
  });

  test('Mist does not stop it', () => {
    const h = duel(['splash'], null, { moves: ['mist'], level: 70 }, { bench: [mon('gyarados', 50, ['splash'], { ability: 'INTIMIDATE' })] });
    h.fight(0);
    h.switchTo(1);
    expect(h.enemy().stages.attack).toBe(-1);
  });
});

// ─── liquid-ooze.test.ts ────────────────────────────────────────────────────

describe('Liquid Ooze', () => {
  test('a draining move hurts the attacker', () => {
    const h = duel(['giga-drain'], null, { ability: 'LIQUID_OOZE' }, { spec: { hp: 100 } });
    hit(h);
    expect(h.events('heal').filter(e => e.battlerIndex === PLAYER)).toEqual([]);
    expect(h.player().hp).toBeLessThan(100);
    expect(h.messages()).toContain('It sucked up the LIQUID OOZE!');
  });

  test('Dream Eater is not affected', () => {
    const h = duel(['dream-eater'], null, { ability: 'LIQUID_OOZE', spec: { status: 'SLEEP' } }, { spec: { hp: 100 } });
    h.battle.field.enemy.active(0).statusTurns = 5;
    hit(h);
    expect(h.player().hp).toBeGreaterThan(100);
  });
});

// ─── own-tempo.test.ts / oblivious.test.ts ──────────────────────────────────

describe('Own Tempo', () => {
  test('cures confusion when gained (Skill Swap)', () => {
    const h = duel(['skill-swap'], null, { ability: 'OWN_TEMPO', moves: ['confuse-ray'], level: 70 }, { level: 40 });
    h.force('confusionTurns', 3).forceConfusion(false).forceHit(2).fight(0);
    expect(h.player().ability).toBe('OWN_TEMPO');
    expect(h.player().hasTag('CONFUSED')).toBe(false);
  });

  test('blocks Confuse Ray', () => {
    const h = duel(['confuse-ray'], null, { ability: 'OWN_TEMPO' });
    hit(h);
    expect(h.enemy().hasTag('CONFUSED')).toBe(false);
    expect(has(h, 'prevents confusion')).toBe(true);
  });
});

describe('Oblivious', () => {
  test('blocks Attract', () => {
    const h = duel(['attract'], null, { ability: 'OBLIVIOUS', spec: { gender: 'female' } }, { spec: { gender: 'male' }, species: 'nidoking' });
    hit(h);
    expect(h.enemy().hasTag('INFATUATED')).toBe(false);
    expect(has(h, 'prevents romance')).toBe(true);
  });
});

// ─── pressure.test.ts ───────────────────────────────────────────────────────

describe('Pressure', () => {
  test('moves aimed at the holder use 1 more PP', () => {
    const h = duel(['tackle'], null, { ability: 'PRESSURE' });
    const pp = h.player().moves[0].pp;
    hit(h);
    expect(h.player().moves[0].pp).toBe(pp - 2);
  });

  test('PP does not go below 0', () => {
    const h = duel(['tackle'], null, { ability: 'PRESSURE' });
    h.player().moves[0].pp = 1;
    hit(h);
    expect(h.player().moves[0].pp).toBe(0);
  });

  test('self-targeting moves are not affected', () => {
    const h = duel(['swords-dance'], null, { ability: 'PRESSURE' });
    const pp = h.player().moves[0].pp;
    h.fight(0);
    expect(h.player().moves[0].pp).toBe(pp - 1);
  });

  test('pokeemerald: no message on switch-in', () => {
    // PokeRogue announces Pressure; Gen 3 has no Pressure switch-in text (added in Gen 4).
    const h = duel(['splash'], null, { ability: 'PRESSURE' });
    expect(has(h, 'PRESSURE')).toBe(false);
  });
});

// ─── sand-veil.test.ts ──────────────────────────────────────────────────────

describe('Sand Veil', () => {
  test('raises evasion in a sandstorm (100 → 80)', () => {
    const h = duel(['tackle'], null, { ability: 'SAND_VEIL' });
    h.battle.field.weather = 'SANDSTORM';
    h.force('accuracy', 85).forceNoCrit().forceRoll(0).fight(0);
    expect(has(h, 'missed')).toBe(true);
  });
});

// ─── serene-grace.test.ts ───────────────────────────────────────────────────

describe('Serene Grace', () => {
  test('doubles the chance of a secondary effect', () => {
    const roll = ability => {
      const h = duel(['headbutt'], ability, { moves: ['tackle'] });
      h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).force('effectChance', 45).fight(0);
      return h.messages().some(m => m.includes('flinched'));
    };
    expect(roll(null)).toBe(false);
    expect(roll('SERENE_GRACE')).toBe(true);
  });
});

// ─── shell-armor.test.ts ────────────────────────────────────────────────────

describe('Shell Armor', () => {
  test('stops critical hits', () => {
    const h = duel(['slash'], null, { ability: 'SHELL_ARMOR' });
    h.forceHit().forceCrit().forceRoll(0).fight(0);
    expect(has(h, 'critical hit')).toBe(false);
  });
});

// ─── shield-dust.test.ts ────────────────────────────────────────────────────

describe('Shield Dust', () => {
  test('stops secondary effects but not the damage', () => {
    const h = duel(['ember'], null, { ability: 'SHIELD_DUST' });
    h.forceHit().forceNoCrit().forceRoll(0).forceEffect(true).fight(0);
    expect(damageTo(h, ENEMY)).toHaveLength(1);
    expect(h.enemy().status).toBeNull();
  });
});

// ─── speed-boost.test.ts ────────────────────────────────────────────────────

describe('Speed Boost', () => {
  test('pokeemerald: still boosts after a failed escape', () => {
    // PokeRogue skips the boost after a failed run; pokeemerald only checks isFirstTurn.
    const h = duel(['splash'], 'SPEED_BOOST', { level: 90 }, { level: 10 });
    h.forceEscape(false).run();
    expect(h.player().stages.speed).toBe(1);
  });
});

// ─── status-immunity-ab-attrs.test.ts ───────────────────────────────────────

describe('status immunities', () => {
  test.each([
    ['LIMBER', 'body-slam', 'PARALYZED'],
    ['WATER_VEIL', 'ember', 'BURNED'],
    ['IMMUNITY', 'poison-sting', 'POISONED'],
    ['MAGMA_ARMOR', 'ice-beam', 'FROZEN'],
  ])('%s blocks the status of a damaging move without stopping the damage', (ability, move) => {
    const h = duel([move], null, { ability });
    h.forceHit().forceNoCrit().forceRoll(0).forceEffect(true).fight(0);
    expect(damageTo(h, ENEMY)).toHaveLength(1);
    expect(h.enemy().status).toBeNull();
  });

  test('a status is cured when the immunity is gained (Skill Swap)', () => {
    const h = duel(['skill-swap'], null, { ability: 'LIMBER' }, { spec: { status: 'PARALYZED' } });
    h.forceParalysis(false).forceHit().fight(0);
    expect(h.player().ability).toBe('LIMBER');
    expect(h.player().status).toBeNull();
    expect(has(h, 'cured its paralysis problem')).toBe(true);
  });
});

// ─── ability-contact-damage.test.ts ─────────────────────────────────────────

describe('contact damage', () => {
  test('Rough Skin does not hurt a non-contact attacker', () => {
    const h = duel(['swift'], null, { ability: 'ROUGH_SKIN' });
    hit(h);
    expect(damageTo(h, PLAYER, 'ability')).toEqual([]);
  });
});

// ─── synchronize.test.ts ────────────────────────────────────────────────────

describe('Synchronize', () => {
  test('does not trigger without a status', () => {
    const h = duel(['tackle'], null, { ability: 'SYNCHRONIZE' });
    hit(h);
    expect(h.player().status).toBeNull();
  });

  test('does not pass on sleep', () => {
    const h = duel(['spore'], null, { ability: 'SYNCHRONIZE' });
    hit(h);
    expect(h.enemy().status).toBe('SLEEP');
    expect(h.player().status).toBeNull();
  });

  test('passes Toxic back as regular poison', () => {
    const h = duel(['toxic'], null, { ability: 'SYNCHRONIZE' });
    hit(h);
    expect(h.enemy().status).toBe('TOXIC');
    expect(h.player().status).toBe('POISONED');
  });
});

// ─── trace.test.ts ──────────────────────────────────────────────────────────

describe('Trace', () => {
  test('copies the foe\'s ability', () => {
    const h = duel(['splash'], 'TRACE', { ability: 'STATIC' });
    expect(h.player().ability).toBe('STATIC');
  });

  test('pokeemerald: a traced Intimidate does not activate', () => {
    // PokeRogue activates the copied switch-in ability; Gen 3 Trace sets it without a switch-in.
    const h = duel(['splash'], 'TRACE', { ability: 'INTIMIDATE' });
    expect(h.player().ability).toBe('INTIMIDATE');
    expect(h.messages().filter(m => m.includes('cuts'))).toEqual(["Wild KANGASKHAN's INTIMIDATE cuts MEW's ATTACK!"]);
  });

  test('pokeemerald: can copy Trace', () => {
    // PokeRogue (Gen 4+) forbids tracing Trace; pokeemerald ABILITYEFFECT_TRACE only skips ABILITY_NONE.
    const h = duel(['splash'], 'TRACE', { ability: 'TRACE' });
    expect(h.player().ability).toBe('TRACE');
    expect(has(h, "MEW TRACED Wild KANGASKHAN's TRACE!")).toBe(true);
  });
});

// ─── volt-absorb.test.ts ────────────────────────────────────────────────────

describe('Volt Absorb', () => {
  test('does not activate on the holder\'s own Charge', () => {
    const h = duel(['charge'], 'VOLT_ABSORB');
    h.fight(0);
    expect(h.player().hasTag('CHARGED')).toBe(true);
    expect(h.events('heal')).toEqual([]);
  });

  test('pokeemerald: a missed Electric move does not activate it', () => {
    const h = duel(['thunderbolt'], null, { ability: 'VOLT_ABSORB', spec: { hp: 50 } });
    h.forceMiss().fight(0);
    expect(h.events('heal')).toEqual([]);
  });

  test('a semi-invulnerable holder is not affected', () => {
    const h = duel(['splash', 'thunderbolt'], null, { ability: 'VOLT_ABSORB', moves: ['fly'], level: 70, spec: { hp: 50 } }, { level: 40 });
    hit(h, 1);
    expect(h.events('heal')).toEqual([]);
    expect(has(h, 'missed')).toBe(true);
  });
});

// ─── sturdy.test.ts ─────────────────────────────────────────────────────────

describe('Sturdy', () => {
  test('protects from OHKO moves', () => {
    const h = duel(['fissure'], null, { ability: 'STURDY' }, { level: 70 });
    h.forceHit().fight(0);
    expect(h.enemy().isFainted()).toBe(false);
  });

  test('pokeemerald: does not survive a big hit at full HP', () => {
    // The "endure at full HP" Sturdy is Gen 5+.
    const h = duel(['psychic'], null, { ability: 'STURDY', level: 5, species: 'geodude' }, { level: 100 });
    hit(h);
    expect(h.events('faint').map(e => e.battlerIndex)).toEqual([ENEMY]);
  });
});
