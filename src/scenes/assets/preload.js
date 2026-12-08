/**
 * Queue the battle assets a scene needs. Paths are resolved against `basePath`
 * so the consumer controls where assets are hosted (character serves them from /).
 *
 * @param {Phaser.Scene} scene
 * @param {object} opts
 * @param {string} [opts.basePath='/'] asset root, with or without trailing slash
 * @param {string} [opts.background='field'] battlescene background key (e.g. field, cave1, water)
 * @param {number[]} [opts.speciesIds=[]] national dex ids to load front/back sprites for
 */
export function preloadBattleAssets(scene, { basePath = '/', background = 'field', speciesIds = [] } = {}) {
  const root = basePath.endsWith('/') ? basePath : `${basePath}/`;
  scene.load.image(`battle-bg-${background}`, `${root}battlescene/${background}_bg.png`);
  scene.load.image(`battle-base-${background}`, `${root}battlescene/${background}_base1.png`);
  for (const id of speciesIds) {
    scene.load.image(`pokemon-front-${id}`, `${root}pokemon/front/${id}.png`);
    scene.load.image(`pokemon-back-${id}`, `${root}pokemon/back/${id}.png`);
  }
}
