import { Mechanics } from '@spriteworld/pokemon-data';
import { normalizeConfig } from './config.js';
import BattleError from './core/BattleError.js';

const { ALL_FORMATS } = Mechanics;

const mon = (species = 'rattata') => ({ species, level: 5, moves: ['tackle'] });
const cfg = (o = {}) => ({ player: { party: [mon('pikachu')] }, enemy: { party: [mon()] }, ...o });
/** A config whose ruleset allows every format. */
const anyCfg = (o = {}) => cfg({ ruleset: { formats: ALL_FORMATS }, ...o });

describe('normalizeConfig', () => {
  test('defaults to a Gen 3 wild single that can be run from', () => {
    const c = normalizeConfig(cfg());
    expect(c).toMatchObject({ generation: 3, format: 'single', type: 'wild', seed: 0 });
    expect(c.options).toMatchObject({ canRun: true, maxTurns: 1000, extras: { passives: false, bossSegments: false } });
    expect(c.enemy.ai).toBe('random');
  });

  test('trainer battles default to canRun false', () => {
    expect(normalizeConfig(cfg({ type: 'trainer' })).options.canRun).toBe(false);
  });

  test('rejects an unknown format or type', () => {
    expect(() => normalizeConfig(cfg({ format: 'rotation' }))).toThrow(/Unknown format "rotation" \(single, double, triple, horde, boss, raid, sextuple\)/);
    expect(() => normalizeConfig(cfg({ type: 'safari' }))).toThrow(/Unknown battle type/);
  });

  test('the default ruleset allows the generation\'s mainline formats', () => {
    expect(() => normalizeConfig(cfg({ format: 'double', generation: 2 }))).toThrow("The battle ruleset doesn't allow double battles (allowed: single)");
    expect(() => normalizeConfig(cfg({ format: 'double', generation: 3 }))).not.toThrow();
    expect(() => normalizeConfig(cfg({ format: 'triple', generation: 4 }))).toThrow(/doesn't allow triple battles/);
    expect(normalizeConfig(cfg({ format: 'triple', generation: 5 })).format).toBe('triple');
    expect(normalizeConfig(cfg({ format: 'horde', generation: 6 })).format).toBe('horde');
    expect(() => normalizeConfig(cfg({ format: 'triple', generation: 7 }))).toThrow(/allowed: single, double\)/);
    for (const format of ['boss', 'raid', 'sextuple']) {
      expect(() => normalizeConfig(cfg({ format, generation: 9 }))).toThrow(`doesn't allow ${format} battles`);
    }
  });

  test('a ruleset may allow any format in any generation; horde and raid stay wild only by default', () => {
    const ruleset = { formats: ALL_FORMATS };
    for (const format of ALL_FORMATS) {
      expect(normalizeConfig(cfg({ format, generation: 1, ruleset })).format).toBe(format);
    }
    expect(() => normalizeConfig(cfg({ format: 'horde', type: 'trainer', ruleset }))).toThrow("A horde battle can't be a trainer battle");
    expect(() => normalizeConfig(cfg({ format: 'raid', type: 'trainer', ruleset }))).toThrow("A raid battle can't be a trainer battle");
    expect(() => normalizeConfig(cfg({ format: 'triple', type: 'trainer', ruleset }))).not.toThrow();
    expect(() => normalizeConfig(cfg({ format: 'boss', type: 'trainer', ruleset }))).not.toThrow();
    expect(() => normalizeConfig(cfg({ format: 'single', type: 'trainer', ruleset: { formatTypes: { single: ['wild'] } } })))
      .toThrow("A single battle can't be a trainer battle");
  });

  test('a bad ruleset is a BattleError', () => {
    expect(() => normalizeConfig(cfg({ ruleset: { formats: ['rotation'] } }))).toThrow(BattleError);
    expect(() => normalizeConfig(cfg({ ruleset: { horde: { catchWhenOneLeft: 'yes' } } }))).toThrow(/catchWhenOneLeft must be true or false/);
  });

  test('ruleset options sit between the defaults and the battle\'s own options', () => {
    const ruleset = { options: { maxTurns: 300, exp: false, extras: { passives: true } } };
    const c = normalizeConfig(cfg({ ruleset }));
    expect(c.options).toMatchObject({ canRun: true, maxTurns: 300, exp: false, extras: { passives: true, bossSegments: false } });
    const own = normalizeConfig(cfg({ ruleset, options: { maxTurns: 50, extras: { bossSegments: true } } }));
    expect(own.options).toMatchObject({ maxTurns: 50, exp: false, extras: { passives: true, bossSegments: true } });
    expect(Object.isFrozen(c.ruleset)).toBe(true);
    expect(c.ruleset.options.maxTurns).toBe(300);
  });

  test('layout gives the slots per side', () => {
    const slots = f => { const { player, enemy } = normalizeConfig(anyCfg({ format: f })).layout; return [player, enemy]; };
    expect(['single', 'double', 'triple', 'horde', 'boss', 'raid', 'sextuple'].map(slots))
      .toEqual([[1, 1], [2, 2], [3, 3], [1, 5], [2, 1], [4, 1], [6, 6]]);
  });

  test('raids default to canRun false; other wild battles to true', () => {
    expect(normalizeConfig(anyCfg({ format: 'raid' })).options.canRun).toBe(false);
    expect(normalizeConfig(anyCfg({ format: 'horde' })).options.canRun).toBe(true);
    expect(normalizeConfig(anyCfg({ format: 'raid', options: { canRun: true } })).options.canRun).toBe(true);
  });

  test('limits a wild party to the field slots: 1 in singles, 2 in doubles', () => {
    expect(() => normalizeConfig(cfg({ enemy: { party: [mon(), mon()] } }))).toThrow(/at most 1 enemy/);
    expect(() => normalizeConfig(cfg({ format: 'double', enemy: { party: [mon()] } }))).not.toThrow();
    expect(() => normalizeConfig(cfg({ format: 'double', enemy: { party: [mon(), mon()] } }))).not.toThrow();
    expect(() => normalizeConfig(cfg({ format: 'double', enemy: { party: [mon(), mon(), mon()] } }))).toThrow(/at most 2 enemy/);
    expect(() => normalizeConfig(anyCfg({ format: 'horde', enemy: { party: Array.from({ length: 5 }, () => mon()) } }))).not.toThrow();
    expect(() => normalizeConfig(anyCfg({ format: 'horde', enemy: { party: Array.from({ length: 6 }, () => mon()) } }))).toThrow(/at most 5 enemy/);
    expect(() => normalizeConfig(anyCfg({ format: 'raid', enemy: { party: [mon(), mon()] } }))).toThrow(/at most 1 enemy/);
  });

  test('trainer parties may be larger than the field', () => {
    expect(() => normalizeConfig(cfg({ type: 'trainer', enemy: { party: [mon(), mon(), mon()] } }))).not.toThrow();
  });
});
