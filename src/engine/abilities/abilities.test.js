import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Engine glue for Gen 3 abilities: each hook runs at its pokeemerald point in the battle flow
 * (data's ability attrs decide the effect; data/src/abilities/abilities.test.js tests those).
 * The player's level-60 Pokémon is faster than the level-50 wild foe unless noted.
 */
const duel = (moves, ability, foe = {}, o = {}) => new BattleHarness({
  generation: o.generation ?? 3,
  type: 'wild',
  player: [mon(o.species ?? 'mew', o.level ?? 60, moves, { ability, ...(o.spec ?? {}) }), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', foe.level ?? 50, foe.moves ?? ['splash'], { ability: foe.ability, ...(foe.spec ?? {}) })],
  field: o.field,
  seed: 1,
}).start();

/** Fight with move `i`: hits, no crit, max roll. */
const hit = (h, i = 0) => h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(i);
const has = (h, fragment) => h.messages().some(m => m.includes(fragment));
const damageTo = (h, battlerIndex, cause = 'move') => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === cause).map(e => e.amount);

describe('switch-in abilities', () => {
  test('Intimidate cuts the foe\'s Attack at battle start', () => {
    const h = duel(['splash'], 'INTIMIDATE');
    expect(h.messages()).toContain("MEW's INTIMIDATE cuts Wild KANGASKHAN's ATTACK!");
    expect(h.enemy().stages.attack).toBe(-1);
    expect(h.events('ability:show')).toEqual([expect.objectContaining({ battlerIndex: 0, ability: 'INTIMIDATE' })]);
  });

  test('Clear Body stops Intimidate', () => {
    const h = duel(['splash'], 'INTIMIDATE', { ability: 'CLEAR_BODY' });
    // pokeemerald STRINGID_PREVENTEDFROMWORKING: the blocker's ability is named first.
    expect(h.messages()).toContain("Wild KANGASKHAN's CLEAR BODY prevented MEW's INTIMIDATE from working!");
    expect(h.enemy().stages.attack).toBe(0);
  });

  test('Intimidate on a switch-in waits until the switch is done', () => {
    const h = duel(['splash'], null, {}, { bench: [mon('gyarados', 50, ['splash'], { ability: 'INTIMIDATE' })] });
    h.switchTo(1);
    const texts = h.messages();
    expect(texts.indexOf("GYARADOS's INTIMIDATE cuts Wild KANGASKHAN's ATTACK!")).toBeGreaterThan(texts.indexOf('Go! GYARADOS!'));
    expect(h.enemy().stages.attack).toBe(-1);
  });

  test('Trace copies the foe\'s ability', () => {
    const h = duel(['splash'], 'TRACE', { ability: 'LEVITATE' });
    expect(h.messages()).toContain("MEW TRACED Wild KANGASKHAN's LEVITATE!");
    expect(h.player().ability).toBe('LEVITATE');
  });

  test('Drizzle makes rain that never runs out', () => {
    const h = duel(['splash'], 'DRIZZLE');
    expect(h.battle.field.weather).toBe('RAIN');
    expect(h.battle.field.weatherTurns ?? null).toBeNull();
    expect(has(h, 'DRIZZLE made it rain')).toBe(true);
  });

  test('Cloud Nine: sandstorm runs on but deals no damage', () => {
    const h = duel(['splash'], 'CLOUD_NINE', { ability: 'SAND_STREAM' });
    expect(h.battle.field.weather).toBe('SANDSTORM');
    h.fight(0);
    expect(h.events('damage').filter(e => e.cause === 'weather')).toEqual([]);
    expect(h.battle.ctx.weather).toBeNull();
  });

  test('Forecast changes Castform\'s type in the rain', () => {
    const h = duel(['splash'], 'FORECAST', { ability: 'DRIZZLE' }, { species: 'castform' });
    expect(h.player().types).toEqual(['WATER']);
    expect(h.events('form:change')).toEqual([expect.objectContaining({ battlerIndex: 0, form: expect.anything() })]);
    expect(h.player().view().forme).toBe('RAINY');
    expect(has(h, 'transformed')).toBe(true);
  });
});

describe('move blocks', () => {
  test('Volt Absorb heals instead of taking an Electric hit', () => {
    const h = duel(['thunderbolt'], null, { ability: 'VOLT_ABSORB', spec: { hp: 50 } });
    hit(h);
    expect(damageTo(h, 1)).toEqual([]);
    expect(h.events('heal').filter(e => e.battlerIndex === 1)).toHaveLength(1);
  });

  test('Flash Fire takes a Fire move and powers up the holder\'s Fire moves', () => {
    const h = duel(['ember'], null, { ability: 'FLASH_FIRE', moves: ['ember'] });
    hit(h);
    expect(damageTo(h, 1)).toEqual([]);
    expect(h.enemy().hasTag('FLASH_FIRE')).toBe(true);
    expect(has(h, 'raised its FIRE power')).toBe(true);
    hit(h); // a second Fire move: "made EMBER ineffective"
    expect(has(h, 'made EMBER ineffective')).toBe(true);
  });

  test('Soundproof blocks sound moves', () => {
    const h = duel(['growl'], null, { ability: 'SOUNDPROOF' });
    hit(h);
    expect(h.enemy().stages.attack).toBe(0);
    expect(has(h, 'SOUNDPROOF')).toBe(true);
  });

  test('Damp stops Explosion, and the user doesn\'t faint', () => {
    const h = duel(['explosion'], null, { ability: 'DAMP' });
    hit(h);
    expect(h.player().isFainted()).toBe(false);
    expect(h.messages()).toContain("Wild KANGASKHAN's DAMP prevents MEW from using EXPLOSION!");
  });

  test('Immunity stops Toxic before the accuracy check', () => {
    const h = duel(['toxic'], null, { ability: 'IMMUNITY' });
    h.forceMiss().fight(0);
    expect(h.enemy().status).toBeNull();
    expect(has(h, 'prevents poisoning')).toBe(true);
    expect(h.events('move:miss')).toEqual([]);
  });

  test('Pressure takes an extra PP', () => {
    const h = duel(['tackle'], null, { ability: 'PRESSURE' });
    const before = h.player().moves[0].pp;
    hit(h);
    expect(h.player().moves[0].pp).toBe(before - 2);
  });
});

describe('contact and status abilities', () => {
  test('Static can paralyse a Pokémon that makes contact', () => {
    const h = duel(['tackle'], null, { ability: 'STATIC' });
    h.force('contactAbility', 0);
    hit(h);
    expect(h.player().status).toBe('PARALYZED');
    expect(has(h, "Wild KANGASKHAN's STATIC paralyzed MEW!")).toBe(true);
    const types = h.events().map(e => e.type);
    expect(h.events().filter(e => e.type === 'ability:show' && e.battlerIndex === 1)).toEqual([expect.objectContaining({ ability: 'STATIC' })]);
    expect(types.indexOf('ability:show')).toBe(types.indexOf('status:set') - 1);
  });

  test.each(['STATIC', 'FLAME_BODY', 'POISON_POINT', 'EFFECT_SPORE'])('%s shows no popup when the attacker already has a status', (ability) => {
    const h = duel(['tackle'], null, { ability }, { spec: { status: 'POISONED' } });
    h.force('contactAbility', 0);
    hit(h);
    expect(h.events().some(e => e.type === 'ability:show')).toBe(false);
  });

  test.each(['FLAME_BODY', 'POISON_POINT', 'EFFECT_SPORE'])('%s shows its popup when it gives a status', (ability) => {
    const h = duel(['tackle'], null, { ability });
    h.force('contactAbility', 0);
    hit(h);
    expect(h.player().status).toBeTruthy();
    expect(h.events().filter(e => e.type === 'ability:show' && e.battlerIndex === 1)).toEqual([expect.objectContaining({ ability })]);
  });

  test('Poison Point can poison a Pokémon that makes contact, not one that doesn\'t', () => {
    const contact = duel(['tackle'], null, { ability: 'POISON_POINT' });
    contact.force('contactAbility', 0);
    hit(contact);
    expect(contact.player().status).toBe('POISONED');
    expect(has(contact, "Wild KANGASKHAN's POISON POINT poisoned MEW!")).toBe(true);

    const ranged = duel(['swift'], null, { ability: 'POISON_POINT' });
    ranged.force('contactAbility', 0);
    hit(ranged);
    expect(ranged.player().status).toBeFalsy();
  });

  test('Rough Skin hurts a Pokémon that makes contact', () => {
    const h = duel(['tackle'], null, { ability: 'ROUGH_SKIN' });
    hit(h);
    expect(damageTo(h, 0, 'ability')).toEqual([Math.floor(h.player().maxHp / 16)]);
  });

  test('Synchronize passes paralysis back to the attacker', () => {
    const h = duel(['thunder-wave'], null, { ability: 'SYNCHRONIZE' });
    hit(h);
    expect(h.enemy().status).toBe('PARALYZED');
    expect(h.player().status).toBe('PARALYZED');
    expect(has(h, "Wild KANGASKHAN's SYNCHRONIZE paralyzed MEW!")).toBe(true);
  });

  test('Natural Cure heals the holder when it switches out', () => {
    const h = duel(['splash'], 'NATURAL_CURE', {}, { spec: { status: 'PARALYZED' }, bench: [mon('pidgey', 30, ['splash'])] });
    h.switchTo(1);
    expect(h.battle.field.player.party[0].status).toBeNull();
  });

  test('Early Bird wakes up twice as fast', () => {
    const h = duel(['tackle'], 'EARLY_BIRD', { moves: ['spore'], level: 70 });
    h.force('sleepTurns', 3); // 2–5 turns in Gen 3
    h.forceHit(3).fight(0);
    const asleep = h.player().statusTurns;
    h.forceHit(2).forceNoCrit().forceRoll(0).fight(0);
    expect(h.player().statusTurns).toBe(Math.max(0, asleep - 2));
  });
});

describe('sleep blockers', () => {
  test('Vital Spirit: sleep moves fail and Yawn is made ineffective', () => {
    const spore = duel(['spore'], null, { ability: 'VITAL_SPIRIT' });
    hit(spore);
    expect(spore.enemy().status).toBeFalsy();
    expect(has(spore, 'Wild KANGASKHAN stayed awake using its VITAL SPIRIT!')).toBe(true);

    const yawn = duel(['yawn'], null, { ability: 'VITAL_SPIRIT' });
    hit(yawn);
    expect(has(yawn, "Wild KANGASKHAN's VITAL SPIRIT made it ineffective!")).toBe(true);
    expect(yawn.events('volatile:add').filter(e => e.battlerIndex === 1)).toEqual([]);
  });
});

describe('end-of-turn abilities', () => {
  test('Speed Boost raises Speed at the end of every turn', () => {
    const h = duel(['splash'], 'SPEED_BOOST');
    h.fight(0);
    expect(h.player().stages.speed).toBe(1);
    h.fight(0);
    expect(h.player().stages.speed).toBe(2);
  });

  test('Speed Boost skips the turn its holder switched in', () => {
    const h = duel(['splash'], null, {}, { bench: [mon('ninjask', 50, ['splash'], { ability: 'SPEED_BOOST' })] });
    h.switchTo(1);
    expect(h.player().stages.speed).toBe(0);
    h.fight(0);
    expect(h.player().stages.speed).toBe(1);
  });

  test('Speed Boost stops at +6, and says nothing once it does', () => {
    const h = duel(['splash'], 'SPEED_BOOST');
    for (let i = 0; i < 8; i++) h.fight(0);
    expect(h.player().stages.speed).toBe(6);
    expect(h.messages().filter(m => m === "MEW's SPEED BOOST raised its SPEED!")).toHaveLength(6);
  });

  test('Speed Boost\'s boost changes the turn order', () => {
    const h = duel(['splash'], 'SPEED_BOOST', { species: 'jolteon' }, { level: 50 });
    const order = () => h.last.filter(e => e.type === 'move:use').map(e => e.battlerIndex);
    h.fight(0);
    expect(order()).toEqual([1, 0]);
    h.fight(0);
    expect(order()).toEqual([0, 1]);
  });

  test('Speed Boost skips the turn its holder came in on with Baton Pass', () => {
    const h = duel(['baton-pass'], null, {}, { bench: [mon('ninjask', 50, ['splash'], { ability: 'SPEED_BOOST' })] });
    h.fight(0).switchTo(1);
    expect(h.player().stages.speed).toBe(0);
    h.fight(0);
    expect(h.player().stages.speed).toBe(1);
  });

  test('Speed Boost raises a faint replacement\'s Speed at the end of its first turn', () => {
    // pokeemerald: the replacement comes in after the end of turn (isFirstTurn 2), and the next turn's start takes it to 1.
    const h = duel(['explosion'], null, { level: 100 }, { level: 5, bench: [mon('ninjask', 50, ['splash'], { ability: 'SPEED_BOOST' })] });
    h.forceHit().forceNoCrit().fight(0);
    expect(h.request).toMatchObject({ kind: 'switch', reason: 'faint' });
    h.switchTo(1);
    expect(h.player().stages.speed).toBe(0);
    h.fight(0);
    expect(h.player().stages.speed).toBe(1);
  });

  test('Truant loafs around every other turn', () => {
    const h = duel(['tackle'], 'TRUANT');
    hit(h);
    expect(damageTo(h, 1)).toHaveLength(1);
    hit(h);
    expect(damageTo(h, 1)).toHaveLength(1);
    expect(h.messages()).toContain('MEW is loafing around!');
    hit(h);
    expect(damageTo(h, 1)).toHaveLength(2);
  });

  test('Rain Dish restores HP in the rain', () => {
    const h = duel(['splash'], 'RAIN_DISH', { ability: 'DRIZZLE' }, { spec: { hp: 10 } });
    h.fight(0);
    expect(h.events('heal').filter(e => e.battlerIndex === 0)).toHaveLength(1);
  });

  test('Shed Skin can cure the holder\'s status', () => {
    const h = duel(['splash'], 'SHED_SKIN', {}, { spec: { status: 'BURNED' } });
    h.force('shedSkin', 0).fight(0);
    expect(h.player().status).toBeNull();
    expect(has(h, 'cured its burn problem')).toBe(true);
  });

  test('Liquid Ooze hurts a Leech Seed user instead of healing it', () => {
    const h = duel(['leech-seed'], null, { ability: 'LIQUID_OOZE' });
    hit(h);
    expect(h.messages()).toContain('It sucked up the LIQUID OOZE!');
    expect(damageTo(h, 0, 'liquidOoze')).toHaveLength(1);
  });
});

describe('generations', () => {
  test('Gen 2 has no abilities', () => {
    const h = duel(['splash'], 'INTIMIDATE', {}, { generation: 2 });
    expect(h.enemy().stages.attack).toBe(0);
    expect(h.events('ability:show')).toEqual([]);
  });
});

describe('contact abilities on a fainting holder', () => {
  test('Rough Skin still hurts the attacker when the hit knocks its holder out', () => {
    const h = duel(['tackle'], null, { ability: 'ROUGH_SKIN', spec: { hp: 1 } });
    hit(h);
    expect(h.events('faint').map(e => e.battlerIndex)).toEqual([1]);
    expect(damageTo(h, 0, 'ability')).toHaveLength(1);
  });

  test('Color Change does not act for a fainted holder', () => {
    const h = duel(['ember'], null, { species: 'kecleon', ability: 'COLOR_CHANGE', spec: { hp: 1 } });
    hit(h);
    expect(h.events('types:change')).toEqual([]);
  });
});

describe('damage modifiers', () => {
  /** The first hit's damage on a Snorlax: player Mew's move 0 with `ability`, at `hp` (default full). */
  const firstHit = (move, ability, hp) => {
    const h = duel([move], ability, { species: 'snorlax' }, { spec: hp == null ? {} : { hp } });
    hit(h);
    return damageTo(h, 1)[0];
  };

  test('Swarm powers up Bug moves ×1.5 at a third of its HP or less', () => {
    const maxHp = duel(['megahorn'], null).player().maxHp;
    const low = Math.floor(maxHp / 3);
    expect(firstHit('megahorn', 'SWARM')).toBe(firstHit('megahorn', null));
    expect(firstHit('megahorn', 'SWARM', low + 1)).toBe(firstHit('megahorn', null, low + 1));
    expect(firstHit('megahorn', 'SWARM', low)).toBeGreaterThan(firstHit('megahorn', null, low) * 1.4);
    expect(firstHit('tackle', 'SWARM', low)).toBe(firstHit('tackle', null, low));
  });

  test('Pure Power doubles Attack, not Special Attack', () => {
    expect(firstHit('tackle', 'PURE_POWER')).toBeGreaterThan(firstHit('tackle', null) * 1.8);
    expect(firstHit('thunderbolt', 'PURE_POWER')).toBe(firstHit('thunderbolt', null));
  });

  test('Plus powers up special moves while a Minus is on the field (either side)', () => {
    const first = (foeAbility) => {
      const h = duel(['thunderbolt'], 'PLUS', { ability: foeAbility, species: 'snorlax' }, { species: 'manectric' });
      hit(h);
      return damageTo(h, 1)[0];
    };
    const plain = first(null);
    const boosted = first('MINUS');
    expect(boosted).toBeGreaterThan(plain);
    expect(boosted).toBeGreaterThan(plain * 1.4);
  });

  test('Plus does nothing for a physical move', () => {
    const first = (foeAbility) => {
      const h = duel(['tackle'], 'PLUS', { ability: foeAbility, species: 'snorlax' }, { species: 'manectric' });
      hit(h);
      return damageTo(h, 1)[0];
    };
    expect(first('MINUS')).toBe(first(null));
  });
});
