/**
 * Pokémon cries: `cries/<national dex number>.ogg` (Gen 1–9), loaded when first asked for, or
 * with a battle's sprites. The modes are pokefirered's `PlayCryInternal` (src/sound.c), whose pitches are in 1/256
 * semitones around 15360. A Pokémon without a cry, or whose cry fails to load, is silent.
 */
import { assetUrl } from '../party/textureLoader.js';

/** The last Pokémon with a cry. */
export const LAST_CRY = 1025;

/** Cents a CRY_MODE's pitch is off the sample's own. */
const cents = pitch => Math.round((pitch - 15360) / 256 * 100);

/**
 * `detune` in cents, `volume` against a normal cry, `chorus` a second voice that many cents off,
 * `cut` when the cry starts to fade (ms).
 */
export const CRY_MODES = Object.freeze({
  normal: {},
  /** Not well: a status condition, or HP in the yellow or red. */
  weak: { detune: cents(15000) },
  faint: { detune: cents(14440) },
  /** A Pokémon met on the map that is about to battle. */
  encounter: { detune: cents(15600), volume: 0.75, chorus: 8 },
  /** Cut short: the first of two sent out together. */
  doubles: { cut: 20 * 1000 / 60 },
  weakDoubles: { detune: cents(15000), cut: 20 * 1000 / 60 },
});

/** How long a cut cry fades (ms). */
const CUT_FADE_MS = 200;

/** The cry's audio key and path, or null for a Pokémon without one. */
export function cryAsset(species) {
  const id = Number(species);
  return Number.isInteger(id) && id >= 1 && id <= LAST_CRY ? { key: `cry-${id}`, path: `cries/${id}.ogg` } : null;
}

/**
 * Whether a Pokémon cries as if well (pokefirered's `ShouldPlayNormalMonCry`): no status, HP over half.
 *
 * @param {{status?: string|null, hp?: number|null, maxHp?: number|null}} mon
 */
export function cryModeFor({ status = null, hp = null, maxHp = null } = {}) {
  return status || (hp != null && maxHp && hp * 2 <= maxHp) ? 'weak' : 'normal';
}

/**
 * Play a Pokémon's cry, once it's loaded. A cry that arrives after its scene has gone isn't played.
 *
 * @param {Phaser.Scene} scene
 * @param {number|string} species national dex number
 * @param {object} [opts]
 * @param {keyof CRY_MODES} [opts.mode]
 * @param {number} [opts.volume] 0–1; at 0 nothing loads or plays
 * @param {number} [opts.pan] -1 (left) to 1
 * @param {string} [opts.basePath]
 * @param {(ms: number) => void} [opts.onStart] the cry begins, and how long it lasts: for turning music down under it
 * @returns {boolean} whether there is a cry to play
 */
export function playCry(scene, species, { mode = 'normal', volume = 1, pan = 0, basePath = '/', onStart = null } = {}) {
  const asset = cryAsset(species);
  if (!asset || !(volume > 0) || !scene?.sound) return false;
  const { detune = 0, volume: level = 1, chorus = 0, cut = 0 } = CRY_MODES[mode] ?? CRY_MODES.normal;
  const voice = (d) => {
    const sound = scene.sound.add(asset.key);
    let fade = null;
    // A cry over before its fade takes the fade with it: a tween can't read a destroyed sound's volume.
    sound.once?.('complete', () => { fade?.remove(); sound.destroy(); });
    sound.play({ detune: d, volume: volume * level * (chorus ? 0.6 : 1), pan });
    if (cut) {
      fade = scene.tweens?.add({ targets: sound, volume: 0, delay: cut, duration: CUT_FADE_MS,
        onComplete: () => { sound.stop(); sound.destroy(); } });
    }
    return sound;
  };
  const start = () => {
    const sound = voice(detune);
    if (chorus) voice(detune + chorus);
    const ms = (sound.duration || 1) * 1000 / 2 ** (detune / 1200);
    onStart?.(cut ? Math.min(ms, cut + CUT_FADE_MS) : ms);
  };
  if (scene.cache.audio.exists(asset.key)) {
    start();
    return true;
  }
  const { load } = scene;
  if (!load) return false;
  load.once(`filecomplete-audio-${asset.key}`, () => { if (scene.sys?.isActive?.() !== false) start(); });
  load.audio(asset.key, assetUrl(asset.path, basePath));
  if (!load.isLoading?.()) load.start?.();
  return true;
}
