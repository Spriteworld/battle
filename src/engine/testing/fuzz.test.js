import Battle from '../Battle.js';
import { playRandom } from './fuzz.js';
import { TEST_RULESET } from './testRuleset.js';
import { Mechanics } from '@spriteworld/pokemon-data';

// Every raid rule on: a turn and faint limit, revivals, running, catching the boss.
const { ALL_FORMATS } = Mechanics;

const RAID_RULES = { ...TEST_RULESET, raid: { canRun: true, turnLimit: 15, faintLimit: 6, reviveAfter: 1, catchOnWin: true } };

// Movesets are drawn from every move of the generation (fuzz.js movePool).
const DOUBLES_ABILITIES = ['LIGHTNING_ROD', 'PRESSURE', 'SHADOW_TAG', 'ARENA_TRAP', 'MAGNET_PULL'];
const CASES = [
  ...[1, 2, 3].map(generation => ({ generation, format: 'single', type: 'trainer' })),
  ...[1, 2, 3].map(generation => ({ generation, format: 'single', type: 'wild' })),
  { generation: 3, format: 'double', type: 'trainer' },
  { generation: 3, format: 'double', type: 'wild' },
  // M7: the abilities that change who a move hits or what it costs.
  { generation: 3, format: 'double', type: 'trainer', abilities: DOUBLES_ABILITIES },
  // M7b formats: the field layouts (adjacency, Shift, boss segments and raid controllers come with M7b).
  { generation: 3, format: 'triple', type: 'trainer' },
  { generation: 3, format: 'triple', type: 'wild' },
  { generation: 3, format: 'horde', type: 'wild' },
  { generation: 3, format: 'boss', type: 'trainer' },
  { generation: 3, format: 'boss', type: 'wild' },
  { generation: 3, format: 'raid', type: 'wild' },
  { generation: 3, format: 'sextuple', type: 'trainer' },
  { generation: 3, format: 'sextuple', type: 'wild' },
  // M7b-6: one trainer per slot, human or AI, dropping out and joining back; raid rules on.
  { generation: 3, format: 'raid', type: 'wild', trainers: true, ruleset: RAID_RULES },
  { generation: 3, format: 'double', type: 'trainer', trainers: true },
  // M10: PokeRogue passives, a random Gen 3 ability on every Pokémon next to its own.
  { generation: 3, format: 'single', type: 'trainer', passives: true },
  { generation: 3, format: 'double', type: 'trainer', passives: true },
  { generation: 3, format: 'triple', type: 'wild', passives: true },
  { generation: 3, format: 'raid', type: 'wild', passives: true },
];
const SEEDS = 200;

// M7b-7: every format in every generation, under TEST_RULESET (which allows them all), with fewer seeds; the
// combinations CASES already plays get the full count there. Gens 1–2 rules were written for singles, so this is
// how their multi-slot battles are covered.
const MATRIX_SEEDS = 100;
const key = c => `${c.generation} ${c.format} ${c.type}`;
const covered = new Set(CASES.filter(c => !c.abilities && !c.trainers && !c.passives).map(key));
const typesOf = (generation, format) => Mechanics.resolveRuleset(generation, TEST_RULESET).formatTypes[format];
const MATRIX = [1, 2, 3].flatMap(generation => ALL_FORMATS.flatMap(format =>
  typesOf(generation, format).map(type => ({ generation, format, type }))))
  .filter(c => !covered.has(key(c)));

function checkInvariants(battle, request) {
  const problems = [];
  for (const side of battle.field.sides) {
    for (const b of side.party) {
      if (b.hp < 0 || b.hp > b.maxHp) problems.push(`${b.name} hp ${b.hp}/${b.maxHp}`);
      for (const [k, v] of Object.entries(b.stages)) if (v < -6 || v > 6) problems.push(`${b.name} ${k} stage ${v}`);
      for (const m of b.moves) if (m.pp < 0) problems.push(`${b.name} ${m.name} pp ${m.pp}`);
      if (b.isActive() && b.isFainted() && !battle.ended) problems.push(`${b.name} fainted but active`);
    }
  }
  const log = battle.log.all;
  const endIdx = log.findIndex(e => e.type === 'battle:end');
  if (request.kind !== 'end' && !stalemate(battle)) problems.push(`did not end (turn ${battle.turn})`);
  if (endIdx !== -1 && endIdx !== log.length - 1) problems.push('events after battle:end');
  log.forEach((e, i) => { if (e.seq !== i) problems.push(`seq gap at ${i}`); });
  return problems;
}

/**
 * A battle that can't end: no HP has changed for the last 50 turns (e.g. Gen 1 Gastly vs Gastly
 * with no PP left: Normal-type Struggle can't touch a Ghost, as in the real games).
 */
function stalemate(battle) {
  const since = battle.turn - 50;
  return since > 0 && !battle.log.all.some(e => e.turn > since && (e.type === 'damage' || e.type === 'heal') && e.amount > 0);
}

describe('Battle fuzz (random vs random)', () => {
  test.each(CASES.map(c => [`gen ${c.generation} ${c.format} ${c.type}${c.abilities ? ' + targeting abilities' : ''}${c.trainers ? ' + trainers' : ''}${c.passives ? ' + passives' : ''}`, c]))('%s: invariants hold', (_, c) => {
    const failures = [];
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { battle, request } = playRandom(Battle, { ...c, seed });
      const problems = checkInvariants(battle, request);
      if (problems.length) failures.push({ seed, problems });
    }
    expect(failures).toEqual([]);
  });
});

describe('Battle fuzz: every format in every generation', () => {
  test('the matrix covers each format with each battle type it allows, in Gens 1–3', () => {
    expect(new Set([...MATRIX, ...CASES].map(c => c.format))).toEqual(new Set(ALL_FORMATS));
    const all = [1, 2, 3].reduce((n, g) => n + ALL_FORMATS.reduce((m, f) => m + typesOf(g, f).length, 0), 0);
    expect(MATRIX.length + covered.size).toBe(all);
  });

  test.each(MATRIX.map(c => [key(c), c]))('gen %s: invariants hold', (_, c) => {
    const failures = [];
    for (let seed = 1; seed <= MATRIX_SEEDS; seed++) {
      const { battle, request } = playRandom(Battle, { ...c, seed });
      const problems = checkInvariants(battle, request);
      if (problems.length) failures.push({ seed, problems });
    }
    expect(failures).toEqual([]);
  });
});

// M8: smart vs smart in every format of every generation: AI move scoring, switching and trainer items.
const AI_SEEDS = 20;
const AI_MATRIX = [1, 2, 3].flatMap(generation => ALL_FORMATS.flatMap(format =>
  typesOf(generation, format).map(type => ({ generation, format, type }))));

describe('Battle fuzz: smart vs smart', () => {
  test.each(['single', 'double', 'sextuple'].map(f => [f]))('gen 3 %s trainer + passives: invariants hold', format => {
    const failures = [];
    for (let seed = 1; seed <= AI_SEEDS; seed++) {
      const { battle, request } = playRandom(Battle, { generation: 3, format, type: 'trainer', seed, ai: true, passives: true });
      const problems = checkInvariants(battle, request);
      if (problems.length) failures.push({ seed, problems });
    }
    expect(failures).toEqual([]);
  });

  test.each(AI_MATRIX.map(c => [key(c), c]))('gen %s: invariants hold', (_, c) => {
    const failures = [];
    for (let seed = 1; seed <= AI_SEEDS; seed++) {
      const { battle, request } = playRandom(Battle, { ...c, seed, ai: true });
      const problems = checkInvariants(battle, request);
      if (problems.length) failures.push({ seed, problems });
    }
    expect(failures).toEqual([]);
  });
});
