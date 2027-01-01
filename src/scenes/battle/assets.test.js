import {
  assetUrl, pokemonSprite, pokemonIcon, ballSprite, typeIcon, categoryIcon, arenaTextures, musicFor, battleSprites,
  bagBalls, preloadBattle, SOUND_FILES, ANIM_SOUNDS,
} from './assets.js';

describe('asset keys and paths', () => {
  test('assetUrl joins with exactly one slash', () => {
    expect(assetUrl('./', 'a.png')).toBe('./a.png');
    expect(assetUrl('/assets', 'a.png')).toBe('/assets/a.png');
    expect(assetUrl('', 'a.png')).toBe('/a.png');
  });

  test('Pokémon sprites by face and shininess', () => {
    expect(pokemonSprite(252)).toEqual({ key: 'pokemon-front-252', path: 'pokemon/front/252.png' });
    expect(pokemonSprite(252, { back: true, shiny: true }))
      .toEqual({ key: 'pokemon-back-shiny-252', path: 'pokemon/back/shiny/252.png' });
    expect(pokemonIcon(1).path).toBe('pokemon/icons/1.png');
    expect(pokemonIcon(252, { shiny: true })).toEqual({ key: 'pokemon-icon-shiny-252', path: 'pokemon/icons/shiny/252.png' });
  });

  test('a forme has its own pictures', () => {
    expect(pokemonSprite(386, { back: true, shiny: true, forme: 'ATTACK' }).path).toBe('pokemon/back/shiny/10001.png');
    expect(pokemonIcon(386, { forme: 'ATTACK' }).path).toBe('pokemon/icons/386-attack.png');
    expect(pokemonSprite(386, { forme: 'NORMAL' })).toEqual(pokemonSprite(386));
  });

  test('balls map from item ids to their file names', () => {
    expect(ballSprite('net_ball')).toMatchObject({ key: 'ball-net', path: 'items/balls/net.png' });
    expect(ballSprite('POKE_BALL').key).toBe('ball-poke');
    expect(ballSprite('Luxury Ball').key).toBe('ball-luxury');
    expect(ballSprite(null).key).toBe('ball-poke');
    expect(ballSprite()).toMatchObject({ key: 'ball-poke', fallback: 'ball-poke' });
  });

  test('type, category and arena textures', () => {
    expect(typeIcon('FIRE').path).toBe('ui/types/fire.png');
    expect(categoryIcon('Physical').key).toBe('category-physical');
    expect(arenaTextures('cave1').bg.path).toBe('battlescene/cave1_bg.png');
  });
});

describe('musicFor', () => {
  test('by battle type, then trainer class, then the launch override', () => {
    expect(musicFor({ type: 'wild' }).battle).toBe('battle-wild');
    expect(musicFor({ type: 'trainer', trainerClass: 'Youngster' }).battle).toBe('battle-trainer');
    expect(musicFor({ type: 'trainer', trainerClass: 'GYM_LEADER' }).battle).toBe('battle-trainer-gymleader');
    expect(musicFor({ type: 'trainer', trainerClass: 'Elite Four' })).toEqual({ battle: 'battle-trainer-gymleader', won: 'battle-trainer-gymleader-won' });
    expect(musicFor({ type: 'trainer', trainerClass: 'champions' }).battle).toBe('battle-champion');
    expect(musicFor({ type: 'wild' }, { battle: 'custom' })).toEqual({ battle: 'custom', won: 'battle-wild-won', caught: 'battle-caught' });
    expect(musicFor({ type: 'wild' }, { won: 'own' })).toEqual({ battle: 'battle-wild', won: 'own' });
  });
});

describe('battleSprites', () => {
  test('both faces for every Pokémon, and icons for the player\'s party', () => {
    const keys = battleSprites({ sides: [
      { index: 0, party: [{ species: 1 }] },
      { index: 1, party: [{ species: 4, shiny: true }] },
    ] }).map(s => s.key);
    expect(keys).toEqual(expect.arrayContaining([
      'pokemon-back-1', 'pokemon-front-1', 'pokemon-icon-1', 'pokemon-front-shiny-4', 'pokemon-back-shiny-4',
    ]));
    expect(keys).not.toContain('pokemon-icon-4');
  });

  test('Castform brings the formes the weather gives it', () => {
    const keys = battleSprites({ sides: [{ index: 1, party: [{ species: 351 }] }] }).map(s => s.key);
    expect(keys).toEqual(expect.arrayContaining(['pokemon-front-351', 'pokemon-front-10013', 'pokemon-front-10014', 'pokemon-front-10015', 'pokemon-back-10014']));
  });

  test('a shiny party Pokémon\'s icon is its shiny icon', () => {
    const keys = battleSprites({ sides: [{ index: 0, party: [{ species: 1 }, { species: 4, shiny: true }] }] }).map(s => s.key);
    expect(keys).toEqual(expect.arrayContaining(['pokemon-icon-1', 'pokemon-icon-shiny-4', 'pokemon-back-shiny-4']));
    expect(keys).not.toContain('pokemon-icon-4');
  });
});

describe('bagBalls', () => {
  test('the balls the player-side bags hold', () => {
    const bag = entries => ({ list: () => entries });
    expect(bagBalls([bag([['net_ball', 2], ['potion', 1], ['dive_ball', 0]]), bag([['NET_BALL', 1], ['timer_ball', 3]])]))
      .toEqual(['net_ball', 'timer_ball']);
    expect(bagBalls()).toEqual([]);
    expect(bagBalls(undefined)).toEqual([]);
  });
});

describe('preloadBattle', () => {
  function fakeScene(existing = []) {
    const loaded = { image: [], audio: [], spritesheet: [], atlas: [], json: [] };
    return {
      loaded,
      textures: { exists: k => existing.includes(k) },
      cache: { audio: { exists: k => existing.includes(k) } },
      load: {
        image: (k, u) => loaded.image.push([k, u]), audio: (k, u) => loaded.audio.push([k, u]),
        spritesheet: (k, u, frame) => loaded.spritesheet.push([k, u, frame]), atlas: (k, u, json) => loaded.atlas.push([k, u, json]),
        json: (k, u) => loaded.json.push([k, u]),
      },
    };
  }

  test('queues the arena, sprites, bag balls, icons, sounds and music under basePath', () => {
    const scene = fakeScene();
    preloadBattle(scene, {
      basePath: '/assets/', background: 'forest', state: { sides: [{ index: 0, party: [{ species: 1 }] }] },
      music: { battle: 'battle-wild', won: 'battle-wild-won', caught: 'battle-caught' }, balls: ['net_ball', 'dusk_ball'],
    });
    const images = Object.fromEntries(scene.loaded.image);
    expect(images['battle-bg-forest']).toBe('/assets/battlescene/forest_bg.png');
    expect(images['pokemon-back-1']).toBe('/assets/pokemon/back/1.png');
    expect(images['ball-net']).toBe('/assets/items/balls/net.png');
    expect(images['type-fire']).toBeDefined();
    const audio = Object.fromEntries(scene.loaded.audio);
    expect(Object.keys(audio)).toHaveLength(Object.keys(SOUND_FILES).length + Object.keys(ANIM_SOUNDS).length + 5);
    expect(images['substitute-back']).toBe('/assets/pokemon/back/substitute.png');
    expect(audio['bgm-caught']).toBe('/assets/bgm/caught.ogg');
    expect(audio['bgm-battle-caught']).toBe('/assets/bgm/battle-caught.ogg');
    expect(audio['cry-1']).toBe('/assets/cries/1.ogg');
    expect(audio['bgm-battle-wild']).toBe('/assets/bgm/battle-wild.ogg');
    expect(scene.loaded.spritesheet).toEqual([
      ...['poke', 'great', 'ultra', 'master', 'net'].map(b => [
        `ball-throw-${b}`, `/assets/battlescene/balls/${b}.png`, { frameWidth: 16, frameHeight: 16 }]),
      ['fx-battle-stats', '/assets/battlescene/effects/battle_stats.png', { frameWidth: 32, frameHeight: 32 }],
      ['fx-terastallize', '/assets/battlescene/effects/terastallize.png', { frameWidth: 96, frameHeight: 96 }],
      ['fx-ball-particles', '/assets/battlescene/effects/ball_particles.png', { frameWidth: 8, frameHeight: 8 }],
    ]);
    expect(images['fx-tera']).toBe('/assets/battlescene/effects/tera.png');
    expect(scene.loaded.atlas).toEqual([
      ['fx-tera-sparkle', '/assets/battlescene/effects/tera_sparkle.png', '/assets/battlescene/effects/tera_sparkle.json']]);
    expect(scene.loaded.json).toEqual([['move-anims', '/assets/battlescene/anims/index.json']]);
  });

  test('no list of move animations with them off', () => {
    const scene = fakeScene();
    preloadBattle(scene, { moveAnims: false });
    expect(scene.loaded.json).toEqual([]);
  });

  test('loads the balls the Pokémon came in', () => {
    const scene = fakeScene();
    preloadBattle(scene, { basePath: '/assets/', state: { sides: [{ index: 0, party: [{ species: 1, ball: 'luxury_ball' }, { species: 4, ball: null }] }] } });
    expect(Object.fromEntries(scene.loaded.image)['ball-luxury']).toBe('/assets/items/balls/luxury.png');
  });

  test('only a ghost battle loads the ghost', () => {
    const load = (state) => {
      const scene = fakeScene();
      preloadBattle(scene, { basePath: '/assets/', state });
      return Object.fromEntries(scene.loaded.image)['pokemon-front-ghost'];
    };
    expect(load({ sides: [], ghost: { unveiled: false } })).toBe('/assets/battlescene/effects/ghost.png');
    expect(load({ sides: [] })).toBeUndefined();
  });

  test('a Safari Zone battle also loads the player\'s back sprite, the SAFARI BALL, bait and rock', () => {
    const scene = fakeScene();
    preloadBattle(scene, {
      basePath: '/assets/', state: { sides: [], safari: { balls: 30 } },
      player: { key: 'trainer-red', path: 'characters/trainer/back/red.png' },
    });
    const images = Object.fromEntries(scene.loaded.image);
    expect(images['ball-safari']).toBe('/assets/items/balls/safari.png');
    expect(Object.values(images)).toEqual(expect.arrayContaining(
      ['/assets/battlescene/effects/safari_bait.png', '/assets/battlescene/effects/safari_rock.png']));
    expect(scene.loaded.spritesheet).toContainEqual(
      ['trainer-red', '/assets/characters/trainer/back/red.png', { frameWidth: 64, frameHeight: 64 }]);
  });

  test('skips what is already loaded', () => {
    const scene = fakeScene(['battle-bg-field', 'se-hit', 'fx-battle-stats']);
    preloadBattle(scene, {});
    expect(scene.loaded.spritesheet.map(([k]) => k).filter(k => k.startsWith('fx-'))).toEqual(['fx-terastallize', 'fx-ball-particles']);
    expect(scene.loaded.image.map(([k]) => k)).not.toContain('battle-bg-field');
    expect(scene.loaded.audio.map(([k]) => k)).not.toContain('se-hit');
  });
});
