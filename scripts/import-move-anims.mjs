/**
 * Import PokeRogue's move animations into worlds/_base/battlescene/anims/ (world-base), where BattleScene loads them:
 * the graphics, backgrounds and sounds as they are, the animation data repacked (`packAnim`) for the moves in
 * @spriteworld/data. Run it again after adding moves to data, or to follow a newer PokeRogue.
 *
 *   node scripts/import-move-anims.mjs [--add] <pokerogue checkout> [output folder]
 *
 * `--add` only adds the moves that have no animation yet, leaving every other file alone.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { allMoves } from '../../data/src/moves/moveLists.js';
import { digAtUser, packAnim, moveAnimName } from '../src/scenes/battle/moveAnimFormat.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const add = args.includes('--add');
const [src, out = path.resolve(here, '../worlds/_base/battlescene/anims')] = args.filter(a => a !== '--add');
if (!src || !fs.existsSync(path.join(src, 'assets/battle-anims'))) {
  console.error('usage: node scripts/import-move-anims.mjs [--add] <pokerogue checkout> [output folder]');
  process.exit(1);
}

/** Moves PokeRogue spells another way. */
const RENAMED = { 'vice-grip': 'vise-grip' };
/** Moves data's list leaves out. */
const UNLISTED = ['switcheroo'];

const from = (...p) => path.join(src, 'assets', ...p);
for (const dir of ['data', 'images', 'sounds']) {
  if (!add) fs.rmSync(path.join(out, dir), { recursive: true, force: true });
  fs.mkdirSync(path.join(out, dir), { recursive: true });
}

const charging = fs.readdirSync(from('battle-anims')).filter(f => /-charging\.json$/.test(f)).map(f => f.slice(0, -5));
const had = add ? JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8')) : [];
const names = [...new Set([...allMoves().map(m => moveAnimName(m.name)), ...UNLISTED, ...charging])].filter(n => !had.includes(n)).sort();
const images = new Set();
const sounds = new Set();
const index = [];
const missing = [];
for (const name of names) {
  const file = from('battle-anims', `${RENAMED[name] ?? name}.json`);
  if (!fs.existsSync(file)) {
    missing.push(name);
    continue;
  }
  const packed = digAtUser(name, packAnim(JSON.parse(fs.readFileSync(file, 'utf8'))));
  for (const anim of packed) {
    if (anim.graphic) images.add(anim.graphic);
    for (const e of Object.values(anim.events).flat()) {
      if (e[0] === 's' && e[1]) sounds.add(e[1]);
      if (e[0] === 'b' && e[1]) images.add(e[1]);
    }
  }
  fs.writeFileSync(path.join(out, 'data', `${name}.json`), JSON.stringify(packed));
  index.push(name);
}
const copy = (set, dir, to, ext = '') => {
  for (const name of set) {
    const file = from(dir, 'battle_anims', `${name}${ext}`);
    const dest = path.join(out, to, `${name}${ext}`);
    if (add && fs.existsSync(dest)) continue;
    if (fs.existsSync(file)) fs.copyFileSync(file, dest);
    else missing.push(`${dir}/${name}${ext}`);
  }
};
copy(images, 'images', 'images', '.png');
copy(sounds, 'audio', 'sounds');
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify([...had, ...index].sort()));
console.log(`${index.length} animations, ${images.size} images, ${sounds.size} sounds; missing: ${missing.join(', ') || 'none'}`);
