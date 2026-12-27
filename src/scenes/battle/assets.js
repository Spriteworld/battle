/**
 * Asset keys and URLs for the battle scene, and the preload for one battle. Paths are relative to the
 * consumer's `basePath` (character serves `worlds/_base` there; this repo's `public/` links to the same
 * folders in its worlds/_base submodule). The key and URL helpers are pure, so tests check them without Phaser.
 */

import { cryAsset } from '../audio/cry.js';
import { themeTextures } from '../ui/themes.js';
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
 * female art (femaleSprites.js) uses the `female/` folder.
 *
 * @param {number} species national dex id
 * @param {{back?: boolean, shiny?: boolean, gender?: string}} [opts]
 * @returns {{key: string, path: string}}
 */
export function pokemonSprite(species, { back = false, shiny = false, gender = null } = {}) {
  const face = back ? 'back' : 'front';
  const [dir, tag] = femaleParts(species, face, shiny, gender);
  return {
    key: `pokemon-${face}-${shiny ? 'shiny-' : ''}${tag}${species}`,
    path: `pokemon/${face}/${shiny ? 'shiny/' : ''}${dir}${species}.png`,
  };
}

/**
 * Party icon (68×56); a shiny Pokémon's is in `icons/shiny/`, a female's with female art in `female/` below that.
 *
 * @param {number} species national dex id
 * @param {{shiny?: boolean, gender?: string}} [opts]
 * @returns {{key: string, path: string}}
 */
export function pokemonIcon(species, { shiny = false, gender = null } = {}) {
  const [dir, tag] = femaleParts(species, 'icon', shiny, gender);
  return {
    key: `pokemon-icon-${shiny ? 'shiny-' : ''}${tag}${species}`,
    path: `pokemon/icons/${shiny ? 'shiny/' : ''}${dir}${species}.png`,
  };
}

/** A Poké Ball (32×32 item icon), from its data id (`poke_ball`, `great_ball` …). */
export function ballSprite(ball) {
  const name = String(ball || 'poke_ball').toLowerCase().replace(/_ball$/, '').replace(/[^a-z]/g, '');
  return { key: `ball-${name}`, path: `items/balls/${name}.png`, fallback: 'ball-poke' };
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
 * PokeRogue's battle effects (pagefaultgames/pokerogue, AGPL-3.0), in `battlescene/effects/`:
 * - stats: the stat change pattern, 32×32 frames `mix acc atk def eva spatk spd spdef` (a rise shows `atk`, a drop `spd`)
 * - terastallize: the Terastallize animation's graphic, 96×96 frames
 * - tera: the grayscale pattern the Tera shader paints over a Terastallized Pokémon (200×120)
 * - teraSparkle: the sparkles on a Terastallized Pokémon, an atlas of frames `0`–`12`
 */
export const EFFECTS = {
  stats: { key: 'fx-battle-stats', path: 'battlescene/effects/battle_stats.png', frameWidth: 32, frameHeight: 32 },
  terastallize: { key: 'fx-terastallize', path: 'battlescene/effects/terastallize.png', frameWidth: 96, frameHeight: 96 },
  tera: { key: 'fx-tera', path: 'battlescene/effects/tera.png' },
  teraSparkle: { key: 'fx-tera-sparkle', path: 'battlescene/effects/tera_sparkle.png', atlas: 'battlescene/effects/tera_sparkle.json' },
};

/** Sound effects in `se/`. */
export const SOUND_FILES = {
  hit: 'hit.wav', hit_strong: 'hit_strong.wav', hit_weak: 'hit_weak.wav', faint: 'faint.wav',
  level_up: 'level_up.wav', stat_up: 'stat_up.wav', stat_down: 'stat_down.wav', menu_open: 'menu_open.wav',
  danger: 'danger.wav',
};

/** Battle music in `bgm/`: the battle theme and the victory jingle by battle type. */
export const MUSIC = {
  wild: { battle: 'battle-wild', won: 'battle-wild-won' },
  trainer: { battle: 'battle-trainer', won: 'battle-trainer-won' },
  gymLeader: { battle: 'battle-trainer-gymleader', won: 'battle-won' },
};

/**
 * The music for a battle: `override` from the launch data wins, then the trainer class (a gym leader's,
 * champion's or Elite Four member's theme), then the battle type.
 *
 * @param {{type: string, trainerClass?: string|null}} battle `type` is `wild` or `trainer`
 * @param {{battle?: string, won?: string}} [override] bgm file keys
 * @returns {{battle: string, won: string}}
 */
export function musicFor({ type, trainerClass } = {}, override = {}) {
  const cls = String(trainerClass ?? '').toLowerCase();
  const base = type === 'wild' ? MUSIC.wild : /leader|champion|elite/.test(cls) ? MUSIC.gymLeader : MUSIC.trainer;
  return { ...base, ...override };
}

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
      const s = pokemonSprite(p.species, { back: side.index === 0, shiny, gender });
      out.set(s.key, s);
      // Transform shows the target's sprite: load the other face too.
      const other = pokemonSprite(p.species, { back: side.index !== 0, shiny, gender });
      out.set(other.key, other);
      if (side.index === 0) {
        const icon = pokemonIcon(p.species, { shiny, gender });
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

/** What is thrown in the Safari Zone besides balls (pokefirered's battle animation graphics). */
export const SAFARI_ITEMS = {
  bait: { key: 'fx-safari-bait', path: 'battlescene/effects/safari_bait.png' },
  rock: { key: 'fx-safari-rock', path: 'battlescene/effects/safari_rock.png' },
};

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
 * @param {string[]} [opts.balls] ball ids to load (default: the common ones)
 * @param {{key: string, path: string, url: boolean}|null} [opts.trainer] the enemy trainer's sprite (trainerSprite)
 * @param {{key: string, path: string, url: boolean}|null} [opts.player] the player's back sprite (trainerSprite), Safari battles
 */
export function preloadBattle(scene, { basePath = '/', background = 'field', state, theme, music, balls = [], trainer = null,
  player = null } = {}) {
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
  for (const b of ['poke_ball', 'great_ball', 'ultra_ball', 'master_ball', ...balls]) {
    const s = ballSprite(b);
    load(s.key, s.path);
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
  if (state?.safari) for (const s of [ballSprite('safari_ball'), ...Object.values(SAFARI_ITEMS)]) load(s.key, s.path);
  if (state?.ghost) load(GHOST_SPRITE.key, GHOST_SPRITE.path);
  if (theme) for (const t of themeTextures(theme)) load(t.key, t.url);
  for (const fx of Object.values(EFFECTS)) {
    if (scene.textures.exists(fx.key)) continue;
    const url = assetUrl(basePath, fx.path);
    if (fx.frameWidth) scene.load.spritesheet(fx.key, url, { frameWidth: fx.frameWidth, frameHeight: fx.frameHeight });
    else if (fx.atlas) scene.load.atlas(fx.key, url, assetUrl(basePath, fx.atlas));
    else scene.load.image(fx.key, url);
  }
  for (const [key, file] of Object.entries(SOUND_FILES)) load(`se-${key}`, `se/${file}`, 'audio');
  if (music) for (const key of [music.battle, music.won]) if (key) load(`bgm-${key}`, `bgm/${key}.ogg`, 'audio');
}
