/**
 * Music and sound-effect volume for the scenes. Both scenes read the game registry's `volume` key (so a game's
 * options menu sets it once) unless their launch data passes its own `volume`; changing the registry value
 * while a scene runs applies at once. Pure helpers, so they test without Phaser.
 */

/** The registry key the scenes watch. */
export const VOLUME_KEY = 'volume';

/** Volume when nothing is set: music a little under the effects, like the mainline games. */
export const DEFAULT_VOLUME = Object.freeze({ music: 0.6, sfx: 1 });

const level = (v, fallback) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
};

/**
 * A full `{music, sfx}` volume, each 0–1. Missing or invalid parts keep `base`'s value; out-of-range ones clamp.
 *
 * @param {{music?: number, sfx?: number}|null} [spec]
 * @param {{music: number, sfx: number}} [base=DEFAULT_VOLUME]
 * @returns {{music: number, sfx: number}}
 */
export function resolveVolume(spec, base = DEFAULT_VOLUME) {
  return {
    music: level(spec?.music, level(base?.music, DEFAULT_VOLUME.music)),
    sfx: level(spec?.sfx, level(base?.sfx, DEFAULT_VOLUME.sfx)),
  };
}
