import fs from 'fs';
import path from 'path';
import { getMoveDef, Abilities } from '@spriteworld/pokemon-data';
import { loadDecompMoves } from '@spriteworld/pokemon-data/src/moves/testing/decompMoves.js';
import {
  loadDecompAbilities, loadDecompAbilityKeys, UNUSED_DECOMP_ABILITIES,
} from '@spriteworld/pokemon-data/src/abilities/testing/decompAbilities.js';
import {
  MOVE_COUNTS, INVALID, moveRows, movesMarkdown, abilityRows, abilitiesMarkdown,
  laterAbilityRows, changedAbilityRows, laterAbilitiesMarkdown,
} from './genDocs.js';

/**
 * docs/gen1..3/{moves,abilities}.md and docs/gen4|5/abilities.md: checks that each page matches what genDocs.js builds from
 * data now, and that every move and ability row is valid. `npm run docs:gen` (UPDATE_GEN_DOCS=1)
 * writes the pages instead. The decomp checks need ../decomps; without it the pages are not
 * compared (their Decomp column would change) but the other checks still run.
 */

const ROOT = path.resolve(__dirname, '../../../..');
const DOCS = path.join(ROOT, 'docs');
const DATA = path.resolve(ROOT, '../data');
const DECOMPS = path.resolve(ROOT, '../decomps');
const UPDATE = process.env.UPDATE_GEN_DOCS === '1';
const GENS = [1, 2, 3];

// ─── Evidence ───────────────────────────────────────────────────────────────

/** The text of `const NAME = { … };` in a source file ('' for `{}`). */
function objectBody(src, name) {
  const start = src.indexOf(`const ${name} = {`);
  if (start < 0) throw new Error(`${name} not found`);
  const open = start + `const ${name} = {`.length;
  if (src[open] === '}') return '';
  return src.slice(open, src.indexOf('\n};', open));
}

/** Move names with a battle test in EveryMove.test.js, and its pending moves → milestone. */
function everyMoveEvidence() {
  const src = fs.readFileSync(path.join(ROOT, 'src/engine/phases/EveryMove.test.js'), 'utf8');
  const keys = body => [...body.matchAll(/^ {2}(?:'([^']+)'|"([^"]+)"|([a-z0-9]+)):/gm)].map(m => m[1] ?? m[2] ?? m[3]);
  const moveTests = new Set(keys(objectBody(src, 'MOVE_TESTS')));
  const pendingMoves = new Map();
  for (const [, quoted, bare, list] of objectBody(src, 'PENDING').matchAll(/^ {2}(?:'([^']+)'|(\w+)):\s*\[([^\]]*)\]/gm)) {
    for (const [, name] of list.matchAll(/'([^']+)'/g)) pendingMoves.set(name, quoted ?? bare);
  }
  return { moveTests, pendingMoves };
}

/** Every *.test.js under a folder. */
function testFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : testFiles(full);
    return e.name.endsWith('.test.js') ? [full] : [];
  });
}

/** Ability key → the test files (battle-pr and data) that name it: key, display name or kebab id. */
function abilityMentions() {
  const self = path.join(__dirname, 'genDocs.test.js');
  const files = [
    ...testFiles(path.join(ROOT, 'src')).map(f => [f, `battle-pr ${path.relative(path.join(ROOT, 'src'), f)}`]),
    ...testFiles(path.join(DATA, 'src')).map(f => [f, `data ${path.relative(path.join(DATA, 'src'), f)}`]),
  ].filter(([f]) => f !== self).map(([f, label]) => [fs.readFileSync(f, 'utf8'), label]);
  const out = new Map();
  for (const key of Abilities.ABILITY_KEYS) {
    const display = Abilities.abilityDisplayName(key);
    const kebab = key.toLowerCase().replace(/_/g, '-');
    const re = new RegExp(`['"\`]${key}['"\`]|\\b${display}\\b|['"]${kebab}['"]`);
    out.set(key, files.filter(([src]) => re.test(src)).map(([, label]) => label));
  }
  return out;
}

const decompMoves = loadDecompMoves(DECOMPS);
const decompAbilities = loadDecompAbilities(DECOMPS);
const moveEvidence = { decomp: decompMoves, ...everyMoveEvidence() };
const moves = Object.fromEntries(GENS.map(gen => [gen, moveRows(gen, moveEvidence)]));
const mentions = abilityMentions();
const abilities = abilityRows({ decomp: decompAbilities, unused: UNUSED_DECOMP_ABILITIES, mentions });
const LATER = [4, 5];
const laterKeys = Object.fromEntries(LATER.map(gen => [gen, loadDecompAbilityKeys(DECOMPS, gen)]));
const later = Object.fromEntries(LATER.map(gen => [gen, laterAbilityRows(gen, { decompKeys: laterKeys[gen], mentions })]));
const noAbilities = gen => Abilities.GEN3_ABILITY_KEYS.every(k => Abilities.getAbility(k, gen) === null);

const pages = Object.fromEntries(GENS.flatMap(gen => [
  [`gen${gen}/moves.md`, movesMarkdown(gen, moves[gen])],
  [`gen${gen}/abilities.md`, abilitiesMarkdown(gen, gen < 3 ? null : abilities, { noneRun: gen < 3 && noAbilities(gen) })],
]).concat(LATER.map(gen => [`gen${gen}/abilities.md`, laterAbilitiesMarkdown(gen, later[gen], changedAbilityRows(gen, mentions))])));

const invalid = rows => rows.filter(r => r.status === INVALID).map(r => `${r.name}: ${r.problems.join('; ')}`);

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('generation docs', () => {
  const comparable = decompMoves && decompAbilities && laterKeys[4] && laterKeys[5];
  for (const [file, text] of Object.entries(pages)) {
    (UPDATE || comparable ? test : test.skip)(`docs/${file} is up to date`, () => {
      const target = path.join(DOCS, file);
      if (UPDATE) {
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, text);
        return;
      }
      const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
      expect(current === text ? 'up to date' : `docs/${file} is stale: run npm run docs:gen`).toBe('up to date');
    });
  }
});

describe('generation docs: validity', () => {
  test.each(GENS)('every Gen %i move is valid', gen => {
    expect(invalid(moves[gen])).toEqual([]);
  });

  test('every Gen 3 ability is valid', () => {
    expect(invalid(abilities)).toEqual([]);
  });

  test.each(LATER)('every Gen %i ability is valid', gen => {
    expect(invalid(later[gen])).toEqual([]);
  });

  test.each([1, 2])('Gen %i runs no abilities', gen => {
    expect(noAbilities(gen)).toBe(true);
  });
});

describe('generation docs: evidence', () => {
  test('every Gen 3 move name is found in EveryMove\'s MOVE_TESTS or PENDING', () => {
    const names = Array.from({ length: MOVE_COUNTS[3] }, (_, i) => getMoveDef(i + 1, 3).name);
    const found = new Set([...moveEvidence.moveTests, ...moveEvidence.pendingMoves.keys()]);
    expect(names.filter(n => !found.has(n))).toEqual([]);
  });

  test('every move row has a decomp row (when ../decomps is there)', () => {
    if (!decompMoves) return;
    for (const gen of GENS) expect(decompMoves.rows[gen]).toHaveLength(MOVE_COUNTS[gen]);
  });
});
