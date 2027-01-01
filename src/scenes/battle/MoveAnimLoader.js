/**
 * Loads move animations (`battlescene/anims/`, see moveAnimFormat.js) while the battle runs: the data first, then the
 * graphics, backgrounds and sounds it names. Nothing here holds a battle up: the scene asks for its Pokémon's moves
 * as it starts, and for any other move (Metronome's, a new one) when it is used.
 */

import { MOVE_ANIM_INDEX, MOVE_ANIM_DIR as DIR, assetUrl } from './assets.js';
import { animAssets, moveAnimName } from './moveAnimFormat.js';

/** One cell of an animation's spritesheet. */
export const ANIM_FRAME = 96;

/** A file name in a URL. A plus sign stays as it is: Vite's dev server doesn't find `%2B`. */
const encodeName = name => encodeURIComponent(name).replaceAll('%2B', '+');

/** Cache keys and paths of an animation's files. Their names have spaces and plus signs. */
export const animFiles = {
  data: name => ({ kind: 'json', key: `move-anim-${name}`, path: `${DIR}/data/${name}.json` }),
  graphic: name => ({ kind: 'spritesheet', key: `move-anim-gfx-${name}`, path: `${DIR}/images/${encodeName(name)}.png` }),
  background: name => ({ kind: 'image', key: `move-anim-bg-${name}`, path: `${DIR}/images/${encodeName(name)}.png` }),
  sound: name => ({ kind: 'audio', key: `move-anim-se-${name}`, path: `${DIR}/sounds/${encodeName(name)}` }),
};

/** Moves PokeRogue has no animation for, and the one they play instead. */
export const STAND_IN_ANIMS = { snowscape: 'hail', 'tera-blast': 'hidden-power' };

export default class MoveAnimLoader {
  /**
   * @param {Phaser.Scene} scene
   * @param {{basePath?: string}} [opts]
   */
  constructor(scene, { basePath = '/' } = {}) {
    this.scene = scene;
    this.basePath = basePath;
    this.names = new Set(scene.cache.json?.get(MOVE_ANIM_INDEX.key) ?? []);
    /** @type {Map<string, Promise<object[]|null>>} */
    this._anims = new Map();
    /** @type {Map<string, {promise: Promise<boolean>, done: (ok: boolean) => void}>} files on their way, by key */
    this._files = new Map();
    this._onError = file => this._files.get(file?.key)?.done(false);
    // A file that loads but can't be read (no image) gives no `loaderror`: what is left at the end has failed.
    this._onComplete = () => [...this._files.values()].forEach(f => f.done(false));
    scene.load.on('loaderror', this._onError);
    scene.load.on('complete', this._onComplete);
  }

  /**
   * The animation file for a move: its own, else PokeRogue's stand-in for its kind (Tackle, Focus Energy, Tail Whip).
   *
   * @param {{name: string, category?: string}} def the move's data
   * @param {{charging?: boolean, self?: boolean}} [opts] `self`: it is used on the user
   * @returns {string|null}
   */
  nameFor(def, { charging = false, self = false } = {}) {
    const name = moveAnimName(def?.name);
    if (charging) return this.names.has(`${name}-charging`) ? `${name}-charging` : null;
    if (this.names.has(name)) return name;
    if (this.names.has(STAND_IN_ANIMS[name])) return STAND_IN_ANIMS[name];
    const other = def?.category !== 'STATUS' ? 'tackle' : self ? 'focus-energy' : 'tail-whip';
    return this.names.has(other) ? other : null;
  }

  /**
   * An animation with all its files loaded; null when there is none or its data can't be loaded. A graphic or sound
   * that fails is only left out.
   *
   * @param {string|null} name
   * @returns {Promise<object[]|null>}
   */
  load(name) {
    if (!name || !this.names.has(name)) return Promise.resolve(null);
    if (!this._anims.has(name)) this._anims.set(name, this._load(name));
    return this._anims.get(name);
  }

  async _load(name) {
    const data = animFiles.data(name);
    await this._file(data);
    const anims = this.scene.cache.json.get(data.key);
    if (!anims) return null;
    const { graphics, backgrounds, sounds } = animAssets(anims);
    await Promise.all([...graphics.map(animFiles.graphic), ...backgrounds.map(animFiles.background),
      ...sounds.map(animFiles.sound)].map(f => this._file(f)));
    return anims;
  }

  /** Load one file unless it is there; resolves either way. */
  _file({ kind, key, path }) {
    const { scene } = this;
    const { load } = scene;
    const there = kind === 'json' ? !!scene.cache.json.get(key)
      : kind === 'audio' ? scene.cache.audio.exists(key) : scene.textures.exists(key);
    if (there) return Promise.resolve(true);
    if (this._files.has(key)) return this._files.get(key).promise;
    const event = `filecomplete-${kind}-${key}`;
    let done;
    const promise = new Promise((resolve) => {
      const loaded = () => done(true);
      done = (ok) => {
        load.off(event, loaded);
        this._files.delete(key);
        resolve(ok);
      };
      load.once(event, loaded);
    });
    this._files.set(key, { promise, done });
    const url = assetUrl(this.basePath, path);
    if (kind === 'spritesheet') load.spritesheet(key, url, { frameWidth: ANIM_FRAME, frameHeight: ANIM_FRAME });
    else load[kind](key, url);
    if (!load.isLoading?.()) load.start();
    return promise;
  }

  destroy() {
    this.scene.load?.off('loaderror', this._onError);
    this.scene.load?.off('complete', this._onComplete);
  }
}
