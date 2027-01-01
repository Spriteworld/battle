/**
 * Asset keys and URLs for the battle scene, and the preload for one battle. Paths are relative to the
 * consumer's `basePath` (character serves `worlds/_base` there; this repo's `public/` links to the same
 * folders in its worlds/_base submodule). The key and URL helpers are pure, so tests check them without Phaser.
 */

import { cryAsset } from '../audio/cry.js';
import { loopFrom } from '../audio/loopFrom.js';
import { resolveVolume, VOLUME_KEY } from '../audio/volume.js';
import { themeTextures } from '../ui/themes.js';
import { itemIcon } from '../ui/itemIcon.js';
import { PARTY_ART } from '../party/partyArt.js';
import { formeArt } from '@spriteworld/data';
import { hasFemaleSprite, isFemale } from './femaleSprites.js';

/** Join a base path and a relative path. */
export function assetUrl(basePath, path) {
  const root = !basePath ? '/' : basePath.endsWith('/') ? basePath : `${basePath}/`;
  return `${root}${path}`;
}

/** The `female/` folder part and key part for a female with her own sprite in that folder, else empty. */
function femaleParts(species, kind, shiny, gender) {
  return isFemale(gender) && hasFemaleSprite(species, { kind, shiny }) ? ['female/', 'female-'] : ['', ''];
}

/**
 * A Pokémon battle sprite (96×96): front for the enemy side, back for the player's. A female of a species with
 * female art (femaleSprites.js) uses the `female/` folder. A forme ('ATTACK') has its own picture.
 *
 * @param {number} species national dex id
 * @param {{back?: boolean, shiny?: boolean, gender?: string, forme?: string|null}} [opts]
 * @returns {{key: string, path: string}}
 */
export function pokemonSprite(species, { back = false, shiny = false, gender = null, forme = null } = {}) {
  const art = formeArt(species, forme);
  if (art) return pokemonSprite(art.sprite, { back, shiny });
  const face = back ? 'back' : 'front';
  const [dir, tag] = femaleParts(species, face, shiny, gender);
  return {
    key: `pokemon-${face}-${shiny ? 'shiny-' : ''}${tag}${species}`,
    path: `pokemon/${face}/${shiny ? 'shiny/' : ''}${dir}${species}.png`,
  };
}

/**
 * Party icon (68×56); a shiny Pokémon's is in `icons/shiny/`, a female's with female art in `female/` below that.
 * A forme has its own.
 *
 * @param {number} species national dex id
 * @param {{shiny?: boolean, gender?: string, forme?: string|null}} [opts]
 * @returns {{key: string, path: string}}
 */
export function pokemonIcon(species, { shiny = false, gender = null, forme = null } = {}) {
  const art = formeArt(species, forme);
  if (art) return pokemonIcon(art.icon, { shiny });
  const [dir, tag] = femaleParts(species, 'icon', shiny, gender);
  return {
    key: `pokemon-icon-${shiny ? 'shiny-' : ''}${tag}${species}`,
    path: `pokemon/icons/${shiny ? 'shiny/' : ''}${dir}${species}.png`,
  };
}

/** A Poké Ball (32×32 item icon), from its data id (`poke_ball`, `great_ball` …). */
export function ballSprite(ball) {
  const name = String(ball || 'poke_ball').toLowerCase().replace(/[_ ]ball$/, '').replace(/[^a-z]/g, '');
  return { key: `ball-${name}`, path: `items/balls/${name}.png`, fallback: 'ball-poke' };
}

/** The balls with FireRed's throwing art: closed, half open and open, 16×16 each, one under the other. */
export const THROWN_BALLS = ['poke', 'great', 'ultra', 'master', 'safari', 'net', 'dive', 'nest', 'repeat', 'timer', 'luxury', 'premier'];
/** One frame of a thrown ball. */
export const BALL_FRAME = 16;

/** A ball's throwing art, or null for one FireRed doesn't have (its item icon is thrown). */
export function ballArt(ball) {
  const name = ballSprite(ball).key.slice('ball-'.length);
  return THROWN_BALLS.includes(name) ? { name, key: `ball-throw-${name}`, path: `battlescene/balls/${name}.png` } : null;
}

/** Type icon (`FIRE` → ui/types/fire.png). */
export function typeIcon(type) {
  const t = String(type || 'normal').toLowerCase();
  return { key: `type-${t}`, path: `ui/types/${t}.png` };
}

/** Move category icon (`physical`, `special`, `status`). */
export function categoryIcon(category) {
  const c = String(category || 'status').toLowerCase();
  return { key: `category-${c}`, path: `ui/categories/${c}.png` };
}

/** The battle backgrounds in battlescene/ (`<name>_bg.png` and `<name>_base1.png`); `field` is the default. */
export const BACKGROUNDS = ['field', 'forest', 'cave1', 'cave2', 'rocky', 'rocky_night', 'water', 'water_eve', 'water_night',
  'underwater', 'indoor1', 'indoor2', 'indoor3'];

/** Battle background and base. */
export function arenaTextures(background = 'field') {
  return {
    bg: { key: `battle-bg-${background}`, path: `battlescene/${background}_bg.png` },
    base: { key: `battle-base-${background}`, path: `battlescene/${background}_base1.png` },
  };
}

export const TYPES = ['normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground', 'flying',
  'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy'];

/**
 * Battle effects, in `battlescene/effects/`:
 * - stats: the stat change pattern, 32×32 frames `mix acc atk def eva spatk spd spdef` (a rise shows `atk`, a drop `spd`)
 * - terastallize: the Terastallize animation's graphic, 96×96 frames
 * - tera: the grayscale pattern the Tera shader paints over a Terastallized Pokémon (200×120)
 * - teraSparkle: the sparkles on a Terastallized Pokémon, an atlas of frames `0`–`12`
 * - ballParticles: what flies out of an opening ball, 8×8 frames; ballBlock: the hit as a trainer knocks one away
 *
 * - caught: the ball in a wild Pokémon's info box when its species is already caught (pokeemerald-expansion's)
 *
 * The ball's two are FireRed's (character's scripts/build-ball-sprites.py); the rest are PokeRogue's
 * (pagefaultgames/pokerogue, AGPL-3.0).
 */
export const EFFECTS = {
  stats: { key: 'fx-battle-stats', path: 'battlescene/effects/battle_stats.png', frameWidth: 32, frameHeight: 32 },
  terastallize: { key: 'fx-terastallize', path: 'battlescene/effects/terastallize.png', frameWidth: 96, frameHeight: 96 },
  tera: { key: 'fx-tera', path: 'battlescene/effects/tera.png' },
  ballParticles: { key: 'fx-ball-particles', path: 'battlescene/effects/ball_particles.png', frameWidth: 8, frameHeight: 8 },
  ballBlock: { key: 'fx-ball-block', path: 'battlescene/effects/ball_block.png' },
  caught: { key: 'fx-caught', path: 'battlescene/effects/caught.png' },
  teraSparkle: { key: 'fx-tera-sparkle', path: 'battlescene/effects/tera_sparkle.png', atlas: 'battlescene/effects/tera_sparkle.json' },
};

/** PokeRogue's move animations; each is loaded as it is needed (MoveAnimLoader.js). Credits are in its CREDITS.md. */
export const MOVE_ANIM_DIR = 'battlescene/anims';
/** The names of the animations there are, so no missing file is ever asked for. */
export const MOVE_ANIM_INDEX = { key: 'move-anims', path: `${MOVE_ANIM_DIR}/index.json` };

/** Sound effects in `se/`. */
export const SOUND_FILES = {
  hit: 'hit.wav', hit_strong: 'hit_strong.wav', hit_weak: 'hit_weak.wav', faint: 'faint.wav',
  level_up: 'level_up.wav', stat_up: 'stat_up.wav', stat_down: 'stat_down.wav', menu_open: 'menu_open.wav',
  danger: 'danger.wav', use_item: 'use_item.ogg', flee: 'flee.ogg',
  ball_throw: 'ball_throw.ogg', ball_open: 'ball_open.ogg', ball_in: 'trade_ball.ogg', ball_shake: 'ball_shake.ogg',
  ball_click: 'ball_click.ogg', ball_block: 'ball_block.ogg', ball_dodge: 'ball_dodge.ogg',
  ball_bounce_1: 'trade_bounce_1.ogg', ball_bounce_2: 'trade_bounce_2.ogg', ball_bounce_3: 'trade_bounce_3.ogg',
  ball_bounce_4: 'trade_bounce_4.ogg',
};

/** Battle music in `bgm/`: the battle theme and the victory music by battle type, and what a catch plays after its fanfare. */
export const MUSIC = {
  wild: { battle: 'battle-wild', won: 'battle-wild-won', caught: 'battle-caught' },
  trainer: { battle: 'battle-trainer', won: 'battle-trainer-won' },
  gymLeader: { battle: 'battle-trainer-gymleader', won: 'battle-trainer-gymleader-won' },
  champion: { battle: 'battle-champion', won: 'battle-trainer-gymleader-won' },
};

/**
 * Where a track's loop starts (seconds), after an intro played once, and where it ends when that isn't the end of the
 * file: the victory recordings go round more than once, then fade out. One that isn't here loops whole.
 */
export const MUSIC_LOOPS = {
  'battle-caught': 1.23441,
  'battle-trainer-gymleader': 3.61187,
  'battle-champion': 15.03037,
  'battle-wild-won': [2, 14.63],
  'battle-trainer-won': [2, 14],
  'battle-trainer-gymleader-won': [3, 37.92],
};

/**
 * Add a battle theme to a scene, looping from its loop point, and play it.
 *
 * @param {Phaser.Scene} scene
 * @param {string} name the file in `bgm/`
 * @param {number} volume 0–1
 */
export function playBattleTheme(scene, name, volume) {
  const sound = scene.sound.add(`bgm-${name}`, { loop: true, volume });
  loopFrom(sound, ...[MUSIC_LOOPS[name]].flat());
  sound.play();
  return sound;
}

/**
 * The music for a battle: `override` from the launch data wins, then the trainer class (the champion's theme, or the
 * one gym leaders and the Elite Four share), then the battle type.
 *
 * @param {{type: string, trainerClass?: string|null}} battle `type` is `wild` or `trainer`
 * @param {{battle?: string, won?: string}} [override] bgm file keys
 * @returns {{battle: string, won: string, caught?: string}} without `caught` a catch plays `won`, as it does when a
 *   game brings its own
 */
export function musicFor({ type, trainerClass } = {}, override = {}) {
  const cls = String(trainerClass ?? '').toLowerCase();
  const base = type === 'wild' ? MUSIC.wild : /champion/.test(cls) ? MUSIC.champion
    : /leader|elite/.test(cls) ? MUSIC.gymLeader : MUSIC.trainer;
  const music = { ...base, ...override };
  if (override.won && !override.caught) delete music.caught;
  return music;
}

/** The fanfare as a ball clicks shut, in `bgm/`; the music `caught` names follows it. */
export const CAUGHT_FANFARE = 'caught';

/** The audio cache keys of every battle theme, by file in `bgm/`: to load them before a battle starts. */
export function battleMusicAssets(basePath = '/') {
  return Object.values(MUSIC).map(({ battle }) => ({ key: `bgm-${battle}`, url: assetUrl(basePath, `bgm/${battle}.ogg`) }));
}

/**
 * Start a battle's music before its scene does, as the games do with the transition into it: pass what comes back as
 * the launch data's `bgm`, and BattleScene carries on with it. The track has to be loaded (`battleMusicAssets`).
 *
 * @param {Phaser.Scene} scene any running scene
 * @param {object} data BattleScene's launch data (`battle`, `music`, `volume`)
 * @returns {object|null} the playing sound; null with `music: false` or the track not loaded (the scene starts it then)
 */
export function startBattleMusic(scene, data = {}) {
  const { battle: b, music, volume } = data;
  if (music === false || !b) return null;
  const type = b.type ?? b.getState?.().type;
  const { battle } = musicFor({ type, trainerClass: b.enemy?.trainerClass ?? null }, music || {});
  const key = `bgm-${battle}`;
  if (!battle || !scene.cache.audio.exists(key)) return null;
  return playBattleTheme(scene, battle, resolveVolume(volume ?? scene.registry?.get(VOLUME_KEY)).music);
}

/** Castform, and the formes the weather turns it into (and back to its plain one). */
const CASTFORM = 351;
const CASTFORM_FORMES = [null, 'SUNNY', 'RAINY', 'SNOWY'];

/**
 * Every sprite a battle can show, from `battle.getState()`: both parties (back sprites for the player's side,
 * front for the enemy's, shiny and female where set), plus the player's party icons for the party screen.
 *
 * @param {object} state
 * @returns {{key: string, path: string}[]}
 */
export function battleSprites(state) {
  const out = new Map();
  for (const side of state.sides || []) {
    for (const p of side.party || []) {
      const shiny = !!p.shiny;
      const gender = p.gender;
      const { forme } = p;
      for (const look of [forme, ...(p.species === CASTFORM ? CASTFORM_FORMES : [])]) {
        const s = pokemonSprite(p.species, { back: side.index === 0, shiny, gender, forme: look });
        out.set(s.key, s);
        // Transform shows the target's sprite: load the other face too.
        const other = pokemonSprite(p.species, { back: side.index !== 0, shiny, gender, forme: look });
        out.set(other.key, other);
      }
      if (side.index === 0) {
        const icon = pokemonIcon(p.species, { shiny, gender, forme });
        out.set(icon.key, icon);
      }
    }
  }
  return [...out.values()];
}

/** Both parties' cries. @param {object} state @returns {{key: string, path: string}[]} */
export function battleCries(state) {
  const species = new Set((state.sides || []).flatMap(side => (side.party || []).map(p => p.species)));
  return [...species].map(cryAsset).filter(Boolean);
}

/**
 * The balls in the player-side bags (`battle.bags`, bag ports with `list()`), so the throw shows the right one.
 *
 * @param {Iterable<{list: () => [string, number][]}>} [bags]
 * @returns {string[]} item ids
 */
export function bagBalls(bags = []) {
  const out = new Set();
  for (const bag of bags) {
    for (const [item, count] of bag?.list?.() ?? []) {
      if (count > 0 && /ball$/i.test(String(item))) out.add(String(item).toLowerCase());
    }
  }
  return [...out];
}

/** Where the trainer battle sprites live under basePath (character's worlds/_base/characters/trainer). */
export const TRAINER_SPRITE_DIR = 'characters/trainer';

/** A trainer battle sprite's path from its name (`youngster` → characters/trainer/youngster.png). */
export function trainerSpritePath(name) {
  return `${TRAINER_SPRITE_DIR}/${name}.png`;
}

/**
 * The enemy trainer's battle sprite from `enemy.sprite`: a URL (`http…`, `/…`, `data:`, `blob:`) as it is, otherwise
 * a path under the scene's basePath. Null without one.
 *
 * @param {string} [sprite]
 * @returns {{key: string, path: string, url: boolean}|null}
 */
export function trainerSprite(sprite) {
  if (!sprite || typeof sprite !== 'string') return null;
  return { key: `trainer-${sprite}`, path: sprite, url: /^(?:[a-z]+:|\/)/i.test(sprite) };
}

/** Where the player's back sprites live under basePath: 64×64 frames, top to bottom. */
export const PLAYER_SPRITE_DIR = 'characters/trainer/back';
/** One frame of a player back sprite. */
export const PLAYER_FRAME = 64;

/** A player back sprite's path from its name (`red` → characters/trainer/back/red.png). */
export function playerSpritePath(name) {
  return `${PLAYER_SPRITE_DIR}/${name}.png`;
}

/** Pokémon Tower's ghost before the SILPH SCOPE shows what it is (pokefirered graphics/pokemon/ghost). */
export const GHOST_SPRITE = { key: 'pokemon-front-ghost', path: 'battlescene/effects/ghost.png' };

/** The Substitute doll, from behind on the player's side. */
export function substituteSprite(back = false) {
  const face = back ? 'back' : 'front';
  return { key: `substitute-${face}`, path: `pokemon/${face}/substitute.png` };
}

/** Sound effects that come with the move animations (PokeRogue's), by `SOUND_FILES`-style key. */
export const ANIM_SOUNDS = {
  form_change: `${MOVE_ANIM_DIR}/sounds/PRSFX-%20Transform.wav`,
  substitute_land: `${MOVE_ANIM_DIR}/sounds/PRSFX-%20Substitute1.wav`,
};

/** What is thrown in the Safari Zone besides balls (pokefirered's battle animation graphics). */
export const SAFARI_ITEMS = {
  bait: { key: 'fx-safari-bait', path: 'battlescene/effects/safari_bait.png' },
  rock: { key: 'fx-safari-rock', path: 'battlescene/effects/safari_rock.png' },
};

/** The balls the Pokémon of a battle came in: they are sent out of them. */
export function partyBalls(state) {
  return [...new Set((state?.sides ?? []).flatMap(s => s.party.map(m => m.ball)).filter(Boolean))];
}

/**
 * Queue everything one battle needs.
 *
 * @param {Phaser.Scene} scene
 * @param {object} opts
 * @param {string} [opts.basePath]
 * @param {string} [opts.background]
 * @param {object} [opts.state] `battle.getState()`, for the Pokémon sprites
 * @param {object} [opts.theme] resolved theme, for its window textures
 * @param {{battle: string, won: string}} [opts.music]
 * @param {string[]} [opts.balls] ball ids to load besides the common ones and those the Pokémon in `state` came in
 * @param {{key: string, path: string, url: boolean}|null} [opts.trainer] the enemy trainer's sprite (trainerSprite)
 * @param {{key: string, path: string, url: boolean}|null} [opts.player] the player's back sprite (trainerSprite), Safari battles
 * @param {boolean} [opts.moveAnims] load the list of move animations (default yes)
 */
export function preloadBattle(scene, { basePath = '/', background = 'field', state, theme, music, balls = [], trainer = null,
  player = null, moveAnims = true, ballIcons = false } = {}) {
  const load = (key, path, kind = 'image') => {
    if (kind === 'image' && scene.textures.exists(key)) return;
    if (kind === 'audio' && scene.cache.audio.exists(key)) return;
    if (kind === 'audio') scene.load.audio(key, assetUrl(basePath, path));
    else scene.load.image(key, assetUrl(basePath, path));
  };
  const arena = arenaTextures(background);
  load(arena.bg.key, arena.bg.path);
  load(arena.base.key, arena.base.path);
  if (state) {
    for (const s of battleSprites(state)) load(s.key, s.path);
    for (const c of battleCries(state)) load(c.key, c.path, 'audio');
  }
  for (const b of new Set(['poke_ball', 'great_ball', 'ultra_ball', 'master_ball',
    ...(state?.safari ? ['safari_ball'] : []), ...partyBalls(state), ...balls])) {
    const s = ballSprite(b);
    load(s.key, s.path);
    if (ballIcons) load(itemIcon(b).key, itemIcon(b).path);
    const art = ballArt(b);
    if (art && !scene.textures.exists(art.key)) {
      scene.load.spritesheet(art.key, assetUrl(basePath, art.path), { frameWidth: BALL_FRAME, frameHeight: BALL_FRAME });
    }
  }
  for (const t of TYPES) load(typeIcon(t).key, typeIcon(t).path);
  for (const c of ['physical', 'special', 'status']) load(categoryIcon(c).key, categoryIcon(c).path);
  if (trainer && !scene.textures.exists(trainer.key)) {
    scene.load.image(trainer.key, trainer.url ? trainer.path : assetUrl(basePath, trainer.path));
  }
  if (player && !scene.textures.exists(player.key)) {
    scene.load.spritesheet(player.key, player.url ? player.path : assetUrl(basePath, player.path),
      { frameWidth: PLAYER_FRAME, frameHeight: PLAYER_FRAME });
  }
  if (state?.safari) for (const s of Object.values(SAFARI_ITEMS)) load(s.key, s.path);
  if (state?.ghost) load(GHOST_SPRITE.key, GHOST_SPRITE.path);
  for (const back of [true, false]) load(substituteSprite(back).key, substituteSprite(back).path);
  for (const t of PARTY_ART) load(t.key, t.path);
  if (theme) for (const t of themeTextures(theme)) load(t.key, t.url);
  if (moveAnims && !scene.cache.json?.get(MOVE_ANIM_INDEX.key)) {
    scene.load.json(MOVE_ANIM_INDEX.key, assetUrl(basePath, MOVE_ANIM_INDEX.path));
  }
  for (const fx of Object.values(EFFECTS)) {
    if (scene.textures.exists(fx.key)) continue;
    const url = assetUrl(basePath, fx.path);
    if (fx.frameWidth) scene.load.spritesheet(fx.key, url, { frameWidth: fx.frameWidth, frameHeight: fx.frameHeight });
    else if (fx.atlas) scene.load.atlas(fx.key, url, assetUrl(basePath, fx.atlas));
    else scene.load.image(fx.key, url);
  }
  for (const [key, file] of Object.entries(SOUND_FILES)) load(`se-${key}`, `se/${file}`, 'audio');
  for (const [key, path] of Object.entries(ANIM_SOUNDS)) load(`se-${key}`, path, 'audio');
  if (music) for (const key of [music.battle, music.won, music.caught, music.caught && CAUGHT_FANFARE]) if (key) load(`bgm-${key}`, `bgm/${key}.ogg`, 'audio');
}
