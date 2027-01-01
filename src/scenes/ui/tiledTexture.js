/**
 * A panel picture laid out at a size by repeating its edges and middle, where a nine-slice would stretch them: the
 * games' panels are striped in single pixels, which have to stay single.
 */

/**
 * Cut a length into its start, repeats of the middle, and its end.
 *
 * @param {number} source the picture's length
 * @param {number} start its fixed start
 * @param {number} end its fixed end
 * @param {number} length the length to fill
 * @returns {{from: number, to: number, size: number}[]} runs of the picture (`from`) and where they go (`to`)
 */
export function tileRuns(source, start, end, length) {
  const middle = source - start - end;
  const runs = [];
  if (start > 0) runs.push({ from: 0, to: 0, size: start });
  for (let at = start; middle > 0 && at < length - end; at += middle) {
    runs.push({ from: start, to: at, size: Math.min(middle, length - end - at) });
  }
  if (end > 0) runs.push({ from: source - end, to: length - end, size: end });
  return runs;
}

/**
 * The key of `style`'s picture laid out `width` x `height`, made the first time and kept in the texture manager.
 *
 * @param {Phaser.Scene} scene
 * @param {import('./themes.js').SkinStyle} style
 * @param {number} width picture px
 * @param {number} height
 * @returns {string|null} null where it can't be made (no canvas, as in Jest)
 */
export function tiledTexture(scene, style, width, height) {
  const { textures } = scene;
  const w = Math.max(Math.round(width), style.leftWidth + style.rightWidth);
  const h = Math.max(Math.round(height), style.topHeight + style.bottomHeight);
  const key = `${style.key}-${w}x${h}`;
  if (typeof textures.createCanvas !== 'function') return null;
  if (textures.exists(key)) return key;
  const src = textures.get(style.key)?.getSourceImage?.();
  const canvas = src?.width ? textures.createCanvas(key, w, h) : null;
  if (!canvas) return null;
  const ctx = canvas.getContext();
  for (const y of tileRuns(src.height, style.topHeight, style.bottomHeight, h)) {
    for (const x of tileRuns(src.width, style.leftWidth, style.rightWidth, w)) {
      ctx.drawImage(src, x.from, y.from, x.size, y.size, x.to, y.to, x.size, y.size);
    }
  }
  canvas.refresh();
  return key;
}
