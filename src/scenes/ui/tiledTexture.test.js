import { tileRuns, tiledTexture } from './tiledTexture.js';

describe('tileRuns', () => {
  test('repeats the middle between the ends, cutting the last repeat short', () => {
    expect(tileRuns(10, 4, 4, 13)).toEqual([
      { from: 0, to: 0, size: 4 }, { from: 4, to: 4, size: 2 }, { from: 4, to: 6, size: 2 },
      { from: 4, to: 8, size: 1 }, { from: 6, to: 9, size: 4 },
    ]);
  });

  test('covers the whole length with no overlap when there are no ends', () => {
    expect(tileRuns(2, 0, 0, 4)).toEqual([{ from: 0, to: 0, size: 2 }, { from: 0, to: 2, size: 2 }]);
  });

  test('leaves out the middle when only the ends fit', () => {
    expect(tileRuns(10, 4, 4, 8)).toEqual([{ from: 0, to: 0, size: 4 }, { from: 6, to: 4, size: 4 }]);
  });
});

describe('tiledTexture', () => {
  const style = { key: 'panel', leftWidth: 1, rightWidth: 1, topHeight: 1, bottomHeight: 1 };

  test('makes one picture per size and keeps it', () => {
    const made = new Set(['panel']);
    const drawImage = jest.fn();
    const createCanvas = jest.fn((key) => {
      made.add(key);
      return { getContext: () => ({ drawImage }), refresh() {} };
    });
    const scene = { textures: { exists: key => made.has(key), createCanvas, get: () => ({ getSourceImage: () => ({ width: 3, height: 3 }) }) } };
    expect(tiledTexture(scene, style, 5, 3)).toBe('panel-5x3');
    expect(drawImage).toHaveBeenCalledTimes(15);
    expect(tiledTexture(scene, style, 5, 3)).toBe('panel-5x3');
    expect(createCanvas).toHaveBeenCalledTimes(1);
  });

  test('gives null without a canvas', () => {
    expect(tiledTexture({ textures: { exists: () => true } }, style, 5, 5)).toBeNull();
  });
});
