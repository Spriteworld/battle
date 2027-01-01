import fs from 'fs';
import path from 'path';
import { ballIds, getAllMoveDefs } from '@spriteworld/data';
import {
  pokemonSprite, pokemonIcon, ballSprite, ballArt, THROWN_BALLS, CAUGHT_FANFARE, typeIcon, categoryIcon, arenaTextures, trainerSpritePath,
  TYPES, SOUND_FILES, ANIM_SOUNDS, substituteSprite, MUSIC, BACKGROUNDS, TRAINER_SPRITE_DIR, EFFECTS,
  playerSpritePath, SAFARI_ITEMS, GHOST_SPRITE, MOVE_ANIM_INDEX,
} from './assets.js';
import { PARTY_ART } from '../party/partyArt.js';
import { cryAsset, LAST_CRY } from '../audio/cry.js';
import { animFiles, STAND_IN_ANIMS } from './MoveAnimLoader.js';
import { animAssets, moveAnimName } from './moveAnimFormat.js';
import { PRESETS } from '../../dev/harness/presets.js';
import { spriteFromSetup } from '../../dev/harness/HarnessApp.js';

/**
 * public/ links to the worlds/_base submodule (world-base, the same assets character serves), at the paths character
 * serves them. These tests check that
 * every link resolves and that every file the battle scene asks for (assets.js paths) is there, so the dev page,
 * the harness and character's game all find the Pokémon, trainers, items, UI and sound. Skipped until the submodule is checked out
 * (`git submodule update --init`).
 */

const PUBLIC = path.resolve(__dirname, '../../../public');
const BASE = path.resolve(__dirname, '../../../worlds/_base');
const run = fs.existsSync(path.join(BASE, 'pokemon')) ? describe : describe.skip;
const exists = rel => fs.existsSync(path.join(PUBLIC, rel));

/**
 * Files world-base doesn't have yet. The scene shows nothing in their place. Remove an entry when
 * its file lands (the last test fails until you do). None at present.
 */
const KNOWN_MISSING = [];
const missing = paths => paths.filter(p => !exists(p) && !KNOWN_MISSING.includes(p));

/** Gen 1–3 national dex. */
const SPECIES = Array.from({ length: 386 }, (_, i) => i + 1);

run('public/ battle assets', () => {
  test('every public/ entry is a link into worlds/_base that resolves', () => {
    const entries = fs.readdirSync(PUBLIC, { withFileTypes: true });
    expect(entries.map(e => e.name).sort()).toEqual(['battlescene', 'bgm', 'characters', 'cries', 'font', 'items', 'pokemon', 'se', 'ui']);
    for (const e of entries) {
      const full = path.join(PUBLIC, e.name);
      expect(fs.lstatSync(full).isSymbolicLink()).toBe(true);
      expect(fs.realpathSync(full).startsWith(fs.realpathSync(BASE))).toBe(true);
    }
  });

  test('every Gen 1–3 Pokémon has front, back and shiny sprites and party icons', () => {
    expect(missing(SPECIES.flatMap(id => [
      pokemonSprite(id).path, pokemonSprite(id, { back: true }).path,
      pokemonSprite(id, { shiny: true }).path, pokemonSprite(id, { back: true, shiny: true }).path,
      pokemonIcon(id).path, pokemonIcon(id, { shiny: true }).path,
    ]))).toEqual([]);
  });

  test('every Pokémon has its cry', () => {
    expect(missing(Array.from({ length: LAST_CRY }, (_, i) => cryAsset(i + 1).path))).toEqual([]);
  });

  test('every ball in Gens 1–3 has its item icon', () => {
    const balls = [...new Set([1, 2, 3].flatMap(gen => ballIds(gen)))];
    expect(missing(balls.map(b => ballSprite(b).path))).toEqual([]);
  });

  test('every ball with throwing art has it', () => {
    expect(missing(THROWN_BALLS.map(b => ballArt(`${b}_ball`).path))).toEqual([]);
  });

  test('type and category icons, backgrounds, sound effects and music are there', () => {
    expect(missing([
      ...TYPES.map(t => typeIcon(t).path),
      ...['physical', 'special', 'status'].map(c => categoryIcon(c).path),
      ...BACKGROUNDS.flatMap(b => [arenaTextures(b).bg.path, arenaTextures(b).base.path]),
      ...Object.values(SOUND_FILES).map(f => `se/${f}`),
      ...Object.values(ANIM_SOUNDS).map(decodeURIComponent),
      ...[true, false].map(back => substituteSprite(back).path),
      ...Object.values(MUSIC).flatMap(m => [m.battle, m.won, m.caught]).filter(Boolean).concat(CAUGHT_FANFARE).map(k => `bgm/${k}.ogg`),
    ])).toEqual([]);
  });

  test('the effects (stat change, Terastallize, Poké Balls) are there', () => {
    expect(missing(Object.values(EFFECTS).flatMap(fx => [fx.path, ...(fx.atlas ? [fx.atlas] : [])]))).toEqual([]);
  });

  test('every move but the Z-Moves and Max Moves has its animation, with every file it uses', () => {
    const read = rel => JSON.parse(fs.readFileSync(path.join(PUBLIC, rel), 'utf8'));
    const names = read(MOVE_ANIM_INDEX.path);
    const without = getAllMoveDefs(9).filter(m => !names.includes(moveAnimName(m.name)) && !names.includes(STAND_IN_ANIMS[moveAnimName(m.name)]));
    expect(without.map(m => m.name).filter(n => !n.startsWith('max '))).toEqual([]);
    const files = new Set();
    for (const name of names) {
      const { graphics, backgrounds, sounds } = animAssets(read(animFiles.data(name).path));
      for (const f of [...graphics.map(animFiles.graphic), ...backgrounds.map(animFiles.background), ...sounds.map(animFiles.sound)]) {
        files.add(decodeURIComponent(f.path));
      }
    }
    expect(files.size).toBeGreaterThan(1000);
    expect(missing([...files])).toEqual([]);
  });

  test('trainer battle sprites are there, including every harness preset\'s', () => {
    expect(fs.readdirSync(path.join(PUBLIC, TRAINER_SPRITE_DIR)).filter(f => f.endsWith('.png')).length).toBeGreaterThan(0);
    expect(exists(trainerSpritePath('youngster'))).toBe(true);
    const presetSprites = PRESETS.filter(p => p.enemySprite).map(p => spriteFromSetup(p.enemySprite));
    expect(presetSprites.length).toBeGreaterThan(0);
    expect(missing(presetSprites)).toEqual([]);
  });

  test('a Safari Zone battle has the player\'s back sprites, the ball, the bait and the rock', () => {
    const files = [...['red', 'leaf', 'brendan', 'may'].map(playerSpritePath), ballSprite('safari_ball').path,
      ...Object.values(SAFARI_ITEMS).map(s => s.path)];
    expect(missing(files)).toEqual([]);
  });

  test('the party screen and the summary have FireRed\'s pictures', () => {
    expect(missing(PARTY_ART.map(t => t.path))).toEqual([]);
  });

  test('a ghost battle has the ghost', () => {
    expect(missing([GHOST_SPRITE.path])).toEqual([]);
  });

  test('KNOWN_MISSING lists only files that are still missing', () => {
    expect(KNOWN_MISSING.filter(exists)).toEqual([]);
  });
});
