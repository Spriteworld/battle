import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

// ─── Helpers ────────────────────────────────────────────────────────────────

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

const IMPORT_PHASER = /(?:import[^'"]*from\s*|import\s*\(\s*|require\s*\(\s*)['"]phaser(?:\/[^'"]*)?['"]/;

describe('engine layer', () => {
  test('does not import phaser anywhere under src/engine', () => {
    const offenders = walk(__dirname)
      .filter(f => !f.endsWith('noPhaser.test.js'))
      .filter(f => IMPORT_PHASER.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
