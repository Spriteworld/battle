import { pokemonSprite } from '../battle/assets.js';

/**
 * Pure helpers behind EvolutionScene: input normalisation, asset paths and
 * the message text (its frames: frames.js). No Phaser here, so all of it is
 * unit-tested directly.
 */

// ─── Data ───────────────────────────────────────────────────────────────────

/**
 * @typedef {object} EvolutionData
 * @property {number} fromSpecies national dex id before evolving
 * @property {number} toSpecies national dex id after evolving
 * @property {string} [fromName] display name (defaults to `#id`)
 * @property {string} [toName]
 * @property {boolean} [shiny=false]
 * @property {string|null} [gender] a female with female art (femaleSprites.js) shows her own sprites
 * @property {boolean} [canCancel=true] whether the cancel button stops the evolution
 * @property {boolean} [skipAnimation=false] no morph: after the intro (where cancel still works) the new
 *   form is revealed at once
 * @property {{basePath?: string}} [assets] asset root; falls back to `tilesetBaseUrl`, then the
 *   `defaultBasePath` argument (the consumer's VITE_ASSETS_URL), then '/'
 * @property {string} [tilesetBaseUrl] legacy name for the asset root; '' means "use the default"
 * @property {boolean} [music=true] play bgm/evolution.ogg while evolving
 * @property {(didEvolve: boolean) => void} [onComplete] called once, after the scene fades out
 */

/**
 * Validate and fill defaults for the data EvolutionScene is launched with.
 *
 * @param {EvolutionData} data
 * @param {string|null} [defaultBasePath] asset root used when the data names none
 * @returns {Required<Omit<EvolutionData, 'tilesetBaseUrl'|'assets'>> & {basePath: string}}
 */
export function normalizeEvolutionData(data = {}, defaultBasePath = null) {
  const fromSpecies = Number(data.fromSpecies);
  const toSpecies = Number(data.toSpecies);
  if (!Number.isInteger(fromSpecies) || !Number.isInteger(toSpecies)) {
    throw new TypeError('EvolutionScene: fromSpecies and toSpecies must be national dex ids');
  }
  const root = data.assets?.basePath || data.tilesetBaseUrl || defaultBasePath || '/';
  return {
    fromSpecies,
    toSpecies,
    fromName: data.fromName || `#${fromSpecies}`,
    toName: data.toName || `#${toSpecies}`,
    shiny: Boolean(data.shiny),
    gender: data.gender ?? null,
    canCancel: data.canCancel ?? true,
    skipAnimation: Boolean(data.skipAnimation),
    music: data.music ?? true,
    basePath: root.endsWith('/') ? root : `${root}/`,
    onComplete: typeof data.onComplete === 'function' ? data.onComplete : () => {},
  };
}

/**
 * Texture key and URL of a front battle sprite (battle's `pokemonSprite`, so the keys match).
 *
 * @param {number} species national dex id (0 = unknown placeholder)
 * @param {{shiny?: boolean, gender?: string|null, basePath?: string}} [opts]
 * @returns {{key: string, url: string}}
 */
export function frontSprite(species, { shiny = false, gender = null, basePath = '/' } = {}) {
  const { key, path } = pokemonSprite(species, { shiny, gender });
  return { key, url: `${basePath}${path}` };
}

// ─── Text ───────────────────────────────────────────────────────────────────

/** Gen 3 evolution messages. */
export const EVOLUTION_TEXT = Object.freeze({
  start: ({ fromName }) => `What? ${fromName} is evolving!`,
  done: ({ fromName, toName }) => `Congratulations! Your ${fromName} evolved into ${toName}!`,
  cancelled: ({ fromName }) => `Huh? ${fromName} stopped evolving!`,
});
