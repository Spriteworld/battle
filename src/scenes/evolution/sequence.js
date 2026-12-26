import { pokemonSprite } from '../battle/assets.js';

/**
 * Pure helpers behind EvolutionScene: input normalisation, asset paths, the
 * silhouette swap timeline and the message text. No Phaser here, so all of it
 * is unit-tested directly.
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

// ─── Timeline ───────────────────────────────────────────────────────────────

/**
 * Times (ms from the start of the morph) at which the silhouette swaps between
 * the old and new form. Intervals shrink geometrically from `firstInterval` to
 * `lastInterval`, so the swaps speed up like the Gen 3 sequence. The count is
 * always even, so the morph ends on the old form and the reveal swaps to the new one.
 *
 * @param {object} [opts]
 * @param {number} [opts.duration=4800] total morph length
 * @param {number} [opts.firstInterval=520]
 * @param {number} [opts.lastInterval=60]
 * @returns {number[]} ascending swap times, all < duration
 */
export function buildSwapSchedule({ duration = 4800, firstInterval = 520, lastInterval = 60 } = {}) {
  if (!(firstInterval >= lastInterval && lastInterval > 0)) {
    throw new RangeError('buildSwapSchedule: need firstInterval >= lastInterval > 0');
  }
  // Pick n with sum of a geometric run from first to last ≈ duration.
  let best = null;
  for (let n = 2; n <= 200; n++) {
    const ratio = n === 1 ? 1 : (lastInterval / firstInterval) ** (1 / (n - 1));
    let total = 0;
    for (let i = 0; i < n; i++) total += firstInterval * ratio ** i;
    if (!best || Math.abs(total - duration) < Math.abs(best.total - duration)) best = { n, ratio, total };
    if (total > duration) break;
  }
  const scale = duration / best.total;
  const times = [];
  let t = 0;
  for (let i = 0; i < best.n; i++) {
    t += firstInterval * best.ratio ** i * scale;
    const at = Math.round(t);
    if (at < duration) times.push(at);
  }
  if (times.length % 2 === 1) times.pop();
  return times;
}

/**
 * Which silhouette is showing `elapsed` ms into the morph.
 *
 * @param {number} elapsed
 * @param {number[]} schedule from buildSwapSchedule
 * @returns {'from'|'to'}
 */
export function formAt(elapsed, schedule) {
  let swaps = 0;
  while (swaps < schedule.length && schedule[swaps] <= elapsed) swaps++;
  return swaps % 2 === 0 ? 'from' : 'to';
}

// ─── Text ───────────────────────────────────────────────────────────────────

/** Gen 3 evolution messages. */
export const EVOLUTION_TEXT = Object.freeze({
  start: ({ fromName }) => `What? ${fromName} is evolving!`,
  done: ({ fromName, toName }) => `Congratulations! Your ${fromName} evolved into ${toName}!`,
  cancelled: ({ fromName }) => `Huh? ${fromName} stopped evolving!`,
});
