import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import Battle from '../Battle.js';
import EventLog from './EventLog.js';
import { playRandom } from '../testing/fuzz.js';

/**
 * Event types are lowercase kebab-case, with a colon between the namespace and the name:
 * `move:pp-change`, `item:double-prize`. A few cross-cutting events have no namespace
 * (`message`, `request`, `damage`, `heal`, `faint`). docs/Events.md documents every one.
 */
const EVENT_TYPE = /^[a-z]+(?:-[a-z]+)*(?::[a-z]+(?:-[a-z]+)*)?$/;

// ─── Helpers ────────────────────────────────────────────────────────────────

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.js') && !p.endsWith('.test.js')) out.push(p);
  }
  return out;
}

const ENGINE = join(__dirname, '..');
const DOCS = join(__dirname, '../../../docs/Events.md');

/** Types with a row in an Events.md table (`| \`type\` | payload |`); the Planned table has none. */
const DOCUMENTED = new Set([...readFileSync(DOCS, 'utf8').matchAll(/^\| `([^`]+)` \|/gm)].map(m => m[1]));

/** Every literal `emit('type', …)` under src/engine, as `[file, type]`. */
const EMITTED = walk(ENGINE).flatMap(file => [...readFileSync(file, 'utf8').matchAll(/\bemit\(\s*'([^']+)'/g)]
  .map(m => [file.slice(ENGINE.length + 1), m[1]]));

/** Event types seen in random battles across generations and formats. */
let seenTypes = null;
function typesFromRandomBattles() {
  if (seenTypes) return seenTypes;
  const seen = (seenTypes = new Set());
  for (const generation of [1, 2, 3]) {
    for (const [format, type] of [['single', 'wild'], ['single', 'trainer'], ['double', 'trainer']]) {
      if (format === 'double' && generation < 3) continue;
      for (let seed = 1; seed <= 5; seed++) {
        const { battle } = playRandom(Battle, { seed, generation, format, type });
        for (const e of battle.log.all) seen.add(e.type);
      }
    }
  }
  return seen;
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('event type names', () => {
  test('the pattern accepts namespace:kebab-name and rejects camelCase', () => {
    for (const ok of ['heal', 'move:hit', 'move:pp-change', 'boss:segment-break']) expect(ok).toMatch(EVENT_TYPE);
    for (const bad of ['move:ppChange', 'Move:hit', 'move_hit', 'move:', 'move::hit', 'move:hit-']) expect(bad).not.toMatch(EVENT_TYPE);
  });

  test('every emit(\'…\') in src/engine uses it', () => {
    expect(EMITTED.filter(([, type]) => !EVENT_TYPE.test(type)).map(e => e.join(': '))).toEqual([]);
  });

  test('every type documented in docs/Events.md uses it', () => {
    expect(DOCUMENTED.size).toBeGreaterThan(40);
    expect([...DOCUMENTED].filter(t => !EVENT_TYPE.test(t))).toEqual([]);
  });

  test('every event emitted in random battles uses it', () => {
    expect([...typesFromRandomBattles()].filter(t => !EVENT_TYPE.test(t))).toEqual([]);
  });
});

describe('docs/Events.md', () => {
  test('documents every type emitted in src/engine', () => {
    expect(EMITTED.filter(([, type]) => !DOCUMENTED.has(type)).map(e => e.join(': '))).toEqual([]);
  });

  test('documents every type seen in random battles', () => {
    expect([...typesFromRandomBattles()].filter(t => !DOCUMENTED.has(t))).toEqual([]);
  });

  test('documents nothing the engine never emits', () => {
    const emitted = new Set(EMITTED.map(([, type]) => type));
    expect([...DOCUMENTED].filter(t => !emitted.has(t))).toEqual([]);
  });
});

describe('EventLog', () => {
  test('numbers events, drains what is new and filters by type', () => {
    const log = new EventLog();
    log.emit('message', { text: 'a' });
    log.turn = 1;
    log.emit('faint');
    expect(log.all).toEqual([{ seq: 0, turn: 0, type: 'message', text: 'a' }, { seq: 1, turn: 1, type: 'faint' }]);
    expect(log.drain()).toHaveLength(2);
    expect(log.drain()).toEqual([]);
    log.emit('message', { text: 'b' });
    expect(log.drain().map(e => e.text)).toEqual(['b']);
    expect(log.ofType('message').map(e => e.text)).toEqual(['a', 'b']);
  });
});
