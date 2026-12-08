/**
 * Textures the party screens show but a scene may not have loaded (party icons, front sprites): use the texture
 * now when it is there, otherwise queue it and call back once it arrives. Paths are relative to `basePath`
 * (the battle's asset root, character's `ASSETS_BASE`), as `preloadBattleAssets` builds them.
 */

/** The asset URL for a relative path under a base path ('/' default; absolute URLs pass through). */
export function assetUrl(path, basePath = '/') {
  if (/^(?:[a-z]+:)?\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) return path;
  const root = basePath.endsWith('/') ? basePath : `${basePath}/`;
  return `${root}${path.replace(/^\//, '')}`;
}

/**
 * The texture `key` now (true) or later: queues `path` and calls `done(key)` when it loads.
 *
 * @param {Phaser.Scene} scene
 * @param {{key: string, path: string}} tex
 * @param {{basePath?: string, done?: (key: string) => void}} [opts]
 * @returns {boolean} whether the texture is there now
 */
export function ensureTexture(scene, { key, path }, { basePath = '/', done = null } = {}) {
  if (scene.textures.exists(key)) return true;
  const load = scene.load;
  if (!load || !path) return false;
  if (done) load.once(`filecomplete-image-${key}`, () => done(key));
  load.image(key, assetUrl(path, basePath));
  if (!load.isLoading?.()) load.start();
  return false;
}
