import BattleHarness, { mon } from '../testing/BattleHarness.js';

/**
 * Engine glue for the later-generation weathers (pokeemerald-expansion): fog, snow, the primal weathers
 * (extremely harsh sunlight, heavy rain, strong winds), weather rocks and Safety Goggles. Data's
 * src/weather.test.js covers the rules themselves. The player's level-60 Mew is faster than the
 * level-50 wild foe.
 */
const duel = (moves, spec = {}, foe = {}, o = {}) => new BattleHarness({
  generation: o.generation ?? 6,
  type: 'wild',
  player: [mon('mew', 60, moves, spec), ...(o.bench ?? [])],
  enemy: [mon(foe.species ?? 'kangaskhan', 50, foe.moves ?? ['splash'], foe.spec ?? {})],
  field: o.field,
  seed: 1,
}).start();

/** Fight with move `i`: hits, no crit, max roll. */
const hit = (h, i = 0) => h.forceHit(2).forceNoCrit(2).forceRoll(0, 0).fight(i);
const damageTo = (h, battlerIndex, cause = 'move') => h.events('damage')
  .filter(e => e.battlerIndex === battlerIndex && e.cause === cause).map(e => e.amount);

// ─── Battle start ───────────────────────────────────────────────────────────

describe('battle-start weather', () => {
  test('names each later weather after the send-outs', () => {
    const lines = {
      SNOW: 'It is snowing.',
      FOG: 'The fog is deep…',
      HARSH_SUN: 'The sunlight turned extremely harsh!',
      HEAVY_RAIN: 'A heavy rain began to fall!',
      STRONG_WINDS: 'Mysterious strong winds are protecting Flying-type Pokémon!',
    };
    for (const [weather, line] of Object.entries(lines)) {
      expect(duel(['splash'], {}, {}, { field: { weather } }).messages().at(-1)).toBe(line);
    }
  });
});

// ─── End of turn ────────────────────────────────────────────────────────────

describe('weather at the end of the turn', () => {
  test('fog and snow print their line and hurt no one', () => {
    for (const [weather, line] of [['FOG', 'The fog is deep…'], ['SNOW', 'Snow continues to fall.']]) {
      const h = duel(['splash'], {}, {}, { field: { weather } });
      h.fight(0);
      expect(h.messages()).toContain(line);
      expect(damageTo(h, 0, 'weather')).toEqual([]);
      expect(damageTo(h, 1, 'weather')).toEqual([]);
    }
  });

  test('Safety Goggles keep sandstorm off the holder', () => {
    const h = duel(['splash'], { item: 'safety_goggles' }, {}, { field: { weather: 'SANDSTORM' } });
    h.fight(0);
    expect(damageTo(h, 0, 'weather')).toEqual([]);
    expect(damageTo(h, 1, 'weather')).toHaveLength(1);
  });
});

// ─── Rocks ──────────────────────────────────────────────────────────────────

describe('weather rocks', () => {
  test('Heat Rock makes Sunny Day last 8 turns', () => {
    expect(duel(['sunny_day'], { item: 'heat_rock' }).fight(0).battle.field.weatherTurns).toBe(7);
    expect(duel(['sunny_day']).fight(0).battle.field.weatherTurns).toBe(4);
  });
});

// ─── Primal weathers ────────────────────────────────────────────────────────

describe('primal weathers', () => {
  test('Primordial Sea sets heavy rain; Sunny Day fails against it', () => {
    const h = duel(['sunny_day'], {}, { spec: { ability: 'PRIMORDIAL_SEA' } });
    expect(h.battle.field.weather).toBe('HEAVY_RAIN');
    expect(h.messages()).toContain('A heavy rain began to fall!');
    h.fight(0);
    expect(h.messages()).toContain('There is no relief from this heavy rain!');
    expect(h.battle.field.weather).toBe('HEAVY_RAIN');
  });

  test('a damaging Fire move fizzles out in heavy rain after its PP is used', () => {
    const h = duel(['ember'], {}, { spec: { ability: 'PRIMORDIAL_SEA' } });
    hit(h);
    const msgs = h.messages();
    expect(msgs).toContain('The Fire-type attack fizzled out in the heavy rain!');
    expect(msgs).not.toContain('But it failed!');
    expect(h.events('move:fail')).toContainEqual(expect.objectContaining({ battlerIndex: 0, reason: 'weather' }));
    expect(damageTo(h, 1)).toEqual([]);
    expect(h.battle.field.player.active(0).moves[0].pp).toBe(24);
  });

  test('a damaging Water move evaporates in extremely harsh sunlight', () => {
    const h = duel(['water_gun'], {}, { spec: { ability: 'DESOLATE_LAND' } });
    hit(h);
    expect(h.messages()).toContain('The Water-type attack evaporated in the extremely harsh sunlight!');
    expect(damageTo(h, 1)).toEqual([]);
  });

  test('Air Lock lifts the block', () => {
    const h = duel(['ember'], { ability: 'AIR_LOCK' }, { spec: { ability: 'PRIMORDIAL_SEA' } });
    hit(h);
    expect(damageTo(h, 1)).toHaveLength(1);
  });

  test('strong winds weaken a move super effective on Flying, once per move', () => {
    const h = duel(['thunder_shock'], {}, { species: 'pidgeot', spec: { ability: 'DELTA_STREAM' } });
    hit(h);
    expect(h.messages().filter(m => m === 'The mysterious strong winds weakened the attack!')).toHaveLength(1);
    expect(h.messages()).not.toContain("It's super effective!");
  });

  test('the weather ends when its holder switches out', () => {
    const h = duel(['splash'], { ability: 'DESOLATE_LAND' }, {}, { bench: [mon('pikachu', 50, ['splash'])] });
    expect(h.battle.field.weather).toBe('HARSH_SUN');
    h.switchTo(1);
    expect(h.battle.field.weather).toBe(null);
    expect(h.messages()).toContain('The extremely harsh sunlight faded!');
    expect(h.events('weather:end')).toContainEqual(expect.objectContaining({ weather: 'HARSH_SUN' }));
  });

  test('the weather ends when its holder faints', () => {
    const h = duel(['tackle'], {}, { spec: { ability: 'DELTA_STREAM', hp: 1 } });
    hit(h);
    expect(h.battle.field.weather).toBe(null);
    expect(h.messages()).toContain('The mysterious strong winds have dissipated!');
  });

  test('a primal weather replaces another', () => {
    const h = duel(['splash'], { ability: 'PRIMORDIAL_SEA' }, { spec: { ability: 'DESOLATE_LAND' } });
    expect(h.battle.field.weather).toBe('HARSH_SUN');
  });
});

// ─── Snow ───────────────────────────────────────────────────────────────────

describe('Gen 9 snow', () => {
  test('Hail sets snow in Gen 9', () => {
    const h = duel(['hail'], {}, {}, { generation: 9 });
    h.fight(0);
    expect(h.battle.field.weather).toBe('SNOW');
    expect(h.messages()).toContain('It started to snow!');
  });
});
