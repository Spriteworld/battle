import { footOrigin } from './spriteFeet.js';

/** A width×height RGBA image with the given rows opaque. */
const image = (width, height, opaqueRows, alpha = 255) => {
  const px = new Uint8ClampedArray(width * height * 4);
  for (const y of opaqueRows) px[(y * width + 1) * 4 + 3] = alpha;
  return px;
};

describe('footOrigin', () => {
  test('is just under the lowest opaque row', () => {
    expect(footOrigin(image(4, 10, [2, 6]), 4, 10)).toBe(0.7);
    expect(footOrigin(image(4, 10, [9]), 4, 10)).toBe(1);
  });

  test('ignores nearly transparent pixels', () => {
    expect(footOrigin(image(4, 10, [8], 10), 4, 10)).toBe(1);
    expect(footOrigin(image(4, 10, [8], 10), 4, 10, 0)).toBe(0.9);
  });

  test('an empty image keeps the bottom edge', () => {
    expect(footOrigin(image(4, 10, []), 4, 10)).toBe(1);
  });
});
