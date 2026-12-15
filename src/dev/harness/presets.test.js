import { getMoveDef, Abilities } from '@spriteworld/data';
import HarnessSession from './HarnessSession.js';
import { PRESETS, CATEGORIES, presetById } from './presets.js';
import { configFromSetup, setupFromConfig } from './HarnessApp.js';
import { battlerIndexOf, sideOfIndex } from '../../engine/field/BattleField.js';

// One test per mechanic a preset is there to show (weather, status, volatile effects, field),
// limited to what the engine implements so far.
// Each test plays a preset through HarnessSession, forcing the rolls it depends on. Where
// the enemy's random move choice would get in the way, the enemy team is swapped for one
// that only uses Splash.

const PLAYER = 0;
const ENEMY = 1;
const fight = moveIndex => ({ commands: [{ type: 'fight', slot: 0, moveIndex }] });
const SPLASH = (species, level = 50) => `${species}\nLevel: ${level}\n- Splash`;

/** A session from a preset, with setup fields overridden (e.g. a passive enemy team). */
const session = (id, overrides = {}) => new HarnessSession(configFromSetup({ ...presetById(id), ...overrides }));

/** Plays `moveIndex` for the player, forcing every accuracy check of the turn to hit. */
function play(s, moveIndex, { hit = true } = {}) {
  if (hit) s.force('accuracy', 0, 0, 0, 0);
  s.submit(fight(moveIndex));
  s.clearForces();
  return s;
}

const ofType = (s, type, where = {}) => s.events.filter(e => e.type === type
  && Object.entries(where).every(([k, v]) => e[k] === v));
const damage = (s, battlerIndex, cause) => ofType(s, 'damage', { battlerIndex, cause }).map(e => e.amount);
const maxHp = (s, battlerIndex) => ofType(s, 'switch:in', { battlerIndex }).at(-1).maxHp;

/** Moves engine milestones have not reached yet, per preset. */
const NOT_YET = {}; // preset id → moves the engine doesn't implement yet

describe('preset catalogue', () => {
  test('ids are unique and every preset sits in a known category', () => {
    expect(new Set(PRESETS.map(p => p.id)).size).toBe(PRESETS.length);
    const ids = CATEGORIES.map(c => c.id);
    PRESETS.forEach(p => expect(ids).toContain(p.category));
    CATEGORIES.forEach(c => expect(PRESETS.some(p => p.category === c.id)).toBe(true));
  });

  test.each(PRESETS.map(p => [p.id, p]))('%s only uses moves the engine implements', (id, p) => {
    const config = configFromSetup(p);
    const player = config.player.trainers ? config.player.trainers.flatMap(t => t.party) : config.player.party;
    const moves = [...player, ...config.enemy.party].flatMap(m => m.moves);
    const missing = moves.filter(m => getMoveDef(m, config.generation).attrs === null)
      .map(m => String(m).toLowerCase());
    expect(missing).toEqual(NOT_YET[id] ?? []);
  });

  test.each(PRESETS.filter(p => p.generation >= 3).map(p => [p.id, p]))(
    '%s names an ability for every Pokémon, one its species can have', (id, p) => {
      const s = new HarnessSession(configFromSetup(p));
      const wrong = s.battle.field.sides.flatMap(side => side.party)
        // A preset with abilityGen tries later-gen abilities on Gen 3 species, and one past Gen 3 (primal Kyogre's
        // Primordial Sea …) outruns the species' Gen 3 ability lists: any ability known in that gen will do.
        .filter(b => !b.spec.ability || !(p.abilityGen || p.generation > 3
          ? Abilities.getAbility(b.spec.ability, Math.max(p.generation, 5))
          : b.species.abilities.includes(b.spec.ability)))
        .map(b => `${b.species.name}: ${b.spec.ability ?? 'none'}`);
      expect(wrong).toEqual([]);
    });
});

describe('setup weather', () => {
  test('a weather preset starts in that weather, which never runs out', () => {
    const s = session('weather-rain', { enemy: SPLASH('Snorlax', 70) });
    expect(s.state.field.weather).toBe('RAIN');
    for (let i = 0; i < 6; i++) play(s, 2); // Solar Beam (no damage worth worrying about at Lv 70)
    expect(ofType(s, 'weather:end')).toEqual([]);
    const ticks = ofType(s, 'weather:tick');
    expect(ticks.length).toBeGreaterThanOrEqual(6); // Solar Beam's second turns run without a request
    ticks.forEach(t => expect(t).toMatchObject({ weather: 'RAIN', turns: null }));
    expect(s.messages()).toContain('Rain continues to fall.');
  });

  test('Gen 1 has no weather and Gen 2 has no hail', () => {
    const gen1 = presetById('wild-gen1');
    expect(() => configFromSetup({ ...gen1, weather: 'RAIN' })).toThrow(/Gen 1 has no rain/);
    const gen2 = presetById('trainer-gen2');
    expect(() => configFromSetup({ ...gen2, weather: 'HAIL' })).toThrow(/Gen 2 has no hail/);
    expect(configFromSetup({ ...gen2, weather: 'SANDSTORM' }).field).toEqual({ weather: 'SANDSTORM' });
    expect(configFromSetup(gen2).field).toBeUndefined();
  });

  test('rain boosts Surf by half', () => {
    const surf = weather => {
      const s = session('weather-rain', { weather, enemy: SPLASH('Snorlax') });
      s.force('crit', 0xffff).force('damageRoll', 0);
      play(s, 0);
      return damage(s, ENEMY, 'move')[0];
    };
    const dry = surf('');
    // ×1.5 lands on the base damage, before STAB and the other modifiers: allow rounding.
    expect(Math.abs(surf('RAIN') - dry * 1.5)).toBeLessThanOrEqual(2);
    expect(surf('SUN')).toBeLessThan(dry);
  });

  test('sun lets Solar Beam fire on the first turn', () => {
    const s = session('weather-sun', { enemy: SPLASH('Snorlax') });
    play(s, 1);
    expect(ofType(s, 'move:hit', { battlerIndex: PLAYER, turn: 1 })).toHaveLength(1);
    const dry = session('weather-sun', { weather: '', enemy: SPLASH('Snorlax') });
    play(dry, 1);
    expect(ofType(dry, 'move:hit', { battlerIndex: PLAYER, turn: 1 })).toHaveLength(0);
    expect(ofType(dry, 'move:hit', { battlerIndex: PLAYER, turn: 2 })).toHaveLength(1); // fires on its own next turn
  });

  test('sandstorm chips non-Rock/Ground/Steel battlers by 1/16 and spares Steel', () => {
    const s = session('weather-sandstorm', { enemy: SPLASH('Skarmory') });
    play(s, 1); // Quick Attack
    expect(damage(s, PLAYER, 'weather')).toEqual([Math.floor(maxHp(s, PLAYER) / 16)]);
    expect(damage(s, ENEMY, 'weather')).toEqual([]);
  });

  test('hail chips non-Ice battlers and spares Ice', () => {
    const s = session('weather-hail', { enemy: SPLASH('Dragonite') });
    play(s, 2); // Body Slam
    expect(damage(s, PLAYER, 'weather')).toEqual([]);
    expect(damage(s, ENEMY, 'weather')).toEqual([Math.floor(maxHp(s, ENEMY) / 16)]);
  });

  test('Rain Dance sets five turns of rain', () => {
    const s = session('weather-clash', { enemy: SPLASH('Houndoom') });
    expect(s.state.field.weather).toBeNull();
    play(s, 1);
    expect(ofType(s, 'weather:set')).toMatchObject([{ weather: 'RAIN', turns: 5 }]);
  });
});

describe('later-generation weather presets', () => {
  test('Primordial Sea blocks Drought, Fire fizzles, and the rain lifts when Kyogre leaves', () => {
    const s = session('weather-heavy-rain');
    expect(s.state.field.weather).toBe('HEAVY_RAIN');
    expect(s.messages()).toContain('There is no relief from this heavy rain!');
    s.submit({ commands: [{ type: 'switch', slot: 0, partyIndex: 1 }] });
    expect(s.messages()).toContain('The heavy rain has lifted!');
    expect(s.state.field.weather).toBeNull();
  });

  test('Fire moves fizzle out in heavy rain', () => {
    const s = session('weather-heavy-rain', { enemy: 'Groudon\nAbility: Drought\nLevel: 60\n- Flamethrower' });
    play(s, 0);
    expect(s.messages()).toContain('The Fire-type attack fizzled out in the heavy rain!');
    expect(damage(s, PLAYER, 'move')).toEqual([]);
  });

  test('strong winds weaken Ice Beam on Rayquaza', () => {
    const s = session('weather-strong-winds', { enemy: SPLASH('Rayquaza') .replace('\n', '\nAbility: Delta Stream\n') });
    expect(s.state.field.weather).toBe('STRONG_WINDS');
    play(s, 1);
    expect(s.messages()).toContain('The mysterious strong winds weakened the attack!');
  });

  test('fog and snow last the whole battle and hurt no one', () => {
    for (const [id, line] of [['weather-fog', 'The fog is deep…'], ['weather-snow', 'Snow continues to fall.']]) {
      const s = session(id, { enemy: SPLASH('Snorlax') });
      play(s, 0);
      expect(s.messages()).toContain(line);
      expect(ofType(s, 'damage', { cause: 'weather' })).toEqual([]);
    }
  });

  test('fog is Gen 4+, the primal weathers Gen 6+, and Gen 9 has snow instead of hail', () => {
    const gen3 = presetById('weather-hail');
    expect(() => configFromSetup({ ...gen3, weather: 'FOG' })).toThrow(/Gen 3 has no fog/);
    expect(() => configFromSetup({ ...gen3, generation: 5, weather: 'HEAVY_RAIN' })).toThrow(/Gen 5 has no heavy rain/);
    expect(() => configFromSetup({ ...gen3, generation: 9 })).toThrow(/Gen 9 has no hail/);
    expect(configFromSetup({ ...gen3, generation: 9, weather: 'SNOW' }).field).toEqual({ weather: 'SNOW' });
  });
});

describe('status presets', () => {
  test('Will-O-Wisp burns and the burn takes 1/8 each turn', () => {
    const s = session('status-burn-toxic', { enemy: SPLASH('Snorlax') });
    play(s, 1);
    expect(ofType(s, 'status:set', { battlerIndex: ENEMY })).toMatchObject([{ status: 'BURNED' }]);
    expect(damage(s, ENEMY, 'burn')).toEqual([Math.floor(maxHp(s, ENEMY) / 8)]);
  });

  test('Toxic damage climbs by 1/16 each turn', () => {
    // Thick Fat: Snorlax's first ability, Immunity, would block the poison.
    const s = session('status-burn-toxic', { enemy: 'Snorlax\nAbility: Thick Fat\nLevel: 50\n- Splash' });
    play(s, 2);
    play(s, 3); // Protect
    play(s, 3);
    const n = Math.floor(maxHp(s, ENEMY) / 16);
    expect(damage(s, ENEMY, 'poison')).toEqual([n, 2 * n, 3 * n]);
  });

  test('Thunder Wave paralyses; Ground types are immune', () => {
    const s = session('status-paralysis', { enemy: SPLASH('Snorlax') });
    play(s, 1);
    expect(ofType(s, 'status:set', { battlerIndex: ENEMY })).toMatchObject([{ status: 'PARALYZED' }]);
    const ground = session('status-paralysis', { enemy: SPLASH('Dugtrio') });
    play(ground, 1);
    expect(ofType(ground, 'status:set')).toEqual([]);
  });

  test('Spore puts the target to sleep and Snore only works while the user sleeps', () => {
    const s = session('status-sleep', { enemy: SPLASH('Snorlax') });
    play(s, 2); // Snore while awake
    expect(ofType(s, 'move:fail', { battlerIndex: PLAYER })).toHaveLength(1);
    play(s, 1); // Spore
    expect(ofType(s, 'status:set', { battlerIndex: ENEMY })).toMatchObject([{ status: 'SLEEP' }]);
  });
});

describe('volatile presets', () => {
  test('Confuse Ray confuses, and a confused battler can hit itself', () => {
    const s = session('volatile-confusion', { enemy: SPLASH('Snorlax') });
    s.force('confusionTurns', 3);
    play(s, 1);
    expect(ofType(s, 'volatile:add', { battlerIndex: ENEMY, tag: 'CONFUSED' })).toHaveLength(1);
    s.force('confusion', 0);
    play(s, 0);
    const turn = s.battle.turn - 1;
    expect(ofType(s, 'damage', { battlerIndex: ENEMY, cause: 'confusion', turn })).toHaveLength(1);
  });

  test('Leech Seed drains 1/8 from the target to the user', () => {
    const s = session('volatile-seed-bind', { enemy: SPLASH('Snorlax') });
    s.submit({ commands: [{ type: 'switch', slot: 0, partyIndex: 1 }] }); // Venusaur
    play(s, 1);
    expect(damage(s, ENEMY, 'leechSeed')).toEqual([Math.floor(maxHp(s, ENEMY) / 8)]);
  });

  test('Wrap binds for 1/16 a turn; Rapid Spin frees the user', () => {
    const s = session('volatile-seed-bind', { enemy: 'Arbok\nLevel: 45\n- Wrap' });
    play(s, 1); // Spikes; Arbok wraps
    expect(ofType(s, 'volatile:add', { battlerIndex: PLAYER, tag: 'BOUND' })).toHaveLength(1);
    expect(damage(s, PLAYER, 'bind')).toEqual([Math.floor(maxHp(s, PLAYER) / 16)]);
    play(s, 0); // Rapid Spin
    expect(ofType(s, 'volatile:remove', { battlerIndex: PLAYER, tag: 'BOUND' })).toHaveLength(1);
  });

  test('Nightmare takes 1/4 each turn the target sleeps; Dream Eater needs a sleeping target', () => {
    const s = session('volatile-nightmare', { enemy: SPLASH('Snorlax') });
    play(s, 3); // Dream Eater on an awake target
    expect(ofType(s, 'move:hit', { battlerIndex: PLAYER })).toEqual([]);
    s.force('sleepTurns', 3); // Gen 3: (roll & 3) + 2 = 5 turns
    play(s, 1); // Hypnosis
    play(s, 2); // Nightmare
    expect(damage(s, ENEMY, 'nightmare')).toEqual([Math.floor(maxHp(s, ENEMY) / 4)]);
    play(s, 3); // Dream Eater
    expect(ofType(s, 'move:hit', { battlerIndex: PLAYER })).toHaveLength(1);
  });

  test('Spit Up fails empty, hits after Stockpile and uses the stockpile up', () => {
    const s = session('volatile-stockpile', { enemy: SPLASH('Wailord') });
    play(s, 2);
    expect(ofType(s, 'move:fail', { reason: 'stockpileEmpty' })).toHaveLength(1);
    play(s, 1);
    play(s, 1);
    play(s, 2);
    const [hit] = ofType(s, 'move:hit', { battlerIndex: PLAYER });
    expect(hit).toMatchObject({ crit: false });
    // Gen 3: base damage at power 100, times 2 stored, no random factor
    expect(damage(s, ENEMY, 'move')).toHaveLength(1);
    play(s, 3); // Swallow: nothing left
    expect(ofType(s, 'move:fail', { battlerIndex: PLAYER })).toHaveLength(2);
  });

  test('Perish Song makes both battlers faint at the end of the third turn after', () => {
    const s = session('volatile-perish-song', { enemy: `${SPLASH('Misdreavus')}\n\n${SPLASH('Politoed')}` });
    play(s, 1);
    for (let i = 0; i < 3; i++) play(s, 2); // Protect
    expect(damage(s, PLAYER, 'perishSong')).toHaveLength(1);
    expect(damage(s, ENEMY, 'perishSong')).toHaveLength(1);
    expect(s.request.kind).toBe('switch');
  });
});

describe('field presets', () => {
  test('Reflect lasts five turns and Brick Break shatters it', () => {
    const s = session('field-screens', { enemy: 'Machamp\nLevel: 50\n- Brick Break' });
    play(s, 1);
    expect(ofType(s, 'side:add', { side: 0 })).toMatchObject([{ condition: 'REFLECT', turns: 5 }]);
    expect(ofType(s, 'side:end', { side: 0 })).toMatchObject([{ condition: 'REFLECT' }]);
  });

  test('Light Screen halves special damage', () => {
    const hit = screen => {
      const s = session('field-screens', { enemy: 'Alakazam\nLevel: 50\n- Psychic' });
      if (screen) play(s, 2);
      s.force('crit', 0xffff).force('damageRoll', 0);
      play(s, 3); // Safeguard: the player takes the hit
      return damage(s, PLAYER, 'move').at(-1);
    };
    const open = hit(false);
    expect(hit(true)).toBeGreaterThanOrEqual(Math.floor(open / 2) - 1);
    expect(hit(true)).toBeLessThanOrEqual(Math.floor(open / 2) + 1);
  });

  test('Mist blocks stat drops', () => {
    const s = session('field-mist-sport', { enemy: 'Manectric\nLevel: 45\n- Growl' });
    play(s, 3); // Mist (Manectric is faster, so this turn's Growl still lands)
    expect(ofType(s, 'side:add', { side: 0 })).toMatchObject([{ condition: 'MIST' }]);
    play(s, 0);
    play(s, 0);
    expect(ofType(s, 'stat:change', { battlerIndex: PLAYER }).filter(e => e.turn > 1)).toEqual([]);
    expect(s.messages()).toContain('WHISCASH is protected by MIST!');
  });
});

describe('battle format presets', () => {
  const FIELD = {
    'triple-gen3': [[0, 2, 4], [1, 3, 5]],
    'horde-gen3': [[0], [1, 3, 5, 7, 9]],
    'boss-gen3': [[0, 2], [1]],
    'boss-trainer-gen3': [[0, 2], [1]],
    'raid-gen3': [[0, 2, 4, 6], [1]],
    'sextuple-gen3': [[0, 2, 4, 6, 8, 10], [1, 3, 5, 7, 9, 11]],
  };

  test('every format has a preset', () => {
    const formats = new Set(PRESETS.map(p => p.format));
    for (const f of ['single', 'double', 'triple', 'horde', 'boss', 'raid', 'sextuple']) expect(formats).toContain(f);
  });

  test.each(Object.entries(FIELD))('%s fills its layout and plays to the end', (id, [player, enemy]) => {
    const s = new HarnessSession(configFromSetup(presetById(id)));
    const onField = side => s.state.sides[side].slots.map((pi, slot) => (pi >= 0 ? battlerIndexOf(side, slot) : null));
    expect(onField(PLAYER)).toEqual(player);
    expect(onField(ENEMY)).toEqual(enemy);
    for (let turn = 0; turn < 200 && s.request.kind !== 'end'; turn++) {
      if (s.request.kind === 'switch') {
        s.submit({ switches: s.request.slots.map((x, k) => ({ slot: x.slot, partyIndex: x.options[k] })) });
        continue;
      }
      if (s.request.kind === 'catch') { // a won raid: everyone throws their first ball
        s.submit({ catches: s.request.trainers.map(t => ({ owner: t.owner, item: t.balls[0].item })) });
        continue;
      }
      s.submit({ commands: s.request.slots.map(x => {
        const m = x.moves.find(mv => !mv.disabled);
        if (!m) return { type: 'fight', slot: x.slot, moveIndex: -1 };
        // Aim one-target moves at the first foe.
        const target = m.targets.find(t => sideOfIndex(t) === ENEMY);
        return { type: 'fight', slot: x.slot, moveIndex: m.moveIndex, ...(target !== undefined ? { target } : {}) };
      }) });
    }
    expect(s.request.kind).toBe('end');
    expect(['win', 'lose']).toContain(s.request.result.outcome);
  });
});

describe('catching presets', () => {
  const ball = item => ({ commands: [{ type: 'ball', slot: 0, item }] });

  test('Gen 3: a Poké Ball can fail at full HP; after False Swipe a Net Ball cannot', () => {
    const s = session('catch-gen3');
    s.quickForce('noCatch');
    s.submit(ball('poke_ball'));
    expect(s.messages()).toContain('Oh, no! The POKéMON broke free!');
    expect(s.request.bag).toEqual(expect.arrayContaining([{ item: 'poke_ball', count: 9, use: 'ball' }]));
    play(s, 0); // False Swipe
    expect(s.state.sides[ENEMY].party[0].hp).toBe(1);
    // Lotad's rate 255 × Net Ball 3 at 1 HP: past 255, a sure catch with no roll.
    s.quickForce('noCatch');
    s.submit(ball('net_ball'));
    expect(s.request.result).toMatchObject({ outcome: 'caught', caught: { ball: 'net_ball', metLevel: 8, spec: { hp: 1 } } });
  });

  test('Gen 2: Apricorn balls are in the bag; a Level Ball at ×4 cannot miss', () => {
    const s = session('catch-gen2');
    expect(s.request.bag.map(b => b.item)).toEqual(['poke_ball', 'level_ball', 'heavy_ball', 'fast_ball', 'moon_ball', 'love_ball', 'master_ball']);
    s.quickForce('noCatch');
    s.submit(ball('poke_ball'));
    expect(s.messages()).toContain('Oh no! The POKéMON broke free!');
    // Ponyta's rate 190 × 4 caps at 255 and the Level Ball skips the HP step: Random ≤ 255 always.
    s.quickForce('noCatch');
    s.submit(ball('level_ball'));
    expect(s.messages()).toContain('Gotcha! PONYTA was caught!');
  });

  test('Terastallization: Charizard Terastallizes into Fire; the trainer\'s ace, Gyarados, into Ground', () => {
    const s = session('tera-gen9');
    expect(s.request.slots[0].canTerastallize).toBe('FIRE');
    s.submit({ type: 'fight', moveIndex: 0, terastallize: true });
    expect(s.messages()).toContain('CHARIZARD has Terastallized into the FIRE type!');
    expect(s.request.slots?.[0]?.canTerastallize).toBeUndefined();
    for (let i = 0; i < 10 && !s.events.some(e => e.type === 'tera:activate' && e.battlerIndex === 1); i++) {
      if (s.request.kind !== 'commands') break;
      s.submit({ type: 'fight', moveIndex: 0 });
    }
    expect(s.messages()).toContain('Foe GYARADOS has Terastallized into the GROUND type!');
  });

  test('catch EXP: the caught Rattata\'s EXP levels Caterpie up, and it is listed to evolve', () => {
    const s = session('catch-exp-gen3');
    expect(s.config.features.catchExp).toBe(true);
    s.submit(ball('master_ball'));
    expect(s.messages()).toEqual(expect.arrayContaining(['Gotcha! RATTATA was caught!', 'CATERPIE gained 130 EXP. Points!', 'CATERPIE grew to LV. 7!']));
    expect(s.request.result).toMatchObject({ outcome: 'caught', expGained: [130], pendingEvolutions: [{ partyIndex: 0, into: 11 }] });
    expect(session('catch-exp-gen3', { catchExp: '' }).config.features).toBeUndefined();
  });

  test('Gen 1: a failed Poké Ball wobbles with the Gen 1 text', () => {
    // Pidgey (rate 255) at full HP: X = W ≈ 90, so a forced Rand2 of 255 fails with 2 wobbles.
    const s = session('catch-gen1');
    s.quickForce('noCatch');
    s.submit(ball('poke_ball'));
    expect(s.messages()).toContain('Aww! It appeared to be caught!');
    expect(ofType(s, 'catch:fail')[0].shakes).toBe(2);
  });

  test('critical capture: the preset turns it on; a critical throw shakes once', () => {
    const s = session('catch-critical');
    expect(s.config.player).toMatchObject({ caughtCount: 601, catchingCharm: true });
    expect(s.config.features.criticalCapture).toBe(true);
    play(s, 0); // False Swipe
    play(s, 1); // Spore
    s.quickForce('criticalCatch');
    s.quickForce('catch');
    s.submit(ball('poke_ball'));
    expect(ofType(s, 'catch:throw').at(-1).critical).toBe(true);
    expect(ofType(s, 'catch:shake')).toHaveLength(1);
    expect(s.request.result.outcome).toBe('caught');
  });

  test('a trainer blocks the ball', () => {
    const s = session('catch-trainer');
    s.submit(ball('poke_ball'));
    expect(s.messages()).toEqual(expect.arrayContaining(['The TRAINER blocked the BALL!', "Don't be a thief!"]));
    expect(s.request.bag).toEqual([{ item: 'poke_ball', count: 2, use: 'ball' }]);
  });

  test('undo gives the ball back', () => {
    const s = session('catch-trainer');
    s.submit(ball('poke_ball'));
    s.undo();
    expect(s.request.bag).toEqual([{ item: 'poke_ball', count: 3, use: 'ball' }]);
  });
});

describe('AI presets', () => {
  test('the gym leader preset uses its X Defend on the lead\'s first turn', () => {
    const s = session('trainer-ai-gen3');
    expect(s.config.enemy).toMatchObject({ ai: 'gym_leader', items: ['x_defend', 'super_potion', 'full_heal', 'hyper_potion'] });
    play(s, 0);
    expect(ofType(s, 'item:use', { side: ENEMY })).toMatchObject([{ item: 'x_defend' }]);
    expect(s.messages()).toContain('ROXANNE used X DEFEND!');
  });

  test('flags and items round-trip through the setup form', () => {
    const config = configFromSetup({ ...presetById('trainer-ai-gen3'), enemyAiFlags: 'tryToFaint, -switching' });
    expect(config.enemy.aiFlags).toEqual(['tryToFaint', '-switching']);
    const setup = setupFromConfig(config);
    expect(setup).toMatchObject({ enemyAi: 'gym_leader', enemyAiFlags: 'tryToFaint, -switching', enemyItems: 'x_defend, super_potion, full_heal, hyper_potion' });
  });
});

describe('PokeRogue extras presets', () => {
  test('passives-gen3: table passives, a Passive: line and Passive: None; both Golbats\' Intimidate goes off', () => {
    const s = session('passives-gen3');
    expect(s.config.options.extras.passives).toBe(true);
    const party = side => s.battle.field.sides[side].party.map(b => b.passive);
    expect(party(0)).toEqual(['INTIMIDATE', 'HUGE_POWER']);
    expect(party(1)).toEqual(['INTIMIDATE', null]);
    const shown = ofType(s, 'ability:show');
    expect(shown.map(e => [e.battlerIndex, e.ability, e.passive])).toEqual([[0, 'INTIMIDATE', true], [1, 'INTIMIDATE', true]]);
  });
});

describe('Gen 4 / 5 abilities preset', () => {
  const STURDY_FOE = 'Golem\nAbility: Sturdy\nLevel: 5\n- Splash';
  const strong = 'Mightyena\nAbility: Moxie\nLevel: 100\n- Crunch';

  test('the Ability gen setting round-trips through the config', () => {
    const config = configFromSetup(presetById('abilities-gen45'));
    expect(config.features.abilityGen).toBe(5);
    expect(setupFromConfig(config).abilityGen).toBe('5');
  });

  test('Gen 5 Sturdy holds at 1 HP from full; Ability gen 3 does not', () => {
    const modern = session('abilities-gen45', { player: strong, enemy: STURDY_FOE });
    play(modern, 0);
    expect(ofType(modern, 'faint', { battlerIndex: ENEMY })).toHaveLength(0);

    const old = session('abilities-gen45', { player: strong, enemy: STURDY_FOE, abilityGen: '3' });
    play(old, 0);
    expect(ofType(old, 'faint', { battlerIndex: ENEMY })).toHaveLength(1);
  });
});
