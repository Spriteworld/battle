import { CRY_MODES, cryAsset, cryModeFor, playCry } from './cry.js';

/** A scene whose sound records what was played; `loaded` keys are in its cache. */
function makeScene({ loaded = [] } = {}) {
  const cache = new Set(loaded);
  const waiting = new Map();
  const scene = {
    active: true,
    sounds: [],
    sys: { isActive: () => scene.active },
    cache: { audio: { exists: key => cache.has(key) } },
    sound: { add: (key) => {
      const s = { key, duration: 0.5, once() {}, stop: jest.fn(), destroy: jest.fn(), play: (config) => { s.config = config; } };
      scene.sounds.push(s);
      return s;
    } },
    tweens: { add: jest.fn() },
    load: {
      audio: jest.fn(), start: jest.fn(), isLoading: () => false,
      once: (event, fn) => waiting.set(event, fn),
    },
    /** The file arrives. */
    arrive(key) { cache.add(key); waiting.get(`filecomplete-audio-${key}`)?.(); },
  };
  return scene;
}

describe('cryAsset', () => {
  test('a file for every Pokémon, none for others', () => {
    expect(cryAsset(25)).toEqual({ key: 'cry-25', path: 'cries/25.ogg' });
    expect(cryAsset('1025').key).toBe('cry-1025');
    for (const none of [0, 1026, null, undefined, 'mew', 1.5]) expect(cryAsset(none)).toBeNull();
  });
});

describe('cryModeFor', () => {
  test('weak with a status condition or HP at half or less', () => {
    expect(cryModeFor({ hp: 21, maxHp: 40 })).toBe('normal');
    expect(cryModeFor({ hp: 20, maxHp: 40 })).toBe('weak');
    expect(cryModeFor({ hp: 40, maxHp: 40, status: 'poison' })).toBe('weak');
    expect(cryModeFor({})).toBe('normal');
  });
});

describe('playCry', () => {
  test('a loaded cry plays at once, and says how long it lasts', () => {
    const scene = makeScene({ loaded: ['cry-25'] });
    const onStart = jest.fn();
    expect(playCry(scene, 25, { volume: 0.5, pan: 0.2, onStart })).toBe(true);
    expect(scene.sounds.map(s => [s.key, s.config])).toEqual([['cry-25', { detune: 0, volume: 0.5, pan: 0.2 }]]);
    expect(onStart).toHaveBeenCalledWith(500);
    expect(scene.load.audio).not.toHaveBeenCalled();
  });

  test('otherwise it is loaded first, and dropped if the scene has gone by then', () => {
    const scene = makeScene();
    expect(playCry(scene, 25, { basePath: '/assets' })).toBe(true);
    expect(scene.load.audio).toHaveBeenCalledWith('cry-25', '/assets/cries/25.ogg');
    expect(scene.load.start).toHaveBeenCalled();
    expect(scene.sounds).toEqual([]);
    scene.arrive('cry-25');
    expect(scene.sounds).toHaveLength(1);

    playCry(scene, 26);
    scene.active = false;
    scene.arrive('cry-26');
    expect(scene.sounds).toHaveLength(1);
  });

  test('silent without a cry or with the volume at 0', () => {
    const scene = makeScene();
    expect(playCry(scene, 1026)).toBe(false);
    expect(playCry(scene, 25, { volume: 0 })).toBe(false);
    expect(scene.load.audio).not.toHaveBeenCalled();
  });

  test('the modes: lower when weak or fainting, two voices for an encounter, cut short in doubles', () => {
    const scene = makeScene({ loaded: ['cry-25'] });
    expect(CRY_MODES.faint.detune).toBeLessThan(CRY_MODES.weak.detune);
    const onStart = jest.fn();
    playCry(scene, 25, { mode: 'faint', onStart });
    expect(scene.sounds[0].config.detune).toBe(-359);
    expect(onStart.mock.calls[0][0]).toBeGreaterThan(500); // lower is longer

    playCry(scene, 25, { mode: 'encounter' });
    expect(scene.sounds.slice(1).map(s => s.config.detune)).toEqual([94, 102]);

    playCry(scene, 25, { mode: 'doubles' });
    const [tween] = scene.tweens.add.mock.calls[0];
    expect(tween).toMatchObject({ targets: scene.sounds[3], volume: 0 });
    tween.onComplete();
    expect(scene.sounds[3].stop).toHaveBeenCalled();
  });

  test('a cut cry that ends before its fade ends the fade too', () => {
    const scene = makeScene({ loaded: ['cry-25'] });
    const add = scene.sound.add;
    let complete;
    scene.sound.add = key => Object.assign(add(key), { once: (event, fn) => { complete = fn; } });
    const fade = { remove: jest.fn() };
    scene.tweens.add.mockReturnValue(fade);
    playCry(scene, 25, { mode: 'doubles' });
    complete();
    expect(fade.remove).toHaveBeenCalled();
    expect(scene.sounds[0].destroy).toHaveBeenCalled();
  });
});
