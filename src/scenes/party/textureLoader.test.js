import { assetUrl, ensureTexture } from './textureLoader.js';
import { fakeScene } from '../testing/fakeScene.testUtil.js';

describe('assetUrl', () => {
  test('joins the base path; absolute, data and blob URLs pass through', () => {
    expect(assetUrl('pokemon/icons/1.png', '/game/')).toBe('/game/pokemon/icons/1.png');
    expect(assetUrl('pokemon/icons/1.png')).toBe('/pokemon/icons/1.png');
    for (const u of ['https://x/y.png', 'data:image/png;base64,AA', 'blob:abc']) expect(assetUrl(u, '/b/')).toBe(u);
  });
});

describe('ensureTexture', () => {
  test('is true for a loaded texture', () => {
    const { scene, loaded } = fakeScene();
    expect(ensureTexture(scene, { key: 'k', path: 'k.png' })).toBe(true);
    expect(loaded).toEqual([]);
  });

  test('queues a missing one and calls back when it lands', () => {
    const { scene, loaded } = fakeScene({ textures: () => false });
    const done = jest.fn();
    expect(ensureTexture(scene, { key: 'k', path: 'a/k.png' }, { basePath: '/base/', done })).toBe(false);
    expect(loaded).toEqual([{ kind: 'image', key: 'k', url: '/base/a/k.png' }]);
    scene.load.emit('filecomplete-image-k');
    expect(done).toHaveBeenCalledTimes(1);
  });

  test('a file another scene has beaten to it leaves the texture alone', () => {
    let there = false;
    const { scene } = fakeScene({ textures: () => there });
    const add = jest.fn();
    const file = { key: 'k', type: 'image', addToCache: add };
    scene.load.list = { iterate: fn => [{ key: 'other', type: 'image' }, file].every(f => fn(f) !== false) };
    ensureTexture(scene, { key: 'k', path: 'k.png' });
    file.addToCache();
    expect(add).toHaveBeenCalledTimes(1);
    there = true;
    file.addToCache();
    expect(add).toHaveBeenCalledTimes(1);
  });
});
