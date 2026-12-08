import { preloadBattleAssets } from './preload.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

describe('preloadBattleAssets', () => {
  test('queues the background, the base and both sprites of each species under the base path', () => {
    const { scene, loaded } = fakeScene();
    preloadBattleAssets(scene, { basePath: '/game', background: 'cave1', speciesIds: [25] });
    expect(loaded).toEqual([
      { kind: 'image', key: 'battle-bg-cave1', url: '/game/battlescene/cave1_bg.png' },
      { kind: 'image', key: 'battle-base-cave1', url: '/game/battlescene/cave1_base1.png' },
      { kind: 'image', key: 'pokemon-front-25', url: '/game/pokemon/front/25.png' },
      { kind: 'image', key: 'pokemon-back-25', url: '/game/pokemon/back/25.png' },
    ]);
  });

  test('defaults to the field background at the root', () => {
    const { scene, loaded } = fakeScene();
    preloadBattleAssets(scene);
    expect(loaded.map(l => l.url)).toEqual(['/battlescene/field_bg.png', '/battlescene/field_base1.png']);
  });
});
