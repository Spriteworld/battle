/**
 * Where a battle sprite's feet are. The sprites are square frames with the Pokémon centred in them, so the space under
 * the feet differs per species (10–30 px of 96). The scene anchors each sprite at its lowest opaque row, so every
 * Pokémon stands on its base. Pure: the scene hands in the image's RGBA pixels.
 */

/**
 * The sprite's vertical origin (0 = top, 1 = bottom) at its feet: just under its lowest row with an opaque pixel.
 *
 * @param {Uint8ClampedArray|number[]} rgba pixels, 4 bytes each, row by row
 * @param {number} width
 * @param {number} height
 * @param {number} [threshold=16] alpha at or below this counts as empty (soft edges)
 * @returns {number} 1 for an empty image
 */
export function footOrigin(rgba, width, height, threshold = 16) {
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > threshold) return (y + 1) / height;
    }
  }
  return 1;
}
