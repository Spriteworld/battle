import Phaser from 'phaser';

/**
 * Outlined copies of textures: the image over its own silhouette, grown by `radius` texels and filled with one
 * colour (white by default). The type icons use it, so a dark icon still reads on a dark window.
 *
 * ```js
 * icon.setTexture(outlinedTexture(scene, 'type-dark', { radius: 12 })); // 'type-dark-outline-12'
 * ```
 *
 * The copy is made once per key, radius and colour and kept in the texture manager. Where it can't be made (no
 * canvas, as in Jest, or the texture isn't loaded) the original key comes back, so callers never need to check.
 */

/** Default outline width, in texels of a 128-texel icon. */
export const OUTLINE_RADIUS = 12;

/** The icon size radii are given for: the type icons' own 128 × 128. */
export const OUTLINE_REFERENCE_SIZE = 128;

/**
 * A radius given for a 128-texel icon, in texels of a texture `w` × `h`: the outline keeps the same thickness on a
 * smaller copy. (Unscaled, 12 texels round a 24-texel copy covered all of it: a white square.)
 * @param {number} radius
 * @param {number} w
 * @param {number} h
 * @returns {number} whole texels, at least 1
 */
export function scaledRadius(radius, w, h) {
  return Math.max(1, Math.round((radius * Math.max(w, h)) / OUTLINE_REFERENCE_SIZE));
}

/**
 * The offsets to stamp the silhouette at: rings every few texels out to `radius`, close enough that the copies
 * leave no gaps.
 *
 * @param {number} radius texels
 * @returns {{x: number, y: number}[]} unique, without {0, 0}
 */
export function outlineOffsets(radius) {
  const seen = new Set();
  const out = [];
  const step = Math.max(1, Math.ceil(radius / 3));
  for (let r = radius; r > 0; r -= step) {
    // A multiple of 4, so the copies land on the axes too (the outline is as thick up / down as across).
    const n = Math.max(8, 4 * Math.ceil((Math.PI * r) / 4));
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      const x = Math.round(r * Math.cos(a));
      const y = Math.round(r * Math.sin(a));
      const id = `${x},${y}`;
      if ((x || y) && !seen.has(id)) {
        seen.add(id);
        out.push({ x, y });
      }
    }
  }
  return out;
}

/** The key an outlined copy is kept under. */
export function outlineKey(key, radius = OUTLINE_RADIUS, color = '#ffffff') {
  const c = color === '#ffffff' ? '' : `-${color.replace('#', '')}`;
  return `${key}-outline-${radius}${c}`;
}

/**
 * The key of an outlined copy of a texture, making it the first time (smoothed: the icons it serves are shrunk).
 *
 * @param {Phaser.Scene} scene
 * @param {string} key a loaded texture
 * @param {{radius?: number, color?: string}} [opts] radius in texels of a 128-texel icon (scaled to the texture's
 *   size); color as CSS
 * @returns {string} the copy's key, or `key` when no copy can be made
 */
export function outlinedTexture(scene, key, { radius = OUTLINE_RADIUS, color = '#ffffff' } = {}) {
  const textures = scene.textures;
  const out = outlineKey(key, radius, color);
  if (textures.exists(out)) return out;
  if (!textures.exists(key) || typeof textures.createCanvas !== 'function' || typeof document === 'undefined') return key;
  const src = textures.get(key).getSourceImage();
  const w = src?.width;
  const h = src?.height;
  if (!w || !h) return key;
  // The silhouette: the image's alpha, filled with the colour.
  const sil = document.createElement('canvas');
  sil.width = w;
  sil.height = h;
  const sctx = sil.getContext('2d');
  if (!sctx) return key;
  sctx.drawImage(src, 0, 0);
  sctx.globalCompositeOperation = 'source-in';
  sctx.fillStyle = color;
  sctx.fillRect(0, 0, w, h);
  const canvas = textures.createCanvas(out, w, h);
  if (!canvas) return key;
  const ctx = canvas.getContext();
  for (const o of outlineOffsets(scaledRadius(radius, w, h))) ctx.drawImage(sil, o.x, o.y);
  ctx.drawImage(src, 0, 0);
  canvas.refresh();
  canvas.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
  return out;
}

// ─── Ink ────────────────────────────────────────────────────────────────────

const WHOLE = Object.freeze({ x: 0, y: 0, width: 1, height: 1 });

/**
 * The box round a texture's drawn part (alpha over half), as fractions of its size: a Pokémon sprite's art fills
 * only part of its image, so a card that sizes one by its art measures this. Measured once per key; the whole
 * image where it can't be (no canvas, as in Jest, or the texture isn't loaded).
 *
 * @param {Phaser.Scene} scene
 * @param {string} key a loaded texture
 * @returns {{x: number, y: number, width: number, height: number}}
 */
export function inkBox(scene, key) {
  const tex = scene?.textures?.exists?.(key) ? scene.textures.get(key) : null;
  if (tex?.customData?.inkBox) return tex.customData.inkBox;
  if (!tex || typeof document === 'undefined') return WHOLE;
  const src = tex.getSourceImage?.();
  const w = src?.width;
  const h = src?.height;
  if (!w || !h) return WHOLE;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return WHOLE;
  ctx.drawImage(src, 0, 0);
  const a = ctx.getImageData(0, 0, w, h).data;
  let x0 = w;
  let x1 = -1;
  let y0 = h;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (a[(y * w + x) * 4 + 3] <= 128) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  const out = x1 < 0 ? WHOLE : { x: x0 / w, y: y0 / h, width: (x1 - x0 + 1) / w, height: (y1 - y0 + 1) / h };
  if (tex.customData) tex.customData.inkBox = out;
  return out;
}

/**
 * Where a texture's drawn part is centred, as fractions of its size (the middle of `inkBox`): icon art isn't
 * always centred in its image (the Dragon type icon's sits 0.44 px high at 8 px, ~2 screen px at zoom 5), so a row
 * centres an icon on this rather than on its box. `{x: 0.5, y: 0.5}` where it can't be measured.
 *
 * @param {Phaser.Scene} scene
 * @param {string} key a loaded texture (the original: an outlined copy grows evenly, so its centre is the same)
 * @returns {{x: number, y: number}}
 */
export function inkCentre(scene, key) {
  const tex = scene?.textures?.exists?.(key) ? scene.textures.get(key) : null;
  if (tex?.customData?.inkCentre) return tex.customData.inkCentre;
  const box = inkBox(scene, key);
  const out = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (box !== WHOLE && tex?.customData) tex.customData.inkCentre = out;
  return out;
}

/**
 * Put a square icon image in its `size` box at (`x`, `y`) (top-left, `y` a whole pixel: roundPixels floors it),
 * moved up or down by its origin so its art's centre is the box's centre.
 *
 * @param {Phaser.GameObjects.Image} image
 * @param {string} key the texture measured (the original, not an outlined copy)
 * @param {number} x
 * @param {number} y
 * @param {number} size
 * @returns {Phaser.GameObjects.Image}
 */
export function placeIconOnInk(image, key, x, y, size) {
  const ink = inkCentre(image.scene, key);
  return image.setOrigin(0, ink.y - 0.5).setPosition(x, y).setDisplaySize(size, size);
}
